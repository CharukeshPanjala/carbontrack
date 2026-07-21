'use strict';

const { listContainers, getAllStats } = require('./collector');
const { calculateEnergy } = require('./energy-model');
const { getGridIntensity } = require('./grid-intensity');
const config = require('./config');

async function monitorOnce(options = {}) {
  const containers = await listContainers({
    project: options.project,
    exclude: options.exclude,
  });

  if (containers.length === 0) {
    throw new Error('No running containers found. Start your Docker Compose app first.');
  }

  const statsMap = await getAllStats(containers);
  const gridIntensity = await getGridIntensity({
    staticIntensity: options.intensity,
    emapsToken: options.emapsToken,
    region: options.region,
    fallback: config.defaultGridIntensity,
  });

  const interval = options.interval || config.defaultIntervalSeconds;
  const results = [];
  let aggregateGco2 = 0;
  let aggregateWatts = 0;
  let aggregateMemBytes = 0;
  let aggregateCpuPercent = 0;
  let aggregateNetDelta = 0;

  for (const [id, stat] of statsMap) {
    const prevNet = (options._prevNetBytes || {})[id] || {
      rx: stat.netRxBytes,
      tx: stat.netTxBytes,
    };
    const netBytesDelta =
      Math.max(0, stat.netRxBytes - prevNet.rx) +
      Math.max(0, stat.netTxBytes - prevNet.tx);

    const energy = calculateEnergy({
      cpuPercent: stat.cpuPercent,
      numCPUs: stat.numCPUs,
      memBytes: stat.memUsageBytes,
      netBytesDelta,
      intervalSeconds: interval,
      gridIntensity,
    });

    const row = {
      service: stat.service || stat.name,
      containerId: id,
      cpuPercent: stat.cpuPercent,
      memBytes: stat.memUsageBytes,
      netRxBytes: stat.netRxBytes,
      netTxBytes: stat.netTxBytes,
      netBytesDelta,
      netKBps: netBytesDelta / 1024 / interval,
      watts: energy.watts.total,
      wattsCpu: energy.watts.cpu,
      wattsRam: energy.watts.ram,
      energyCpuKwh: energy.energy.cpu_kwh,
      energyRamKwh: energy.energy.ram_kwh,
      energyNetKwh: energy.energy.net_kwh,
      energyTotalKwh: energy.energy.total_kwh,
      gco2: energy.gco2,
      gridIntensity,
    };

    results.push(row);
    aggregateGco2 += energy.gco2;
    aggregateWatts += energy.watts.total;
    aggregateMemBytes += stat.memUsageBytes;
    aggregateCpuPercent += stat.cpuPercent;
    aggregateNetDelta += netBytesDelta;
  }

  results.push({
    service: '_AGGREGATE',
    containerId: '_AGGREGATE',
    cpuPercent: aggregateCpuPercent,
    memBytes: aggregateMemBytes,
    netRxBytes: 0,
    netTxBytes: 0,
    netBytesDelta: aggregateNetDelta,
    netKBps: aggregateNetDelta / 1024 / interval,
    watts: aggregateWatts,
    wattsCpu: 0,
    wattsRam: 0,
    energyCpuKwh: 0,
    energyRamKwh: 0,
    energyNetKwh: 0,
    energyTotalKwh: 0,
    gco2: aggregateGco2,
    gridIntensity,
  });

  const currentNetBytes = {};
  for (const [id, stat] of statsMap) {
    currentNetBytes[id] = { rx: stat.netRxBytes, tx: stat.netTxBytes };
  }

  return { results, gridIntensity, currentNetBytes };
}

module.exports = { monitorOnce };
