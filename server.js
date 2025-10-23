const express = require('express');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || '';
const QUEUE_SECRET = process.env.QUEUE_SECRET || '';

// Parse JSON bodies
app.use(express.json({ limit: '1mb' }));

// In-memory FIFO queue
const queue = [];

function isAuthorized(req, expectedSecret, mode) {
  // Headers: x-secret for /tv, x-queue-secret for /pull
  const headerKey = mode === 'tv' ? 'x-secret' : 'x-queue-secret';
  const headerToken = req.get(headerKey);
  // Fallback query params: ?secret=... for /tv, ?queue_secret=... for /pull
  const queryToken = mode === 'tv' ? req.query.secret : req.query.queue_secret;
  const token = headerToken || queryToken;
  return Boolean(expectedSecret) && Boolean(token) && token === expectedSecret;
}

// Health check
app.get('/health', (req, res) => {
  res.json({ ok: true });
});

// TradingView webhook endpoint - enqueue alerts
app.post('/tv', (req, res) => {
  if (!isAuthorized(req, SECRET, 'tv')) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const payload = req.body; // Expect JSON
  const item = {
    id: Date.now(),
    receivedAt: new Date().toISOString(),
    payload,
  };
  queue.push(item);
  return res.json({ ok: true, enqueued: true, size: queue.length });
});

// MT5 pulling endpoint - returns next signal and removes it from the queue
app.get('/pull', (req, res) => {
  if (!isAuthorized(req, QUEUE_SECRET, 'mt5')) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const next = queue.length ? queue.shift() : null;
  return res.json({ ok: true, signal: next });
});

// JSON 404 for unknown routes
app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'not_found' });
});

// JSON 500 handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ ok: false, error: 'server_error' });
});

app.listen(PORT, () => {
  console.log(`Trading bridge bot listening on http://localhost:${PORT}`);
});