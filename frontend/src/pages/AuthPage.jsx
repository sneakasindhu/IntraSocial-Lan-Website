import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck, UsersRound } from 'lucide-react';
import { api, getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';

const loginPages = [
  { id: 'employee', label: 'Employee', path: '/employee/login' },
  { id: 'hr', label: 'HR', path: '/hr/login' },
  { id: 'admin', label: 'Admin', path: '/admin/login' },
];

function PasswordField({ label = 'Password', value, onChange, autoComplete = 'current-password', required = true }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="field-label">
      <span>{label}</span>
      <span className="input-wrap">
        <LockKeyhole size={17} aria-hidden="true" />
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          minLength={required ? 12 : 1}
          maxLength={128}
          required={required}
          placeholder={label === 'Password' ? 'Enter your password' : 'At least 12 characters'}
        />
        <button className="visibility-button" type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
    </label>
  );
}

export default function AuthPage({ mode, loginRole = 'employee' }) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const [values, setValues] = useState({ fullName: '', employeeId: '', email: '', password: '', departmentId: '', designation: '', token: searchParams.get('token') || '' });
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const role = loginRole;
  const loginPath = loginPages.find((item) => item.id === role)?.path || '/employee/login';
  const requestedLoginPath = searchParams.get('returnTo');
  const returnLoginPath = [location.state?.loginPath, requestedLoginPath]
    .find((path) => loginPages.some((item) => item.path === path)) || loginPath;
  const brandLoginPath = mode === 'login' ? loginPath : returnLoginPath;

  useEffect(() => {
    if (mode === 'register') api.get('/auth/departments').then(({ data }) => setDepartments(data.departments)).catch(() => {});
  }, [mode]);

  function update(field) {
    return (event) => setValues((current) => ({ ...current, [field]: event.target.value }));
  }

  function validatePassword(password) {
    if (password.length < 12 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
      return 'Use 12 or more characters with uppercase, lowercase, and a number.';
    }
    if (new TextEncoder().encode(password).length > 72) return 'Password must be no more than 72 UTF-8 bytes.';
    return '';
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setResetUrl('');
    if (mode === 'register' || mode === 'reset') {
      const passwordError = validatePassword(values.password);
      if (passwordError) { setError(passwordError); return; }
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        const user = await signIn({ email: values.email, password: values.password, role });
        navigate(`/app/${user.role}`, { replace: true });
      } else if (mode === 'register') {
        const { data } = await api.post('/auth/register', {
          fullName: values.fullName.trim(), employeeId: values.employeeId.trim(), email: values.email,
          password: values.password, departmentId: values.departmentId || undefined,
          designation: values.designation.trim() || undefined,
        });
        setNotice(data.message);
      } else if (mode === 'forgot') {
        const { data } = await api.post('/auth/forgot-password', { email: values.email });
        setNotice(data.message);
        if (data.developmentResetUrl) setResetUrl(data.developmentResetUrl);
      } else {
        const { data } = await api.post('/auth/reset-password', { token: values.token, password: values.password });
        setNotice(data.message);
        setValues((current) => ({ ...current, password: '' }));
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  const headings = {
    login: {
      admin: ['Admin Login', 'Sign in to the IntraSocial admin workspace.'],
      hr: ['HR Login', 'Sign in to the IntraSocial HR workspace.'],
      employee: ['Employee Login', 'Sign in to your private company network.'],
    }[role],
    register: ['Join your team', 'Create an employee account for your organization.'],
    forgot: ['Reset your password', 'We will help you get back into your account.'],
    reset: ['Choose a new password', 'Your new password will secure future sign-ins.'],
  };
  const [heading, subheading] = headings[mode];

  return (
    <main className="auth-shell">
      <section className="brand-panel" aria-label="IntraSocial">
        <Link className="brand-lockup" to={brandLoginPath}><span className="brand-mark"><UsersRound size={21} /></span><span>intra<span>social</span></span></Link>
        <div className="brand-copy">
          <div className="eyebrow"><span className="live-dot" /> YOUR WORKPLACE, IN SYNC</div>
          <h1>Good work<br />happens <em>together.</em></h1>
          <p>A private space for your people, ideas, and everyday momentum.</p>
        </div>
        <div className="workspace-art" aria-hidden="true">
          <div className="art-top"><span className="art-dot" /><span className="art-dot" /><span className="art-dot" /><div /></div>
          <div className="art-content">
            <div className="art-rail"><i /><i /><i /><i /></div>
            <div className="art-feed"><div className="art-welcome"><span>MONDAY, 9:41 AM</span><strong>Good morning, team</strong><small>There is a lot happening today.</small></div><div className="art-post"><b className="art-avatar">A</b><div><i /><i /><i /></div><span className="art-reaction">♥ &nbsp; 24</span></div><div className="art-note"><b>●</b><span>Three updates in your network today</span></div></div>
          </div>
        </div>
        <div className="brand-foot"><ShieldCheck size={16} /> Private by design <span>·</span> Built for your organization</div>
      </section>

      <section className="form-panel">
        <div className="mobile-brand"><Link className="brand-lockup" to={brandLoginPath}><span className="brand-mark"><UsersRound size={19} /></span><span>intra<span>social</span></span></Link></div>
        <div className={`auth-card mode-${mode}`}>
          {mode !== 'login' && <Link className="back-link" to={mode === 'reset' ? '/forgot-password' : returnLoginPath} state={mode === 'reset' ? { loginPath: returnLoginPath } : undefined}><ArrowLeft size={16} /> Back</Link>}
          <div className="form-heading"><span className="form-icon">{mode === 'reset' || mode === 'forgot' ? <KeyRound size={19} /> : <UsersRound size={19} />}</span><h2>{heading}</h2><p>{subheading}</p></div>

          {mode === 'login' && <nav className="role-switch" aria-label="Choose account type">
            {loginPages.map((item) => <Link
              key={item.id}
              to={item.path}
              className={role === item.id ? 'selected' : ''}
              aria-current={role === item.id ? 'page' : undefined}
            >{item.label}</Link>)}
          </nav>}

          <form onSubmit={submit} noValidate>
            {mode === 'register' && <>
              <label className="field-label"><span>Full name</span><span className="input-wrap"><input value={values.fullName} onChange={update('fullName')} autoComplete="name" minLength={2} maxLength={100} required placeholder="Your name" /></span></label>
              <label className="field-label"><span>Employee ID</span><span className="input-wrap"><input value={values.employeeId} onChange={update('employeeId')} maxLength={40} required placeholder="e.g. EMP-1042" /></span></label>
            </>}
            {(mode === 'login' || mode === 'register' || mode === 'forgot') && <label className="field-label"><span>Work email</span><span className="input-wrap"><Mail size={17} aria-hidden="true" /><input type="email" value={values.email} onChange={update('email')} autoComplete="email" maxLength={254} required placeholder="you@company.com" /></span></label>}
            {mode === 'register' && <>
              <label className="field-label"><span>Department <small>Optional</small></span><span className="input-wrap"><select value={values.departmentId} onChange={update('departmentId')}><option value="">Choose a department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></span></label>
              <label className="field-label"><span>Job title <small>Optional</small></span><span className="input-wrap"><input value={values.designation} onChange={update('designation')} maxLength={100} placeholder="e.g. Product Designer" /></span></label>
            </>}
            {(mode === 'login' || mode === 'register' || mode === 'reset') && <PasswordField label={mode === 'reset' ? 'New password' : 'Password'} value={values.password} onChange={update('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
            {mode === 'reset' && <label className="field-label"><span>Reset token</span><span className="input-wrap"><input value={values.token} onChange={update('token')} minLength={32} maxLength={128} required placeholder="Paste the token from your reset link" /></span></label>}

            {mode === 'login' && <div className="form-options"><Link to={`/forgot-password?returnTo=${encodeURIComponent(loginPath)}`}>Forgot password?</Link></div>}
            {error && <div className="message message-error" role="alert">{error}</div>}
            {notice && <div className="message message-success" role="status">{notice}{resetUrl && <a className="dev-reset-link" href={resetUrl}>Open development reset link <ArrowRight size={14} /></a>}</div>}
            <button className="submit-button" type="submit" disabled={busy}>
              {busy ? <><span className="spinner" /> Please wait</> : <>{mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Update password'} <ArrowRight size={17} /></>}
            </button>
          </form>

          {mode === 'login' && role === 'employee' && <p className="form-footer">New to your network? <Link to="/register">Create an employee account</Link></p>}
          {mode === 'register' && <p className="form-footer">Already registered? <Link to={loginPath}>Sign in</Link></p>}
          {(mode === 'forgot' || mode === 'reset') && <p className="form-footer">Remember your password? <Link to={returnLoginPath}>Return to sign in</Link></p>}
          <div className="security-note"><ShieldCheck size={14} /> Your organization’s private network</div>
        </div>
      </section>
    </main>
  );
}