'use strict';

const { Command } = require('commander');
const pkg = require('../package.json');
const { monitorOnce } = require('./carbon');
const { printTable } = require('./formatters/table');
const { CsvWriter } = require('./formatters/csv');
const config = require('./config');

const program = new Command();

program
  .name('carbontrack')
  .description('Measure the carbon footprint of individual Docker microservices in real time')
  .version(pkg.version);

program
  .command('monitor')
  .description('Monitor running Docker containers and estimate per-service carbon emissions')
  .option('--interval <seconds>', 'sampling interval in seconds', '5')
  .option('--intensity <gco2kwh>', 'static grid carbon intensity (gCO2/kWh)')
  .option('--region <zone>', 'Electricity Maps zone code (e.g. DE, US-CAL-CISO)')
  .option('--emaps-token <token>', 'Electricity Maps API token for live grid intensity')
  .option('--output <file>', 'write results to CSV file')
  .option('--duration <seconds>', 'stop after N seconds')
  .option('--tdp <watts>', 'host CPU TDP in watts', String(config.tdpWatts))
  .option('--project <name>', 'filter containers by Docker Compose project name')
  .option('--exclude <names>', 'comma-separated service names to exclude')
  .action(async (opts) => {
    const interval = parseInt(opts.interval, 10);
    const duration = opts.duration ? parseInt(opts.duration, 10) : null;
    const intensity = opts.intensity ? parseFloat(opts.intensity) : undefined;
    const tdp = parseFloat(opts.tdp);
    const exclude = opts.exclude ? opts.exclude.split(',').map((s) => s.trim()) : [];

    config.tdpWatts = tdp;

    let csvWriter = null;
    if (opts.output) {
      csvWriter = new CsvWriter(opts.output);
    }

    const totals = {};
    let prevNetBytes = {};
    let elapsed = 0;
    let running = true;

    const shutdown = async () => {
      running = false;
      console.log('\n--- CarbonTrack Summary ---');
      for (const [svc, t] of Object.entries(totals)) {
        console.log(`  ${svc}: ${t.gco2.toFixed(6)} gCO2 total`);
      }
      if (csvWriter) {
        await csvWriter.close();
        console.log(`CSV written to ${opts.output}`);
      }
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    console.log(`CarbonTrack v${pkg.version}`);
    console.log(`TDP: ${tdp}W | Interval: ${interval}s | Grid: ${intensity || 'auto/default'} gCO2/kWh`);
    if (opts.project) console.log(`Project filter: ${opts.project}`);
    if (exclude.length) console.log(`Excluding: ${exclude.join(', ')}`);
    console.log('');

    while (running) {
      if (duration && elapsed >= duration) {
        await shutdown();
        break;
      }

      try {
        const { results, gridIntensity, currentNetBytes } = await monitorOnce({
          interval,
          intensity,
          emapsToken: opts.emapsToken,
          region: opts.region,
          project: opts.project,
          exclude,
          _prevNetBytes: prevNetBytes,
        });

        prevNetBytes = currentNetBytes;
        const ts = new Date().toISOString();

        for (const r of results) {
          if (!totals[r.service]) totals[r.service] = { gco2: 0, kwh: 0 };
          totals[r.service].gco2 += r.gco2;
          totals[r.service].kwh += r.energyTotalKwh;

          if (csvWriter) {
            csvWriter.writeRow({
              timestamp: ts,
              container: r.containerId,
              service: r.service,
              cpu_pct: r.cpuPercent.toFixed(2),
              mem_bytes: r.memBytes,
              mem_gb: (r.memBytes / 1e9).toFixed(4),
              net_rx_bytes: r.netRxBytes,
              net_tx_bytes: r.netTxBytes,
              net_bytes_delta: r.netBytesDelta,
              watts_cpu: r.wattsCpu.toFixed(6),
              watts_ram: r.wattsRam.toFixed(6),
              watts_net_equiv: (r.energyNetKwh * 3600000 / (interval || 1)).toFixed(6),
              watts_total: r.watts.toFixed(6),
              energy_cpu_kwh: r.energyCpuKwh.toExponential(6),
              energy_ram_kwh: r.energyRamKwh.toExponential(6),
              energy_net_kwh: r.energyNetKwh.toExponential(6),
              energy_total_kwh: r.energyTotalKwh.toExponential(6),
              grid_intensity_gco2kwh: gridIntensity,
              gco2: r.gco2.toFixed(8),
            });
          }
        }

        printTable(results, gridIntensity, elapsed);
        elapsed += interval;
      } catch (err) {
        console.error(`Error: ${err.message}`);
        if (err.message.includes('Docker socket')) {
          process.exit(1);
        }
      }

      await new Promise((r) => setTimeout(r, interval * 1000));
    }
  });

program.parse(process.argv);
