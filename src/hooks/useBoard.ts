import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardObject, CursorInfo, BoardComment, Role, BoardMeta } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { pickColor, uid } from '@/lib/utils';

interface UndoEntry {
  before: BoardObject[];
  after: BoardObject[];
}

interface Options {
  boardId: string;
  role: Role;
  userName: string;
}

export function useBoard({ boardId, role, userName }: Options) {
  const [objects, setObjects] = useState<Map<string, BoardObject>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [connected, setConnected] = useState(true);
  const [comments, setComments] = useState<BoardComment[]>([]);
  const [cursors, setCursors] = useState<Map<string, CursorInfo>>(new Map());
  const [meta, setMeta] = useState<BoardMeta | null>(null);

  const objectsRef = useRef(objects);
  objectsRef.current = objects;

  const undoStack = useRef<UndoEntry[]>([]);
  const redoStack = useRef<UndoEntry[]>([]);
  const [historyTick, setHistoryTick] = useState(0);

  const pendingRef = useRef<Map<string, BoardObject>>(new Map());
  const flushedRef = useRef(true);
  const clientId = useRef(uid()).current;
  const roleRef = useRef(role);
  roleRef.current = role;

  // ---- initial load ------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: metaRow }, { data: objRows }, { data: commentRows }] = await Promise.all([
        supabase.from('boards').select('*').eq('id', boardId).maybeSingle(),
        supabase.from('board_objects').select('*').eq('board_id', boardId).order('id'),
        supabase.from('board_comments').select('*').eq('board_id', boardId).order('id'),
      ]);
      if (cancelled) return;
      if (metaRow) setMeta(metaRow as BoardMeta);
      const map = new Map<string, BoardObject>();
      (objRows ?? []).forEach((r) => {
        if (!r.deleted) map.set(r.obj_id, rowToObject(r));
      });
      setObjects(map);
      setComments(commentRows ?? []);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [boardId]);

  // ---- realtime subscription --------------------------------------------
  useEffect(() => {
    const channel = supabase
      .channel(`board:${boardId}`)
      .on('broadcast', { event: 'sync' }, ({ payload }) => {
        const objs: BoardObject[] = payload?.objects ?? [];
        applyRemote(payload?.event === 'delete' ? objs.map((o) => ({ ...o, deleted: true })) : objs);
      })
      .on('broadcast', { event: 'cursor' }, ({ payload }) => {
        if (payload.clientId === clientId) return;
        setCursors((prev) => {
          const next = new Map(prev);
          next.set(payload.clientId, {
            x: payload.x,
            y: payload.y,
            name: payload.name,
            color: payload.color,
            seen: Date.now(),
          });
          return next;
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'board_comments', filter: `board_id=eq.${boardId}` }, (p) => {
        setComments((prev) => [...prev, p.new as BoardComment]);
      })
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') flushPending();
      });

    const gc = setInterval(() => {
      setCursors((prev) => {
        const next = new Map(prev);
        const now = Date.now();
        next.forEach((c, id) => {
          if (now - c.seen > 15000) next.delete(id);
        });
        return next;
      });
    }, 5000);

    return () => {
      clearInterval(gc);
      supabase.removeChannel(channel);
    };
  }, [boardId]);

  // ---- persistence: merge + flush loop -----------------------------------
  // LWW merge on _ts wins locally; the database stores the latest row and
  // realtime pushes it to everyone, so concurrent edits converge.
  const applyRemote = useCallback((incoming: BoardObject[]) => {
    setObjects((prev) => {
      const next = new Map(prev);
      incoming.forEach((o) => {
        const cur = next.get(o.id);
        if (o.deleted) {
          next.delete(o.id);
          return;
        }
        if (!cur || (o._ts ?? 0) >= (cur._ts ?? 0)) {
          next.set(o.id, { ...cur, ...o });
        }
      });
      return next;
    });
  }, []);

  const flushPending = useCallback(async () => {
    if (flushedRef.current) return;
    const batch = [...pendingRef.current.values()];
    pendingRef.current.clear();
    flushedRef.current = true;
    const { error } = await supabase.from('board_objects').upsert(
      batch.map((o) => ({
        board_id: boardId,
        obj_id: o.id,
        type: o.type,
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
        text: o.text,
        color: o.color,
        data: o.data,
        updated_by: o.updated_by,
        deleted: o.deleted ?? false,
        updated_at: new Date().toISOString(),
      }))
    );
    if (error) {
      batch.forEach((o) => pendingRef.current.set(o.id, o));
      flushedRef.current = false;
      return;
    }
    if (pendingRef.current.size > 0) flushPending();
  }, [boardId]);

  const commit = useCallback(
    (after: BoardObject[], before: BoardObject[], options?: { silent?: boolean }) => {
      setObjects((prev) => {
        const next = new Map(prev);
        after.forEach((o) => next.set(o.id, o));
        before.forEach((b) => {
          if (b.deleted && !after.find((a) => a.id === b.id)) next.delete(b.id);
        });
        return next;
      });
      if (!options?.silent) {
        undoStack.current.push({ before, after });
        redoStack.current = [];
        setHistoryTick((t) => t + 1);
      }
      after.forEach((o) => pendingRef.current.set(o.id, o));
      before.forEach((b) => {
        if (!after.find((a) => a.id === b.id)) {
          pendingRef.current.set(b.id, { ...b, deleted: true });
        }
      });
      flushedRef.current = false;
      flushPending();
    },
    [flushPending]
  );

  // reconnect: retry pending edits until they land
  useEffect(() => {
    if (connected) flushPending();
  }, [connected, flushPending]);

  // ---- public API --------------------------------------------------------
  const upsertObjects = useCallback(
    (changes: BoardObject[], options?: { silent?: boolean }) => {
      const before: BoardObject[] = [];
      const now = Date.now();
      const after = changes.map((c) => {
        const cur = objectsRef.current.get(c.id);
        before.push(cur ? { ...cur } : { ...c, deleted: true });
        return { ...c, _ts: now, updated_by: userName };
      });
      commit(after, before, options);
    },
    [commit, userName]
  );

  const addObjects = useCallback(
    (newObjs: BoardObject[]) => {
      const now = Date.now();
      const stamped = newObjs.map((o) => ({ ...o, _ts: now, updated_by: userName }));
      commit(stamped, [], {});
    },
    [commit, userName]
  );

  const deleteObjects = useCallback(
    (ids: string[]) => {
      const now = Date.now();
      const before: BoardObject[] = [];
      const after: BoardObject[] = [];
      ids.forEach((id) => {
        const cur = objectsRef.current.get(id);
        if (!cur) return;
        before.push({ ...cur });
        after.push({ ...cur, deleted: true, _ts: now, updated_by: userName });
      });
      commit(after, before, {});
    },
    [commit, userName]
  );

  const undo = useCallback(() => {
    const entry = undoStack.current.pop();
    if (!entry) return;
    applyRemote(entry.before);
    entry.before
      .filter((o) => !o.deleted)
      .concat(entry.after.map((o) => ({ ...o, deleted: true })))
      .forEach((o) => pendingRef.current.set(o.id, o));
    flushedRef.current = false;
    redoStack.current.push(entry);
    flushPending();
    setHistoryTick((t) => t + 1);
  }, [flushPending, applyRemote]);

  const redo = useCallback(() => {
    const entry = redoStack.current.pop();
    if (!entry) return;
    applyRemote(entry.after.filter((o) => !o.deleted));
    entry.after.forEach((o) => pendingRef.current.set(o.id, o));
    flushedRef.current = false;
    undoStack.current.push(entry);
    flushPending();
    setHistoryTick((t) => t + 1);
  }, [flushPending, applyRemote]);

  const getSnapshot = useCallback(() => [...objectsRef.current.values()], []);

  const addComment = useCallback(
    async (objId: string | null, body: string, mention: string) => {
      const { data, error } = await supabase
        .from('board_comments')
        .insert({ board_id: boardId, obj_id: objId, author: userName, body, mention })
        .select()
        .single();
      if (!error && data) setComments((prev) => [...prev, data as BoardComment]);
    },
    [boardId, userName]
  );

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    channelRef.current = supabase.channel(`board:${boardId}`);
    return () => {
      channelRef.current = null;
    };
  }, [boardId]);

  const sendCursor = useCallback(
    (x: number, y: number) => {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'cursor',
        payload: { clientId, x, y, name: userName, color: pickColor(clientId) },
      });
    },
    [boardId, clientId, userName]
  );

  const objectList = [...objects.values()].filter((o) => !o.deleted);

  return {
    objects: objectList,
    loaded,
    connected,
    comments,
    cursors,
    meta,
    canEdit: role === 'owner' || role === 'editor',
    canComment: role !== 'viewer',
    pendingCount: pendingRef.current.size,
    flushedRef,
    undoDepth: undoStack.current.length,
    redoDepth: redoStack.current.length,
    historyTick,
    upsertObjects,
    addObjects,
    deleteObjects,
    undo,
    redo,
    getSnapshot,
    addComment,
    sendCursor,
  };
}

function rowToObject(r: Record<string, unknown>): BoardObject {
  return {
    id: r.obj_id as string,
    type: r.type as BoardObject['type'],
    x: r.x as number,
    y: r.y as number,
    w: r.w as number,
    h: r.h as number,
    text: r.text as string,
    color: r.color as string,
    data: (r.data ?? {}) as BoardObject['data'],
    updated_by: r.updated_by as string,
  };
}
