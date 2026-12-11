require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') });

const fs = require('node:fs');
const path = require('node:path');
const pool = require('../config/db');

async function main() {
  const directory = path.resolve(__dirname, '../../database/migrations');
  const files = fs.readdirSync(directory).filter((file) => file.endsWith('.sql')).sort();
  const connection = await pool.getConnection();
  let applied = 0;
  try {
    await connection.execute(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name VARCHAR(255) NOT NULL PRIMARY KEY,
         applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB`,
    );
    for (const file of files) {
      const [existing] = await connection.execute(
        'SELECT name FROM schema_migrations WHERE name = ? LIMIT 1',
        [file],
      );
      if (existing.length) continue;

      const sql = fs.readFileSync(path.join(directory, file), 'utf8');
      for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
        await connection.query(statement);
      }
      await connection.execute('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      applied += 1;
    }
    console.log(`Database migrations complete. Applied ${applied} additive migration(s).`);
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  const code = error.code && /^[A-Z0-9_]+$/.test(error.code) ? ` (${error.code})` : '';
  console.error(`Database migrations failed${code}. No credentials were displayed.`);
  process.exitCode = 1;
});
