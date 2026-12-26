import express from 'express';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/auth.js';
import setupRoutes from './routes/setup.js';
import adminRoutes from './routes/admin.js';
import feedRoutes from './routes/feed.js';
import postRoutes from './routes/posts.js';
import profileRoutes from './routes/profile.js';
import interactionRoutes from './routes/interactions.js';
import notificationRoutes from './routes/notifications.js';
import memberRoutes from './routes/members.js';
import groupRoutes from './routes/group.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDatabasePool, isDatabaseConfigured } from './db.js';
import { uploadsRoot } from './storage.js';
import { runMigrations } from './migrate.js';
import { isEmailConfigured, verifyEmailTransport } from './services/email.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, 'dist');
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api/auth', authRoutes);
app.use('/api/setup', setupRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api', interactionRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/group', groupRoutes);
app.use('/uploads', express.static(uploadsRoot, { maxAge: '7d', immutable: true }));

app.get('/api/health', async (_req, res) => {
  const base = {
    application: 'ChaksBook',
    timestamp: new Date().toISOString()
  };

  if (!isDatabaseConfigured()) {
    return res.status(503).json({ ...base, status: 'not_ready', database: 'not_configured' });
  }

  try {
    await getDatabasePool().query('SELECT 1');
    const [rows] = await getDatabasePool().execute(
      'SELECT version FROM schema_migrations ORDER BY applied_at DESC LIMIT 1'
    );
    return res.status(200).json({
      ...base,
      status: 'ok',
      database: 'connected',
      schema: rows[0]?.version ?? 'not_migrated'
    });
  } catch (error) {
    console.error('Health check failed:', error.message);
    return res.status(503).json({ ...base, status: 'not_ready', database: 'connection_failed' });
  }
});

app.use(express.static(distPath));

app.get('*', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

async function start() {
  try {
    const migration = await runMigrations();
    for (const item of migration) {
      console.log(item.applied
        ? `Database migration applied: ${item.version}`
        : `Database schema already current: ${item.version}`);
    }
    if (isEmailConfigured()) {
      try {
        await verifyEmailTransport();
        console.log('SMTP connection verified successfully.');
      } catch (emailError) {
        console.error('SMTP verification failed:', emailError.message);
      }
    } else {
      console.log('SMTP is not configured; outgoing email is disabled.');
    }
    app.listen(port, '0.0.0.0', () => {
      console.log(`ChaksBook server listening on port ${port}`);
    });
  } catch (error) {
    console.error('ChaksBook startup failed during database migration:', error);
    process.exit(1);
  }
}

start();
