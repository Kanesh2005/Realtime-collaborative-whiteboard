import { useEffect, useMemo, useRef } from 'react';
import type { BoardObject, CursorInfo } from '@/lib/types';

interface Props {
  objects: BoardObject[];
  selectedIds: string[];
  pan: { x: number; y: number };
  zoom: number;
  cursors: Map<string, CursorInfo>;
  editingId: string | null;
  onObjectPointerDown: (id: string, e: React.PointerEvent) => void;
  onSurfacePointerDown: (e: React.PointerEvent) => void;
  onMarquee: (rect: { x1: number; y1: number; x2: number; y2: number } | null) => void;
  marquee: { x1: number; y1: number; x2: number; y2: number } | null;
  onCommitText: (id: string, text: string) => void;
}

export function Canvas(props: Props) {
  const {
    objects,
    selectedIds,
    pan,
    zoom,
    cursors,
    editingId,
    onObjectPointerDown,
    onSurfacePointerDown,
    marquee,
    onCommitText,
  } = props;
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editingId && taRef.current) {
      taRef.current.focus();
      taRef.current.select();
    }
  }, [editingId]);

  const sorted = useMemo(
    () =>
      [...objects].sort((a, b) => {
        const la = a.type === 'frame' ? 0 : a.type === 'connector' ? 1 : 2;
        const lb = b.type === 'frame' ? 0 : b.type === 'connector' ? 1 : 2;
        return la - lb;
      }),
    [objects]
  );

  const selected = new Set(selectedIds);

  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{
        backgroundColor: '#f8fafc',
        backgroundImage:
          'radial-gradient(circle, #cbd5e1 1px, transparent 1px)',
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        cursor: 'grab',
      }}
      onPointerDown={onSurfacePointerDown}
    >
      <div
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
          position: 'absolute',
          inset: 0,
        }}
      >
        {sorted.map((o) => {
          if (o.type === 'connector') {
            return <Connector key={o.id} o={o} selected={selected.has(o.id)} onPointerDown={onObjectPointerDown} />;
          }
          if (o.type === 'frame') {
            return (
              <div
                key={o.id}
                onPointerDown={(e) => onObjectPointerDown(o.id, e)}
                className={`absolute rounded-lg border-2 ${
                  selected.has(o.id) ? 'border-sky-500' : 'border-slate-300'
                }`}
                style={{ left: o.x, top: o.y, width: o.w, height: o.h, background: 'rgba(148,163,184,0.06)' }}
              >
                <span className="absolute -top-6 left-2 text-xs font-semibold text-slate-500">{o.text}</span>
              </div>
            );
          }
          const isShape = o.type === 'rect' || o.type === 'ellipse' || o.type === 'sticky';
          return (
            <div
              key={o.id}
              onPointerDown={(e) => onObjectPointerDown(o.id, e)}
              className={`absolute flex items-center justify-center ${
                o.type === 'sticky' ? 'shadow-md' : ''
              } ${isShape ? 'shadow-sm' : ''}`}
              style={{ left: o.x, top: o.y, width: o.w, height: o.h }}
            >
              {o.type === 'ellipse' ? (
                <div
                  className="h-full w-full rounded-full border border-slate-300"
                  style={{ background: o.color }}
                />
              ) : (
                <div
                  className={`h-full w-full ${
                    o.type === 'sticky' ? 'rounded' : 'rounded border border-slate-300'
                  }`}
                  style={{ background: o.type === 'text' ? 'transparent' : o.color }}
                />
              )}
              {o.text && o.type !== 'text' && (
                <div
                  className="pointer-events-none absolute inset-0 flex items-center justify-center p-2 text-center"
                  style={{ fontSize: Math.min(o.w / 8, 14), color: '#1e293b', lineHeight: 1.3 }}
                >
                  <span style={{ whiteSpace: 'pre-wrap' }}>{o.text}</span>
                </div>
              )}
              {o.type === 'text' && (
                <div
                  className="pointer-events-none absolute inset-0 flex items-center p-1"
                  style={{ fontSize: 16, color: '#0f172a' }}
                >
                  <span style={{ whiteSpace: 'pre-wrap' }}>{o.text}</span>
                </div>
              )}
              {selected.has(o.id) && (
                <div className="pointer-events-none absolute -inset-1 rounded ring-2 ring-sky-500" />
              )}
            </div>
          );
        })}

        {editingId &&
          (() => {
            const o = objects.find((x) => x.id === editingId);
            if (!o) return null;
            return (
              <textarea
                ref={taRef}
                defaultValue={o.text}
                onBlur={(e) => onCommitText(o.id, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    onCommitText(o.id, (e.target as HTMLTextAreaElement).value);
                  }
                  e.stopPropagation();
                }}
                className="absolute resize-none rounded border-2 border-sky-500 bg-white/95 p-2 text-slate-900 outline-none"
                style={{ left: o.x, top: o.y, width: o.w, height: o.h, fontSize: Math.min(o.w / 8, 14) }}
              />
            );
          })()}

        {marquee && (
          <div
            className="absolute border border-sky-500 bg-sky-500/10"
            style={{
              left: Math.min(marquee.x1, marquee.x2),
              top: Math.min(marquee.y1, marquee.y2),
              width: Math.abs(marquee.x2 - marquee.x1),
              height: Math.abs(marquee.y2 - marquee.y1),
            }}
          />
        )}

        {[...cursors.entries()].map(([id, c]) => (
          <div key={id} className="pointer-events-none absolute" style={{ left: c.x, top: c.y }}>
            <svg width="18" height="24" viewBox="0 0 18 24" style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.3))' }}>
              <path d="M0 0 L0 20 L5 15 L9 23 L12 21.5 L8 14 L16 14 Z" fill={c.color} stroke="white" strokeWidth="1" />
            </svg>
            <span
              className="ml-3 rounded px-1.5 py-0.5 text-[11px] font-medium text-white"
              style={{ background: c.color }}
            >
              {c.name}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Connector({
  o,
  selected,
  onPointerDown,
}: {
  o: BoardObject;
  selected: boolean;
  onPointerDown: (id: string, e: React.PointerEvent) => void;
}) {
  const x2 = o.x + o.w;
  const y2 = o.y + o.h;
  const cx = (o.x + x2) / 2;
  const cy = (o.y + y2) / 2;
  return (
    <svg
      className="absolute overflow-visible"
      style={{ left: Math.min(o.x, x2) - 20, top: Math.min(o.y, y2) - 20, pointerEvents: 'none' }}
      width={Math.abs(o.w) + 40}
      height={Math.abs(o.h) + 40}
    >
      <line
        x1={o.x - Math.min(o.x, x2) + 20}
        y1={o.y - Math.min(o.y, y2) + 20}
        x2={x2 - Math.min(o.x, x2) + 20}
        y2={y2 - Math.min(o.y, y2) + 20}
        stroke={selected ? '#0284c7' : o.color}
        strokeWidth={selected ? 3 : 2}
        style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
        onPointerDown={(e) => onPointerDown(o.id, e as unknown as React.PointerEvent)}
        markerEnd="url(#arrowhead)"
      />
      {o.text && (
        <text x={cx - Math.min(o.x, x2) + 20} y={cy - Math.min(o.y, y2) + 20} textAnchor="middle" fontSize="12" fill="#475569">
          {o.text}
        </text>
      )}
      <defs>
        <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill={selected ? '#0284c7' : o.color} />
        </marker>
      </defs>
    </svg>
  );
}
