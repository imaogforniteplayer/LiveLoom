import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';

/** A stand-in for the parts of Supabase that LiveLoom calls. Mirrors the rules in migration 0002. */
export async function fakeSupabase(opts: { confirmEmail?: boolean } = {}) {
  const users = new Map<
    string,
    { id: string; email: string; password: string; identities: { provider: string }[] }
  >();
  const tokens = new Map<string, string>(); // access or refresh token -> user id
  const codes = new Map<string, { challenge: string; user: string; provider: string }>();
  const overlays = new Map<string, any>();
  const workspaces = new Map<string, any>();
  const log: string[] = [];
  let expiresIn = 3600;

  const session = (
    u: { id: string; email: string; identities: { provider: string }[] },
    provider?: string,
  ) => {
    const access = `acc-${randomUUID()}`,
      refresh = `ref-${randomUUID()}`;
    tokens.set(access, u.id);
    tokens.set(refresh, u.id);
    return {
      access_token: access,
      refresh_token: refresh,
      expires_in: expiresIn,
      expires_at: Math.floor(Date.now() / 1000) + expiresIn,
      user: { id: u.id, email: u.email, identities: u.identities },
      ...(provider ? { provider_token: `prov-${provider}` } : {}),
    };
  };
  const level = (id: string) =>
    users.get(id)!.identities.some((i) => ['twitch', 'google', 'custom:tiktok'].includes(i.provider))
      ? 'connected'
      : 'basic';
  const send = (
    res: ServerResponse,
    status: number,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    res.writeHead(status, {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      ...headers,
    });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url!, 'http://x');
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    log.push(`${req.method} ${url.pathname}${url.search}`);
    const p = url.pathname;
    if (req.method === 'OPTIONS')
      return send(res, 204, undefined, {
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      });
    if (!req.headers.apikey) return send(res, 401, { message: 'No API key' });
    const bearer = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
    const me = tokens.get(bearer);

    if (p === '/auth/v1/signup') {
      if ([...users.values()].some((u) => u.email === body.email))
        return send(res, 422, { msg: 'User already registered' });
      if (String(body.password).length < 8)
        return send(res, 422, { msg: 'Password should be at least 8 characters.' });
      const u = {
        id: randomUUID(),
        email: body.email,
        password: body.password,
        identities: [{ provider: 'email' }],
      };
      users.set(u.id, u);
      return send(res, 200, opts.confirmEmail ? { id: u.id, email: u.email } : session(u));
    }
    if (p === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const u = [...users.values()].find((x) => x.email === body.email && x.password === body.password);
        return u
          ? send(res, 200, session(u))
          : send(res, 400, { error_description: 'Invalid login credentials' });
      }
      if (grant === 'pkce') {
        const c = codes.get(body.auth_code);
        codes.delete(body.auth_code);
        const challenge = createHash('sha256')
          .update(body.code_verifier ?? '')
          .digest('base64url');
        if (!c || c.challenge !== challenge)
          return send(res, 400, { error_description: 'invalid flow state' });
        return send(res, 200, session(users.get(c.user)!, c.provider));
      }
      if (grant === 'refresh_token') {
        const id = tokens.get(body.refresh_token);
        if (!id || !String(body.refresh_token).startsWith('ref-'))
          return send(res, 400, { error_description: 'Invalid Refresh Token' });
        return send(res, 200, session(users.get(id)!));
      }
    }
    if (p === '/auth/v1/user') {
      if (!me) return send(res, 401, { msg: 'invalid JWT' });
      const u = users.get(me)!;
      return send(res, 200, { id: u.id, email: u.email, identities: u.identities });
    }
    if (p === '/auth/v1/user/identities/authorize') {
      if (!me) return send(res, 401, { msg: 'invalid JWT' });
      const q = new URLSearchParams(url.search);
      q.delete('skip_http_redirect');
      q.set('linking_user', me);
      return send(res, 200, { url: `http://${req.headers.host}/auth/v1/authorize?${q}` });
    }
    if (p === '/auth/v1/logout') {
      tokens.delete(bearer);
      return send(res, 204);
    }
    if (p.startsWith('/rest/v1/')) {
      const rpc = p.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
      if (rpc === 'get_overlay') {
        const o = overlays.get(body.p_id);
        const ok = o && /^[A-Za-z0-9_-]{16,64}$/.test(body.p_key) && o.link_key === body.p_key;
        return send(
          res,
          200,
          ok ? { document: o.document, bundle: o.bundle, updatedAt: o.updated_at } : null,
        );
      }
      if (!me) return send(res, 401, { message: 'JWT required' });
      if (rpc === 'my_level') {
        const l = level(me);
        return send(res, 200, {
          level: l,
          overlays: [...overlays.values()].filter((o) => o.owner_id === me).length,
          overlayLimit: l === 'connected' ? 25 : 3,
          ruleLimit: l === 'connected' ? 100 : 10,
          customCss: l === 'connected',
        });
      }
      const table = p.replace('/rest/v1/', '');
      const store = table === 'overlays' ? overlays : table === 'workspaces' ? workspaces : null;
      if (!store) return send(res, 404, { message: 'no such table' });
      const key = table === 'overlays' ? 'id' : 'owner_id';
      const filter = (url.searchParams.get(key) ?? '').replace(/^eq\./, '');
      if (req.method === 'GET') {
        const rows = [...store.values()].filter((r) => r.owner_id === me && (!filter || r[key] === filter));
        return send(res, 200, rows);
      }
      if (req.method === 'POST') {
        const rows = Array.isArray(body) ? body : [body];
        for (const r of rows) {
          if (r.owner_id !== me)
            return send(res, 403, { message: 'new row violates row-level security policy' });
          const existing = store.get(r[key]);
          if (existing && existing.owner_id !== me) return send(res, 403, { message: 'row-level security' });
          if (table === 'overlays') {
            if (
              !existing &&
              [...overlays.values()].filter((o) => o.owner_id === me).length >=
                (level(me) === 'connected' ? 25 : 3)
            )
              return send(res, 400, { message: 'overlay limit reached for this account level' });
            if (r.document?.css && level(me) !== 'connected')
              return send(res, 400, { message: 'custom CSS needs a connected account' });
          }
          if (table === 'workspaces' && r.data?.rules?.length > (level(me) === 'connected' ? 100 : 10))
            return send(res, 400, { message: 'rule limit reached for this account level' });
          store.set(r[key], { ...existing, ...r, updated_at: new Date().toISOString() });
        }
        return send(res, 201);
      }
      if (req.method === 'PATCH' || req.method === 'DELETE') {
        const byOwner = url.searchParams.get('owner_id')?.replace(/^eq\./, '');
        if (req.method === 'PATCH' && table === 'overlays' && byOwner) {
          if (byOwner !== me) return send(res, 204);
          for (const [id, r] of store) if (r.owner_id === me) store.set(id, { ...r, ...body });
          return send(res, 204);
        }
        const row = store.get(filter);
        if (!row || row.owner_id !== me) return send(res, 204);
        if (req.method === 'DELETE') store.delete(filter);
        else store.set(filter, { ...row, ...body });
        return send(res, 204);
      }
    }
    return send(res, 404, { message: 'not found' });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return {
    url,
    log,
    overlays,
    workspaces,
    users,
    setExpiresIn: (s: number) => (expiresIn = s),
    /** What the platform's sign-in page does: the person approves, and Supabase redirects back with a code. */
    approve(authorizeUrl: string, provider?: string, email = `${provider}-user@example.test`) {
      const q = new URL(authorizeUrl).searchParams;
      let u = q.get('linking_user')
        ? users.get(q.get('linking_user')!)
        : [...users.values()].find((x) => x.email === email);
      if (!u) {
        u = { id: randomUUID(), email, password: '', identities: [] };
        users.set(u.id, u);
      }
      const prov = q.get('provider') ?? provider ?? 'twitch';
      if (!u.identities.some((i) => i.provider === prov)) u.identities.push({ provider: prov });
      const code = `code-${randomUUID()}`;
      codes.set(code, { challenge: q.get('code_challenge')!, user: u.id, provider: prov });
      return `${q.get('redirect_to')}?code=${code}`;
    },
    close: () => new Promise<void>((r) => (server.closeAllConnections(), server.close(() => r()))),
  };
}
