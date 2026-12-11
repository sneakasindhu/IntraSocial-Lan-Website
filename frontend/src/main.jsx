import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import AuthPage from './pages/AuthPage';
import './styles/index.css';

const FeedPage = lazy(() => import('./pages/FeedPage'));
const PeoplePage = lazy(() => import('./pages/PeoplePage'));
const SessionPage = lazy(() => import('./pages/SessionPage'));

const loginPages = [
  { role: 'Admin', path: '/admin/login' },
  { role: 'HR', path: '/hr/login' },
  { role: 'Employee', path: '/employee/login' },
];

function LoginChooser() {
  return (
    <main className="login-chooser">
      <section className="auth-card">
        <div className="form-heading">
          <h1>Sign in to IntraSocial</h1>
          <p>Choose your account type to continue.</p>
        </div>
        <nav className="role-switch" aria-label="Choose account type">
          {loginPages.map(({ role, path }) => <Link key={role} to={path}>{role}</Link>)}
        </nav>
      </section>
    </main>
  );
}

function RoleHomeRedirect() {
  const { user } = useAuth();
  const role = ['admin', 'hr', 'employee'].includes(user?.role) ? user.role : null;
  return <Navigate to={role ? `/app/${role}` : '/login'} replace />;
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="screen-loader" role="status">Loading workspace...</div>}>
          <Routes>
            <Route path="/" element={<LoginChooser />} />
            <Route path="/login" element={<LoginChooser />} />
            <Route path="/admin/login" element={<AuthPage mode="login" loginRole="admin" />} />
            <Route path="/hr/login" element={<AuthPage mode="login" loginRole="hr" />} />
            <Route path="/employee/login" element={<AuthPage mode="login" loginRole="employee" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
            <Route path="/reset-password" element={<AuthPage mode="reset" />} />
            <Route path="/app" element={<ProtectedRoute />}>
              <Route index element={<RoleHomeRedirect />} />
              <Route path="admin" element={<ProtectedRoute allowedRoles={['admin']} />}>
                <Route index element={<SessionPage />} />
                <Route path="people" element={<PeoplePage />} />
                <Route path="feed" element={<FeedPage />} />
              </Route>
              <Route path="hr" element={<ProtectedRoute allowedRoles={['hr']} />}>
                <Route index element={<SessionPage />} />
                <Route path="people" element={<PeoplePage />} />
                <Route path="feed" element={<FeedPage />} />
              </Route>
              <Route path="employee" element={<ProtectedRoute allowedRoles={['employee']} />}>
                <Route index element={<SessionPage />} />
                <Route path="people" element={<PeoplePage />} />
                <Route path="feed" element={<FeedPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);