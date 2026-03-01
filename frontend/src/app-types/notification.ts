export interface Notification {
  id: string;
  message: string;
  type: string;
  severity: 'info' | 'warning' | 'error';
  is_read: boolean;
  created_at: string; // ISO date
  related_entity_id?: string | null;
  related_entity_type?: string | null;
  payload?: Record<string, any> | null;
} 