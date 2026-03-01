import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAppSelector } from '@core/hooks/redux';
import { selectIsAuthenticated, selectIsAdmin } from '@core/store/slices/authSlice';
interface AdminRouteProps {
  // Potentially add other props if needed, like redirect path
}
const AdminRoute: React.FC<AdminRouteProps> = () => {
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const isAdmin = useAppSelector(selectIsAdmin);
  if (!isAuthenticated) {
    // Redirect to login if not authenticated
    return <Navigate to="/login" replace />;
  }
  if (!isAdmin) {
    // Redirect to a different page (e.g., home or editor) if authenticated but not admin
    // You might want to show a "Forbidden" page instead
    return <Navigate to="/editor" replace />;
  }

  // Render the child route if authenticated and admin
  return <Outlet />;
};
export default AdminRoute;