import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ allowedRoles }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-loader" role="status">Checking your session<span className="loader-dots">...</span></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const role = ['admin', 'hr', 'employee'].includes(user.role) ? user.role : null;
    return <Navigate to={role ? `/app/${role}` : '/login'} replace />;
  }
  return <Outlet />;
}