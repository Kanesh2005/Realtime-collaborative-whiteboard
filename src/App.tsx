import { useEffect, useState } from 'react';
import { HomePage } from '@/pages/HomePage';
import { BoardPage } from '@/pages/BoardPage';
import type { Role } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { uid } from '@/lib/utils';

const NAME_KEY = 'mirro:name';

function getRoleFromUrl(): { boardId: string | null; role: Role } {
  // share link format: /b/<share_code>?role=viewer etc.
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  const boardHash = hash.match(/^#b\/(.+)$/);
  if (boardHash) {
    const r = (params.get('role') as Role) || 'editor';
    return { boardId: boardHash[1], role: ['owner', 'editor', 'commenter', 'viewer'].includes(r) ? r : 'editor' };
  }
  return { boardId: null, role: 'owner' };
}

export default function App() {
  const [userName, setUserName] = useState(() => localStorage.getItem(NAME_KEY) || '');
  const [route, setRoute] = useState(getRoleFromUrl);
  const [resolved, setResolved] = useState<{ id: string; role: Role } | null>(null);

  // resolve share-code links (/b/<code>) to board ids
  useEffect(() => {
    const m = window.location.pathname.match(/^\/b\/(.+)$/);
    if (!m) return;
    (async () => {
      const { data } = await supabase.from('boards').select('id').eq('share_code', m[1]).maybeSingle();
      if (data) {
        const params = new URLSearchParams(window.location.search);
        const r = (params.get('role') as Role) || 'editor';
        setResolved({ id: (data as { id: string }).id, role: ['owner', 'editor', 'commenter', 'viewer'].includes(r) ? r : 'editor' });
      } else {
        setResolved(null);
        window.history.replaceState({}, '', '/');
      }
    })();
  }, []);

  useEffect(() => {
    if (!userName) {
      const n = `Guest-${uid().slice(-4)}`;
      setUserName(n);
      localStorage.setItem(NAME_KEY, n);
    }
  }, [userName]);

  const exitBoard = () => {
    window.location.hash = '';
    setRoute(getRoleFromUrl());
    if (resolved) window.history.replaceState({}, '', '/');
    setResolved(null);
  };

  const boardId = route.boardId ?? resolved?.id;
  const role = resolved?.role ?? route.role;

  if (boardId && userName) {
    return <BoardPage key={boardId} boardId={boardId} role={role} userName={userName} onExit={exitBoard} />;
  }

  return <HomePage userName={userName} onNameChange={(n) => { setUserName(n); localStorage.setItem(NAME_KEY, n); }} onOpen={(id, r) => { window.location.hash = `b/${id}`; setRoute({ boardId: id, role: r }); }} />;
}
