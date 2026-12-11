const pool = require('../config/db');

const knownRoles = new Set(['admin', 'hr', 'employee']);

function countForRole(rows, role, field) {
  const row = rows.find((item) => item.role === role);
  return Number(row?.[field] || 0);
}

async function overview(req, res, next) {
  try {
    if (!knownRoles.has(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to access this resource.' });
    }

    const [[profile]] = await pool.execute(
      `SELECT p.full_name, p.designation, p.department_id, d.name AS department
       FROM employee_profiles p
       LEFT JOIN departments d ON d.id = p.department_id
       WHERE p.user_id = ? LIMIT 1`,
      [req.user.id],
    );
    const [roleRows] = await pool.execute(
      `SELECT r.name AS role, COUNT(u.id) AS total,
              SUM(u.status = 'active') AS active,
              SUM(u.status = 'pending') AS pending
       FROM roles r
       LEFT JOIN users u ON u.role_id = r.id
       GROUP BY r.name`,
    );
    const [[departmentRow]] = await pool.execute(
      'SELECT COUNT(*) AS total FROM departments WHERE is_active = TRUE',
    );
    const activeDepartments = Number(departmentRow.total);
    let stats;

    if (req.user.role === 'admin') {
      stats = {
        totalAccounts: roleRows.reduce((total, row) => total + Number(row.total || 0), 0),
        activeAccounts: roleRows.reduce((total, row) => total + Number(row.active || 0), 0),
        activeEmployees: countForRole(roleRows, 'employee', 'active'),
        pendingEmployeeApprovals: countForRole(roleRows, 'employee', 'pending'),
        activeDepartments,
      };
    } else if (req.user.role === 'hr') {
      stats = {
        activeEmployees: countForRole(roleRows, 'employee', 'active'),
        pendingEmployeeApprovals: countForRole(roleRows, 'employee', 'pending'),
        activeDepartments,
      };
    } else {
      let departmentEmployeeCount = null;
      if (profile?.department_id) {
        const [[employeeCount]] = await pool.execute(
          `SELECT COUNT(*) AS total
           FROM employee_profiles p
           JOIN users u ON u.id = p.user_id
           JOIN roles r ON r.id = u.role_id
           WHERE p.department_id = ? AND r.name = 'employee' AND u.status = 'active'`,
          [profile.department_id],
        );
        departmentEmployeeCount = Number(employeeCount.total);
      }
      stats = { departmentEmployeeCount };
    }

    return res.json({
      overview: {
        role: req.user.role,
        profile: {
          fullName: profile?.full_name || null,
          designation: profile?.designation || null,
          department: profile?.department || null,
        },
        stats,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { overview };
