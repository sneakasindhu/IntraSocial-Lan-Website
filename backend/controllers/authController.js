const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { sendPasswordReset } = require('../utils/mailer');
const { sessionCookieOptions } = require('../middleware/auth');

const BCRYPT_ROUNDS = 12;
const RESET_TTL_MINUTES = 30;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), BCRYPT_ROUNDS);

function safeUser(row) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    fullName: row.full_name,
    status: row.status,
  };
}

function issueSession(user, res) {
  const token = jwt.sign({ sub: String(user.id) }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.cookie('intrasocial_session', token, sessionCookieOptions());
}

async function register(req, res, next) {
  const { fullName, email, password, employeeId, departmentId, designation } = req.body;
  const connection = await pool.getConnection();
  try {
    const [existing] = await connection.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing.length) return res.status(409).json({ message: 'An account with this email already exists.' });
    if (departmentId) {
      const [departments] = await connection.execute('SELECT id FROM departments WHERE id = ? LIMIT 1', [departmentId]);
      if (!departments.length) return res.status(400).json({ message: 'Select a valid department.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await connection.beginTransaction();
    const [roles] = await connection.execute("SELECT id FROM roles WHERE name = 'employee' LIMIT 1");
    if (!roles.length) throw new Error('Employee role is missing. Run the database seed command.');
    const [userResult] = await connection.execute(
      "INSERT INTO users (email, password_hash, role_id, status) VALUES (?, ?, ?, 'pending')",
      [email, passwordHash, roles[0].id],
    );
    await connection.execute(
      `INSERT INTO employee_profiles (user_id, employee_id, full_name, department_id, designation)
       VALUES (?, ?, ?, ?, ?)`,
      [userResult.insertId, employeeId, fullName, departmentId || null, designation || null],
    );
    await connection.commit();
    return res.status(201).json({
      message: 'Registration received. An administrator must approve your account before you can sign in.',
    });
  } catch (error) {
    await connection.rollback().catch(() => {});
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'That email or employee ID is already registered.' });
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function login(req, res, next) {
  const { email, password, role } = req.body;
  try {
    const [rows] = await pool.execute(
      `SELECT u.id, u.email, u.password_hash, u.status, r.name AS role, p.full_name
       FROM users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN employee_profiles p ON p.user_id = u.id
       WHERE u.email = ? AND r.name = ? LIMIT 1`,
      [email, role],
    );
    const account = rows[0];
    const matches = await bcrypt.compare(password, account?.password_hash || DUMMY_PASSWORD_HASH);
    if (!account || !matches) {
      return res.status(401).json({ message: 'Email or password is incorrect for the selected account type.' });
    }
    if (account.status === 'pending') {
      return res.status(403).json({ message: 'Your registration is awaiting administrator approval.' });
    }
    if (account.status !== 'active') {
      return res.status(403).json({ message: 'This account is currently suspended. Contact your administrator.' });
    }

    issueSession(account, res);
    await pool.execute('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [account.id]);
    await pool.execute(
      'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)',
      [account.id, 'auth.login', 'user', account.id, req.ip],
    ).catch(() => {});
    return res.json({ user: safeUser(account) });
  } catch (error) {
    return next(error);
  }
}

async function me(req, res) {
  const [rows] = await pool.execute(
    `SELECT u.id, u.email, u.status, r.name AS role, p.full_name
     FROM users u JOIN roles r ON r.id = u.role_id
     LEFT JOIN employee_profiles p ON p.user_id = u.id WHERE u.id = ? LIMIT 1`,
    [req.user.id],
  );
  return res.json({ user: safeUser(rows[0]) });
}

async function departments(_req, res, next) {
  try {
    const [rows] = await pool.execute('SELECT id, name FROM departments WHERE is_active = 1 ORDER BY name');
    return res.json({ departments: rows });
  } catch (error) {
    return next(error);
  }
}

async function logout(req, res, next) {
  try {
    if (req.user) {
      await pool.execute(
        'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, 'auth.logout', 'user', req.user.id, req.ip],
      ).catch(() => {});
    }
    res.clearCookie('intrasocial_session', { ...sessionCookieOptions(), maxAge: undefined });
    return res.json({ message: 'You have been signed out.' });
  } catch (error) {
    return next(error);
  }
}

async function forgotPassword(req, res, next) {
  const genericResponse = { message: 'If an active account matches that email, password reset instructions will be sent.' };
  try {
    const [rows] = await pool.execute(
      "SELECT id, email FROM users WHERE email = ? AND status = 'active' LIMIT 1",
      [req.body.email],
    );
    const user = rows[0];
    if (!user) return res.json(genericResponse);

    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await pool.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [user.id]);
    await pool.execute(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? MINUTE))`,
      [user.id, tokenHash, RESET_TTL_MINUTES],
    );
    const requestOrigin = req.get('origin');
    const configuredOrigins = [process.env.CLIENT_ORIGIN, ...(process.env.LAN_ORIGINS || '').split(',')]
      .filter(Boolean).map((origin) => origin.trim()).filter(Boolean);
    const frontendUrl = configuredOrigins.includes(requestOrigin) ? requestOrigin : process.env.FRONTEND_URL;
    const delivery = await sendPasswordReset(user.email, token, frontendUrl);
    if (!delivery.delivered && process.env.NODE_ENV === 'production') {
      return res.status(503).json({ message: 'Password reset delivery is not configured. Contact your administrator.' });
    }
    const requesterIp = req.ip?.replace(/^::ffff:/, '');
    const isLoopback = requesterIp === '127.0.0.1' || requesterIp === '::1';
    return res.json({
      ...genericResponse,
      ...(!delivery.delivered && process.env.RESET_LINKS_IN_RESPONSE === 'true' && isLoopback
        ? { developmentResetUrl: delivery.resetUrl }
        : {}),
    });
  } catch (error) {
    return next(error);
  }
}

async function resetPassword(req, res, next) {
  const { token, password } = req.body;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [tokens] = await connection.execute(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE`,
      [tokenHash],
    );
    if (!tokens.length) {
      await connection.rollback();
      return res.status(400).json({ message: 'This reset link is invalid or has expired. Request a new one.' });
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, tokens[0].user_id]);
    await connection.execute('UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [tokens[0].id]);
    await connection.execute('DELETE FROM password_reset_tokens WHERE user_id = ? AND id <> ?', [tokens[0].user_id, tokens[0].id]);
    await connection.commit();
    res.clearCookie('intrasocial_session', { ...sessionCookieOptions(), maxAge: undefined });
    return res.json({ message: 'Your password has been updated. Sign in with your new password.' });
  } catch (error) {
    await connection.rollback().catch(() => {});
    return next(error);
  } finally {
    connection.release();
  }
}

module.exports = { register, login, me, departments, logout, forgotPassword, resetPassword };