import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { BoardMeta } from '@/lib/types';
import { pickColor, timeAgo, uid } from '@/lib/utils';
import { Plus, LogIn, Sparkles, Users, Zap, LinkIcon } from 'lucide-react';

interface Props {
  userName: string;
  onNameChange: (n: string) => void;
  onOpen: (boardId: string, role: 'owner' | 'editor') => void;
}

export function HomePage({ userName, onNameChange, onOpen }: Props) {
  const [boards, setBoards] = useState<BoardMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [nameDraft, setNameDraft] = useState(userName);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('boards')
        .select('*')
        .eq('deleted', false)
        .order('updated_at', { ascending: false })
        .limit(30);
      setBoards((data ?? []) as BoardMeta[]);
      setLoading(false);
    })();
  }, []);

  const createBoard = async () => {
    setCreating(true);
    const share = uid() + uid();
    const { data, error } = await supabase
      .from('boards')
      .insert({ title: 'Untitled board', owner_id: userName, share_code: share })
      .select()
      .single();
    setCreating(false);
    if (!error && data) onOpen((data as BoardMeta).id, 'owner');
  };

  const joinByCode = async () => {
    setJoinError('');
    const code = joinCode.trim().replace(/^.*\/b\//, '');
    const { data } = await supabase
      .from('boards')
      .select('*')
      .eq('share_code', code)
      .maybeSingle();
    if (data) onOpen((data as BoardMeta).id, 'editor');
    else setJoinError('No board found for that link or code.');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-600 text-white">
            <Sparkles size={18} />
          </div>
          <div className="flex-1">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">Mirro</h1>
            <p className="text-xs text-slate-500">Realtime collaborative whiteboard with an AI facilitator</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => onNameChange(nameDraft.trim() || 'Guest')}
              placeholder="Your name"
              className="w-36 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
            />
            <span
              className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white"
              style={{ background: pickColor(userName || 'x') }}
            >
              {(userName || 'G').charAt(0).toUpperCase()}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="grid gap-8 md:grid-cols-[1fr_320px]">
          <section>
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Your boards</h2>
                <p className="text-sm text-slate-500">Everything syncs live — open the same board in two windows to see it.</p>
              </div>
              <button
                onClick={createBoard}
                disabled={creating}
                className="flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-sky-700 disabled:opacity-50"
              >
                <Plus size={17} /> {creating ? 'Creating…' : 'New board'}
              </button>
            </div>

            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-200" />
                ))}
              </div>
            ) : boards.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center">
                <p className="font-semibold text-slate-700">No boards yet</p>
                <p className="mt-1 text-sm text-slate-500">Create your first board, or join a teammate's with a share link.</p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {boards.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => onOpen(b.id, b.owner_id === userName ? 'owner' : 'editor')}
                    className="group rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div className="mb-8 h-16 rounded-lg bg-gradient-to-br from-sky-50 to-slate-100 p-2">
                      <div className="grid grid-cols-3 gap-1">
                        {[...Array(6)].map((_, i) => (
                          <div key={i} className="h-4 rounded-sm" style={{ background: STICKY_PREVIEW[i % STICKY_PREVIEW.length], opacity: 0.7 }} />
                        ))}
                      </div>
                    </div>
                    <p className="truncate font-semibold text-slate-900">{b.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {b.owner_id === userName ? 'You own this' : `by ${b.owner_id}`} · edited {timeAgo(b.updated_at)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2">
                <LogIn size={17} className="text-sky-600" />
                <h3 className="font-semibold text-slate-900">Join a board</h3>
              </div>
              <p className="mb-3 text-xs text-slate-500">Paste a share link or code from a teammate.</p>
              <div className="flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="mirro.link/b/…"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
                <button
                  onClick={joinByCode}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Join
                </button>
              </div>
              {joinError && <p className="mt-2 text-xs text-red-600">{joinError}</p>}
            </div>

            <div className="rounded-2xl bg-slate-900 p-5 text-white">
              <h3 className="font-semibold">Built for teams</h3>
              <ul className="mt-3 space-y-3 text-sm text-slate-300">
                <li className="flex gap-2.5"><Users size={16} className="mt-0.5 shrink-0 text-sky-400" /> Live cursors and conflict-free editing with everyone at once</li>
                <li className="flex gap-2.5"><Zap size={16} className="mt-0.5 shrink-0 text-sky-400" /> Offline edits queue up and merge when you reconnect</li>
                <li className="flex gap-2.5"><LinkIcon size={16} className="mt-0.5 shrink-0 text-sky-400" /> Share links with owner, editor and viewer roles</li>
              </ul>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

const STICKY_PREVIEW = ['#fde047', '#fca5a5', '#86efac', '#93c5fd', '#d8b4fe', '#fdba74'];
