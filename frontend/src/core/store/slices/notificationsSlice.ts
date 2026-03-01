import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { Notification } from '@app-types/notification';
import { apiFetchNotifications, apiMarkNotificationRead, apiMarkAllNotificationsRead } from '@services/api';

interface NotificationsState {
  items: Notification[];
  loading: boolean;
  error: string | null;
}

const initialState: NotificationsState = {
  items: [],
  loading: false,
  error: null,
};

export const fetchNotifications = createAsyncThunk<Notification[], void, { rejectValue: string }>(
  'notifications/fetch',
  async (_, { rejectWithValue }) => {
    const res = await apiFetchNotifications();
    if (res.success && res.data) return res.data;
    return rejectWithValue(res.error || 'Failed to fetch notifications');
  }
);

export const markNotificationRead = createAsyncThunk<Notification, string, { rejectValue: string }>(
  'notifications/markRead',
  async (id, { rejectWithValue }) => {
    const res = await apiMarkNotificationRead(id);
    if (res.success && res.data) return res.data;
    return rejectWithValue(res.error || 'Failed');
  }
);

export const markAllNotificationsRead = createAsyncThunk<number, void, { rejectValue: string }>(
  'notifications/markAllRead',
  async (_, { rejectWithValue }) => {
    const res = await apiMarkAllNotificationsRead();
    if (res.success && typeof res.data === 'number') return res.data;
    return rejectWithValue(res.error || 'Failed');
  }
);

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    addOrUpdateNotification: (state, action: PayloadAction<Notification>) => {
      const idx = state.items.findIndex(n => n.id === action.payload.id);
      if (idx !== -1) state.items[idx] = action.payload;
      else state.items.unshift(action.payload); // newest first
    },
  },
  extraReducers: builder => {
    builder
      .addCase(fetchNotifications.pending, state => { state.loading = true; })
      .addCase(fetchNotifications.fulfilled, (state, action: PayloadAction<Notification[]>) => {
        state.loading = false;
        state.items = action.payload;
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload || 'Error';
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        const idx = state.items.findIndex(n => n.id === action.payload.id);
        if (idx !== -1) state.items[idx] = action.payload;
      })
      .addCase(markAllNotificationsRead.fulfilled, state => {
        state.items.forEach(n => { n.is_read = true; });
      });
  }
});

export const { addOrUpdateNotification } = notificationsSlice.actions;

export default notificationsSlice.reducer;

export const selectNotifications = (state: any) => state.notifications.items;
export const selectUnreadCount = (state: any) => state.notifications.items.filter((n: Notification) => !n.is_read).length; 