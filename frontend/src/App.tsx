import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Provider } from 'react-redux';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { store } from '@core/store';
import { loadSavedConfig } from '@core/store/slices/settingsSlice';
import { loadShortcuts } from '@core/store/slices/shortcutSlice';
import { loadShortcutsFromStorage } from '@core/store/middleware/shortcutPersistenceMiddleware';
import React, { useState } from 'react';
import { Box } from '@mui/material';
import { useNotificationPolling } from '@core/hooks/useNotificationPolling';
import { useNotificationsSocket } from '@core/hooks/useNotificationsSocket';

// Import DndProvider and HTML5Backend
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';

// Layout components
import Layout from '@core/components/layout/Layout';
import TopToolbar from '@core/components/layout/TopToolbar';
import LoginHeader from '@core/components/layout/LoginHeader';

// Page components
import ImageEditorPage from '@pages/ImageEditorPage';
import NotFoundPage from '@pages/NotFoundPage';
import LoginPage from '@pages/LoginPage';
import RegisterPage from '@pages/RegisterPage';
import SettingsPage from '@pages/SettingsPage';
import MSOPCreatePage from '@pages/MSOPCreatePage';
import AdminUserManagementPage from '@pages/AdminUserManagementPage';
import MSOPManagementPage from '@pages/MSOPManagementPage';

// Auth components
import ProtectedRoute from '@core/components/auth/ProtectedRoute';
import AdminRoute from '@core/components/auth/AdminRoute';

// Load saved settings on app initialization
store.dispatch(loadSavedConfig());

// Load saved shortcuts from localStorage
const savedShortcuts = loadShortcutsFromStorage();
if (savedShortcuts) {
  store.dispatch(loadShortcuts(savedShortcuts));
}

// Create a theme instance using Tuxedo Cat theme colors
const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#D9A16A', // tuxedo-accent (amber/gold)
      dark: '#C08C50', // darker variant
      light: '#E3B68A', // lighter variant
    },
    secondary: {
      main: '#D9A1A6', // tuxedo-rose
      dark: '#BF8A8F', // darker variant 
      light: '#E3B5B9', // lighter variant
    },
    background: {
      default: '#111111', // tuxedo-black
      paper: '#2D2D2D', // tuxedo-gray
    },
    text: {
      primary: '#F8F8F8', // tuxedo-white
      secondary: '#E0E0E0', // tuxedo-light-gray
    },
    divider: '#545454', // Updated tuxedo-dark-light-gray for dark mode borders
    error: {
      main: '#f44336',
    },
    warning: {
      main: '#ff9800',
    },
    info: {
      main: '#D9A16A', // tuxedo-accent for consistency
    },
    success: {
      main: '#4caf50',
    },
  },
  components: {
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.15)',
          borderColor: 'var(--tuxedo-border-color)', // Use tuxedo border color for all papers
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          textTransform: 'none',
          '&.actionButton': {
            color: '#111111', // tuxedo black for Settings and Logout in light mode
          },
        },
        contained: {
          backgroundColor: '#D9A16A', // tuxedo-accent
          color: '#111111', // tuxedo-black
          '&:hover': {
            backgroundColor: '#C08C50', // darker accent
          },
        },
        outlined: {
          borderColor: '#D9A16A', // tuxedo-accent
          color: '#D9A16A', // tuxedo-accent
          '&:hover': {
            backgroundColor: 'rgba(217, 161, 106, 0.1)', // tuxedo-accent with opacity
          },
        },
        text: {
          color: '#F8F8F8', // tuxedo-white
          '&:hover': {
            backgroundColor: 'rgba(217, 161, 106, 0.1)', // tuxedo-accent with opacity
          },
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: '#111111', // tuxedo-black
        }
      }
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          color: '#F8F8F8', /* tuxedo-white */
          borderRadius: '4px', /* Make buttons squared with slightly rounded corners */
          '&:hover': {
            backgroundColor: 'rgba(217, 161, 106, 0.1)', /* tuxedo-accent with opacity */
          },
          '&.Mui-selected': {
            backgroundColor: '#2D2D2D', /* tuxedo-gray */
            color: '#D9A16A', /* tuxedo-accent */
          }
        }
      }
    },
    MuiDivider: {
      styleOverrides: {
        root: {
          backgroundColor: '#2D2D2D', // tuxedo grey
        }
      }
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          '& label': {
            color: '#E0E0E0', // tuxedo-light-gray
          },
          '& .MuiOutlinedInput-root': {
            '& fieldset': {
              borderColor: '#666666', // Lighter border for better visibility
            },
            '&:hover fieldset': {
              borderColor: '#D9A16A', // tuxedo-accent
              borderWidth: '2px', // Thicker border on hover
            },
            '&.Mui-focused fieldset': {
              borderColor: '#D9A16A', // tuxedo-accent
              borderWidth: '2px', // Thicker border when focused
            },
            '& input': {
              color: '#F8F8F8', // tuxedo-white for input text
            }
          }
        }
      }
    },
    MuiCssBaseline: {
      styleOverrides: {
        ':root': {
          '--tuxedo-handle-color': '#F8F8F8',
          '--tuxedo-gray': '#2D2D2D',
          '--tuxedo-background': '#111111',
          '--tuxedo-divider': '#5E5E5E',
          '--tuxedo-panel': '#2D2D2D',
          '--tuxedo-light-gray': '#E0E0E0',
          '--tuxedo-dark-light-gray': '#545454',
          '--tuxedo-border-color': '#545454', // Dark mode border color (updated tuxedo-dark-light-gray)
          '--tuxedo-resize-handle-color': 'transparent', // Make resize handles invisible
        },
      },
    },
  }
});

const lightTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#D9A16A',
      dark: '#C08C50',
      light: '#E3B68A',
    },
    secondary: {
      main: '#D9A1A6',
      dark: '#BF8A8F',
      light: '#E3B5B9',
    },
    background: {
      default: '#F8F8F8', // tuxedo white
      paper: '#F8F8F8',   // tuxedo white
    },
    text: {
      primary: '#232323',
      secondary: '#5C5C5C',
    },
    divider: '#E0E0E0', // tuxedo-light-gray for light mode
    error: {
      main: '#f44336',
    },
    warning: {
      main: '#ff9800',
    },
    info: {
      main: '#D9A16A',
    },
    success: {
      main: '#4caf50',
    },
  },
  components: {
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.08)',
          borderColor: 'var(--tuxedo-border-color)', // Use tuxedo border color for all papers
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          textTransform: 'none',
          '&.actionButton': {
            color: '#111111', // tuxedo black for Settings and Logout in light mode
          },
        },
        contained: {
          backgroundColor: '#D9A16A',
          color: '#232323',
          '&:hover': {
            backgroundColor: '#C08C50',
          },
        },
        outlined: {
          borderColor: '#D9A16A',
          color: '#D9A16A',
          '&:hover': {
            backgroundColor: 'rgba(217, 161, 106, 0.08)',
          },
        },
        text: {
          color: '#232323',
          '&:hover': {
            backgroundColor: 'rgba(217, 161, 106, 0.08)',
          },
        }
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: '#F8F8F8', // tuxedo white
        }
      }
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          color: '#232323',
          borderRadius: '4px',
          '&:hover': {
            backgroundColor: 'rgba(217, 161, 106, 0.08)',
          },
          '&.Mui-selected': {
            backgroundColor: '#E0E0E0',
            color: '#D9A16A',
          }
        }
      }
    },
    MuiDivider: {
      styleOverrides: {
        root: {
          backgroundColor: '#E0E0E0', // tuxedo-light-gray for light mode
        }
      }
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          '& label': {
            color: '#5C5C5C',
          },
          '& .MuiOutlinedInput-root': {
            '& fieldset': {
              borderColor: '#2D2D2D',
            },
            '&:hover fieldset': {
              borderColor: '#D9A16A',
            },
            '&.Mui-focused fieldset': {
              borderColor: '#D9A16A',
            }
          }
        }
      }
    },
    MuiCssBaseline: {
      styleOverrides: {
        ':root': {
          '--tuxedo-handle-color': '#111111',
          '--tuxedo-gray': '#2D2D2D',
          '--tuxedo-background': '#F8F8F8',
          '--tuxedo-divider': '#E0E0E0',
          '--tuxedo-panel': '#F8F8F8',
          '--tuxedo-light-gray': '#E0E0E0',
          '--tuxedo-dark-light-gray': '#545454',
          '--tuxedo-border-color': '#E0E0E0', // Light mode border color
          '--tuxedo-resize-handle-color': 'transparent', // Make resize handles invisible
        },
      },
    },
  }
});

function App() {
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    // Load theme preference from localStorage or default to dark
    return (localStorage.getItem('themeMode') as 'dark' | 'light') || 'dark';
  });

  const currentTheme = themeMode === 'dark' ? darkTheme : lightTheme;

  React.useEffect(() => {
    localStorage.setItem('themeMode', themeMode);
    // Dispatch a custom event to notify components of theme change
    window.dispatchEvent(new CustomEvent('themeChange', { detail: themeMode }));
  }, [themeMode]);

  // Expose setThemeMode for external toggling (e.g., from toolbar)
  (window as any).setThemeMode = (mode: 'dark' | 'light') => {
    setThemeMode(mode);
  };

  // start notifications polling
  useNotificationPolling();
  useNotificationsSocket();

  return (
    <Provider store={store}>
      <ThemeProvider theme={currentTheme}>
        <DndProvider backend={HTML5Backend}>
          <CssBaseline />
          <div
            style={{
              backgroundColor: currentTheme.palette.background.default,
              minHeight: '100vh',
              width: '100%'
            }}
          >
            <Router>
              <Routes>
                {/* Protected Routes requiring authentication */}
                <Route path="/" element={<ProtectedRoute>
                      <Layout />
                    </ProtectedRoute>}>
                  {/* Redirect root to editor */}
                  <Route index element={<Navigate to="/editor" replace />} />
                  <Route path="editor/:id?" element={<ImageEditorPage />} />
                  {/* Add Settings Page */}
                  <Route path="settings" element={<SettingsPage />} />
                  {/* Add mSOP Creation/Management Pages */}
                  <Route path="msops/create" element={<MSOPCreatePage />} />
                  <Route path="manage-msops" element={<MSOPManagementPage />} />
                  {/* Assuming msop-editor handles both create and edit - REMOVED as it's now inline */}
                  {/* <Route path="msop-editor/:msopId?" element={<MSOPCreatePage />} /> */}

                  {/* Admin Routes */}
                  <Route element={<AdminRoute />}>
                    <Route path="admin/users" element={<AdminUserManagementPage />} />
                    {/* Add other admin routes here */}
                  </Route>

                  {/* Consider moving NotFoundPage outside layout if desired */}
                  {/* If kept here, it's also protected */}
                  <Route path="*" element={<NotFoundPage />} /> 
                </Route>

                {/* Standalone Login Route (no main layout) */}
                <Route path="/login" element={
                  <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
                    <LoginHeader 
                      showThemeToggle={true}
                      showLogo={true}
                      showSettings={false}
                      showNotifications={false}
                      showUserMenu={false}
                      showMenuButtons={false}
                      showLogout={false}
                    />
                    <LoginPage />
                  </Box>
                } />

                {/* Add Registration Route */}
                <Route path="/register" element={
                  <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
                    <LoginHeader 
                      showThemeToggle={true}
                      showLogo={true}
                      showSettings={false}
                      showNotifications={false}
                      showUserMenu={false}
                      showMenuButtons={false}
                      showLogout={false}
                    />
                    <RegisterPage />
                  </Box>
                } />
                
                {/* Add any other public routes outside ProtectedRoute here */}
                
              </Routes>
            </Router>
          </div>
        </DndProvider>
      </ThemeProvider>
    </Provider>
  );
}

export default App;