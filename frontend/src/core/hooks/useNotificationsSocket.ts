import { useEffect, useRef } from 'react';
import { useAppDispatch } from '@core/hooks/redux';
import { addOrUpdateNotification } from '@core/store/slices/notificationsSlice';
import type { Notification } from '@app-types/notification';
import { API_BASE_URL } from '@services/api';

/**
 * Establishes a WebSocket connection for real-time notifications.
 */
export const useNotificationsSocket = () => {
  const dispatch = useAppDispatch();
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);

  useEffect(() => {
    let active = true;

    const connect = () => {
      const token = localStorage.getItem('authToken');
      if (!token) return; // not logged in

      // Determine WS URL based on API_BASE_URL
      let wsUrl: string;
      if (API_BASE_URL.startsWith('http')) {
        wsUrl = API_BASE_URL.replace('http', 'ws');
      } else {
        // relative
        wsUrl = 'ws://' + window.location.host;
      }
      wsUrl += `/ws/notifications?token=${token}`;

      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        reconnectAttempts.current = 0;
        // heartbeat ping every 20s
        const pingId = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        }, 20000);
        (ws as any)._pingId = pingId;
      };

      ws.onmessage = (evt) => {
        try {
          const data: Notification = JSON.parse(evt.data);
          dispatch(addOrUpdateNotification(data));
        } catch {}
      };

      ws.onclose = () => {
        clearInterval((ws as any)._pingId);
        if (!active) return;
        // exponential backoff up to 30s
        const delay = Math.min(30000, 1000 * 2 ** reconnectAttempts.current);
        reconnectAttempts.current += 1;
        setTimeout(connect, delay);
      };
      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      active = false;
      socketRef.current?.close();
    };
  }, [dispatch]);
}; 