import { createHash, randomBytes } from 'node:crypto';
import { BlobPreconditionFailedError, get, put } from '@vercel/blob';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const MIRROR_ORIGIN = 'https://victhyuk-a.github.io';
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const EVENT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,127}$/i;
const MAX_EVENTS = 5000;
const MAX_BODY_LENGTH = 160_000;

function json(payload, status = 200) {
  return Response.json(payload, { status, headers: HEADERS });
}

function recordPath(code) {
  const digest = createHash('sha256').update(code).digest('hex');
  const scope = process.env.VERCEL_ENV === 'preview' ? 'preview' : 'production';
  return `${scope}/applied/${digest}.json`;
}

async function readRecord(path) {
  const blob = await get(path, { access: 'private', useCache: false });
  if (!blob) return null;
  return { ids: await new Response(blob.stream).json(), etag: blob.blob.etag };
}

function writeRecord(path, ids, etag) {
  return put(path, JSON.stringify(ids), {
    access: 'private',
    contentType: 'application/json',
    ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}),
  });
}

async function readChanges(request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_LENGTH) return null;
  try {
    const changes = JSON.parse(raw)?.changes;
    if (!Array.isArray(changes) || changes.length > MAX_EVENTS) return null;
    if (!changes.every((item) => typeof item?.id === 'string' && EVENT_ID_PATTERN.test(item.id) && typeof item.applied === 'boolean')) {
      return null;
    }
    return changes;
  } catch {
    return null;
  }
}

function mergeChanges(ids, changes) {
  const result = new Set(ids);
  for (const { id, applied } of changes) {
    if (applied) result.add(id);
    else result.delete(id);
  }
  return [...result];
}

async function handleRequest(request) {
  const method = request.method;
  if (!['GET', 'POST', 'PATCH'].includes(method)) {
    return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, POST, PATCH' } });
  }
  if (method !== 'GET' && !request.headers.get('content-type')?.startsWith('application/json')) {
    return json({ error: 'invalid_content_type' }, 415);
  }
  const code = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  if (method !== 'POST' && !CODE_PATTERN.test(code)) return json({ error: 'invalid_code' }, 401);

  try {
    if (method === 'GET') {
      const record = await readRecord(recordPath(code));
      return record ? json({ ids: record.ids }) : json({ error: 'code_not_found' }, 404);
    }

    const changes = await readChanges(request);
    if (!changes) return json({ error: 'invalid_changes' }, 400);

    if (method === 'POST') {
      const newCode = randomBytes(32).toString('base64url');
      const ids = mergeChanges([], changes);
      await writeRecord(recordPath(newCode), ids);
      return json({ code: newCode, ids }, 201);
    }

    const path = recordPath(code);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const current = await readRecord(path);
      if (!current) return json({ error: 'code_not_found' }, 404);
      const ids = mergeChanges(current.ids, changes);
      if (ids.length > MAX_EVENTS) return json({ error: 'record_limit' }, 409);
      if (ids.length === current.ids.length && ids.every((id, index) => id === current.ids[index])) return json({ ids });
      try {
        await writeRecord(path, ids, current.etag);
        return json({ ids });
      } catch (error) {
        if (!(error instanceof BlobPreconditionFailedError)) throw error;
      }
    }
    return json({ error: 'concurrent_update' }, 409);
  } catch (error) {
    console.error('Application records storage failed:', error.name);
    return json({ error: 'storage_unavailable' }, 503);
  }
}

async function fetch(request) {
  const fromMirror = request.headers.get('origin') === MIRROR_ORIGIN;
  if (request.method === 'OPTIONS' && !fromMirror) {
    return new Response(null, { status: 403, headers: HEADERS });
  }

  const response = request.method === 'OPTIONS'
    ? new Response(null, { status: 204, headers: HEADERS })
    : await handleRequest(request);
  response.headers.set('Vary', 'Origin');
  if (fromMirror) {
    response.headers.set('Access-Control-Allow-Origin', MIRROR_ORIGIN);
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }
  return response;
}

export default { fetch };
