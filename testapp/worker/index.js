const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');
const http = require('http');

const app = express();
app.use(express.json());

const pool = new Pool({
  host: 'postgres',
  port: 5432,
  database: 'carbontrack',
  user: 'app',
  password: 'devonly',
});

const LOGGER_URL = 'http://logger:3003';
let activeJobs = 0;

function logToLogger(entry) {
  const data = JSON.stringify(entry);
  const req = http.request(`${LOGGER_URL}/log`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
  });
  req.on('error', () => {});
  req.end(data);
}

function sustainedCompute(durationSeconds) {
  const deadline = Date.now() + durationSeconds * 1000;
  let iterations = 0;
  while (Date.now() < deadline) {
    crypto.pbkdf2Sync('workload', 'salt', 1000, 64, 'sha512');
    iterations++;
  }
  return iterations;
}

app.post('/compute', async (req, res) => {
  const duration = Math.min(Math.max(parseFloat(req.body.duration) || 2, 0.1), 30);
  const start = Date.now();
  activeJobs++;

  const iterations = sustainedCompute(duration);
  const ms = Date.now() - start;
  activeJobs--;

  try {
    await pool.query(
      'INSERT INTO compute_results (duration_requested, actual_ms, iterations) VALUES ($1, $2, $3)',
      [duration, ms, iterations]
    );
  } catch (err) {
    logToLogger({ service: 'worker', event: 'db_error', error: err.message });
  }

  logToLogger({ service: 'worker', event: 'compute', duration, iterations, ms });
  res.json({ duration, iterations, ms });
});

app.get('/status', (req, res) => {
  res.json({
    service: 'worker',
    activeJobs,
    uptime: process.uptime(),
    memoryUsage: process.memoryUsage(),
  });
});

const PORT = 3002;
app.listen(PORT, () => console.log(`worker listening on ${PORT}`));
