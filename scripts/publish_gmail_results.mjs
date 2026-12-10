import { createHash, randomBytes } from 'node:crypto';
import { readFile, readdir, stat, mkdir, unlink, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { join } from 'node:path';

const HOME_DIR = homedir();
const PRIVATE_DIR = join(HOME_DIR, '.codex', 'private', '5wins');
const PAIRED_KEY = join(PRIVATE_DIR, 'gmail-worker.json');
const PENDING_KEY = join(PRIVATE_DIR, 'gmail-pending.json');
const DOWNLOADS = join(HOME_DIR, 'Downloads');
const NAME = /^5wins-gmail-connection(?: \(\d+\))?\.json$/;
const ENTRY = /^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/;
const URL = 'https://5wins-event.vercel.app/api/gmail-results';

async function candidates() {
  const paths = [PAIRED_KEY];
  try {
    const files = await readdir(DOWNLOADS, { withFileTypes: true });
    paths.push(...files.filter((file) => file.isFile() && NAME.test(file.name)).map((file) => join(DOWNLOADS, file.name)));
  } catch {
    // Downloads is optional when a previously paired key is available.
  }
  const entries = await Promise.all(paths.map(async (path) => {
    try {
      const info = await stat(path);
      if (!info.isFile() || info.size > 1024) return null;
      const data = JSON.parse(await readFile(path, 'utf8'));
      return ENTRY.test(data?.workerToken) ? { token: data.workerToken, path, mtime: info.mtimeMs } : null;
    } catch {
      return null;
    }
  }));
  return entries.filter(Boolean).sort((a, b) => b.mtime - a.mtime);
}

async function readResults() {
  let input = '';
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    input += line + '\n';
    if (input.length > 60000) throw new Error('입력 크기 제한을 넘었습니다.');
  }
  const rows = JSON.parse(input);
  if (!Array.isArray(rows) || rows.length > 50) throw new Error('결과를 50건 이하 JSON 배열로 입력해 주세요.');
  return rows.map(({ title, organizer, stage, receivedAt }) => ({ title, organizer, stage, receivedAt }));
}

async function main() {
  if (process.argv.includes('--prepare')) {
    const secret = randomBytes(32).toString('base64url');
    await mkdir(PRIVATE_DIR, { recursive: true, mode: 0o700 });
    await writeFile(PENDING_KEY, JSON.stringify({ secret }), { mode: 0o600 });
    const setupHash = createHash('sha256').update(secret).digest('hex');
    console.log('https://5wins-event.vercel.app/?gmailSetup=' + setupHash + '#contests');
    return;
  }
  if (process.argv.includes('--claim')) {
    const data = JSON.parse(await readFile(PENDING_KEY, 'utf8'));
    if (!/^[A-Za-z0-9_-]{43}$/.test(data?.secret || '')) throw new Error('유효한 PC 연결 요청이 없습니다.');
    const response = await fetch(URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer pc.' + data.secret },
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error('PC 연결 요청이 승인되지 않았거나 만료되었습니다 (' + response.status + ').');
    const result = await response.json();
    if (!ENTRY.test(result?.workerToken || '') || !result.workerToken.endsWith('.' + data.secret)) {
      throw new Error('PC 연결 응답이 올바르지 않습니다.');
    }
    await writeFile(PAIRED_KEY, JSON.stringify({ workerToken: result.workerToken }), { mode: 0o600 });
    await unlink(PENDING_KEY);
    console.log('PC Gmail 결과 전송 연결 완료');
    return;
  }
  const keys = await candidates();
  if (!keys.length) {
    throw new Error('PC에 Gmail 연결 파일이 없습니다. Vercel 사이트에서 연결 파일을 내려받아 주세요.');
  }
  const probe = process.argv.includes('--check');
  const results = probe ? [] : await readResults();
  for (const key of keys) {
    const response = await fetch(URL, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(probe ? { probe: true } : { results }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 401) continue;
    if (!response.ok) throw new Error('비공개 결과 전송이 실패했습니다 (' + response.status + ').');
    if (key.path !== PAIRED_KEY) {
      try {
        await mkdir(PRIVATE_DIR, { recursive: true, mode: 0o700 });
        await writeFile(PAIRED_KEY, JSON.stringify({ workerToken: key.token }), { mode: 0o600 });
      } catch {
        // The successful download can still be used on the next run.
      }
    }
    console.log(probe ? 'Gmail 결과 연결 확인 완료' : 'Gmail 결과 전송 완료 · ' + results.length + '건');
    return;
  }
  throw new Error('연결 파일이 만료되었거나 철회되었습니다. 사이트에서 다시 연결해 주세요.');
}

try {
  await main();
} catch (error) {
  console.error(error instanceof SyntaxError ? '결과 JSON 형식을 확인해 주세요.' : error.message);
  process.exitCode = 1;
}

