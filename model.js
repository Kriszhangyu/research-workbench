import { DEFAULT_APPEARANCE, isAppearance } from './appearance.js?v=1.2.2-r2';

export const APP_VERSION = '1.2.2';
export const STATUS = { submitted: '已投稿', review: '外审', rejected: '拒稿', accepted: '接受' };
export const ACTIVITY = { research: '项目研究', writing: '论文写作', review: '投稿返修', reading: '文献阅读' };
export const RATINGS = {
  perfect: { name: 'Perfect', symbol: '✦' },
  good: { name: 'Good', symbol: '✓' },
  mid: { name: 'Mid', symbol: '◐' },
  bad: { name: 'Bad', symbol: '×' },
};
export const QUADRANTS = {
  urgentImportant: { label: '重要且紧急', numeral: 'Ⅰ' },
  important: { label: '重要不紧急', numeral: 'Ⅱ' },
  urgent: { label: '不重要但紧急', numeral: 'Ⅲ' },
  neither: { label: '不重要不紧急', numeral: 'Ⅳ' },
};
const dayMs = 86_400_000;
const beijingOffset = 8 * 3_600_000;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function workspace() {
  return { version: 1, projects: [], themes: [], tasks: [], time: [], reflections: {}, timer: null, ratings: {}, appearance: { ...DEFAULT_APPEARANCE } };
}

export function today(now = Date.now()) {
  return new Date(now + beijingOffset).toISOString().slice(0, 10);
}

export function currentMinute(now = Date.now()) {
  return new Date(now + beijingOffset).toISOString().slice(0, 16);
}

export function shiftDay(date, days) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

export function shiftMonth(month, offset) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function isDate(value) {
  return typeof value === 'string' && datePattern.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function id() {
  return globalThis.crypto.randomUUID();
}

export function makeProject(kind, title, summary, date = today()) {
  return {
    id: id(), kind, title: title.trim(), summary: summary.trim(),
    progress: 0, created: date, updated: date, finished: null, idea: null,
    notes: {}, submissions: [], themeId: '',
  };
}

export function setProjectDeleted(data, id, deleted) {
  const project = data.projects.find(item => item.id === id);
  if (!project || Boolean(project.deleted) === deleted) throw new Error('该档案状态已更新。');
  if (deleted && data.timer?.project === id) stopTimer(data);
  project.deleted = deleted ? today() : null;
  return project;
}

export function findTask(data, id) {
  const task = data.tasks.find(item => item.id === id);
  if (!task) throw new Error('这项任务已被删除。');
  return task;
}

function optionalDateTime(value) {
  return value === '' || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
    && isDate(value.slice(0, 10)));
}

export function saveTask(data, taskId, fields) {
  const { quadrant } = fields;
  const title = fields.title.trim();
  const priority = Number(fields.priority ?? 3);
  const startAt = fields.startAt || '';
  const endAt = fields.endAt || '';
  if (!title || title.length > 120 || !Object.hasOwn(QUADRANTS, quadrant)
    || !Number.isInteger(priority) || priority < 1 || priority > 5) throw new Error('请检查标题、象限与星级。');
  if (!optionalDateTime(startAt) || !optionalDateTime(endAt)) throw new Error('请选择有效的日期和时间。');
  if (startAt && endAt && startAt > endAt) throw new Error('结束时间不能早于开始时间。');
  const changes = { title, quadrant, note: fields.note.trim(), priority, startAt, endAt };
  if (taskId) {
    const task = findTask(data, taskId);
    Object.assign(task, changes);
    if (startAt || endAt) delete task.planned;
  } else data.tasks.push({ id: id(), completed: '', progress: 0, showProgress: false, ...changes });
}

export function setTaskProgress(task, value) {
  if (!Number.isInteger(value) || value < 0 || value > 100) throw new Error('进度应为 0 至 100 的整数。');
  task.progress = value;
}

export function reorderProjects(data, kind, themeId, orderedIds) {
  const matches = project => project.kind === kind && !project.finished && !project.deleted
    && (project.themeId || '') === themeId;
  const positions = data.projects.map((project, index) => matches(project) ? index : -1).filter(index => index >= 0);
  const byId = new Map(data.projects.filter(matches).map(project => [project.id, project]));
  const reordered = orderedIds.map(id => byId.get(id)).filter(Boolean);
  if (reordered.length !== positions.length) return;
  positions.forEach((position, index) => { data.projects[position] = reordered[index]; });
}

export function reorderThemes(data, kind, orderedIds) {
  const positions = data.themes.map((theme, index) => theme.kind === kind ? index : -1).filter(index => index >= 0);
  const byId = new Map(data.themes.filter(theme => theme.kind === kind).map(theme => [theme.id, theme]));
  const reordered = orderedIds.map(id => byId.get(id)).filter(Boolean);
  if (reordered.length !== positions.length) return;
  positions.forEach((position, index) => { data.themes[position] = reordered[index]; });
}

export function setTaskCompleted(data, taskId, done) {
  const task = findTask(data, taskId);
  if (done && !task.completed) task.completed = today();
  if (!done) task.completed = '';
}

export function removeTask(data, taskId) {
  const task = findTask(data, taskId);
  data.tasks.splice(data.tasks.indexOf(task), 1);
}

function periodBounds(period) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return [period, period];
  if (/^\d{4}-\d{2}$/.test(period)) {
    const [year, month] = period.split('-').map(Number);
    return [period + '-01', new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)];
  }
  if (/^\d{4}$/.test(period)) return [period + '-01-01', period + '-12-31'];
  return [period, period];
}

export function taskOverlaps(task, from, to = from) {
  const start = task.startAt?.slice(0, 10);
  const end = task.endAt?.slice(0, 10);
  const first = start || end || task.planned;
  const last = end || first;
  return Boolean(first && first <= to && last >= from);
}

export function taskIsOverdue(task, cutoff) {
  if (task.completed) return false;
  if (task.endAt) return task.endAt.slice(0, cutoff.length) < cutoff;
  return !task.startAt && Boolean(task.planned && task.planned < cutoff.slice(0, 10));
}

export function taskTotals(tasks, period) {
  const [from, to] = periodBounds(period);
  const totals = { planned: 0, doneFromPlan: 0, completed: 0 };
  for (const task of tasks) {
    if (taskOverlaps(task, from, to)) {
      totals.planned += 1;
      if (task.completed) totals.doneFromPlan += 1;
    }
    if (task.completed && task.completed >= from && task.completed <= to) totals.completed += 1;
  }
  return totals;
}

export function currentSubmission(project) {
  return project.submissions.at(-1);
}

export function canSubmit(project) {
  const submission = currentSubmission(project);
  return Boolean(project.finished) && (!submission || submission.status === 'rejected');
}

export function folderOf(project) {
  const status = currentSubmission(project)?.status;
  if (status === 'review') return 'review';
  if (status === 'accepted') return 'accepted';
  return 'initial';
}

export function setProgress(project, percent, date = today()) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100 || project.finished) {
    throw new Error('进度应为 0 至 100 的整数。');
  }
  project.progress = percent;
  project.updated = date;
  if (project.kind === 'active' && percent === 100) project.finished = date;
}

export function promoteIdea(project, date = today()) {
  if (project.kind !== 'idea') throw new Error('该想法已经转为在研。');
  project.idea = { maturity: project.progress, promoted: date };
  project.kind = 'active';
  project.progress = 0;
  project.updated = date;
}

export function saveNote(project, date, note) {
  if (!isDate(date)) throw new Error('请选择有效的日期。');
  project.notes[date] = { kind: project.notes[date]?.kind ?? project.kind, ...note };
  project.updated = today();
}

export function addSubmission(project, journal, date) {
  if (!canSubmit(project)) throw new Error('请先处理当前投稿。');
  if (!journal.trim() || !isDate(date)) throw new Error('请输入期刊名称和投稿日期。');
  const previous = currentSubmission(project);
  if (previous && date < previous.events.at(-1).date) {
    throw new Error('改投日期应在上次拒稿日期之后。');
  }
  project.submissions.push({
    id: id(), journal: journal.trim(), date, status: 'submitted',
    events: [{ status: 'submitted', date }], rounds: [],
  });
}

export function setStatus(submission, status, date) {
  const allowed = { submitted: ['review', 'accepted', 'rejected'], review: ['accepted', 'rejected'] };
  if (!allowed[submission.status]?.includes(status)) throw new Error('这一步无法从当前状态执行。');
  if (!isDate(date) || date < submission.events.at(-1).date
    || submission.rounds.some(round => date < round.received || (round.sent && date < round.sent))) {
    throw new Error('状态日期应在本次投稿已有记录之后。');
  }
  submission.status = status;
  submission.events.push({ status, date });
}

export function saveRound(submission, roundId, details) {
  if (submission.status !== 'review') throw new Error('外审中的投稿可以记录返修。');
  const rounds = submission.rounds;
  const index = roundId ? rounds.findIndex(round => round.id === roundId) : rounds.length;
  const previous = rounds[index - 1];
  const following = rounds[index + 1];
  const reviewDate = submission.events.find(event => event.status === 'review').date;
  const { received, due, sent } = details;
  if (index < 0 || !isDate(received) || received < reviewDate
    || (previous && (!previous.sent || received < previous.sent))
    || (due && (!isDate(due) || due < received))
    || (sent && (!isDate(sent) || sent < received))
    || (following && (!sent || sent > following.received))) {
    throw new Error('请按外审、收到返修、提交返修的顺序填写日期。');
  }
  rounds[index] = { id: roundId || id(), ...details };
}

export function secondsOf(entries) {
  return entries.reduce((sum, entry) => sum + entry.seconds, 0);
}

export function entriesForDay(data, date) {
  return data.time.filter(entry => entry.date === date);
}

export function setRating(data, date, grade) {
  if (!isDate(date) || date > today() || (grade !== '' && !Object.hasOwn(RATINGS, grade))) {
    throw new Error('请选择今天或之前的日期及有效评价。');
  }
  if (grade) data.ratings[date] = grade;
  else delete data.ratings[date];
}

export function ratingTotals(data, period) {
  const counts = { perfect: 0, good: 0, mid: 0, bad: 0 };
  let total = 0;
  for (const [date, rating] of Object.entries(data.ratings)) {
    if (date.startsWith(period + '-')) {
      counts[rating] += 1;
      total += 1;
    }
  }
  return { counts, total };
}

export function monthEntries(data, month) {
  return data.time.filter(entry => entry.date.slice(0, 7) === month);
}

export function byProject(entries) {
  const grouped = new Map();
  for (const entry of entries) {
    grouped.set(entry.project, (grouped.get(entry.project) ?? 0) + entry.seconds);
  }
  return [...grouped].sort((left, right) => right[1] - left[1]);
}

export function addTime(data, entry) {
  if (!isDate(entry.date) || !Object.hasOwn(ACTIVITY, entry.activity)
    || !data.projects.some(project => project.id === entry.project)
    || !Number.isInteger(entry.seconds) || entry.seconds < 0 || entry.seconds > 86_400) {
    throw new Error('请填写有效的项目、日期和时长，单条记录最多 24 小时。');
  }
  const index = data.time.findIndex(item => item.id === entry.id);
  if (index < 0) data.time.push({ ...entry, id: id() });
  else data.time[index] = entry;
}

export function stopTimer(data, ended = Date.now()) {
  if (!data.timer) throw new Error('当前没有正在运行的计时。');
  const { started, ...metadata } = data.timer;
  let start = Math.floor(started / 1_000) * 1_000;
  const end = Math.max(start + 1_000, Math.floor(ended / 1_000) * 1_000);
  while (start < end) {
    const date = today(start);
    const midnight = Date.parse(shiftDay(date, 1) + 'T00:00:00+08:00');
    const next = Math.min(end, midnight);
    addTime(data, { ...metadata, date, seconds: (next - start) / 1_000 });
    start = next;
  }
  data.timer = null;
}

export function calendarDays(month) {
  const first = month + '-01';
  const mondayOffset = (new Date(first).getUTCDay() + 6) % 7;
  const dayCount = (Date.parse(shiftMonth(month, 1) + '-01') - Date.parse(first)) / dayMs;
  const slots = Math.ceil((dayCount + mondayOffset) / 7) * 7;
  return Array.from({ length: slots }, (_, index) => {
    const number = index - mondayOffset + 1;
    return number > 0 && number <= dayCount ? shiftDay(first, number - 1) : null;
  });
}

export function formatDuration(seconds, compact = false) {
  if (!seconds) return '0 h';
  const minutes = Math.floor(seconds / 60) % 60;
  const hours = Math.floor(seconds / 3_600);
  if (compact && hours) return hours + ':' + String(minutes).padStart(2, '0');
  return [hours ? hours + ' h' : '', minutes ? minutes + ' m' : '',
    seconds % 60 && (!compact || !minutes) ? seconds % 60 + ' 秒' : ''].filter(Boolean).join(' ');
}

export function parseBackup(raw) {
  const parsed = JSON.parse(raw);
  const data = parsed?.format === 'research-workbench' ? parsed.data : parsed;
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const strings = (...values) => values.every(value => typeof value === 'string');
  const optionalDate = value => value === '' || isDate(value);
  const percent = value => Number.isInteger(value) && value >= 0 && value <= 100;
  const unique = items => new Set(items.map(item => item.id)).size === items.length;
  const validRound = round => object(round) && strings(round.id, round.comments)
    && isDate(round.received) && optionalDate(round.due) && optionalDate(round.sent);
  const validSubmission = item => object(item) && strings(item.id, item.journal)
    && isDate(item.date) && Array.isArray(item.events) && item.events.length > 0
    && item.events.every(event => object(event) && isDate(event.date) && Object.hasOwn(STATUS, event.status))
    && item.events[0].status === 'submitted' && item.events.at(-1).status === item.status
    && (item.status !== 'review' || item.events.some(event => event.status === 'review'))
    && Array.isArray(item.rounds) && item.rounds.every(validRound) && unique(item.rounds);
  const validProject = project => object(project) && strings(project.id, project.title, project.summary)
    && ['active', 'idea'].includes(project.kind) && percent(project.progress)
    && (project.showProgress === undefined || typeof project.showProgress === 'boolean')
    && (project.themeId === undefined || typeof project.themeId === 'string')
    && isDate(project.created) && isDate(project.updated)
    && (project.deleted == null || isDate(project.deleted))
    && (project.finished === null || (project.kind === 'active' && project.progress === 100 && isDate(project.finished)))
    && (project.idea === null || (object(project.idea) && percent(project.idea.maturity) && isDate(project.idea.promoted)))
    && object(project.notes) && Object.entries(project.notes).every(([date, note]) => isDate(date)
      && object(note) && ['active', 'idea'].includes(note.kind) && strings(note.advance, note.blocker, note.next))
    && Array.isArray(project.submissions) && project.submissions.every(validSubmission) && unique(project.submissions);
  if (!object(data) || data.version !== 1 || !Array.isArray(data.projects)
    || !data.projects.every(validProject) || !unique(data.projects)
    || !Array.isArray(data.time) || !object(data.reflections)) {
    throw new Error('这个文件不是科研工作台的整库备份。');
  }
  const ids = new Set(data.projects.map(project => project.id));
  const metadata = entry => object(entry) && ids.has(entry.project)
    && Object.hasOwn(ACTIVITY, entry.activity) && strings(entry.description);
  if (!data.time.every(entry => metadata(entry) && strings(entry.id) && isDate(entry.date)
    && Number.isInteger(entry.seconds) && entry.seconds >= 0 && entry.seconds <= 86_400)
    || !unique(data.time)
    || !Object.entries(data.reflections).every(([date, note]) => isDate(date)
      && object(note) && strings(note.advance, note.next))
    || (data.timer !== null && (!metadata(data.timer) || !Number.isSafeInteger(data.timer.started)
      || data.timer.started < Date.UTC(2000, 0, 1) || data.timer.started > Date.now()))) {
    throw new Error('备份中的时长、计时器或复盘记录无效。');
  }
  const tasks = data.tasks === undefined ? [] : data.tasks;
  const validTask = task => object(task) && strings(task.id, task.title, task.note)
    && task.title.trim().length > 0 && task.title.length <= 120
    && Object.hasOwn(QUADRANTS, task.quadrant) && optionalDate(task.planned ?? '') && optionalDate(task.completed)
    && (task.priority === undefined || (Number.isInteger(task.priority) && task.priority >= 1 && task.priority <= 5))
    && optionalDateTime(task.startAt ?? '') && optionalDateTime(task.endAt ?? '')
    && (!(task.startAt && task.endAt) || task.startAt <= task.endAt)
    && (task.progress == null || percent(task.progress))
    && (task.showProgress === undefined || typeof task.showProgress === 'boolean');
  if (!Array.isArray(tasks) || !tasks.every(validTask) || !unique(tasks)) {
    throw new Error('备份中的 Todo 任务无效。');
  }
  const themes = data.themes === undefined ? [] : data.themes;
  if (!Array.isArray(themes) || !themes.every(theme => object(theme) && strings(theme.id, theme.kind, theme.title, theme.description)
    && ['active', 'idea'].includes(theme.kind)) || !unique(themes)) throw new Error('备份中的主题文件夹无效。');
  const ratings = data.ratings === undefined ? {} : data.ratings;
  const originalAppearance = data.appearance;
  const originalScope = originalAppearance?.backgroundScope;
  const appearance = originalAppearance === undefined ? { ...DEFAULT_APPEARANCE }
    : object(originalAppearance) ? {
      wallpaperTransparency: DEFAULT_APPEARANCE.wallpaperTransparency,
      ...originalAppearance,
      // Older builds used "content" as the initial scope. An explicit new choice is stored separately.
      backgroundScope: originalScope === undefined || originalScope === 'content' ? DEFAULT_APPEARANCE.backgroundScope : originalScope,
    } : originalAppearance;
  if (!object(ratings) || !Object.entries(ratings).every(([date, rating]) => isDate(date)
    && typeof rating === 'string' && Object.hasOwn(RATINGS, rating)) || !isAppearance(appearance)) {
    throw new Error('备份中的每日评价或主题设置无效。');
  }
  return { ...data, projects: data.projects.map(project => project.themeId && !themes.some(theme => theme.id === project.themeId && theme.kind === project.kind)
    ? { ...project, themeId: '' } : project), tasks: tasks.map(task => ({ priority: 3, startAt: '', endAt: '', progress: null, ...task })), themes, ratings, appearance };
}
