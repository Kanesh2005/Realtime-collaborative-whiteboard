import { useState } from 'react';
import { X, MessageSquarePlus, AtSign } from 'lucide-react';
import type { BoardComment, BoardObject } from '@/lib/types';
import { timeAgo } from '@/lib/utils';

interface Props {
  boardId: string;
  comments: BoardComment[];
  objects: BoardObject[];
  canComment: boolean;
  userName: string;
  selectedIds: string[];
  onAdd: (objId: string | null, body: string, mention: string) => Promise<void>;
  onSelect: (objId: string) => void;
}

export function CommentsPanel({ comments, objects, canComment, userName, selectedIds, onAdd, onSelect }: Props) {
  const [body, setBody] = useState('');
  const [mention, setMention] = useState('');
  const [showMention, setShowMention] = useState(false);

  const authors = [...new Set(comments.map((c) => c.author).filter((a) => a && a !== userName))];
  const target = selectedIds[0] ?? null;
  const targetObj = objects.find((o) => o.id === target);

  const submit = async () => {
    if (!body.trim()) return;
    await onAdd(target, body.trim(), mention.trim());
    setBody('');
    setMention('');
    setShowMention(false);
  };

  return (
    <aside className="z-10 flex w-[340px] flex-col border-l border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <MessageSquarePlus size={18} className="text-sky-600" />
        <h2 className="flex-1 text-sm font-semibold text-slate-900">Comments</h2>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {comments.length === 0 && (
          <p className="text-sm text-slate-500">No comments yet. Select a shape and start a thread — mention someone with @ to notify them.</p>
        )}
        {comments.map((c) => {
          const obj = objects.find((o) => o.id === c.obj_id);
          return (
            <div key={c.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">{c.author}</span>
                <span className="text-xs text-slate-400">{timeAgo(c.created_at)}</span>
              </div>
              {obj && (
                <button
                  onClick={() => onSelect(obj.id)}
                  className="mt-0.5 text-xs font-medium text-sky-600 hover:underline"
                >on: {obj.text?.split('\n')[0]?.slice(0, 40) || obj.type}</button>
              )}
              {c.mention && (
                <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 text-xs font-medium text-amber-800">
                  <AtSign size={10} />{c.mention}
                </span>
              )}
              <p className="mt-1 text-sm text-slate-700">{c.body}</p>
            </div>
          );
        })}
      </div>

      {canComment && (
        <div className="border-t border-slate-200 p-4 space-y-2">
          <p className="text-xs text-slate-500">
            {targetObj ? <>Replying on <span className="font-semibold">{targetObj.text?.split('\n')[0]?.slice(0, 30) || targetObj.type}</span></> : 'General comment (select a shape to attach)'}
          </p>
          {showMention && (
            <div className="flex flex-wrap gap-1">
              {authors.length === 0 && <span className="text-xs text-slate-400">No one else has commented yet — type a name instead.</span>}
              {authors.map((a) => (
                <button key={a} onClick={() => { setMention(a); setShowMention(false); }} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-200">@{a}</button>
              ))}
            </div>
          )}
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
            placeholder="Write a comment…"
            className="w-full resize-none rounded-lg border border-slate-300 p-2 text-sm focus:border-sky-500 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowMention((s) => !s)}
              className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50"
              title="Mention someone"
            ><AtSign size={16} /></button>
            <input
              value={mention}
              onChange={(e) => setMention(e.target.value)}
              placeholder="Notify (name)"
              className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
            />
            <button
              onClick={submit}
              disabled={!body.trim()}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
            >Send</button>
          </div>
        </div>
      )}
    </aside>
  );
}

export { X as _X };
