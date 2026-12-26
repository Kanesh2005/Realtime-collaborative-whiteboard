import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
const err = (message: string, status: number) => json({ error: message }, status);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*\/api\//, '/api/');

    const service = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // POST /api/eval/session — creates a board with four users and returns tokens
    if (req.method === 'POST' && path === '/api/eval/session') {
      const { data: board, error: boardErr } = await service
        .from('boards')
        .insert({ title: `Eval session ${new Date().toISOString()}`, owner_id: 'eval' })
        .select()
        .single();
      if (boardErr || !board) return err(boardErr?.message ?? 'Board insert failed', 500);

      const roles = ['owner', 'editor', 'commenter', 'viewer'];
      const tokens: Record<string, string> = {};
      for (const role of roles) {
        const { data: tok, error: tokErr } = await service
          .from('eval_tokens')
          .insert({ board_id: board.id, role })
          .select()
          .single();
        if (tokErr || !tok) return err(tokErr?.message ?? 'Token insert failed', 500);
        tokens[`${role}_token`] = tok.token;
      }

      await service.from('board_events').insert({
        board_id: board.id,
        kind: 'eval_session',
        detail: { label: 'Eval session created' },
      });

      return json({ board_id: board.id, ...tokens }, 201);
    }

    // All /api/boards routes require Authorization: Bearer <token>
    const boardMatch = path.match(/^\/api\/boards\/([0-9a-fA-F-]{36})(\/objects(\/[^\s]+)?)?$/);
    if (!boardMatch) return err('Not found', 404);
    const boardId = boardMatch[1];

    const auth = req.headers.get('Authorization') ?? '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) return err('Missing bearer token', 401);

    const { data: tokenRow } = await service
      .from('eval_tokens')
      .select('role, board_id')
      .eq('token', token)
      .maybeSingle();

    if (!tokenRow || tokenRow.board_id !== boardId) return err('Invalid token', 401);
    const role = tokenRow.role as string;

    const canWriteObjects = role === 'owner' || role === 'editor';
    const endsWithObjects = path.endsWith('/objects');
    const objId = boardMatch[3] ? boardMatch[3].slice(1) : null;

    if (req.method === 'GET' && endsWithObjects) {
      const { data, error } = await service
        .from('board_objects')
        .select('obj_id, type, x, y, w, h, text, color, data, deleted')
        .eq('board_id', boardId)
        .order('id');
      if (error) return err(error.message, 500);
      return json({
        objects: data
          .filter((o) => !o.deleted)
          .map((o) => ({ id: o.obj_id, type: o.type, x: o.x, y: o.y, w: o.w, h: o.h, text: o.text, color: o.color, ...o.data })),
      });
    }

    if (req.method === 'POST' && endsWithObjects) {
      if (!canWriteObjects) return err(`Role '${role}' cannot create objects`, 403);
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') return err('Invalid JSON body', 400);
      if (!body.type || !['sticky', 'rect', 'ellipse', 'text', 'connector', 'frame'].includes(body.type)) {
        return err('type must be one of sticky|rect|ellipse|text|connector|frame', 400);
      }
      const { data: existing } = await service
        .from('board_objects')
        .select('obj_id')
        .eq('board_id', boardId)
        .eq('obj_id', body.id ?? '')
        .maybeSingle();
      if (existing) return err('Object already exists', 409);

      const insert = {
        board_id: boardId,
        obj_id: body.id ?? crypto.randomUUID(),
        type: body.type,
        x: Number(body.x ?? 0),
        y: Number(body.y ?? 0),
        w: Number(body.w ?? 120),
        h: Number(body.h ?? 80),
        text: String(body.text ?? ''),
        color: String(body.color ?? (body.type === 'sticky' ? '#fde047' : '#ffffff')),
        data: body.data ?? {},
        updated_by: role,
      };
      const { data: created, error } = await service
        .from('board_objects')
        .insert(insert)
        .select()
        .single();
      if (error) return err(error.message, 500);
      await broadcast(service, boardId, 'upsert', [toShape(created)]);
      return json({ id: created.obj_id }, 201);
    }

    if ((req.method === 'PATCH' || req.method === 'PUT') && objId) {
      if (!canWriteObjects) return err(`Role '${role}' cannot update objects`, 403);
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') return err('Invalid JSON body', 400);
      const patch: Record<string, unknown> = { updated_by: role, updated_at: new Date().toISOString() };
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        if (key in body) patch[key] = Number(body[key]);
      }
      if ('text' in body) patch.text = String(body.text);
      if ('color' in body) patch.color = String(body.color);
      if ('data' in body) patch.data = body.data;
      if ('deleted' in body) patch.deleted = Boolean(body.deleted);

      const { data: updated, error } = await service
        .from('board_objects')
        .update(patch)
        .eq('board_id', boardId)
        .eq('obj_id', objId)
        .select()
        .single();
      if (error || !updated) return err(error?.message ?? 'Object not found', 404);
      await broadcast(service, boardId, 'upsert', [toShape(updated)]);
      return json({ id: updated.obj_id });
    }

    if (req.method === 'DELETE' && objId) {
      if (!canWriteObjects) return err(`Role '${role}' cannot delete objects`, 403);
      const { data: deleted, error } = await service
        .from('board_objects')
        .update({ deleted: true, updated_by: role, updated_at: new Date().toISOString() })
        .eq('board_id', boardId)
        .eq('obj_id', objId)
        .select()
        .single();
      if (error || !deleted) return err(error?.message ?? 'Object not found', 404);
      await broadcast(service, boardId, 'delete', [{ id: deleted.obj_id }]);
      return json({ id: deleted.obj_id });
    }

    return err('Not found', 404);
  } catch (e) {
    return err(e instanceof Error ? e.message : 'Internal error', 500);
  }
});

function toShape(row: Record<string, unknown>) {
  return {
    id: row.obj_id,
    type: row.type,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    text: row.text,
    color: row.color,
    data: row.data ?? {},
    updated_by: row.updated_by,
  };
}

// Push the change to every browser watching the board's realtime channel,
// so API edits appear live on the canvas.
async function broadcast(service: ReturnType<typeof createClient>, boardId: string, event: string, payload: unknown[]) {
  try {
    const channel = service.channel(`board:${boardId}`);
    await channel.subscribe();
    await channel.send({ type: 'broadcast', event: 'sync', payload: { event, objects: payload } });
    await channel.unsubscribe();
  } catch {
    // realtime broadcast is best-effort; persistence already committed
  }
}
