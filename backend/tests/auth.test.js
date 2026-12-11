process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-secret-that-is-long-enough-for-unit-tests';

const crypto = require('node:crypto');
const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../server');
const pool = require('../config/db');

after(async () => {
  await pool.end();
});

test('health endpoint responds without a database session', async () => {
  const response = await request(app).get('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
});

test('protected session endpoint rejects requests without a cookie', async () => {
  const response = await request(app).get('/api/auth/me');
  assert.equal(response.status, 401);
});

test('dashboard overview rejects requests without a cookie', async () => {
  const response = await request(app).get('/api/dashboard/overview');
  assert.equal(response.status, 401);
});

test('employee directory rejects requests without a cookie', async () => {
  const response = await request(app).get('/api/people');
  assert.equal(response.status, 401);
});

test('social feed rejects requests without a cookie', async () => {
  const response = await request(app).get('/api/posts');
  assert.equal(response.status, 401);
});

test('all role session endpoints reject requests without a cookie', async () => {
  for (const role of ['admin', 'hr', 'employee']) {
    const response = await request(app).get(`/api/auth/${role}/session`);
    assert.equal(response.status, 401);
  }
});

test('session checks do not consume the authentication action rate limit', async () => {
  for (let attempt = 0; attempt < 55; attempt += 1) {
    const response = await request(app).get('/api/auth/me');
    assert.equal(response.status, 401);
  }
});

test('login rejects an unknown role before database access', async () => {
  const response = await request(app).post('/api/auth/login').send({
    email: 'person@company.local', password: 'a-long-password-value', role: 'owner',
  });
  assert.equal(response.status, 400);
  assert.match(response.body.message, /account type/i);
});

test('login rejects malformed email with a validation message', async () => {
  const response = await request(app).post('/api/auth/login').send({
    email: 'not-an-email', password: 'a-long-password-value', role: 'employee',
  });
  assert.equal(response.status, 400);
  assert.match(response.body.message, /valid work email/i);
});

test('registration rejects weak passwords before database access', async () => {
  const response = await request(app).post('/api/auth/register').send({
    fullName: 'Test Person', employeeId: 'EMP-T1', email: 'test@company.local', password: 'weak-password',
  });
  assert.equal(response.status, 400);
  assert.match(response.body.message, /12 characters|uppercase/i);
});

const integrationAccounts = [
  ['admin', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'],
  ['hr', 'HR_EMAIL', 'HR_PASSWORD'],
  ['employee', 'EMPLOYEE_EMAIL', 'EMPLOYEE_PASSWORD'],
];
const canRunRoleIntegration = process.env.AUTH_INTEGRATION === 'true'
  && integrationAccounts.every(([, emailKey, passwordKey]) => process.env[emailKey] && process.env[passwordKey]);

const requestDeadline = 10_000;

test('registration stores a bcrypt hash and requires approval before login', {
  skip: !canRunRoleIntegration,
  timeout: 30_000,
}, async () => {
  const suffix = crypto.randomBytes(12).toString('hex');
  const email = `auth-audit-${suffix}@example.test`;
  const employeeId = `AUTH-${suffix}`;
  const password = `Aa1${crypto.randomBytes(18).toString('base64url')}`;
  const registration = { fullName: 'Authentication Audit', employeeId, email, password, role: 'admin' };

  try {
    const created = await request(app).post('/api/auth/register').send(registration)
      .timeout({ deadline: requestDeadline });
    assert.equal(created.status, 201);

    const [users] = await pool.execute(
      `SELECT u.password_hash, u.status, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.email = ? LIMIT 1`,
      [email],
    );
    assert.equal(users.length, 1);
    assert.equal(users[0].role, 'employee');
    assert.equal(users[0].status, 'pending');
    assert.match(users[0].password_hash, /^\$2[aby]\$12\$/);
    assert.equal(await bcrypt.compare(password, users[0].password_hash), true);

    const login = await request(app).post('/api/auth/login').send({ email, password, role: 'employee' })
      .timeout({ deadline: requestDeadline });
    assert.equal(login.status, 403);
    assert.match(login.body.message, /awaiting administrator approval/i);
  } finally {
    await pool.execute('DELETE FROM users WHERE email = ?', [email]);
  }
});

test('seeded admin, HR, and employee accounts receive their matching roles', {
  skip: !canRunRoleIntegration,
  timeout: 120_000,
}, async (t) => {
  for (const [role, emailKey, passwordKey] of integrationAccounts) {
    await t.test(`${role} login, session, authorization, and logout`, {
      timeout: 35_000,
    }, async () => {
      const email = process.env[emailKey];
      const password = process.env[passwordKey];
      const [accounts] = await pool.execute(
        `SELECT u.id, u.password_hash
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.email = ? AND r.name = ? AND u.status = 'active' LIMIT 1`,
        [email, role],
      );
      assert.equal(accounts.length, 1, `${role} demo account must exist and be active`);
      assert.match(accounts[0].password_hash, /^\$2[aby]\$12\$/);
      assert.equal(await bcrypt.compare(password, accounts[0].password_hash), true);

      const wrongPassword = await request(app).post('/api/auth/login').send({
        email, password: 'Definitely-not-the-configured-password1A', role,
      }).timeout({ deadline: requestDeadline });
      assert.equal(wrongPassword.status, 401);
      assert.match(wrongPassword.body.message, /email or password is incorrect/i);

      for (const [otherRole] of integrationAccounts.filter(([candidate]) => candidate !== role)) {
        const wrongRole = await request(app).post('/api/auth/login').send({
          email, password, role: otherRole,
        }).timeout({ deadline: requestDeadline });
        assert.equal(wrongRole.status, 401);
      }

      const agent = request.agent(app);
      const login = await agent.post('/api/auth/login').send({
        email, password, role,
      }).timeout({ deadline: requestDeadline });
      assert.equal(login.status, 200, `${role} login failed`);
      assert.equal(login.body.user.role, role);
      const cookie = login.headers['set-cookie']?.find((value) => value.startsWith('intrasocial_session='));
      assert.ok(cookie, 'login should issue a session cookie');
      assert.match(cookie, /;\s*httponly/i);
      assert.match(cookie, /;\s*samesite=lax/i);
      const token = cookie.match(/^intrasocial_session=([^;]+)/)?.[1];
      assert.ok(token, 'session cookie should contain a JWT');
      const payload = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET);
      assert.equal(payload.sub, String(accounts[0].id));

      const session = await agent.get('/api/auth/me').timeout({ deadline: requestDeadline });
      assert.equal(session.status, 200);
      assert.equal(session.body.user.role, role);
      const directory = await agent.get('/api/people').timeout({ deadline: requestDeadline });
      assert.equal(directory.status, 200);
      assert.ok(Array.isArray(directory.body.people));
      const pendingResponse = await agent.get('/api/people/pending').timeout({ deadline: requestDeadline });
      assert.equal(pendingResponse.status, role === 'admin' ? 200 : 403);
      const dashboard = await agent.get('/api/dashboard/overview').timeout({ deadline: requestDeadline });
      assert.equal(dashboard.status, 200);
      assert.equal(dashboard.body.overview.role, role);
      assert.ok(dashboard.body.overview.profile);
      assert.ok(Object.keys(dashboard.body.overview.stats).length > 0);
      const scopedSession = await agent.get(`/api/auth/${role}/session`).timeout({ deadline: requestDeadline });
      assert.equal(scopedSession.status, 200);
      assert.equal(scopedSession.body.user.role, role);
      for (const [otherRole] of integrationAccounts.filter(([candidate]) => candidate !== role)) {
        const forbidden = await agent.get(`/api/auth/${otherRole}/session`).timeout({ deadline: requestDeadline });
        assert.equal(forbidden.status, 403);
      }
      const logout = await agent.post('/api/auth/logout').timeout({ deadline: requestDeadline });
      assert.equal(logout.status, 200);
      const afterLogout = await agent.get('/api/auth/me').timeout({ deadline: requestDeadline });
      assert.equal(afterLogout.status, 401);
    });
  }
});

test('only Admin can approve a pending public employee registration', {
  skip: !canRunRoleIntegration,
  timeout: 60_000,
}, async () => {
  const suffix = crypto.randomBytes(12).toString('hex');
  const email = `approval-audit-${suffix}@example.test`;
  const employeeId = `APPROVAL-${suffix}`;
  const password = `Aa1${crypto.randomBytes(18).toString('base64url')}`;
  let userId;

  try {
    const registration = await request(app).post('/api/auth/register').send({
      fullName: 'Approval Audit', employeeId, email, password,
    }).timeout({ deadline: requestDeadline });
    assert.equal(registration.status, 201);

    const [rows] = await pool.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    assert.equal(rows.length, 1);
    userId = rows[0].id;

    const hrAgent = request.agent(app);
    const hrLogin = await hrAgent.post('/api/auth/login').send({
      email: process.env.HR_EMAIL, password: process.env.HR_PASSWORD, role: 'hr',
    }).timeout({ deadline: requestDeadline });
    assert.equal(hrLogin.status, 200);
    const forbidden = await hrAgent.patch(`/api/people/${userId}/approve`).timeout({ deadline: requestDeadline });
    assert.equal(forbidden.status, 403);

    const adminAgent = request.agent(app);
    const adminLogin = await adminAgent.post('/api/auth/login').send({
      email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, role: 'admin',
    }).timeout({ deadline: requestDeadline });
    assert.equal(adminLogin.status, 200);
    const approved = await adminAgent.patch(`/api/people/${userId}/approve`).timeout({ deadline: requestDeadline });
    assert.equal(approved.status, 200);

    const employeeLogin = await request(app).post('/api/auth/login').send({
      email, password, role: 'employee',
    }).timeout({ deadline: requestDeadline });
    assert.equal(employeeLogin.status, 200);
    assert.equal(employeeLogin.body.user.role, 'employee');
  } finally {
    if (userId) await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
  }
});