import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { RootState } from '@core/store';
import { User, UserRole } from '@app-types/user';
import * as api from '@services/api';
interface AdminState {
  users: User[];
  loading: 'idle' | 'pending' | 'succeeded' | 'failed';
  error: string | null;
}
const initialState: AdminState = {
  users: [],
  loading: 'idle',
  error: null
};

// Async Thunks
export const fetchUsers = createAsyncThunk('admin/fetchUsers', async (_, {
  rejectWithValue
}) => {
  const response = await api.listUsers();
  if (response.success && response.data) {
    return response.data;
  } else {
    return rejectWithValue(response.error || 'Failed to fetch users');
  }
});
export const updateUserRole = createAsyncThunk('admin/updateUserRole', async ({
  userId,
  role
}: {
  userId: string;
  role: UserRole;
}, {
  rejectWithValue
}) => {
  const response = await api.updateUserRole(userId, role);
  if (response.success && response.data) {
    return response.data; // Return the updated user
  } else {
    return rejectWithValue(response.error || 'Failed to update user role');
  }
});
export const deleteUser = createAsyncThunk('admin/deleteUser', async (userId: string, {
  rejectWithValue
}) => {
  const response = await api.deleteUser(userId);
  if (response.success && response.data) {
    return userId; // Return the ID of the deleted user for removal from state
  } else {
    return rejectWithValue(response.error || 'Failed to delete user');
  }
});
const adminSlice = createSlice({
  name: 'admin',
  initialState,
  reducers: {
    // Can add synchronous reducers here if needed
  },
  extraReducers: builder => {
    builder
    // Fetch Users
    .addCase(fetchUsers.pending, state => {
      state.loading = 'pending';
      state.error = null;
    }).addCase(fetchUsers.fulfilled, (state, action: PayloadAction<User[]>) => {
      state.loading = 'succeeded';
      state.users = action.payload;
    }).addCase(fetchUsers.rejected, (state, action) => {
      state.loading = 'failed';
      state.error = action.payload as string;
    })
    // Update User Role
    .addCase(updateUserRole.pending, state => {
      // Optionally set loading state for this specific action
      // state.loading = 'pending'; 
    }).addCase(updateUserRole.fulfilled, (state, action: PayloadAction<User>) => {
      const index = state.users.findIndex(user => user.id === action.payload.id);
      if (index !== -1) {
        state.users[index] = action.payload;
      }
      state.error = null; // Clear error on success
    }).addCase(updateUserRole.rejected, (state, action) => {
      // Optionally set loading state
      state.error = action.payload as string;
    })
    // Delete User
    .addCase(deleteUser.pending, state => {
      // Optionally set loading state for this specific action
    }).addCase(deleteUser.fulfilled, (state, action: PayloadAction<string>) => {
      state.users = state.users.filter(user => user.id !== action.payload);
      state.error = null; // Clear error on success
    }).addCase(deleteUser.rejected, (state, action) => {
      state.error = action.payload as string;
    });
  }
});

// Export reducer
export default adminSlice.reducer;

// Selectors
export const selectAdminUsers = (state: RootState) => state.admin.users;
export const selectAdminLoading = (state: RootState) => state.admin.loading;
export const selectAdminError = (state: RootState) => state.admin.error;