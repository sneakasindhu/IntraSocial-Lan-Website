const pool = require('../config/db');

async function directory(req, res, next) {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const departmentId = req.query.departmentId;
  if (search.length > 100) {
    return res.status(400).json({ message: 'Search must be 100 characters or fewer.' });
  }
  if (departmentId !== undefined && !/^[1-9]\d*$/.test(String(departmentId))) {
    return res.status(400).json({ message: 'Select a valid department.' });
  }

  const conditions = ["u.status = 'active'", "r.name = 'employee'"];
  const values = [];
  if (search) {
    conditions.push('(p.full_name LIKE ? OR p.designation LIKE ? OR d.name LIKE ?)');
    const term = `%${search}%`;
    values.push(term, term, term);
  }
  if (departmentId !== undefined) {
    conditions.push('p.department_id = ?');
    values.push(departmentId);
  }

  try {
    const [people] = await pool.execute(
      `SELECT u.id, p.full_name AS fullName, p.designation, d.name AS department
       FROM users u
       JOIN roles r ON r.id = u.role_id
       JOIN employee_profiles p ON p.user_id = u.id
       LEFT JOIN departments d ON d.id = p.department_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.full_name
       LIMIT 100`,
      values,
    );
    return res.json({ people });
  } catch (error) {
    return next(error);
  }
}

async function pendingEmployees(_req, res, next) {
  try {
    const [people] = await pool.execute(
      `SELECT u.id, u.email, u.created_at AS requestedAt, p.full_name AS fullName,
              p.employee_id AS employeeId, p.designation, d.name AS department
       FROM users u
       JOIN roles r ON r.id = u.role_id
       JOIN employee_profiles p ON p.user_id = u.id
       LEFT JOIN departments d ON d.id = p.department_id
       WHERE u.status = 'pending' AND r.name = 'employee'
       ORDER BY u.created_at
       LIMIT 100`,
    );
    return res.json({ people });
  } catch (error) {
    return next(error);
  }
}

async function approveEmployee(req, res, next) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT u.status, r.name AS role
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? LIMIT 1 FOR UPDATE`,
      [req.params.userId],
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ message: 'Employee registration was not found.' });
    }
    if (rows[0].role !== 'employee' || rows[0].status !== 'pending') {
      await connection.rollback();
      return res.status(409).json({ message: 'This account is not awaiting employee approval.' });
    }

    await connection.execute("UPDATE users SET status = 'active' WHERE id = ?", [req.params.userId]);
    await connection.execute(
      'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, 'employee.approve', 'user', req.params.userId, req.ip],
    );
    await connection.commit();
    return res.json({ message: 'Employee account approved.' });
  } catch (error) {
    await connection.rollback().catch(() => {});
    return next(error);
  } finally {
    connection.release();
  }
}

module.exports = { directory, pendingEmployees, approveEmployee };
