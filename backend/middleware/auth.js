const jwt = require('jsonwebtoken');
const pool = require('../config/db');

async function authenticate(req, res, next) {
  const token = req.cookies?.intrasocial_session;
  if (!token) return res.status(401).json({ message: 'Please sign in to continue.' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await pool.execute(
      `SELECT u.id, u.email, u.status, r.name AS role, p.full_name
       FROM users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN employee_profiles p ON p.user_id = u.id WHERE u.id = ? LIMIT 1`,
      [payload.sub],
    );
    const user = rows[0];
    if (!user || user.status !== 'active') {
      res.clearCookie('intrasocial_session', sessionCookieOptions());
      return res.status(401).json({ message: 'Your session is no longer active. Please sign in again.' });
    }
    req.user = { id: user.id, email: user.email, role: user.role, fullName: user.full_name };
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      res.clearCookie('intrasocial_session', sessionCookieOptions());
      return res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
    }
    return next(error);
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  };
}

module.exports = { authenticate, authorize, sessionCookieOptions };