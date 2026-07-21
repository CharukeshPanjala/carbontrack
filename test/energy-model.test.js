'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { calculateEnergy } = require('../src/energy-model.js');
const config = require('../src/config.js');

const TDP = config.tdpWatts;

describe('calculateEnergy', () => {
  // 1. Zero inputs -> zero output
  it('returns zero watts, energy, and gco2 for zero inputs', () => {
    const result = calculateEnergy({
      cpuPercent: 0,
      numCPUs: 1,
      memBytes: 0,
      netBytesDelta: 0,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    assert.equal(result.watts.cpu, 0);
    assert.equal(result.watts.ram, 0);
    assert.equal(result.watts.total, 0);
    assert.equal(result.energy.cpu_kwh, 0);
    assert.equal(result.energy.ram_kwh, 0);
    assert.equal(result.energy.net_kwh, 0);
    assert.equal(result.energy.total_kwh, 0);
    assert.equal(result.gco2, 0);
  });

  // 2. 100% CPU on single core at TDP -> watts.cpu === TDP
  it('100% CPU on 1 core equals full TDP', () => {
    const result = calculateEnergy({
      cpuPercent: 100,
      numCPUs: 1,
      memBytes: 0,
      netBytesDelta: 0,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    assert.equal(result.watts.cpu, TDP);
  });

  // 3. RAM scaling is linear (1GB -> 0.375W, 2GB -> 0.75W)
  it('RAM watts scale linearly with memory', () => {
    const oneGB = calculateEnergy({
      cpuPercent: 0,
      numCPUs: 1,
      memBytes: 1e9,
      netBytesDelta: 0,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    const twoGB = calculateEnergy({
      cpuPercent: 0,
      numCPUs: 1,
      memBytes: 2e9,
      netBytesDelta: 0,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    assert.ok(Math.abs(oneGB.watts.ram - 0.375) < 1e-9);
    assert.ok(Math.abs(twoGB.watts.ram - 0.75) < 1e-9);
    assert.ok(Math.abs(twoGB.watts.ram - 2 * oneGB.watts.ram) < 1e-9);
  });

  // 4. Network term produces non-zero energy when bytes > 0
  it('network energy is non-zero when netBytesDelta > 0', () => {
    const result = calculateEnergy({
      cpuPercent: 0,
      numCPUs: 1,
      memBytes: 0,
      netBytesDelta: 1e6,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    assert.ok(result.energy.net_kwh > 0);
    assert.ok(result.gco2 > 0);
  });

  // 5. gCO2 scales linearly with grid intensity
  it('gco2 doubles when grid intensity doubles', () => {
    const base = {
      cpuPercent: 50,
      numCPUs: 1,
      memBytes: 1e9,
      netBytesDelta: 1e6,
      intervalSeconds: 5,
    };
    const low = calculateEnergy({ ...base, gridIntensity: 200 });
    const high = calculateEnergy({ ...base, gridIntensity: 400 });
    assert.ok(Math.abs(high.gco2 - 2 * low.gco2) < 1e-12);
  });

  // 6. CPU% of 200 on 4 cores -> watts.cpu = (200/400) * TDP = 0.5 * TDP
  it('200% CPU on 4 cores uses half TDP (core-normalized)', () => {
    const result = calculateEnergy({
      cpuPercent: 200,
      numCPUs: 4,
      memBytes: 0,
      netBytesDelta: 0,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    assert.ok(Math.abs(result.watts.cpu - 0.5 * TDP) < 1e-9);
  });

  // 7. Network energy matches hand calculation: 1GB at 0.001875 kWh/GB = 0.001875 kWh
  it('1 GiB of network traffic produces 0.001875 kWh', () => {
    const oneGiB = 1024 ** 3;
    const result = calculateEnergy({
      cpuPercent: 0,
      numCPUs: 1,
      memBytes: 0,
      netBytesDelta: oneGiB,
      intervalSeconds: 5,
      gridIntensity: 400,
    });
    // networkKwhPerByte = 0.001875 / (1024^3), so oneGiB * networkKwhPerByte = 0.001875
    assert.ok(Math.abs(result.energy.net_kwh - 0.001875) < 1e-12);
  });

  // 8. Total energy = cpu_kwh + ram_kwh + net_kwh (no double-counting)
  it('total_kwh equals sum of cpu_kwh + ram_kwh + net_kwh', () => {
    const result = calculateEnergy({
      cpuPercent: 75,
      numCPUs: 2,
      memBytes: 512e6,
      netBytesDelta: 5e6,
      intervalSeconds: 10,
      gridIntensity: 350,
    });
    const sum = result.energy.cpu_kwh + result.energy.ram_kwh + result.energy.net_kwh;
    assert.ok(Math.abs(result.energy.total_kwh - sum) < 1e-15);
    assert.ok(Math.abs(result.gco2 - result.energy.total_kwh * 350) < 1e-12);
  });
});
