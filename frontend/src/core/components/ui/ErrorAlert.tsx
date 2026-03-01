import React from 'react';
import { Alert, AlertTitle, Box } from '@mui/material';
import { useAppDispatch } from '@core/hooks/redux';
import { clearError } from '@core/store/slices/appSlice';
interface ErrorAlertProps {
  message: string;
}
const ErrorAlert: React.FC<ErrorAlertProps> = ({
  message
}) => {
  const dispatch = useAppDispatch();
  const handleClose = () => {
    dispatch(clearError());
  };
  return <Box sx={{
    mb: 2
  }}>
      <Alert severity="error" onClose={handleClose}>
        <AlertTitle>Error</AlertTitle>
        {message}
      </Alert>
    </Box>;
};
export default ErrorAlert;