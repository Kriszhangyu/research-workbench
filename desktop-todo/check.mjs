import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import { stat, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { blank, dueNotices, replaceSnapshot } from './core.mjs';

const port = await new Promise(resolve => {
  const test = createServer().listen(0, '127.0.0.1', () => {
    const { port } = test.address(); test.close(() => resolve(port));
  });
});
const directory = await mkdtemp(join(tmpdir(), 'workbench-edge-check-'));
const env = { ...process.env, WORKBENCH_TODO_HOME: directory, WORKBENCH_TODO_PORT: String(port) };
const proc = spawn(process.execPath, [fileURLToPath(new URL('bridge.mjs', import.meta.url))], { env, stdio: 'ignore' });
const clock = Date.parse('2026-12-02T09:29:00+08:00');
const fixed = blank();
const signedIn = true;
const space = 'a'.repeat(64);
const fixedTask = { id: 'one', title: '固定时间验证', endAt: '2026-12-02T10:00' };
replaceSnapshot(fixed, { space, signedIn, tasks: [fixedTask] });
assert.equal(dueNotices(fixed, clock).length, 0);
assert.equal(dueNotices(fixed, clock + 60_000).length, 1);
assert.equal(dueNotices(fixed, clock + 32 * 60_000).length, 0);

try {
  const base = `http://127.0.0.1:${port}`;
  let token;
  for (let i = 0; i < 40; i++) {
    try {
      token = (await readFile(join(directory, 'pairing-token'), 'utf8')).trim();
      if ((await fetch(base + '/state', { headers: { Authorization: `Bearer ${token}` } })).ok) break;
    } catch { /* Startup may take a moment. */ }
    await wait(50);
  }
  assert.equal((await fetch(base + '/state')).status, 401);
  const request = async (path, data) => {
    const res = await fetch(base + path, { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(data ? { method: 'POST', body: JSON.stringify(data) } : {}) });
    const body = await res.json();
    assert.equal(res.status, 200, body.error); return body;
  };
  const due = offset => new Date(Date.now() + (480 + offset) * 60_000).toISOString().slice(0, 16);
  const task = { id: 'one', title: '提醒验证', endAt: due(19), showProgress: true };
  await request('/sync', { space, signedIn, tasks: [task] });
  assert.equal((await request('/notices', {})).notices.length, 1);
  assert.equal((await request('/notices', {})).notices.length, 0);
  task.endAt = due(21);
  await request('/sync', { space, signedIn, tasks: [task] });
  assert.equal((await request('/notices', {})).notices.length, 1);
  const account = 'research-workbench.last-account.v1';
  const key = 'daily-phd-research-workbench.v1.account.test';
  const origin = 'https://kriszhangyu.github.io';
  const local = new Map([[account, 'test'], [key, JSON.stringify({ projects: [{ id: 'untouched' }], tasks: [task] })]]);
  const browserSpace = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(origin + '/' + key))).toString('hex');
  await request('/sync', { space: browserSpace, signedIn, tasks: [task] });
  const edit = await request('/queue', { kind: 'edit', task: task.id, fields: { title: 'Edited on desktop', quadrant: 'important', progress: 45, showProgress: false } });
  const added = await request('/queue', { kind: 'add', fields: { title: 'Added on desktop', note: '时间与提醒也应同步', quadrant: 'urgent', priority: 5,
    startAt: '2026-12-03T09:00', endAt: '2026-12-03T10:00', progress: 35, showProgress: true, remind: false } });
  const queuedTask = (await request('/state')).tasks.find(item => item.id === added.id);
  assert.deepEqual({ title: queuedTask.title, note: queuedTask.note, quadrant: queuedTask.quadrant, priority: queuedTask.priority,
    startAt: queuedTask.startAt, endAt: queuedTask.endAt, progress: queuedTask.progress, showProgress: queuedTask.showProgress, remind: queuedTask.remind },
    { title: 'Added on desktop', note: '时间与提醒也应同步', quadrant: 'urgent', priority: 5,
      startAt: '2026-12-03T09:00', endAt: '2026-12-03T10:00', progress: 35, showProgress: true, remind: false });
  assert.equal((await request('/state')).tasks[0].title, 'Edited on desktop');
  const waitingAdd = await request('/sync', { space: browserSpace, signedIn, tasks: [task], ack: [edit.id] });
  assert.equal(waitingAdd.operations.length, 1);
  assert.equal(waitingAdd.operations[0].kind, 'add');
  assert.equal((await request('/state')).pending, 2);
  const webpage = JSON.parse(local.get(key));
  webpage.tasks[0].note = 'Edited on website';
  local.set(key, JSON.stringify(webpage));
  const content = await readFile(new URL('./extension/content.js', import.meta.url), 'utf8');
  let storageEvents = 0;
  const sync = runInNewContext(content + '\nsync', {
    TextEncoder, crypto: webcrypto, location: { origin, href: origin + '/research-workbench/' },
    localStorage: { getItem: name => local.get(name) ?? null, setItem: (name, value) => local.set(name, value) },
    chrome: { runtime: { id: 'test-extension', sendMessage: message => request('/sync', message.payload) } },
    navigator: { locks: { request: (name, options, callback) => callback({}) } },
    window: { addEventListener() {}, dispatchEvent() { storageEvents++; } }, StorageEvent: class {}, setInterval() {},
  });
  for (let attempt = 0; attempt < 25 && (await request('/state')).pending; attempt++) await wait(20);
  assert.equal((await request('/state')).pending, 0);
  const browserTask = JSON.parse(local.get(key)).tasks[0];
  assert.equal(browserTask.title, 'Edited on desktop');
  assert.equal(browserTask.progress, 45);
  assert.equal(browserTask.showProgress, false);
  assert.equal(browserTask.note, 'Edited on website');
  const addedBrowserTask = JSON.parse(local.get(key)).tasks.find(item => item.title === 'Added on desktop');
  assert.ok(addedBrowserTask);
  assert.equal(addedBrowserTask.startAt, '2026-12-03T09:00');
  assert.equal(addedBrowserTask.endAt, '2026-12-03T10:00');
  assert.equal(addedBrowserTask.progress, 35);
  assert.equal(addedBrowserTask.showProgress, true);
  assert.equal(addedBrowserTask.remind, false);
  assert.equal((await request('/state')).tasks[0].note, browserTask.note);
  assert.equal(storageEvents, 1);
  assert.equal(JSON.parse(local.get(key)).projects[0].id, 'untouched');
  const statePath = join(directory, 'desktop-state.json');
  const written = (await stat(statePath)).mtimeMs;
  await wait(30);
  await sync();
  assert.equal((await stat(statePath)).mtimeMs, written);
  await request('/sync', { space, signedIn, tasks: [task] });
  const result = await request('/queue', { kind: 'complete', task: task.id });
  assert.equal((await request('/state')).tasks[0].pendingComplete, true);
  task.completed = '2026-12-02';
  await request('/sync', { space, signedIn, tasks: [task], ack: [result.id] });
  assert.equal((await request('/state')).pending, 0);
  await request('/preferences', { hidden: true, opacity: 57 });
  assert.deepEqual((await request('/state')).preferences, { hidden: true, opacity: 57, reminders: true });

  const mcp = spawn(process.execPath, [fileURLToPath(new URL('mcp.mjs', import.meta.url))], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  let stdout = '';
  mcp.stdout.on('data', chunk => { stdout += chunk; });
  mcp.stdin.end([
    { method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'tools/list' },
    { method: 'tools/call', params: { name: 'propose_todo', arguments: { title: '识别出的草稿' } } },
    { method: 'tools/call', params: { name: 'summarize_todos', arguments: { period: 'month' } } },
  ].map((msg, id) => JSON.stringify({ jsonrpc: '2.0', id, ...msg })).join('\n') + '\n');
  assert.equal(await new Promise(resolve => mcp.on('close', resolve)), 0);
  const replies = stdout.trim().split('\n').map(JSON.parse);
  assert.equal(replies.length, 4);
  assert.equal(replies[1].result.tools.length, 3);
  assert.ok(!replies[2].result.isError && !replies[3].result.isError);
  const pending = await request('/state');
  assert.equal(pending.pending, 0);
  assert.equal(pending.drafts.length, 1);
  await request('/resolve-draft', { id: pending.drafts[0].id, accept: true });
  assert.equal((await request('/state')).pending, 1);
  await request('/sync', { space: 'b'.repeat(64), signedIn: false, tasks: [] });
  assert.equal((await request('/state')).linked, false);
  assert.equal((await request('/state')).pending, 0);
  const returned = await request('/sync', { space, signedIn, tasks: [task] });
  assert.equal(returned.operations.length, 1);
  console.log('Reminder timing, deduplication, authentication, preferences, pending writes, two-way edit, unchanged sync, account switch, and WorkBuddy MCP passed.');
} finally {
  if (proc.exitCode === null && proc.signalCode === null) {
    const stopped = new Promise(resolve => proc.once('close', resolve));
    proc.kill();
    await stopped;
  }
  await rm(directory, { recursive: true, force: true });
}
