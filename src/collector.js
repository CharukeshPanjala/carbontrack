'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

function getSocketPath() {
  if (process.env.DOCKER_HOST) {
    return process.env.DOCKER_HOST.replace(/^unix:\/\//, '');
  }
  const candidates = [
    '/var/run/docker.sock',
    path.join(os.homedir(), '.docker/run/docker.sock'),
  ];
  for (const p of candidates) {
    try {
      fs.accessSync(p, fs.constants.R_OK);
      return p;
    } catch (_) {}
  }
  throw new Error(
    'Docker socket not found. Is Docker Desktop running?\n' +
    'Checked: ' + candidates.join(', ')
  );
}

function dockerRequest(reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { socketPath: getSocketPath(), path: reqPath, method: 'GET' },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          if (res.statusCode >= 400) {
            reject(new Error(`Docker API ${reqPath}: ${res.statusCode} ${data.slice(0, 200)}`));
            return;
          }
          try { resolve(JSON.parse(data)); }
          catch (e) { reject(new Error(`Docker API ${reqPath}: invalid JSON`)); }
        });
      }
    );
    req.on('error', (err) => {
      if (err.code === 'ENOENT' || err.code === 'EACCES') {
        reject(new Error('Docker socket not accessible. Is Docker Desktop running?'));
      } else {
        reject(err);
      }
    });
    req.end();
  });
}

async function listContainers(options = {}) {
  const filters = { status: ['running'] };
  if (options.project) {
    filters.label = [`com.docker.compose.project=${options.project}`];
  }
  const qs = encodeURIComponent(JSON.stringify(filters));
  const containers = await dockerRequest(`/containers/json?filters=${qs}`);

  let result = containers.map((c) => ({
    id: c.Id,
    name: (c.Names[0] || '').replace(/^\//, ''),
    service: (c.Labels || {})['com.docker.compose.service'] || '',
    labels: c.Labels || {},
  }));

  if (options.exclude && options.exclude.length) {
    const excl = new Set(options.exclude);
    result = result.filter((c) => !excl.has(c.service) && !excl.has(c.name));
  }

  return result;
}

function parseStats(raw) {
  const cpu = raw.cpu_stats || {};
  const preCpu = raw.precpu_stats || {};
  const mem = raw.memory_stats || {};

  const cpuDelta =
    (cpu.cpu_usage?.total_usage || 0) - (preCpu.cpu_usage?.total_usage || 0);
  const systemDelta =
    (cpu.system_cpu_usage || 0) - (preCpu.system_cpu_usage || 0);
  const numCPUs = cpu.online_cpus || 1;

  let cpuPercent = 0;
  if (systemDelta > 0 && cpuDelta >= 0) {
    cpuPercent = (cpuDelta / systemDelta) * numCPUs * 100;
  }

  const nets = raw.networks || {};
  let netRxBytes = 0;
  let netTxBytes = 0;
  for (const iface of Object.values(nets)) {
    netRxBytes += iface.rx_bytes || 0;
    netTxBytes += iface.tx_bytes || 0;
  }

  return {
    cpuPercent,
    numCPUs,
    memUsageBytes: mem.usage || 0,
    memLimitBytes: mem.limit || 0,
    netRxBytes,
    netTxBytes,
  };
}

async function getStatsSnapshot(containerId) {
  const raw = await dockerRequest(
    `/containers/${containerId}/stats?stream=false`
  );
  return parseStats(raw);
}

async function getAllStats(containers) {
  const results = new Map();
  const snapshots = await Promise.all(
    containers.map(async (c) => {
      try {
        const stats = await getStatsSnapshot(c.id);
        return { container: c, stats };
      } catch (_) {
        return { container: c, stats: null };
      }
    })
  );
  for (const { container, stats } of snapshots) {
    if (stats) {
      results.set(container.id, {
        ...stats,
        name: container.name,
        service: container.service,
      });
    }
  }
  return results;
}

module.exports = {
  getSocketPath,
  listContainers,
  getStatsSnapshot,
  getAllStats,
  parseStats,
  dockerRequest,
};
