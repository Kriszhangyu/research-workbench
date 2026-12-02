import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { blank, dueNotices, noticeKey, pendingActions, pendingDrafts, queueAction, replaceSnapshot, taskFields, visibleTasks } from './core.mjs';

const local = process.env.WORKBENCH_TODO_HOME || join(process.env.LOCALAPPDATA, 'ResearchWorkbenchTodo');
const port = Number(process.env.WORKBENCH_TODO_PORT || 8739);
mkdirSync(local, { recursive: true });
const secretFile = join(local, 'pairing-token');
try { writeFileSync(secretFile, randomBytes(32).toString('hex'), { flag: 'wx' }); }
catch (e) { if (e.code !== 'EEXIST') throw e; }
const secret = Buffer.from('Bearer ' + readFileSync(secretFile, 'utf8').trim());
const file = join(local, 'desktop-state.json');
let state = blank();
try { state = { ...state, ...JSON.parse(readFileSync(file, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') throw e; }

function save() {
  const temp = file + '.next';
  writeFileSync(temp, JSON.stringify(state));
  renameSync(temp, file);
}

function authorized(value) {
  const supplied = Buffer.from(value || '');
  return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 6 * 1024 * 1024) throw new Error('待办数据超过大小限制。');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function send(res, status, object) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(object));
}

const server = createServer(async (req, res) => {
  if (req.headers.host !== `127.0.0.1:${port}` || !authorized(req.headers.authorization)) return send(res, 401, { error: '本机配对未完成。' });
  try {
    if (req.method === 'GET' && req.url === '/state') return send(res, 200, {
      linked: state.snapshot?.signedIn === true, tasks: visibleTasks(state), drafts: pendingDrafts(state), pending: pendingActions(state).length, preferences: state.preferences,
    });
    if (req.method !== 'POST') return send(res, 404, { error: '未知操作。' });
    const input = await body(req);
    let result = {};
    switch (req.url) {
      case '/sync': {
        const changed = replaceSnapshot(state, input);
        const edits = input.edits === true;
        const previousLength = state.queue.length;
        if (Array.isArray(input.ack)) state.queue = state.queue.filter(item => item.space !== state.snapshot.space
          || (item.kind === 'edit' && !edits) || !input.ack.includes(item.id));
        result = { operations: pendingActions(state).filter(item => item.kind !== 'edit' || edits) };
        if (!changed && previousLength === state.queue.length) return send(res, 200, result);
        break;
      }
      case '/queue': result = queueAction(state, input); break;
      case '/draft': {
        if (!state.snapshot?.signedIn) throw new Error('请先同步当前工作台个人空间。');
        if (state.drafts.length >= 50) throw new Error('桌面待确认草稿已满。');
        result = { id: randomUUID(), space: state.snapshot.space, fields: taskFields(input) };
        state.drafts.push(result);
        break;
      }
      case '/resolve-draft': {
        const draft = pendingDrafts(state).find(item => item.id === input.id);
        if (!draft) throw new Error('草稿不存在。');
        if (input.accept === true) queueAction(state, { kind: 'add', fields: draft.fields });
        state.drafts = state.drafts.filter(item => item !== draft);
        break;
      }
      case '/preferences': {
        if (typeof input.hidden === 'boolean') state.preferences.hidden = input.hidden;
        if (typeof input.reminders === 'boolean') state.preferences.reminders = input.reminders;
        if (Number.isInteger(input.opacity)) state.preferences.opacity = Math.max(30, Math.min(100, input.opacity));
        result = state.preferences;
        break;
      }
      case '/notices': {
        const notices = dueNotices(state).slice(0, 12);
        for (const task of notices) state.notices[state.snapshot.space][noticeKey(task)] = true;
        result = { notices };
        if (!notices.length) return send(res, 200, result);
        break;
      }
      default: return send(res, 404, { error: '未知操作。' });
    }
    save();
    send(res, 200, result);
  } catch (error) { send(res, 400, { error: error.message }); }
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
server.listen(port, '127.0.0.1');
