'use strict';

const defaults = require('./config.js');

/**
 * Calculate energy consumption and carbon emissions for a single container
 * over one sampling interval.
 *
 * CPU and RAM produce instantaneous POWER (watts), converted to energy via interval.
 * Network produces ENERGY directly (kWh) — no interval scaling needed.
 * These are summed as energy (kWh) before applying grid intensity.
 *
 * CPU% follows Docker's convention: (cpu_delta / system_cpu_delta) * numCPUs * 100,
 * so it can exceed 100% on multi-core hosts (e.g., 400% = 4 cores fully used).
 * The formula normalizes by numCPUs to get the fraction of total host TDP.
 *
 * @param {Object} stats
 * @param {number} stats.cpuPercent      - Docker CPU% (can exceed 100 on multi-core)
 * @param {number} stats.numCPUs         - number of CPUs on host
 * @param {number} stats.memBytes        - memory usage in bytes
 * @param {number} stats.netBytesDelta   - network bytes transferred in this interval
 * @param {number} stats.intervalSeconds - sampling interval in seconds
 * @param {number} stats.gridIntensity   - gCO2/kWh
 * @param {Object} [config]              - override defaults from config.js
 * @returns {{
 *   watts: { cpu: number, ram: number, total: number },
 *   energy: { cpu_kwh: number, ram_kwh: number, net_kwh: number, total_kwh: number },
 *   gco2: number
 * }}
 */
function calculateEnergy(stats, config) {
  const cfg = { ...defaults, ...config };

  const {
    cpuPercent = 0,
    numCPUs = 1,
    memBytes = 0,
    netBytesDelta = 0,
    intervalSeconds = cfg.defaultIntervalSeconds,
    gridIntensity = cfg.defaultGridIntensity,
  } = stats;

  // --- Power (watts) ---
  // cpuPercent / (numCPUs * 100) gives fraction of total host compute capacity
  const cpuWatts = (cpuPercent / (numCPUs * 100)) * cfg.tdpWatts;
  const ramWatts = (memBytes / 1e9) * cfg.ramWattsPerGB;
  const totalWatts = cpuWatts + ramWatts;

  // --- Energy (kWh) ---
  // CPU and RAM: power * time
  const cpuKwh = (cpuWatts * intervalSeconds) / 3600 / 1000;
  const ramKwh = (ramWatts * intervalSeconds) / 3600 / 1000;
  // Network: already an energy quantity — bytes * kWh/byte, no interval factor
  const netKwh = netBytesDelta * cfg.networkKwhPerByte;

  const totalKwh = cpuKwh + ramKwh + netKwh;

  // --- Carbon ---
  const gco2 = totalKwh * gridIntensity;

  return {
    watts: { cpu: cpuWatts, ram: ramWatts, total: totalWatts },
    energy: { cpu_kwh: cpuKwh, ram_kwh: ramKwh, net_kwh: netKwh, total_kwh: totalKwh },
    gco2,
  };
}

module.exports = { calculateEnergy };
