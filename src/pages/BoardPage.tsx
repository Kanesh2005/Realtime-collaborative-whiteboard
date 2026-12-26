import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@/components/Canvas';
import { AiPanel } from '@/components/AiPanel';
import { CommentsPanel } from '@/components/CommentsPanel';
import { HistoryPanel } from '@/components/HistoryPanel';
import { useBoard } from '@/hooks/useBoard';
import type { BoardObject, ObjectType, Role } from '@/lib/types';
import { STICKY_COLORS, clamp, pickColor, uid } from '@/lib/utils';
import {
  ArrowLeft, Circle, Diamond, Hand, Link2, MessageSquare, Minus, MousePointer2,
  Redo2, Square, StickyNote, Type, Undo2, Frame, Copy, Check, WifiOff, Wifi, Clock,
} from 'lucide-react';

interface Props {
  boardId: string;
  role: Role;
  userName: string;
  onExit: () => void;
}

type Tool = 'select' | 'pan' | 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame';

const TOOLS: { id: Tool; icon: React.ReactNode; label: string }[] = [
  { id: 'select', icon: <MousePointer2 size={18} />, label: 'Select (V)' },
  { id: 'pan', icon: <Hand size={18} />, label: 'Pan (H)' },
  { id: 'sticky', icon: <StickyNote size={18} />, label: 'Sticky note (S)' },
  { id: 'rect', icon: <Square size={18} />, label: 'Rectangle (R)' },
  { id: 'ellipse', icon: <Circle size={18} />, label: 'Ellipse (O)' },
  { id: 'text', icon: <Type size={18} />, label: 'Text (T)' },
  { id: 'connector', icon: <Minus size={18} />, label: 'Connector (C)' },
  { id: 'frame', icon: <Frame size={18} />, label: 'Frame (F)' },
];

export function BoardPage({ boardId, role, userName, onExit }: Props) {
  const board = useBoard({ boardId, role, userName });
  const [tool, setTool] = useState<Tool>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [sidePanel, setSidePanel] = useState<'ai' | 'comments' | 'history' | null>(null);
  const [copied, setCopied] = useState(false);

  const dragState = useRef<{
    mode: 'none' | 'pan' | 'move' | 'resize' | 'marquee' | 'draw';
    startX: number; startY: number; startPan: { x: number; y: number };
    ids?: string[]; orig?: BoardObject[]; resizeIdx?: number;
    drawId?: string;
  }>({ mode: 'none', startX: 0, startY: 0, startPan: { x: 0, y: 0 } });

  const canEdit = board.canEdit;

  // center viewport once loaded
  useEffect(() => {
    if (board.loaded) setPan({ x: window.innerWidth / 2 - 120, y: window.innerHeight / 2 - 100 });
  }, [board.loaded]);

  const toWorld = useCallback((cx: number, cy: number) => ({
    x: (cx - pan.x) / zoom,
    y: (cy - pan.y) / zoom,
  }), [pan, zoom]);

  // ---- keyboard shortcuts -------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) board.redo();
        else board.undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'd') {
        e.preventDefault();
        const sel = board.objects.filter((o) => selectedIds.includes(o.id));
        const clones = sel.map((o) => ({ ...o, id: uid(), x: o.x + 24, y: o.y + 24 }));
        if (clones.length) {
          board.addObjects(clones);
          setSelectedIds(clones.map((o) => o.id));
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length && canEdit) board.deleteObjects(selectedIds);
        return;
      }
      if (e.key === 'Escape') setSelectedIds([]);
      const map: Record<string, Tool> = { v: 'select', h: 'pan', s: 'sticky', r: 'rect', o: 'ellipse', t: 'text', c: 'connector', f: 'frame' };
      const t = map[e.key.toLowerCase()];
      if (t && canEdit) setTool(t);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [board, selectedIds, canEdit]);

  // ---- pointer interactions ----------------------------------------------
  const onSurfacePointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const sx = e.clientX, sy = e.clientY;
    if (tool === 'pan' || e.button === 1 || (!canEdit && tool === 'select')) {
      dragState.current = { mode: 'pan', startX: sx, startY: sy, startPan: pan };
      return;
    }
    if (tool === 'select') {
      dragState.current = { mode: 'marquee', startX: sx, startY: sy, startPan: pan };
      setMarquee({ x1: sx, y1: sy, x2: sx, y2: sy });
      setSelectedIds([]);
      return;
    }
    if (!canEdit) return;
    // draw a new shape
    const w0 = toWorld(sx, sy);
    const t: ObjectType = tool === 'sticky' ? 'sticky' : tool;
    const size = tool === 'sticky' ? { w: 180, h: 120 } : tool === 'text' ? { w: 200, h: 44 } : { w: 140, h: 100 };
    const obj: BoardObject = {
      id: uid(),
      type: t,
      x: w0.x,
      y: w0.y,
      w: size.w,
      h: size.h,
      text: '',
      color: tool === 'sticky' ? STICKY_COLORS[Math.floor(Math.random() * STICKY_COLORS.length)] : tool === 'text' ? '#0f172a' : '#ffffff',
      data: {},
    };
    board.addObjects([obj]);
    setSelectedIds([obj.id]);
    if (tool === 'sticky' || tool === 'text') setEditingId(obj.id);
    dragState.current = { mode: 'draw', startX: sx, startY: sy, startPan: pan, drawId: obj.id };
    setTool('select');
  };

  const onObjectPointerDown = (id: string, e: React.PointerEvent) => {
    if (tool === 'pan') return;
    e.stopPropagation();
    if (!canEdit) return;
    const sx = e.clientX, sy = e.clientY;
    let ids = selectedIds;
    if (e.shiftKey) {
      ids = selectedIds.includes(id) ? selectedIds.filter((i) => i !== id) : [...selectedIds, id];
      setSelectedIds(ids);
      return;
    }
    if (!selectedIds.includes(id)) {
      ids = [id];
      setSelectedIds(ids);
    }
    const orig = board.objects.filter((o) => ids.includes(o.id));
    dragState.current = { mode: 'move', startX: sx, startY: sy, startPan: pan, ids, orig };
  };

  const startResize = (idx: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    const orig = board.objects.filter((o) => selectedIds.includes(o.id));
    dragState.current = { mode: 'resize', startX: e.clientX, startY: e.clientY, startPan: pan, ids: selectedIds, orig, resizeIdx: idx };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const ds = dragState.current;
      if (ds.mode === 'none') return;
      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (ds.mode === 'pan') {
        setPan({ x: ds.startPan.x + dx, y: ds.startPan.y + dy });
      } else if (ds.mode === 'marquee') {
        setMarquee((m) => (m ? { ...m, x2: e.clientX, y2: e.clientY } : m));
      } else if (ds.mode === 'move' && ds.orig) {
        board.upsertObjects(
          ds.orig.map((o) => ({ ...o, x: o.x + dx / zoom, y: o.y + dy / zoom }))
        );
      } else if (ds.mode === 'resize' && ds.orig) {
        board.upsertObjects(
          ds.orig.map((o) => ({
            ...o,
            w: Math.max(20, o.w + dx / zoom),
            h: Math.max(20, o.h + dy / zoom),
          }))
        );
      } else if (ds.mode === 'draw' && ds.drawId) {
        const w0 = toWorld(ds.startX, ds.startY);
        const w1 = toWorld(e.clientX, e.clientY);
        board.upsertObjects([{
          id: ds.drawId,
          type: 'rect',
          x: Math.min(w0.x, w1.x),
          y: Math.min(w0.y, w1.y),
          w: Math.abs(w1.x - w0.x),
          h: Math.abs(w1.y - w0.y),
          text: '', color: '#ffffff', data: {},
        } as BoardObject]);
      }
    };
    const onUp = () => {
      const ds = dragState.current;
      if (ds.mode === 'marquee' && marquee) {
        const a = toWorld(Math.min(marquee.x1, marquee.x2), Math.min(marquee.y1, marquee.y2));
        const b = toWorld(Math.max(marquee.x1, marquee.x2), Math.max(marquee.y1, marquee.y2));
        const hits = board.objects.filter((o) => o.x < b.x && o.x + o.w > a.x && o.y < b.y && o.y + o.h > a.y);
        setSelectedIds(hits.map((o) => o.id));
        setMarquee(null);
      }
      dragState.current = { mode: 'none', startX: 0, startY: 0, startPan: pan };
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [board, zoom, pan, marquee, toWorld]);

  // live cursor broadcast
  useEffect(() => {
    let last = 0;
    const onMove = (e: PointerEvent) => {
      const now = Date.now();
      if (now - last < 60) return;
      last = now;
      const w = toWorld(e.clientX, e.clientY);
      board.sendCursor(w.x, w.y);
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [board, toWorld]);

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom((z) => clamp(z - e.deltaY * 0.002, 0.2, 3));
    }
  };

  const commitText = (id: string, text: string) => {
    setEditingId(null);
    const o = board.objects.find((x) => x.id === id);
    if (o && o.text !== text) board.upsertObjects([{ ...o, text }]);
  };

  const copyShareLink = () => {
    if (!board.meta?.share_code) return;
    navigator.clipboard?.writeText(`${window.location.origin}/b/${board.meta.share_code}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const userNameAt = (sel: BoardObject[]) =>
    [...new Set(sel.map((o) => o.updated_by).filter(Boolean))].join(', ');

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      {/* Top bar */}
      <header className="z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <button onClick={onExit} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
          <ArrowLeft size={18} /> All boards
        </button>
        <div className="h-6 w-px bg-slate-200" />
        <h1 className="max-w-[240px] truncate text-sm font-semibold text-slate-900">
          {board.meta?.title ?? 'Loading…'}
        </h1>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-600">{role}</span>
        <span className={`flex items-center gap-1 text-xs ${board.connected ? 'text-emerald-600' : 'text-amber-600'}`}>
          {board.connected ? <Wifi size={13} /> : <WifiOff size={13} />}
          {board.connected ? 'Live' : 'Offline — edits queued'}
        </span>
        {userNameAt(board.objects.filter((o) => selectedIds.includes(o.id))) && (
          <span className="text-xs text-slate-400">last edited by {userNameAt(board.objects.filter((o) => selectedIds.includes(o.id)))}</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => { board.undo(); }}
            disabled={board.undoDepth === 0}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            title="Undo (Ctrl+Z)"
          ><Undo2 size={18} /></button>
          <button
            onClick={board.redo}
            disabled={board.redoDepth === 0}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            title="Redo (Ctrl+Shift+Z)"
          ><Redo2 size={18} /></button>
          <div className="h-6 w-px bg-slate-200" />
          {(['ai', 'comments', 'history'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setSidePanel(sidePanel === p ? null : p)}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium capitalize ${
                sidePanel === p ? 'bg-sky-100 text-sky-700' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {p === 'ai' && 'AI'}
              {p === 'comments' && <><MessageSquare size={16} /> Comments</>}
              {p === 'history' && <><Clock size={16} /> History</>}
            </button>
          ))}
          {board.meta?.share_code && (
            <button
              onClick={copyShareLink}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? <Check size={16} className="text-emerald-600" /> : <Link2 size={16} />}
              {copied ? 'Copied' : 'Share'}
            </button>
          )}
        </div>
      </header>

      <div className="relative flex flex-1 overflow-hidden">
        <div className="relative flex-1" onWheel={onWheel}>
          <Canvas
            objects={board.objects}
            selectedIds={selectedIds}
            pan={pan}
            zoom={zoom}
            cursors={board.cursors}
            editingId={editingId}
            marquee={marquee}
            onObjectPointerDown={onObjectPointerDown}
            onSurfacePointerDown={onSurfacePointerDown}
            onCommitText={commitText}
            onMarquee={setMarquee}
          />

          {/* Tool bar */}
          <div className="absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-xl backdrop-blur">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                title={t.label}
                disabled={(t.id !== 'select' && t.id !== 'pan' && !canEdit)}
                onClick={() => setTool(t.id)}
                className={`rounded-xl p-2.5 transition ${
                  tool === t.id ? 'bg-sky-600 text-white shadow' : 'text-slate-600 hover:bg-slate-100'
                } disabled:opacity-30 disabled:cursor-not-allowed`}
              >
                {t.icon}
              </button>
            ))}
            <div className="mx-1 h-8 w-px bg-slate-200" />
            <button
              onClick={() => setZoom((z) => clamp(z - 0.1, 0.2, 3))}
              className="rounded-xl px-2 py-2 text-slate-600 hover:bg-slate-100"
            >−</button>
            <span className="w-12 text-center text-xs font-semibold text-slate-600">{Math.round(zoom * 100)}%</span>
            <button
              onClick={() => setZoom((z) => clamp(z + 0.1, 0.2, 3))}
              className="rounded-xl px-2 py-2 text-slate-600 hover:bg-slate-100"
            >+</button>
          </div>

          {/* resize handles */}
          {selectedIds.length === 1 && canEdit && selectedIds.map((id) => {
            const o = board.objects.find((x) => x.id === id);
            if (!o || o.type === 'connector') return null;
            return (
              <div key={id} style={{ position: 'absolute', left: o.x * zoom + pan.x + (o.w) * zoom - 6, top: o.y * zoom + pan.y + o.h * zoom - 6, zIndex: 5 }}>
                <div
                  onPointerDown={startResize(0)}
                  className="h-3 w-3 cursor-nwse-resize rounded-sm border-2 border-sky-600 bg-white"
                />
              </div>
            );
          })}
        </div>

        {/* Side panels */}
        {sidePanel === 'ai' && canEdit && (
          <AiPanel board={board} zoom={zoom} pan={pan} onClose={() => setSidePanel(null)} />
        )}
        {sidePanel === 'comments' && (
          <CommentsPanel
            boardId={boardId}
            comments={board.comments}
            objects={board.objects}
            canComment={board.canComment}
            userName={userName}
            selectedIds={selectedIds}
            onAdd={board.addComment}
            onSelect={(id) => setSelectedIds([id])}
          />
        )}
        {sidePanel === 'history' && (
          <HistoryPanel boardId={boardId} onClose={() => setSidePanel(null)} />
        )}
      </div>
    </div>
  );
}
