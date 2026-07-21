'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseStats } = require('../src/collector');

const FIXTURE = {
  cpu_stats: {
    cpu_usage: { total_usage: 500000000 },
    system_cpu_usage: 10000000000,
    online_cpus: 4,
  },
  precpu_stats: {
    cpu_usage: { total_usage: 400000000 },
    system_cpu_usage: 9000000000,
  },
  memory_stats: {
    usage: 104857600,
    limit: 536870912,
  },
  networks: {
    eth0: { rx_bytes: 1048576, tx_bytes: 524288 },
    eth1: { rx_bytes: 100000, tx_bytes: 50000 },
  },
};

describe('parseStats', () => {
  it('computes cpuPercent correctly from fixture', () => {
    const result = parseStats(FIXTURE);
    // cpuDelta = 100000000, systemDelta = 1000000000
    // cpuPercent = (100000000 / 1000000000) * 4 * 100 = 40.0
    assert.strictEqual(result.cpuPercent, 40.0);
  });

  it('returns numCPUs from fixture', () => {
    const result = parseStats(FIXTURE);
    assert.strictEqual(result.numCPUs, 4);
  });

  it('returns memory usage from fixture', () => {
    const result = parseStats(FIXTURE);
    assert.strictEqual(result.memUsageBytes, 104857600);
  });

  it('sums network bytes across all interfaces', () => {
    const result = parseStats(FIXTURE);
    assert.strictEqual(result.netRxBytes, 1048576 + 100000);
    assert.strictEqual(result.netTxBytes, 524288 + 50000);
  });

  it('handles missing networks gracefully', () => {
    const noNet = { ...FIXTURE, networks: undefined };
    const result = parseStats(noNet);
    assert.strictEqual(result.netRxBytes, 0);
    assert.strictEqual(result.netTxBytes, 0);
  });

  it('handles zero system delta without NaN', () => {
    const zeroDelta = {
      ...FIXTURE,
      cpu_stats: { ...FIXTURE.cpu_stats, system_cpu_usage: FIXTURE.precpu_stats.system_cpu_usage },
    };
    const result = parseStats(zeroDelta);
    assert.strictEqual(result.cpuPercent, 0);
  });
});
