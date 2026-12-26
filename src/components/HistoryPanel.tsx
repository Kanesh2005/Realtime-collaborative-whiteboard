import { useEffect, useState } from 'react';
import { Clock, X, RotateCcw, Database } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { HistoryEvent } from '@/lib/types';
import { timeAgo } from '@/lib/utils';

interface Props {
  boardId: string;
  onClose: () => void;
}

export function HistoryPanel({ boardId, onClose }: Props) {
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('board_events')
        .select('*')
        .eq('board_id', boardId)
        .order('id', { ascending: false })
        .limit(50);
      if (data) setEvents(data as HistoryEvent[]);
    })();
  }, [boardId]);

  const snapshotNow = async (label: string) => {
    const { data: objs } = await supabase
      .from('board_objects')
      .select('*')
      .eq('board_id', boardId)
      .eq('deleted', false);
    const { data: ev } = await supabase
      .from('board_events')
      .insert({
        board_id: boardId,
        kind: 'snapshot',
        detail: {
          label,
          objects: (objs ?? []).map((o) => ({
            id: o.obj_id, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h,
            text: o.text, color: o.color, data: o.data,
          })),
        },
      })
      .select()
      .single();
    if (ev) setEvents((prev) => [ev as HistoryEvent, ...prev]);
    setMessage('Snapshot saved. Restore it any time.');
  };

  const restore = async (ev: HistoryEvent) => {
    if (!ev.detail?.objects) return;
    setRestoring(ev.id);
    const rows = ev.detail.objects.map((o) => ({
      board_id: boardId,
      obj_id: o.id,
      type: o.type,
      x: o.x,
      y: o.y,
      w: o.w,
      h: o.h,
      text: o.text,
      color: o.color,
      data: o.data ?? {},
      deleted: false,
      updated_by: 'history-restore',
      updated_at: new Date().toISOString(),
    }));
    // upsert the snapshot rows, then soft-delete anything not in the snapshot
    const { error } = await supabase.from('board_objects').upsert(rows);
    if (!error) {
      const keep = new Set(rows.map((r) => r.obj_id));
      const { data: current } = await supabase
        .from('board_objects')
        .select('obj_id')
        .eq('board_id', boardId)
        .eq('deleted', false);
      const stale = (current ?? []).filter((c) => !keep.has(c.obj_id));
      if (stale.length) {
        await supabase
          .from('board_objects')
          .update({ deleted: true })
          .eq('board_id', boardId)
          .in('obj_id', stale.map((s) => s.obj_id));
      }
      // realtime propagates the upserts to everyone; refresh local view
      window.location.hash = '';
      setMessage('Restored. Reload the board to see the restored state everywhere.');
    } else {
      setMessage('Restore failed — try again.');
    }
    setRestoring(null);
  };

  return (
    <aside className="z-10 flex w-[340px] flex-col border-l border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <Clock size={18} className="text-sky-600" />
        <h2 className="flex-1 text-sm font-semibold text-slate-900">Version history</h2>
        <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={16} /></button>
      </div>

      <div className="border-b border-slate-200 p-4">
        <button
          onClick={() => snapshotNow(`Snapshot ${new Date().toLocaleTimeString()}`)}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700"
        >
          <Database size={15} /> Save snapshot now
        </button>
        {message && <p className="mt-2 text-xs text-emerald-700">{message}</p>}
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {events.length === 0 && <p className="text-sm text-slate-500">No history yet.</p>}
        {events.map((ev) => (
          <div key={ev.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold capitalize text-slate-900">
                {ev.detail?.label ?? ev.kind.replace('_', ' ')}
              </span>
              <span className="text-xs text-slate-400">{timeAgo(ev.created_at)}</span>
            </div>
            {ev.kind === 'snapshot' && ev.detail?.objects && (
              <>
                <p className="mt-0.5 text-xs text-slate-500">{ev.detail.objects.length} objects</p>
                <button
                  onClick={() => restore(ev)}
                  disabled={restoring === ev.id}
                  className="mt-2 flex items-center gap-1.5 rounded-lg border border-sky-200 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                >
                  <RotateCcw size={12} /> {restoring === ev.id ? 'Restoring…' : 'Restore this version'}
                </button>
              </>
            )}
            {ev.kind !== 'snapshot' && (
              <p className="mt-0.5 text-xs text-slate-500">{ev.detail?.label ?? ''}</p>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}
