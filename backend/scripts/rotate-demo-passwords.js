require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') });

const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const accounts = [
  { role: 'admin', email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  { role: 'hr', email: process.env.HR_EMAIL, password: process.env.HR_PASSWORD },
  { role: 'employee', email: process.env.EMPLOYEE_EMAIL, password: process.env.EMPLOYEE_PASSWORD },
];

async function main() {
  for (const account of accounts) {
    if (!account.email || !account.password) {
      throw new Error('All three demo account emails and passwords must be configured in .env.');
    }
    if (account.password.length < 12 || Buffer.byteLength(account.password, 'utf8') > 72) {
      throw new Error('Demo passwords must be 12-72 UTF-8 bytes for bcrypt.');
    }
  }

  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;

    for (const account of accounts) {
      const email = account.email.trim().toLowerCase();
      const [rows] = await connection.execute(
        `SELECT u.id, u.status, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.email = ? LIMIT 1 FOR UPDATE`,
        [email],
      );
      if (!rows.length || rows[0].role !== account.role || rows[0].status !== 'active') {
        throw new Error(`The configured ${account.role} demo account is missing, inactive, or has the wrong role.`);
      }

      const passwordHash = await bcrypt.hash(account.password, 12);
      await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, rows[0].id]);
    }

    await connection.commit();
    transactionStarted = false;
    console.log('Bcrypt password hashes rotated for all three active demo roles. Credentials were not displayed.');
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  const code = error.code ? ` (${error.code})` : '';
  console.error(`Demo password hash rotation failed${code}; no credentials were displayed.`);
  process.exitCode = 1;
});
