const mysql = require('mysql2/promise');

const host = process.env.DB_HOST || '127.0.0.1';
const isLoopbackHost = ['127.0.0.1', '::1', 'localhost'].includes(host.toLowerCase());
const queryTimeout = 10000;

const pool = mysql.createPool({
  host,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'intrasocial',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'intrasocial',
  allowPublicKeyRetrieval: isLoopbackHost,
  connectTimeout: queryTimeout,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
});

const execute = pool.execute.bind(pool);
pool.execute = (sql, values) => execute(
  typeof sql === 'string' ? { sql, timeout: queryTimeout } : { ...sql, timeout: sql.timeout || queryTimeout },
  values,
);

module.exports = pool;