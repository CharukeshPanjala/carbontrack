const express = require('express');

const app = express();
app.use(express.json());

const logs = [];
const MAX_LOGS = 10000;

app.post('/log', (req, res) => {
  const entry = {
    timestamp: new Date().toISOString(),
    ...req.body,
  };
  logs.push(entry);
  if (logs.length > MAX_LOGS) {
    logs.splice(0, logs.length - MAX_LOGS);
  }
  res.status(201).json({ received: true });
});

app.get('/logs', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 100, MAX_LOGS);
  res.json(logs.slice(-limit));
});

app.get('/stats', (req, res) => {
  const bySvc = {};
  for (const log of logs) {
    const svc = log.service || 'unknown';
    bySvc[svc] = (bySvc[svc] || 0) + 1;
  }
  res.json({ total: logs.length, byService: bySvc });
});

const PORT = 3003;
app.listen(PORT, () => console.log(`logger listening on ${PORT}`));
