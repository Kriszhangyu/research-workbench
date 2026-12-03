import { randomUUID } from 'node:crypto';

export const quadrants = ['urgentImportant', 'important', 'urgent', 'neither'];
export const official = 'https://kriszhangyu.github.io/research-workbench/';
const minute = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
const day = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const priorities = new Set([1, 2, 3, 4, 5]);

export function dateTime(v) {
  if (typeof v !== 'string' || !minute.test(v)) return '';
  const canonical = Date.parse(v + ':00Z');
  return Number.isFinite(canonical) && new Date(canonical).toISOString().slice(0, 16) === v ? v : '';
}

export function taskFields(row = {}) {
  const title = str(row.title, 120);
  if (!title) throw new Error('请填写任务标题。');
  const startAt = dateTime(row.startAt);
  const endAt = dateTime(row.endAt);
  if ((row.startAt && !startAt) || (row.endAt && !endAt) || (startAt && endAt && startAt > endAt)) throw new Error('请检查起止时间。');
  return { title, note: str(row.note, 2000), startAt, endAt,
    quadrant: quadrants.includes(row.quadrant) ? row.quadrant : 'neither',
    priority: priorities.has(row.priority) ? row.priority : 3 };
}

export function cleanSnapshot(input) {
  if (!input || !/^[a-f\d]{64}$/.test(input.space) || !Array.isArray(input.tasks) || input.tasks.length > 4000) throw new Error('待办数据无效。');
  const ids = new Set();
  const tasks = input.tasks.map(item => {
    const id = str(item.id, 128);
    if (!id || ids.has(id)) throw new Error('待办编号无效。');
    ids.add(id);
    const completed = day.test(item.completed) ? item.completed : '';
    const progress = Number.isInteger(item.progress) && item.progress >= 0 && item.progress <= 100 ? item.progress : 0;
    return { ...taskFields(item), id, completed, progress, showProgress: item.showProgress === true,
      remind: item.remind !== false };
  });
  const signedIn = input.signedIn === true;
  return { space: input.space, signedIn, tasks: signedIn ? tasks : [] };
}

export function blank() {
  return { snapshot: null, queue: [], drafts: [], notices: {}, preferences: { hidden: false, opacity: 90, reminders: true } };
}

export function replaceSnapshot(state, input) {
  const snapshot = cleanSnapshot(input);
  if (JSON.stringify(state.snapshot) === JSON.stringify(snapshot)) return false;
  state.snapshot = snapshot;
  const old = state.notices[snapshot.space] ?? {};
  const active = new Set(snapshot.tasks.filter(t => !t.completed && t.endAt).map(noticeKey));
  state.notices[snapshot.space] = Object.fromEntries(Object.entries(old).filter(([key]) => active.has(key)));
  return true;
}

function taskEdit(task, fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('缺少待办修改内容。');
  const allowed = ['title', 'note', 'quadrant', 'priority', 'startAt', 'endAt', 'progress', 'showProgress', 'remind'];
  const keys = Object.keys(fields);
  if (!keys.length || keys.some(key => !allowed.includes(key))) throw new Error('无效的待办修改项。');
  const combined = { ...task, ...fields };
  if (!quadrants.includes(combined.quadrant) || !priorities.has(combined.priority)
      || !Number.isInteger(combined.progress) || combined.progress < 0 || combined.progress > 100
      || typeof combined.showProgress !== 'boolean' || typeof combined.remind !== 'boolean') throw new Error('请检查象限、星级和进度。');
  const values = { ...combined, ...taskFields(combined) };
  if (keys.includes('startAt') || keys.includes('endAt')) keys.push('startAt', 'endAt');
  return Object.fromEntries(keys.map(key => [key, values[key]]));
}

export function queueAction(state, body) {
  if (!state.snapshot?.signedIn) throw new Error('请先用原快捷方式打开工作台并进入个人空间。');
  if (state.queue.length >= 100) throw new Error('请先打开工作台同步待处理操作。');
  const id = randomUUID();
  const entry = { id, space: state.snapshot.space };
  if (body.kind === 'add') {
    const fields = body.fields ?? {};
    const progress = Number.isInteger(fields.progress) && fields.progress >= 0 && fields.progress <= 100 ? fields.progress : 0;
    if (fields.progress !== undefined && progress !== fields.progress) throw new Error('任务进度须为 0–100 的整数。');
    if (fields.showProgress !== undefined && typeof fields.showProgress !== 'boolean') throw new Error('进度条显示选项无效。');
    if (fields.remind !== undefined && typeof fields.remind !== 'boolean') throw new Error('提醒选项无效。');
    Object.assign(entry, { kind: 'add', fields: { ...taskFields(fields), progress,
      showProgress: fields.showProgress === true, remind: fields.remind !== false } });
  }
  else {
    const task = visibleTasks(state).find(t => t.id === body.task);
    if (!task || task.completed || task.pendingComplete) throw new Error('此待办已完成或不存在。');
    if (body.kind === 'complete') Object.assign(entry, { kind: 'complete', task: task.id });
    else if (body.kind === 'progress' && Number.isInteger(body.value) && body.value >= 0 && body.value <= 100) Object.assign(entry, { kind: 'progress', task: task.id, value: body.value });
    else if (body.kind === 'remind' && typeof body.value === 'boolean') Object.assign(entry, { kind: 'remind', task: task.id, value: body.value });
    else if (body.kind === 'edit') Object.assign(entry, { kind: 'edit', task: task.id, fields: taskEdit(task, body.fields) });
    else throw new Error('无效的待办操作。');
  }
  state.queue.push(entry);
  return entry;
}

export const pendingActions = state => state.queue.filter(item => item.space === state.snapshot?.space);
export const pendingDrafts = state => state.drafts.filter(item => item.space === state.snapshot?.space);

export function visibleTasks(state) {
  const tasks = (state.snapshot?.tasks ?? []).map(task => ({ ...task }));
  for (const operation of pendingActions(state)) {
    if (operation.kind === 'add') {
      if (!tasks.some(task => task.id === operation.id)) tasks.push({ ...operation.fields, id: operation.id, completed: '' });
      continue;
    }
    const task = tasks.find(t => t.id === operation.task);
    if (!task) continue;
    if (operation.kind === 'complete') task.pendingComplete = true;
    if (operation.kind === 'progress') task.progress = operation.value;
    if (operation.kind === 'remind') task.remind = operation.value;
    if (operation.kind === 'edit') Object.assign(task, operation.fields);
  }
  return tasks;
}

export const noticeKey = t => JSON.stringify([t.id, t.endAt]);
export function dueNotices(state, now = Date.now()) {
  if (!state.preferences.reminders) return [];
  return visibleTasks(state).filter(task => {
    if (!task.remind || task.completed || task.pendingComplete || !task.endAt || state.notices[state.snapshot.space]?.[noticeKey(task)]) return false;
    const left = Date.parse(task.endAt + ':00+08:00') - now;
    return left >= 0 && left <= 30 * 60 * 1000;
  });
}

export function report(tasks, now = Date.now(), period = 'week') {
  const date = new Date(now + 8 * 3600000);
  const asDate = d => d.toISOString().slice(0, 10);
  const today = asDate(date);
  const cursor = new Date(date);
  if (period === 'month') cursor.setUTCDate(1);
  else cursor.setUTCDate(cursor.getUTCDate() - (cursor.getUTCDay() + 6) % 7);
  const from = asDate(cursor);
  if (period === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  else cursor.setUTCDate(cursor.getUTCDate() + 7);
  const before = asDate(cursor);
  const current = date.toISOString().slice(0, 16);
  const open = tasks.filter(task => !task.completed && !task.pendingComplete);
  return { period, from, before, today,
    completed: tasks.filter(t => t.completed >= from && t.completed < before),
    overdue: open.filter(t => t.endAt && t.endAt < current),
    approaching: open.filter(t => t.endAt >= current && t.endAt.slice(0, 10) < before).sort((a, b) => a.endAt.localeCompare(b.endAt)),
    open: open.length };
}
