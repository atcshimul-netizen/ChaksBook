import mysql from 'mysql2/promise';

let pool;

export function isDatabaseConfigured() {
  return Boolean(
    process.env.DB_HOST &&
    process.env.DB_PORT &&
    process.env.DB_NAME &&
    process.env.DB_USER &&
    process.env.DB_PASSWORD
  );
}

export function getDatabasePool() {
  if (!isDatabaseConfigured()) {
    throw new Error('Database environment variables are not fully configured.');
  }

  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      waitForConnections: true,
      connectionLimit: 5,
      maxIdle: 5,
      idleTimeout: 60000,
      queueLimit: 0,
      enableKeepAlive: true
    });
  }

  return pool;
}
