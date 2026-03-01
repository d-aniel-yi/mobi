import React from 'react';
import { useSelector } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import { selectIsAuthenticated } from '@core/store/slices/authSlice';
interface ProtectedRouteProps {
  children: React.ReactElement; // The component to render if authenticated
}
const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children
}) => {
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const location = useLocation(); // Get current location to redirect back after login

  if (!isAuthenticated) {
    // User not logged in, redirect them to the /login page
    // Pass the current location in state so we can redirect back after login
    return <Navigate to="/login" state={{
      from: location
    }} replace />;
  }

  // User is logged in, render the child component
  return children;
};
export default ProtectedRoute;