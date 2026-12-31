// 기록을 내 GitHub의 비공개 보관함(meomureum-data)에 맞춰 두는 동기화
const API = 'https://api.github.com';
export const REPO = 'meomureum-data';
export const LISTS = ['prayers', 'logs', 'times', 'verses'];

// 같은 id는 나중에 고친 쪽을 남긴다. 지운 기록도 표시만 남겨 두어 되살아나지 않는다.
export function merge(a, b) {
  const out = {};
  for (const k of LISTS) {
    const map = new Map();
    for (const x of [...(a[k] || []), ...(b[k] || [])]) {
      const old = map.get(x.id);
      if (!old || (x.updatedAt || 0) > (old.updatedAt || 0)) map.set(x.id, x);
    }
    out[k] = [...map.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  }
  const newer = (b.runningAt || 0) > (a.runningAt || 0) ? b : a;
  out.running = newer.running || null;
  out.runningAt = newer.runningAt || 0;
  return out;
}

const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(key => [key, x[key]])) : x);
export const same = (a, b) => canon(a) === canon(b);

export class SyncError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function call(key, path, opts = {}) {
  try {
    return await fetch(API + path, {
      ...opts, cache: 'no-store',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', ...opts.headers },
    });
  } catch { throw new SyncError(0, '인터넷에 연결되어 있지 않아요.'); }
}

function fail(res) {
  if (res.status === 401) return new SyncError(401, '열쇠가 맞지 않거나 기간이 끝났어요.');
  if (res.status === 403) return new SyncError(403, '열쇠에 저장 권한(Contents: Read and write)이 없어요.');
  return new SyncError(res.status, `동기화하지 못했어요. (${res.status})`);
}

export async function findRepo(key) {
  const me = await call(key, '/user');
  if (!me.ok) throw fail(me);
  const name = `${(await me.json()).login}/${REPO}`;
  const res = await call(key, `/repos/${name}`);
  if (res.status === 404) throw new SyncError(404, `${REPO} 보관함을 찾지 못했어요. 보관함을 만들고, 열쇠를 만들 때 그 보관함을 골라 주세요.`);
  if (!res.ok) throw fail(res);
  if (!(await res.json()).private) throw new SyncError(0, '보관함이 공개(Public) 상태예요. 비공개(Private)로 바꿔 주세요.');
  return name;
}

const toB64 = s => btoa(Array.from(new TextEncoder().encode(s), c => String.fromCharCode(c)).join(''));
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

async function read(key, repo) {
  const path = `/repos/${repo}/contents/data.json`;
  const res = await call(key, path);
  if (res.status === 404) return { data: {}, sha: null };
  if (!res.ok) throw fail(res);
  const meta = await res.json();
  // 1MB가 넘으면 본문이 비어 오므로 원문을 따로 받는다
  if (meta.content) return { data: JSON.parse(fromB64(meta.content)), sha: meta.sha };
  const raw = await call(key, path, { headers: { Accept: 'application/vnd.github.raw' } });
  if (!raw.ok) throw fail(raw);
  return { data: await raw.json(), sha: meta.sha };
}

// 가져와 합치고, 보관함에 없는 내용이 있으면 올린다. getLocal은 항상 최신 기록을 돌려준다.
export async function syncOnce(key, repo, getLocal, apply) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, sha } = await read(key, repo);
    const merged = merge(getLocal(), data);
    apply(merged);
    if (sha && same(merged, merge(data, {}))) return;
    const res = await call(key, `/repos/${repo}/contents/data.json`, {
      method: 'PUT',
      body: JSON.stringify({ message: '기록 동기화', content: toB64(JSON.stringify(merged)), ...(sha && { sha }) }),
    });
    if (res.ok) return;
    if (res.status !== 409 && res.status !== 422) throw fail(res);
  }
  throw new SyncError(409, '다른 기기에서 저장 중이에요. 잠시 뒤 다시 맞출게요.');
}
