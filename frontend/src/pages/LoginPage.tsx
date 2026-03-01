import React, { useState, FormEvent } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Box, Container, Typography, TextField, Button, Paper, Avatar, CssBaseline, Grid, Link } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { loginUser } from '@services/authService';
import { setCredentials } from '@core/store/slices/authSlice';
import { UserRole } from '@app-types/user';
const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      const data = await loginUser(username, password);
      dispatch(setCredentials({
        token: data.access_token,
        user: data.user
      }));
      if (data.user.role === UserRole.ADMIN) {
        navigate('/admin/users');
      } else {
        navigate('/editor');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
      setError(errorMessage);
      console.error('Login error:', err);
    } finally {
      setIsLoading(false);
    }
  };
  return <Container component="main" maxWidth="xs">
      <CssBaseline />
      <Box sx={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: 'calc(100vh - 72px)',
      pt: 4
    }}>
        <Paper elevation={3} sx={{
        p: 4,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: '100%',
        maxWidth: '400px',
        borderRadius: 2
      }}>
          {/* Mobi Logo and Text */}
          <Box sx={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          mb: 2.5,
          width: '100%',
          minHeight: 'auto'
        }}>
            <Box sx={{ 
              justifySelf: 'end',
              mr: 1
            }}>
              <img 
                src="/mobi.svg" 
                alt="Mobi Logo" 
                style={{
                  width: '60px',
                  height: '60px',
                  display: 'block'
                }}
              />
            </Box>
            <Typography variant="h5" component="div" sx={{
              fontWeight: 'bold',
              color: 'primary.main',
              justifySelf: 'center',
              lineHeight: 1,
              m: 0
            }}>
              Mobi
            </Typography>
            <Box></Box>
          </Box>
          
          <Avatar sx={{
          mb: 1,
          bgcolor: 'secondary.main',
          width: 48,
          height: 48
        }}>
            <LockOutlinedIcon sx={{ fontSize: '1.5rem' }} />
          </Avatar>
          
          <Typography component="h1" variant="h6" sx={{
          mb: 2,
          color: 'text.primary'
        }}>
            Log in to continue
          </Typography>
          
          <Box component="form" onSubmit={handleSubmit} noValidate sx={{
          width: '100%'
        }}>
            <TextField margin="normal" required fullWidth id="username" label="Username" name="username" autoComplete="username" autoFocus value={username} onChange={e => setUsername(e.target.value)} disabled={isLoading} error={!!error} sx={{
            mb: 2
          }} />
            
            <TextField margin="normal" required fullWidth name="password" label="Password" type="password" id="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={isLoading} error={!!error} sx={{
            mb: error ? 0 : 2
          }} />
            
            {error && <Typography color="error" variant="body2" sx={{
            mt: 1,
            mb: 1
          }}>
                {error}
              </Typography>}
            
            <Button type="submit" fullWidth variant="contained" disabled={isLoading} sx={{
            mt: 2,
            mb: 2,
            py: 1.5
          }}>
              {isLoading ? 'Signing in...' : 'Sign In'}
            </Button>
            <Grid container justifyContent="flex-end">
              <Grid item>
                <Link component={RouterLink} to="/register" variant="body2">
                  Don't have an account? Sign Up
                </Link>
              </Grid>
            </Grid>
          </Box>
        </Paper>
        
        {/* Copyright footer */}
        <Box sx={{
        mt: 5,
        mb: 4,
        textAlign: 'center'
      }}>
          <Typography variant="body2" color="text.secondary">
            © {new Date().getFullYear()} Mobi. All rights reserved.
          </Typography>
        </Box>
      </Box>
    </Container>;
};
export default LoginPage;