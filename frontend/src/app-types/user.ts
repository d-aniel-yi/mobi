export enum UserRole {
  ADMIN = 'admin',
  ENGINEER = 'engineer',
  OPERATOR = 'operator',
}
export interface User {
  id: string; // UUID
  username: string;
  role: UserRole;
  is_active: boolean;
  created_at: string; // ISO datetime string
}

// Potentially add other user-related types here if needed, e.g., for login response
export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User; // Include the full user object
}