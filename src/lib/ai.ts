import type { BoardObject } from './types';
import { uid } from './utils';

// Heuristic on-device facilitator: clusters sticky notes by word overlap,
// turns text prompts into diagram graphs, and summarises the board.
// Results are plain board objects, so they sync and undo like any edit.

const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', 'we',
  'is', 'are', 'be', 'this', 'that', 'it', 'our', 'can', 'should', 'need',
  'needs', 'want', 'make', 'sure', 'about', 'from', 'at', 'by', 'as', 'was',
]);

const words = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));

export interface Cluster {
  label: string;
  members: string[];
}

export function clusterStickies(stickies: BoardObject[]): Cluster[] {
  const sets = stickies.map((s) => new Set(words(s.text)));
  const parent = stickies.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));

  for (let i = 0; i < stickies.length; i++) {
    for (let j = i + 1; j < stickies.length; j++) {
      let shared = 0;
      sets[i].forEach((w) => {
        if (sets[j].has(w)) shared++;
      });
      if (shared > 0 || sets[i].size === 0) {
        parent[find(i)] = find(j);
      }
    }
  }

  const groups = new Map<number, string[]>();
  stickies.forEach((s, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(s.id);
  });

  return [...groups.entries()].map(([root, members]) => {
    const freq = new Map<string, number>();
    stickies
      .filter((s) => members.includes(s.id))
      .forEach((s) => words(s.text).forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1)));
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const label = top
      ? top.charAt(0).toUpperCase() + top.slice(1)
      : `Group ${root + 1}`;
    return { label, members };
  });
}

interface NodeSpec {
  text: string;
  kind: 'rect' | 'ellipse';
}
interface EdgeSpec {
  from: number;
  to: number;
  label?: string;
}
interface GraphSpec {
  nodes: NodeSpec[];
  edges: EdgeSpec[];
}

const GRAPH_TEMPLATES: { match: RegExp; graph: () => GraphSpec }[] = [
  {
    match: /url.?short|shorten|tiny ?url/i,
    graph: () => ({
      nodes: [
        { text: 'Client', kind: 'ellipse' },
        { text: 'POST /shorten\nAPI Gateway', kind: 'rect' },
        { text: 'Validate URL', kind: 'rect' },
        { text: 'Base62 Encoder', kind: 'rect' },
        { text: 'Redis Cache\n(code -> url)', kind: 'rect' },
        { text: 'Postgres\n(urls table)', kind: 'rect' },
        { text: 'GET /:code\nRedirect API', kind: 'rect' },
      ],
      edges: [
        { from: 0, to: 1, label: 'shorten' },
        { from: 1, to: 2 },
        { from: 2, to: 3 },
        { from: 3, to: 4 },
        { from: 4, to: 5, label: 'on miss' },
        { from: 0, to: 6, label: 'visit' },
        { from: 6, to: 4 },
        { from: 6, to: 5, label: 'fallback' },
      ],
    }),
  },
  {
    match: /auth|login|signup|sign ?in/i,
    graph: () => ({
      nodes: [
        { text: 'Client', kind: 'ellipse' },
        { text: 'Auth API', kind: 'rect' },
        { text: 'Validate Input', kind: 'rect' },
        { text: 'Password Hash\nCompare', kind: 'rect' },
        { text: 'Issue JWT\nSession', kind: 'rect' },
        { text: 'Users DB', kind: 'rect' },
      ],
      edges: [
        { from: 0, to: 1 },
        { from: 1, to: 2 },
        { from: 2, to: 3 },
        { from: 3, to: 4 },
        { from: 3, to: 5, label: 'lookup' },
      ],
    }),
  },
  {
    match: /e-?commerce|checkout|payment|cart|shop|order/i,
    graph: () => ({
      nodes: [
        { text: 'Storefront', kind: 'ellipse' },
        { text: 'Cart Service', kind: 'rect' },
        { text: 'Checkout API', kind: 'rect' },
        { text: 'Payment Gateway', kind: 'ellipse' },
        { text: 'Order Service', kind: 'rect' },
        { text: 'Inventory DB', kind: 'rect' },
        { text: 'Notification\nWorker', kind: 'rect' },
      ],
      edges: [
        { from: 0, to: 1 },
        { from: 1, to: 2, label: 'place order' },
        { from: 2, to: 3 },
        { from: 3, to: 4, label: 'on success' },
        { from: 4, to: 5 },
        { from: 4, to: 6, label: 'event' },
      ],
    }),
  },
  {
    match: /chat|messag|realtime|websocket/i,
    graph: () => ({
      nodes: [
        { text: 'Chat Client', kind: 'ellipse' },
        { text: 'WebSocket\nGateway', kind: 'rect' },
        { text: 'Message Service', kind: 'rect' },
        { text: 'Pub/Sub Fanout', kind: 'ellipse' },
        { text: 'History DB', kind: 'rect' },
        { text: 'Presence\nService', kind: 'rect' },
      ],
      edges: [
        { from: 0, to: 1, label: 'ws' },
        { from: 1, to: 2 },
        { from: 2, to: 3 },
        { from: 3, to: 0, label: 'deliver' },
        { from: 2, to: 4 },
        { from: 1, to: 5 },
      ],
    }),
  },
  {
    match: /todo|task|kanban/i,
    graph: () => ({
      nodes: [
        { text: 'Client', kind: 'ellipse' },
        { text: 'REST API', kind: 'rect' },
        { text: 'Auth Check', kind: 'rect' },
        { text: 'Tasks DB', kind: 'rect' },
      ],
      edges: [
        { from: 0, to: 1 },
        { from: 1, to: 2 },
        { from: 2, to: 3 },
      ],
    }),
  },
];

const DEFAULT_GRAPH = (): GraphSpec => ({
  nodes: [
    { text: 'Input', kind: 'ellipse' },
    { text: 'Process', kind: 'rect' },
    { text: 'Store', kind: 'rect' },
    { text: 'Output', kind: 'ellipse' },
  ],
  edges: [
    { from: 0, to: 1 },
    { from: 1, to: 2 },
    { from: 1, to: 3 },
  ],
});

export function promptToGraph(prompt: string): GraphSpec {
  const t = GRAPH_TEMPLATES.find((g) => g.match.test(prompt));
  return t ? t.graph() : DEFAULT_GRAPH();
}

const NODE_W = 170;
const NODE_H = 74;
const GAP_Y = 130;

export function graphToObjects(
  graph: GraphSpec,
  originX: number,
  originY: number
): BoardObject[] {
  const byLane = new Map<number, number[]>();
  graph.nodes.forEach((_, i) => {
    const lane = graph.edges.filter((e) => e.to === i).length === 0 ? 0 : 1;
    // simple left-to-right layering by longest path from a root
    const depth = depthOf(i, graph);
    if (!byLane.has(depth)) byLane.set(depth, []);
    byLane.get(depth)!.push(i);
  });

  const pos = new Map<number, { x: number; y: number }>();
  byLane.forEach((idsInLane, depth) => {
    idsInLane.forEach((id, row) => {
      pos.set(id, {
        x: originX + depth * 260,
        y: originY + row * GAP_Y,
      });
    });
  });

  const objs: BoardObject[] = [];
  graph.nodes.forEach((n, i) => {
    const p = pos.get(i)!;
    objs.push({
      id: uid(),
      type: n.kind,
      x: p.x,
      y: p.y,
      w: NODE_W,
      h: NODE_H,
      text: n.text,
      color: n.kind === 'ellipse' ? '#bae6fd' : '#ffffff',
      data: {},
    });
  });
  graph.edges.forEach((e) => {
    const a = pos.get(e.from)!;
    const b = pos.get(e.to)!;
    objs.push({
      id: uid(),
      type: 'connector',
      x: a.x + NODE_W,
      y: a.y + NODE_H / 2,
      w: b.x - a.x - NODE_W,
      h: b.y + NODE_H / 2 - (a.y + NODE_H / 2),
      text: e.label ?? '',
      color: '#64748b',
      data: { from: objs[e.from]?.id, to: objs[e.to]?.id },
    });
  });
  return objs;
}

function depthOf(i: number, graph: GraphSpec, seen = new Set<number>()): number {
  if (seen.has(i)) return 0;
  seen.add(i);
  const incoming = graph.edges.filter((e) => e.to === i);
  if (incoming.length === 0) return 0;
  return 1 + Math.max(...incoming.map((e) => depthOf(e.from, graph, seen)));
}

export function drawDiagram(
  prompt: string,
  originX: number,
  originY: number
): { objects: BoardObject[]; title: string } {
  const graph = promptToGraph(prompt);
  const objects = graphToObjects(graph, originX, originY);
  const title = prompt.trim().slice(0, 60) || 'Diagram';
  const titleObj: BoardObject = {
    id: uid(),
    type: 'text',
    x: originX,
    y: originY - 56,
    w: 420,
    h: 40,
    text: `Diagram: ${title}`,
    color: '#0f172a',
    data: {},
  };
  return { objects: [titleObj, ...objects], title };
}

export interface BoardSummary {
  headline: string;
  stats: string;
  themes: string[];
  actionItems: string[];
}

export function summarizeBoard(objects: BoardObject[]): BoardSummary {
  const stickies = objects.filter((o) => o.type === 'sticky' && !o.deleted);
  const shapes = objects.filter((o) => o.type !== 'connector' && !o.deleted);
  const clusters = clusterStickies(stickies);
  const themes = clusters.map((c) => c.label);
  const actionItems = stickies
    .filter((s) => /\b(todo|action|fix|add|ship|follow.?up|next)\b/i.test(s.text))
    .slice(0, 6)
    .map((s) => s.text.split('\n')[0].slice(0, 90));

  return {
    headline: `Session recap for "${'this board'}"`,
    stats: `${shapes.length} objects on the board, ${stickies.length} sticky notes in ${clusters.length} theme${clusters.length === 1 ? '' : 's'}.`,
    themes: themes.slice(0, 8),
    actionItems,
  };
}
