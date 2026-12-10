import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { BlobPreconditionFailedError, get, put } from '@vercel/blob';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const MIRROR_ORIGIN = 'https://victhyuk-a.github.io';
const SECRET = '[A-Za-z0-9_-]{43}';
const PROFILE_CODE = new RegExp('^' + SECRET + '$');
const WORKER_TOKEN = new RegExp('^([a-f0-9]{64})\\.(' + SECRET + ')$');
const CLAIM_TOKEN = new RegExp('^pc\\.(' + SECRET + ')$');
const DIGEST = /^[a-f0-9]{64}$/;
const SCOPE = process.env.VERCEL_ENV === 'preview' ? 'preview' : 'production';
const KEEP_DAYS = 90;
const DAY = 86400000;
const MAX_BODY = 64000;
const MAX_RESULTS = 500;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const resultPath = (profile) => SCOPE + '/gmail-results/' + profile + '.json';
const profilePath = (profile) => SCOPE + '/applied/' + profile + '.json';
const claimPath = (digest) => SCOPE + '/gmail-claims/' + digest + '.json';
const respond = (body, status = 200) => Response.json(body, { status, headers: HEADERS });

async function read(path) {
  const got = await get(path, { access: 'private', useCache: false });
  if (!got) return null;
  return { record: await new Response(got.stream).json(), etag: got.blob.etag };
}

function write(path, record, current) {
  return put(path, JSON.stringify(record), {
    access: 'private',
    contentType: 'application/json',
    ...(current ? { allowOverwrite: true, ifMatch: current.etag } : {}),
  });
}

function normalize(value, limit) {
  if (typeof value !== 'string' || value.length > limit) return '';
  return value.normalize('NFC').trim();
}

function cleanResults(payload, now) {
  if (!Array.isArray(payload) || payload.length > 50) return null;
  const cleaned = [];
  for (const item of payload) {
    const title = normalize(item?.title, 200);
    const organizer = normalize(item?.organizer, 150);
    const stage = item?.stage;
    const date = typeof item?.receivedAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(item.receivedAt)
      ? Date.parse(item.receivedAt) : NaN;
    if (!title || !organizer || !['won', 'lost'].includes(stage) || !Number.isFinite(date) ||
        date < now - KEEP_DAYS * DAY || date > now + 5 * 60 * 1000) return null;
    const receivedAt = new Date(date).toISOString();
    const id = hash(JSON.stringify([title, organizer, stage, receivedAt]));
    cleaned.push({ id, title, organizer, stage, receivedAt });
  }
  return cleaned;
}

function recent(results, time) {
  return (results ?? []).filter((item) => Date.parse(item.receivedAt) >= time - KEEP_DAYS * DAY);
}

async function handleWorker(request, bearer) {
  const claim = CLAIM_TOKEN.exec(bearer);
  if (claim) {
    const digest = hash(claim[1]);
    const grant = (await read(claimPath(digest)))?.record;
    if (!grant || !DIGEST.test(grant.profile) || grant.expiresAt < Date.now()) return respond({ error: 'unauthorized' }, 401);
    const current = (await read(resultPath(grant.profile)))?.record;
    if (current?.workerHash !== digest) return respond({ error: 'unauthorized' }, 401);
    return respond({ workerToken: grant.profile + '.' + claim[1] });
  }
  const credentials = WORKER_TOKEN.exec(bearer);
  if (!credentials) return respond({ error: 'unauthorized' }, 401);

  const [, profile, secret] = credentials;
  const path = resultPath(profile);
  const digest = Buffer.from(hash(secret), 'hex');
  const authenticate = (record) => {
    const expected = Buffer.from(record?.workerHash ?? '', 'hex');
    return expected.length === digest.length && timingSafeEqual(expected, digest);
  };
  const initial = await read(path);
  if (!authenticate(initial?.record)) return respond({ error: 'unauthorized' }, 401);

  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return respond({ error: 'invalid_content_type' }, 415);
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY) return respond({ error: 'too_large' }, 413);
  const body = await request.text();
  if (body.length > MAX_BODY) return respond({ error: 'too_large' }, 413);
  const now = Date.now();
  let incoming;
  try {
    const requestData = JSON.parse(body);
    if (requestData.probe === true) return respond({ ok: true });
    incoming = cleanResults(requestData.results, now);
  } catch {
    return respond({ error: 'invalid_results' }, 400);
  }
  if (!incoming) return respond({ error: 'invalid_results' }, 400);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const current = attempt === 0 ? initial : await read(path);
    if (!authenticate(current?.record)) return respond({ error: 'unauthorized' }, 401);
    const merged = new Map(recent(current.record.results, now).map((item) => [item.id, item]));
    incoming.forEach((item) => merged.set(item.id, item));
    const results = [...merged.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)).slice(0, MAX_RESULTS);
    try {
      await write(path, { ...current.record, results, checkedAt: new Date(now).toISOString() }, current);
      return respond({ ok: true, count: incoming.length });
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError)) throw error;
    }
  }
  return respond({ error: 'concurrent_update' }, 409);
}

async function handleProfile(request, bearer) {
  const method = request.method;
  if (!PROFILE_CODE.test(bearer)) return respond({ error: 'unauthorized' }, 401);
  const profile = hash(bearer);
  const path = resultPath(profile);
  const current = await read(path);

  if (method === 'GET') {
    if (!current?.record.workerHash) return respond({ linked: false, results: [] });
    return respond({ linked: true, checkedAt: current.record.checkedAt, results: recent(current.record.results, Date.now()) });
  }

  if (!(await read(profilePath(profile)))) return respond({ error: 'unknown_profile' }, 404);
  if (method === 'DELETE' && !current) return respond({ linked: false });

  const enabled = method === 'PUT';
  let setupHash = '';
  if (enabled && request.headers.get('content-type')?.startsWith('application/json')) {
    const setup = await request.json().catch(() => null);
    if (!DIGEST.test(setup?.setupHash || '')) return respond({ error: 'invalid_pc_request' }, 400);
    setupHash = setup.setupHash;
  }
  const secret = enabled && !setupHash ? randomBytes(32).toString('base64url') : '';
  const record = enabled
    ? { workerHash: setupHash || hash(secret), checkedAt: current?.record.checkedAt ?? null, results: recent(current?.record.results, Date.now()) }
    : { workerHash: '', checkedAt: null, results: [] };
  try {
    if (setupHash) await write(claimPath(setupHash), { profile, expiresAt: Date.now() + 15 * 60 * 1000 }, null);
    await write(path, record, current);
  } catch (error) {
    if (!(error instanceof BlobPreconditionFailedError)) throw error;
    return respond({ error: 'concurrent_update' }, 409);
  }
  if (!enabled) return respond({ linked: false });
  return respond(setupHash ? { linked: true } : { workerToken: profile + '.' + secret }, 201);
}

async function fetch(request) {
  const method = request.method;
  const origin = request.headers.get('origin');
  const mirror = origin === MIRROR_ORIGIN;
  const own = new URL(request.url).origin;
  let response;
  if (origin && origin !== own && !mirror) {
    response = respond({ error: 'invalid_origin' }, 403);
  } else if (method === 'OPTIONS') {
    response = new Response(null, { status: 204, headers: HEADERS });
  } else if (!['GET', 'PUT', 'DELETE', 'POST'].includes(method)) {
    response = respond({ error: 'method_not_allowed' }, 405);
  } else {
    const bearer = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    try {
      response = method === 'POST' ? await handleWorker(request, bearer) : await handleProfile(request, bearer);
    } catch (error) {
      console.error('Private Gmail results operation failed:', error.name);
      response = respond({ error: 'storage_unavailable' }, 503);
    }
  }
  response.headers.set('Vary', 'Origin');
  if (mirror) {
    response.headers.set('Access-Control-Allow-Origin', MIRROR_ORIGIN);
    response.headers.set('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  }
  return response;
}

export default { fetch };

