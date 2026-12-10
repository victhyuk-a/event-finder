const endpoint = window.location.origin === 'https://victhyuk-a.github.io'
  ? 'https://5wins-event.vercel.app/api/gmail-results'
  : '/api/gmail-results';

export async function requestGmailResults(code, method = 'GET', setupHash = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint, {
      method,
      headers: { Authorization: 'Bearer ' + code, ...(setupHash ? { 'Content-Type': 'application/json' } : {}) },
      ...(setupHash ? { body: JSON.stringify({ setupHash }) } : {}),
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Gmail result service returned ' + response.status);
    return response.json();
  } finally {
    clearTimeout(timer);
  }
}

// The scheduled job uses a separate credential with permission to send results only.
export function downloadGmailConnection(workerToken) {
  if (!/^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/.test(workerToken)) throw new Error('Missing connection token');
  const content = JSON.stringify({ workerToken });
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '5wins-gmail-connection.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const exact = (value) => typeof value === 'string' ? value.normalize('NFC').trim() : '';
const keyOf = (value) => JSON.stringify([exact(value.title), exact(value.organizer)]);
const kstDate = (timestamp) => {
  const time = Date.parse(timestamp);
  return Number.isFinite(time) ? new Date(time + 9 * 3600000).toISOString().slice(0, 10) : '';
};

export function matchGmailResults(entries, results) {
  const byKey = new Map();
  for (const entry of entries) {
    if (entry.stage !== 'submitted' || !exact(entry.title) || !exact(entry.organizer)) continue;
    const key = keyOf(entry);
    const same = byKey.get(key) ?? [];
    same.push(entry);
    byKey.set(key, same);
  }

  const byEntry = new Map();
  for (const result of results) {
    if (!result || !['won', 'lost'].includes(result.stage) || typeof result.id !== 'string' ||
        !exact(result.title) || !exact(result.organizer)) continue;
    const matches = byKey.get(keyOf(result));
    const resultOn = kstDate(result.receivedAt);
    if (matches?.length !== 1 || !resultOn || (matches[0].appliedOn && resultOn < matches[0].appliedOn)) continue;
    const entry = matches[0];
    const rows = byEntry.get(entry.id) ?? [];
    rows.push({ entry, result, resultOn });
    byEntry.set(entry.id, rows);
  }

  const updated = [];
  for (const rows of byEntry.values()) {
    if (new Set(rows.map(({ result }) => result.stage)).size > 1) continue;
    rows.sort((a, b) => b.result.receivedAt.localeCompare(a.result.receivedAt));
    const { entry, result, resultOn } = rows[0];
    if (entry.gmailResultId === result.id) continue;
    updated.push({ ...entry, stage: result.stage, resultOn, gmailResultId: result.id });
  }
  return updated;
}

