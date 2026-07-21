const express = require('express');
const http = require('http');

const app = express();
app.use(express.json());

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

function proxy(targetUrl, req, res) {
  const start = Date.now();
  const options = {
    method: req.method,
    headers: { 'Content-Type': 'application/json' },
  };

  const proxyReq = http.request(targetUrl, options, (proxyRes) => {
    const chunks = [];
    proxyRes.on('data', (chunk) => chunks.push(chunk));
    proxyRes.on('end', () => {
      const body = Buffer.concat(chunks).toString();
      logToLogger({ service: 'gateway', target: targetUrl, status: proxyRes.statusCode, ms: Date.now() - start });
      res.status(proxyRes.statusCode).type('json').send(body);
    });
  });

  proxyReq.on('error', (err) => {
    logToLogger({ service: 'gateway', target: targetUrl, error: err.message });
    res.status(502).json({ error: 'upstream unavailable', target: targetUrl });
  });

  if (req.body && Object.keys(req.body).length > 0) {
    proxyReq.end(JSON.stringify(req.body));
  } else {
    proxyReq.end();
  }
}

app.get('/health', (req, res) => {
  logToLogger({ service: 'gateway', event: 'health_check' });
  res.json({ status: 'ok', service: 'gateway' });
});

app.post('/auth/hash', (req, res) => {
  proxy('http://auth:3001/hash', req, res);
});

app.post('/auth/verify', (req, res) => {
  proxy('http://auth:3001/verify', req, res);
});

app.post('/work/compute', (req, res) => {
  proxy('http://worker:3002/compute', req, res);
});

app.get('/work/status', (req, res) => {
  proxy('http://worker:3002/status', req, res);
});

app.get('/logs', (req, res) => {
  proxy(`${LOGGER_URL}/logs`, req, res);
});

app.get('/logs/stats', (req, res) => {
  proxy(`${LOGGER_URL}/stats`, req, res);
});

const PORT = 3000;
app.listen(PORT, () => console.log(`gateway listening on ${PORT}`));
