import React from 'react';
import { Box, Typography, Button } from '@mui/material';
import { Link } from 'react-router-dom';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
const NotFoundPage: React.FC = () => {
  return <Box sx={{
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 'calc(100vh - 200px)'
  }}>
      <ErrorOutlineIcon sx={{
      fontSize: 100,
      color: 'text.secondary',
      mb: 2
    }} />
      <Typography variant="h2" component="h1" gutterBottom>
        404
      </Typography>
      <Typography variant="h5" color="textSecondary" paragraph>
        Page Not Found
      </Typography>
      <Typography variant="body1" color="textSecondary" paragraph align="center" sx={{
      maxWidth: 500
    }}>
        The page you are looking for might have been removed, had its name changed, 
        or is temporarily unavailable.
      </Typography>
      <Button component={Link} to="/" variant="contained" color="primary" sx={{
      mt: 3
    }}>
        Go to Homepage
      </Button>
    </Box>;
};
export default NotFoundPage;