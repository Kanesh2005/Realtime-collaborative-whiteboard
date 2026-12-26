export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

export type ObjectType = 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame';

export interface BoardObject {
  id: string;
  type: ObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  data: {
    from?: string;
    to?: string;
    label?: string;
    [k: string]: unknown;
  };
  deleted?: boolean;
  updated_by?: string;
  _ts?: number;
}

export interface BoardComment {
  id: number;
  board_id: string;
  obj_id: string | null;
  author: string;
  body: string;
  mention: string;
  created_at: string;
}

export interface CursorInfo {
  x: number;
  y: number;
  name: string;
  color: string;
  seen: number;
}

export interface BoardUser {
  id: string;
  name: string;
  color: string;
  role: Role;
}

export interface BoardMeta {
  id: string;
  title: string;
  owner_id: string;
  share_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface HistoryEvent {
  id: number;
  kind: string;
  detail: { objects?: BoardObject[]; count?: number; label?: string };
  created_at: string;
}

export interface AiJob {
  id: number;
  kind: string;
  status: string;
  progress: number;
  result: Record<string, unknown>;
}

export const canEditObjects = (role: Role) => role === 'owner' || role === 'editor';
export const canComment = (role: Role) => role !== 'viewer';
