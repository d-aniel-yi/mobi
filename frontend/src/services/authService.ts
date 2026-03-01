import { User, UserRole } from '../app-types/user'; // Import User type

// Base URL for backend API. Allows override via environment variable
// e.g., REACT_APP_API_URL=http://localhost:8000
const API_BASE_URL =
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === 'development' ? 'http://localhost:8000' : '/');

// Interface for the expected token response from the backend
// This now matches the TokenWithUser schema from the backend
interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User; // Add the user object
}

/**
 * Calls the backend API to log in a user.
 * 
 * @param username The user's username.
 * @param password The user's password.
 * @returns A promise that resolves with the login token data and user info if successful.
 * @throws An error if the login fails (e.g., network error, invalid credentials).
 */
export const loginUser = async (username: string, password: string): Promise<LoginResponse> => {
  const loginUrl = `${API_BASE_URL}/api/v1/token`;

  // FastAPI's OAuth2PasswordRequestForm expects form data
  const formData = new URLSearchParams();
  formData.append('username', username);
  formData.append('password', password);
  try {
    const response = await fetch(loginUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formData
    });
    if (!response.ok) {
      // Try to parse error details from the backend response
      let errorDetail = 'Invalid username or password'; // Default message
      try {
        const errorData = await response.json();
        if (errorData.detail) {
          errorDetail = errorData.detail;
        }
      } catch (jsonError) {
        // If response is not JSON or empty, use status text
        errorDetail = response.statusText || errorDetail;
      }
      throw new Error(`Login failed: ${errorDetail} (Status: ${response.status})`);
    }

    // Parse the full LoginResponse including the user object
    const data: LoginResponse = await response.json();
    return data;
  } catch (error) {
    console.error('Login API call error:', error);
    // Rethrow the error so the calling component can handle it
    throw error;
  }
};

// Optional: Add other auth-related service functions here later
// e.g., getCurrentUser, logoutUser