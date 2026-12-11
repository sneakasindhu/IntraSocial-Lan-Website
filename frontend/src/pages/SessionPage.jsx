import { useEffect, useState } from 'react';
import { Building2, LayoutDashboard, LogOut, ShieldCheck, UsersRound, UserRoundSearch, Newspaper } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, getErrorMessage } from '../services/api';

const workspaces = {
  admin: {
    title: 'Platform overview',
    description: 'A live view of account and department activity.',
  },
  hr: {
    title: 'People overview',
    description: 'A live view of employee and department activity.',
  },
  employee: {
    title: 'Your workspace',
    description: 'Your account and current department at a glance.',
  },
};

function metricsFor(role, stats) {
  if (role === 'admin') {
    return [
      ['Total accounts', stats.totalAccounts],
      ['Active accounts', stats.activeAccounts],
      ['Active employees', stats.activeEmployees],
      ['Pending employee approvals', stats.pendingEmployeeApprovals],
      ['Active departments', stats.activeDepartments],
    ];
  }
  if (role === 'hr') {
    return [
      ['Active employees', stats.activeEmployees],
      ['Pending employee approvals', stats.pendingEmployeeApprovals],
      ['Active departments', stats.activeDepartments],
    ];
  }
  return [['Active employees in your department', stats.departmentEmployeeCount]];
}

export default function SessionPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/dashboard/overview')
      .then(({ data }) => { if (active) setOverview(data.overview); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retryKey]);

  async function handleSignOut() {
    setError('');
    setSigningOut(true);
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSigningOut(false);
    }
  }

  const role = user?.role;
  const workspace = workspaces[role] || workspaces.employee;
  const metrics = overview ? metricsFor(role, overview.stats) : [];

  return (
    <main className="dashboard-layout">
      <aside className="dashboard-sidebar">
        <Link className="brand-lockup dashboard-brand" to={`/app/${role}`}>
          <span className="brand-mark"><UsersRound size={20} /></span>
          <span>intra<span>social</span></span>
        </Link>
        <p className="dashboard-nav-label">WORKSPACE</p>
        <nav className="dashboard-nav" aria-label="Workspace navigation">
          <Link className="dashboard-nav-link active" to={`/app/${role}`} aria-current="page">
            <LayoutDashboard size={17} /> Dashboard
          </Link>
          <Link className="dashboard-nav-link" to={`/app/${role}/people`}>
            <UserRoundSearch size={17} /> People
          </Link>
          <Link className="dashboard-nav-link" to={`/app/${role}/feed`}>
            <Newspaper size={17} /> Social feed
          </Link>
        </nav>
        <div className="dashboard-sidebar-bottom">
          <span className="dashboard-user-name">{overview?.profile.fullName || user?.email}</span>
          <span className="dashboard-user-role">{role?.toUpperCase()} ACCOUNT</span>
        </div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-label"><ShieldCheck size={16} /> Signed in securely</div>
          <button type="button" className="signout-button" onClick={handleSignOut} disabled={signingOut}>
            <LogOut size={16} /> {signingOut ? 'Signing out' : 'Sign out'}
          </button>
        </header>
        <div className="dashboard-content">
          <div className="dashboard-heading">
            <div>
              <p className="dashboard-eyebrow">{role?.toUpperCase()} WORKSPACE</p>
              <h1>{workspace.title}</h1>
              <p>{workspace.description}</p>
            </div>
            <span className="dashboard-role-badge">{role?.toUpperCase()}</span>
          </div>

          {error && <div className="message message-error dashboard-error" role="alert">
            {error}
            <button type="button" onClick={() => setRetryKey((current) => current + 1)}>Retry</button>
          </div>}

          {loading && <div className="dashboard-state" role="status">Loading live workspace data…</div>}

          {!loading && overview && <>
            <section className="dashboard-metrics" aria-label="Workspace statistics">
              {metrics.map(([label, value]) => (
                <article className="dashboard-metric" key={label}>
                  <span>{label}</span>
                  <strong>{value === null ? '—' : value}</strong>
                </article>
              ))}
            </section>
            <div className="dashboard-panels">
              <section className="dashboard-panel">
                <div className="dashboard-panel-heading">
                  <span className="dashboard-panel-icon"><Building2 size={18} /></span>
                  <div><h2>Account profile</h2><p>Information associated with your signed-in account.</p></div>
                </div>
                <dl className="dashboard-profile">
                  <div><dt>Name</dt><dd>{overview.profile.fullName || 'Not set'}</dd></div>
                  <div><dt>Work email</dt><dd>{user?.email}</dd></div>
                  <div><dt>Department</dt><dd>{overview.profile.department || 'Not assigned'}</dd></div>
                  <div><dt>Job title</dt><dd>{overview.profile.designation || 'Not set'}</dd></div>
                </dl>
              </section>
              <section className="dashboard-panel dashboard-access-panel">
                <div className="dashboard-panel-heading">
                  <span className="dashboard-panel-icon"><ShieldCheck size={18} /></span>
                  <div><h2>Access</h2><p>Permissions are verified by the server.</p></div>
                </div>
                <p className="dashboard-access-text">You are signed in with <strong>{role}</strong> access. This overview is loaded from the IntraSocial API and reflects the current MySQL records.</p>
              </section>
            </div>
          </>}

          {error && <div className="dashboard-panel dashboard-error-help">
            <h2>Workspace data unavailable</h2>
            <p>Your sign-in remains active. Retry the request or sign out; no sample statistics are displayed.</p>
          </div>}
        </div>
      </section>
    </main>
  );
}