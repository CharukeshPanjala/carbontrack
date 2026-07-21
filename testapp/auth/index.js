const express = require('express');
const bcrypt = require('bcryptjs');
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

function logToLogger(entry) {
  const data = JSON.stringify(entry);
  const req = http.request(`${LOGGER_URL}/log`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
  });
  req.on('error', () => {});
  req.end(data);
}

app.post('/hash', async (req, res) => {
  const start = Date.now();
  const password = req.body.password || 'default-password';
  const hash = bcrypt.hashSync(password, 12);
  const ms = Date.now() - start;

  try {
    await pool.query(
      'INSERT INTO auth_events (operation, duration_ms) VALUES ($1, $2)',
      ['hash', ms]
    );
  } catch (err) {
    logToLogger({ service: 'auth', event: 'db_error', error: err.message });
  }

  logToLogger({ service: 'auth', event: 'hash', ms });
  res.json({ hash, ms });
});

app.post('/verify', async (req, res) => {
  const start = Date.now();
  const { password, hash } = req.body;
  if (!password || !hash) {
    return res.status(400).json({ error: 'password and hash required' });
  }
  const match = bcrypt.compareSync(password, hash);
  const ms = Date.now() - start;

  try {
    await pool.query(
      'INSERT INTO auth_events (operation, duration_ms) VALUES ($1, $2)',
      ['verify', ms]
    );
  } catch (err) {
    logToLogger({ service: 'auth', event: 'db_error', error: err.message });
  }

  logToLogger({ service: 'auth', event: 'verify', ms, match });
  res.json({ match, ms });
});

const PORT = 3001;
app.listen(PORT, () => console.log(`auth listening on ${PORT}`));
