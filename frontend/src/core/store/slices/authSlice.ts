import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { RootState } from '@core/store'; // Import RootState for selector typing
import { User, UserRole } from '@app-types/user'; // Import User and UserRole types

// Use the User type directly, making fields optional where appropriate for the initial state
interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
}

// Function to load initial state from localStorage
const loadInitialState = (): AuthState => {
  const token = localStorage.getItem('authToken');
  const userString = localStorage.getItem('userInfo');
  let user: User | null = null;
  if (token) {
    try {
      // Attempt to parse stored user info
      if (userString) {
        user = JSON.parse(userString);
      }
      // Basic token presence check for authentication status
      // More robust checks (like expiration) should happen in API interceptors or components
      return {
        user: user,
        // Use parsed user or null
        token: token,
        isAuthenticated: true // Assume authenticated if token exists
      };
    } catch (error) {
      console.error("Error loading initial auth state:", error);
      // Clear invalid stored data
      localStorage.removeItem('authToken');
      localStorage.removeItem('userInfo');
    }
  }

  // Default state if no valid token/user found
  return {
    user: null,
    token: null,
    isAuthenticated: false
  };
};
const initialState: AuthState = loadInitialState();
const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // Action to set credentials on successful login
    setCredentials: (state, action: PayloadAction<{
      token: string;
      user: User;
    }>) => {
      const {
        token,
        user
      } = action.payload;
      state.token = token;
      state.user = user; // Store the full user object
      state.isAuthenticated = true;

      // Persist token and user info to localStorage
      localStorage.setItem('authToken', token);
      localStorage.setItem('userInfo', JSON.stringify(user));
    },
    // Action to clear credentials on logout
    logout: state => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      // Remove token and user info from localStorage
      localStorage.removeItem('authToken');
      localStorage.removeItem('userInfo');
    }
    // Optional: Action to update user info if needed (e.g., after role change)
    // This might be better handled in a dedicated user/admin slice
    // setUserInfo: (state, action: PayloadAction<User>) => {
    //   if (state.isAuthenticated && state.user?.id === action.payload.id) {
    //     state.user = action.payload;
    //     localStorage.setItem('userInfo', JSON.stringify(action.payload));
    //   }
    // },
  }
});

// Export actions
export const {
  setCredentials,
  logout
} = authSlice.actions; // Removed setUserInfo for now

// Export reducer
export default authSlice.reducer;

// Selectors for accessing auth state
export const selectIsAuthenticated = (state: RootState) => state.auth.isAuthenticated;
export const selectCurrentUser = (state: RootState): User | null => state.auth.user;
export const selectCurrentToken = (state: RootState) => state.auth.token;

// Selector to check if the current user is an admin
export const selectIsAdmin = (state: RootState): boolean => {
  return state.auth.user?.role === UserRole.ADMIN;
};