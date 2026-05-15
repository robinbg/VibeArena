import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useMock } from '../contexts/MockContext';

interface MockProtectedRouteProps {
  requireAdmin?: boolean;
}

export default function MockProtectedRoute({ requireAdmin = false }: MockProtectedRouteProps) {
  const { isMockMode, mockRole } = useMock();
  const location = useLocation();

  // In mock mode, check if we have the right role
  if (!isMockMode) {
    return <Navigate to="/mock" state={{ from: location }} replace />;
  }

  // If admin is required, check mock role
  if (requireAdmin && mockRole !== 'admin') {
    // Redirect to mock landing with a message
    return <Navigate to="/mock" state={{ from: location, needAdmin: true }} replace />;
  }

  return <Outlet />;
}
