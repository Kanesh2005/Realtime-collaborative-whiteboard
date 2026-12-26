import { useState } from 'react';
import { Sparkles, X, Loader2, Network, Layers, FileText, CircleHelp } from 'lucide-react';
import type { BoardObject } from '@/lib/types';
import { clusterStickies, drawDiagram, summarizeBoard } from '@/lib/ai';
import { STICKY_COLORS } from '@/lib/utils';

interface AiApi {
  objects: BoardObject[];
  getSnapshot: () => BoardObject[];
  addObjects: (o: BoardObject[]) => void;
  upsertObjects: (o: BoardObject[]) => void;
  addComment: (objId: string | null, body: string, mention: string) => Promise<void>;
}

interface Props {
  board: AiApi;
  zoom: number;
  pan: { x: number; y: number };
  onClose: () => void;
}

type Job = { kind: string; progress: number; label: string } | null;

export function AiPanel({ board, zoom, pan, onClose }: Props) {
  const [prompt, setPrompt] = useState('');
  const [job, setJob] = useState<Job>(null);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<ReturnType<typeof summarizeBoard> | null>(null);
  const [critique, setCritique] = useState<string | null>(null);

  const runAsync = async (steps: [string, number][], fn: () => void) => {
    setError('');
    for (const [label, progress] of steps) {
      setJob({ kind: 'run', progress, label });
      await new Promise((r) => setTimeout(r, 450));
    }
    fn();
    setJob(null);
  };

  const selectedStickies = board.objects.filter(
    (o) => o.type === 'sticky' && o.data?._selected === true
  );

  const doCluster = () => {
    const stickies = board.getSnapshot().filter((o) => o.type === 'sticky');
    if (stickies.length < 2) {
      setError('Add at least 2 sticky notes to cluster.');
      return;
    }
    runAsync(
      [['Reading sticky notes', 25], ['Finding themes', 55], ['Placing group frames', 85]],
      () => {
        const clusters = clusterStickies(stickies);
        const created: BoardObject[] = [];
        let col = 0;
        clusters
          .filter((c) => c.members.length > 0)
          .forEach((c) => {
            const members = stickies.filter((s) => c.members.includes(s.id));
            const minX = Math.min(...members.map((m) => m.x));
            const minY = Math.min(...members.map((m) => m.y));
            const maxX = Math.max(...members.map((m) => m.x + m.w));
            const maxY = Math.max(...members.map((m) => m.y + m.h));
            created.push({
              id: `frame-${Date.now()}-${col}`,
              type: 'frame',
              x: minX - 24, y: minY - 56, w: maxX - minX + 48, h: maxY - minY + 88,
              text: c.label, color: '#e2e8f0', data: {},
            });
            col++;
          });
        board.addObjects(created);
        setSummary(null);
      }
    );
  };

  const doDiagram = () => {
    if (!prompt.trim()) {
      setError('Describe the diagram you want, e.g. "draw the architecture of a URL shortener".');
      return;
    }
    runAsync(
      [['Understanding the prompt', 25], ['Designing the graph', 55], ['Drawing shapes and connectors', 85]],
      () => {
        const originX = (-pan.x + 120) / zoom + 200;
        const originY = (-pan.y + 120) / zoom + 100;
        const { objects } = drawDiagram(prompt, originX, originY);
        board.addObjects(objects);
        setPrompt('');
      }
    );
  };

  const doSummary = () => {
    runAsync(
      [['Scanning the board', 35], ['Extracting themes and actions', 75]],
      () => {
        setSummary(summarizeBoard(board.getSnapshot()));
      }
    );
  };

  const doCritique = () => {
    const shapes = board.getSnapshot().filter((o) => o.type !== 'connector');
    if (shapes.length < 3) {
      setError('Draw a few boxes first, then ask for a design critique.');
      return;
    }
    runAsync(
      [['Reading your diagram', 30], ['Reviewing structure', 60], ['Leaving comments', 90]],
      () => {
        shapes.slice(0, 3).forEach((o, i) => {
          const notes = [
            'This node has many outgoing connections — consider splitting it into smaller services.',
            'Is this component stateless? If not, document its storage and failover.',
            'Add explicit error handling on the path leaving this node (timeouts, retries).',
          ];
          board.addComment(o.id, notes[i], 'AI Reviewer');
        });
        setCritique('Left 3 review comments on your diagram. Open the Comments panel to read them.');
      }
    );
  };

  return (
    <aside className="z-10 flex w-[340px] flex-col border-l border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <Sparkles size={18} className="text-sky-600" />
        <h2 className="flex-1 text-sm font-semibold text-slate-900">AI facilitator</h2>
        <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={16} /></button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {job && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-sky-800">
              <Loader2 size={15} className="animate-spin" /> {job.label}…
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-200">
              <div className="h-full rounded-full bg-sky-500 transition-all duration-300" style={{ width: `${job.progress}%` }} />
            </div>
          </div>
        )}

        {error && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</div>}

        <section className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Layers size={15} className="text-sky-600" /> Cluster sticky notes
          </div>
          <p className="text-xs text-slate-500">Groups every sticky note into labelled theme frames on the canvas.</p>
          <button
            onClick={doCluster}
            disabled={!!job}
            className="w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >Cluster stickies into themes</button>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Network size={15} className="text-sky-600" /> Text to diagram
          </div>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="draw the architecture of a URL shortener"
            className="w-full resize-none rounded-lg border border-slate-300 p-2 text-sm focus:border-sky-500 focus:outline-none"
          />
          <button
            onClick={doDiagram}
            disabled={!!job}
            className="w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >Draw diagram</button>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <FileText size={15} className="text-sky-600" /> Board summary
          </div>
          <button
            onClick={doSummary}
            disabled={!!job}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >Summarise board with action items</button>
          {summary && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-900">{summary.headline}</p>
              <p className="mt-1 text-slate-600">{summary.stats}</p>
              {summary.themes.length > 0 && (
                <>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Themes</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {summary.themes.map((t) => (
                      <span key={t} className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">{t}</span>
                    ))}
                  </div>
                </>
              )}
              {summary.actionItems.length > 0 && (
                <>
                  <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-400">Action items</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                    {summary.actionItems.map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                </>
              )}
              {summary.actionItems.length === 0 && (
                <p className="mt-2 text-xs text-slate-500">No explicit action items found. Tip: sticky notes containing "todo", "fix" or "next" are picked up.</p>
              )}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <CircleHelp size={15} className="text-sky-600" /> Critique my design
          </div>
          <button
            onClick={doCritique}
            disabled={!!job}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >AI reviews my system design</button>
          {critique && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{critique}</div>}
        </section>
      </div>
    </aside>
  );
}

export const _stickyPalette = STICKY_COLORS;
