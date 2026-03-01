import React, { useState } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { Container, TextField, Button, Typography, Box, Alert, Link, CircularProgress } from '@mui/material';
import { registerUser } from '@services/api'; // Import the actual API call function

const RegisterPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const navigate = useNavigate();
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    setLoading(true);
    try {
      // Use the imported function
      const response = await registerUser({
        username,
        password
      });
      if (response.success) {
        setSuccess('Registration successful! Redirecting to login...');
        // Optional: Redirect after a short delay
        setTimeout(() => {
          navigate('/login');
        }, 2000);
      } else {
        // Use the error message from the ApiResponse
        setError(response.error || 'Registration failed. Please try again.');
      }
    } catch (err: any) {
      // This catch block might be redundant if api.ts handles all errors,
      // but kept as a fallback.
      setError(err.message || 'An unexpected error occurred during registration.');
      console.error("Unexpected registration error:", err); // Log unexpected errors
    } finally {
      setLoading(false);
    }
  };
  return <Container component="main" maxWidth="xs">
      <Box sx={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: 'calc(100vh - 72px)', // Subtract header height
      pt: 4 // Add some top padding
    }}>
        <Typography component="h1" variant="h5">
          Register for Mobi
        </Typography>
        <Box component="form" onSubmit={handleSubmit} noValidate sx={{
        mt: 1
      }}>
          <TextField margin="normal" required fullWidth id="username" label="Username (Email Address)" name="username" autoComplete="email" autoFocus value={username} onChange={e => setUsername(e.target.value)} disabled={loading || !!success} // Disable if loading or success
        />
          <TextField margin="normal" required fullWidth name="password" label="Password (min 8 characters)" type="password" id="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} disabled={loading || !!success} />
          <TextField margin="normal" required fullWidth name="confirmPassword" label="Confirm Password" type="password" id="confirmPassword" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} error={!!error && error.includes('match')} // Highlight if passwords don't match
        disabled={loading || !!success} />
          {error && <Alert severity="error" sx={{
          width: '100%',
          mt: 2
        }}>
              {error}
            </Alert>}
          {success && <Alert severity="success" sx={{
          width: '100%',
          mt: 2
        }}>
              {success}
            </Alert>}
          <Button type="submit" fullWidth variant="contained" sx={{
          mt: 3,
          mb: 2
        }} disabled={loading || !!success}>
            {loading ? <CircularProgress size={24} /> : 'Register'}
          </Button>
          <Box textAlign="center">
            <Link component={RouterLink} to="/login" variant="body2">
              {"Already have an account? Sign In"}
            </Link>
          </Box>
        </Box>
      </Box>
    </Container>;
};
export default RegisterPage;