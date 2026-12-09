const LOCAL_KEY = 'eventFinder.applied.v1';
const SYNC_KEY = 'eventFinder.appliedSync.v1';
const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const API_URL = window.location.origin === 'https://victhyuk-a.github.io'
  ? 'https://5wins-event.vercel.app/api/applied'
  : '/api/applied';

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Server sync remains available in the current session.
  }
}

async function request(method, code, changes) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(API_URL, {
      method,
      headers: {
        ...(code ? { Authorization: `Bearer ${code}` } : {}),
        ...(changes ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(changes ? { body: JSON.stringify({ changes }) } : {}),
      cache: 'no-store',
      signal: controller.signal,
    }).catch((error) => {
      if (error instanceof TypeError) throw new Error('저장 서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.');
      throw error;
    });
    const result = await response.json().catch(() => null);
    if (result?.error === 'code_not_found') throw new Error('동기화 코드를 찾을 수 없습니다.');
    if (result?.error === 'invalid_changes') throw new Error('기존 응모 기록을 읽을 수 없어 연결하지 못했습니다.');
    if (result?.error === 'storage_unavailable') throw new Error('저장 서버가 응답하지 않습니다. 잠시 후 다시 시도해 주세요.');
    if (!response.ok) throw new Error(`동기화 요청에 실패했습니다 (${response.status}). 잠시 후 다시 시도해 주세요.`);
    if (!Array.isArray(result?.ids)) throw new Error('동기화 기록을 읽지 못했습니다.');
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

export function createAppliedStore(onChange) {
  let local = readLocal(LOCAL_KEY, {});
  const stored = readLocal(SYNC_KEY, null);
  let device = CODE_PATTERN.test(stored?.code || '') ? stored : null;
  let active = null;
  let connecting = false;
  let lastSync = 0;
  let status = '';

  function notify(recordsChanged = false) {
    onChange(recordsChanged);
  }

  function has(id) {
    if (!device) return Object.hasOwn(local, id) && Boolean(local[id]);
    const pending = device.pending.find((entry) => entry.id === id);
    return pending ? pending.applied : device.ids.includes(id);
  }

  function sync(force = false) {
    if (active) return active;
    if (!device || (!force && !device.pending.length && Date.now() - lastSync < 30000)) {
      return Promise.resolve(true);
    }
    const connected = device;
    active = (async () => {
      try {
        status = '동기화 중…';
        notify();
        do {
          const sent = [...connected.pending];
          const { ids } = sent.length
            ? await request('PATCH', connected.code, sent)
            : await request('GET', connected.code);
          if (device !== connected) return false;
          const changed = ids.length !== connected.ids.length || ids.some((id, index) => id !== connected.ids[index]);
          connected.ids = ids;
          connected.pending = connected.pending.filter((entry) => !sent.includes(entry));
          writeLocal(SYNC_KEY, connected);
          notify(changed);
        } while (connected.pending.length);
        lastSync = Date.now();
        status = '서버에 동기화되었습니다.';
        return true;
      } catch {
        if (device === connected) status = '동기화하지 못했습니다. 연결이 돌아오면 다시 시도합니다.';
        return false;
      } finally {
        active = null;
        notify();
      }
    })();
    return active;
  }

  return {
    has,
    get code() { return device?.code || ''; },
    get status() { return status || (device ? '이 기기가 연결되어 있습니다.' : '이 기기에만 응모 기록을 저장하고 있습니다.'); },
    get busy() { return connecting; },
    set(id, applied) {
      if (!device) {
        if (applied) local[id] = { appliedAt: new Date().toISOString() };
        else delete local[id];
        writeLocal(LOCAL_KEY, local);
        notify(true);
        return;
      }
      device.pending = device.pending.filter((entry) => entry.id !== id);
      device.pending.push({ id, applied });
      writeLocal(SYNC_KEY, device);
      notify(true);
      sync();
    },
    sync,
    async connect(code = '') {
      if (connecting || device) return;
      if (code && !CODE_PATTERN.test(code)) {
        status = '코드를 다시 확인해 주세요.';
        notify();
        return;
      }
      connecting = true;
      status = '기존 응모 기록을 확인하는 중…';
      notify();
      try {
        const changes = Object.keys(local).filter((id) => local[id]).map((id) => ({ id, applied: true }));
        const result = code
          ? await request(changes.length ? 'PATCH' : 'GET', code, changes.length ? changes : undefined)
          : await request('POST', '', changes);
        if (!code && !CODE_PATTERN.test(result.code || '')) throw new Error('동기화 코드를 받지 못했습니다.');
        device = { code: code || result.code, ids: result.ids, pending: [] };
        writeLocal(SYNC_KEY, device);
        const pendingLocal = Object.keys(local).filter((id) => local[id] && !result.ids.includes(id));
        local = {};
        writeLocal(LOCAL_KEY, local);
        if (pendingLocal.length) {
          device.pending = pendingLocal.map((id) => ({ id, applied: true }));
          writeLocal(SYNC_KEY, device);
        }
        lastSync = Date.now();
        status = '서버에 동기화되었습니다.';
        if (device.pending.length) sync();
        notify(true);
      } catch (error) {
        status = error.name === 'AbortError' ? '서버 응답이 늦습니다. 다시 시도해 주세요.' : error.message;
      } finally {
        connecting = false;
        notify();
      }
    },
    disconnect() {
      if (!device || active || device.pending.length) {
        status = '보낼 기록이 남아 있습니다. 동기화한 뒤 연결을 해제해 주세요.';
        notify();
        return;
      }
      device = null;
      writeLocal(SYNC_KEY, null);
      status = '';
      notify(true);
    },
  };
}
