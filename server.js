import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDatabasePool, isDatabaseConfigured } from './db.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, 'dist');
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', async (_req, res) => {
  const base = {
    application: 'ChaksBook',
    timestamp: new Date().toISOString()
  };

  if (!isDatabaseConfigured()) {
    return res.status(503).json({
      ...base,
      status: 'not_ready',
      database: 'not_configured'
    });
  }

  try {
    await getDatabasePool().query('SELECT 1');
    return res.status(200).json({
      ...base,
      status: 'ok',
      database: 'connected'
    });
  } catch (error) {
    console.error('Database health check failed:', error.message);
    return res.status(503).json({
      ...base,
      status: 'not_ready',
      database: 'connection_failed'
    });
  }
});

app.use(express.static(distPath));

app.get('*', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(port, '0.0.0.0', () => {
  console.log(`ChaksBook server listening on port ${port}`);
});
