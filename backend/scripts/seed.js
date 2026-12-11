require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') });

const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const required = ['ADMIN_EMAIL', 'ADMIN_PASSWORD', 'HR_EMAIL', 'HR_PASSWORD', 'EMPLOYEE_EMAIL', 'EMPLOYEE_PASSWORD', 'EMPLOYEE_ID'];

async function main() {
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Set these credentials in .env before seeding: ${missing.join(', ')}`);
  for (const key of ['ADMIN_PASSWORD', 'HR_PASSWORD', 'EMPLOYEE_PASSWORD']) {
    const password = process.env[key];
    if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
      throw new Error(`${key} must be 12-72 UTF-8 bytes and include uppercase, lowercase, and a number.`);
    }
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const role of ['admin', 'hr', 'employee']) {
      await connection.execute('INSERT IGNORE INTO roles (name) VALUES (?)', [role]);
    }
    for (const department of ['Operations', 'People and Culture', 'Engineering']) {
      await connection.execute('INSERT IGNORE INTO departments (name) VALUES (?)', [department]);
    }
    const [departments] = await connection.execute("SELECT id FROM departments WHERE name = 'Operations' LIMIT 1");
    const accounts = [
      { role: 'admin', email: process.env.ADMIN_EMAIL.trim().toLowerCase(), password: process.env.ADMIN_PASSWORD, name: 'IntraSocial Administrator' },
      { role: 'hr', email: process.env.HR_EMAIL.trim().toLowerCase(), password: process.env.HR_PASSWORD, name: 'People Team' },
      { role: 'employee', email: process.env.EMPLOYEE_EMAIL.trim().toLowerCase(), password: process.env.EMPLOYEE_PASSWORD, name: 'Demo Employee', employeeId: process.env.EMPLOYEE_ID },
    ];

    for (const account of accounts) {
      const [existing] = await connection.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [account.email]);
      if (existing.length) continue;
      const [roleRows] = await connection.execute('SELECT id FROM roles WHERE name = ? LIMIT 1', [account.role]);
      const passwordHash = await bcrypt.hash(account.password, 12);
      const [result] = await connection.execute(
        "INSERT INTO users (email, password_hash, role_id, status) VALUES (?, ?, ?, 'active')",
        [account.email, passwordHash, roleRows[0].id],
      );
      await connection.execute(
        'INSERT INTO employee_profiles (user_id, employee_id, full_name, department_id, designation) VALUES (?, ?, ?, ?, ?)',
        [result.insertId, account.employeeId || null, account.name, departments[0].id, account.role === 'employee' ? 'Team Member' : account.role.toUpperCase()],
      );
    }
    await connection.commit();
    console.log('Roles, departments, and environment-configured accounts are ready. Existing accounts were left unchanged.');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});