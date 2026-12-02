import {
  ACTIVITY, STATUS, RATINGS, QUADRANTS, APP_VERSION, workspace, today, shiftMonth, isDate, makeProject, currentSubmission, folderOf,
  setProgress, promoteIdea, saveNote, setRating, addSubmission, setStatus, saveRound, addTime, stopTimer, parseBackup,
  findTask, saveTask, removeTask, setTaskCompleted, setTaskProgress, setProjectDeleted, reorderProjects, reorderThemes,
} from './model.js?v=1.2.2-r2';
import { THEMES, paintAppearance, prepareWallpaper } from './appearance.js?v=1.2.2-r2';
import {
  NAV, FOLDERS, button, esc, nav, previousNext, noteLabels, roundLabel, timerType,
  renderActive, renderIdeas, renderCompleted, renderReview,
} from './views.js?v=1.2.2-r2';

import { renderTodo } from './todo.js?v=1.2.2-r2';


const STORAGE = 'daily-phd-research-workbench.v1';
const USERS = 'research-workbench.local-accounts.v1';
const LAST_ACCOUNT = 'research-workbench.last-account.v1';
const accountStorage = name => STORAGE + '.account.' + encodeURIComponent(name.toLowerCase());
const main = document.querySelector('#main');
const navigation = document.querySelector('#navigation');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const renderers = { active: renderActive, idea: renderIdeas, completed: renderCompleted, todo: renderTodo, review: renderReview };
const currentPage = () => Object.hasOwn(NAV, location.hash.slice(1)) ? location.hash.slice(1) : 'active';

function initialUI() {
  const date = today();
  return {
    page: currentPage(), folder: 'initial', completedTab: 'submissions', reviewView: 'month', themeId: { active: '', idea: '' },
    noteDate: date, reviewDate: date, month: date.slice(0, 7), year: Number(date.slice(0, 4)),
    project: {}, mobileDetail: false,
    todoTab: 'tasks', todoView: 'day', todoDate: date, todoCompleted: new Set(),
  };
}

let ui = initialUI();
let data = workspace();
let storageError = false;
let toastTimer;
let pageMotion;
let account = null;
let syncState = 'local';

function readStorage() {
  const key = account ? accountStorage(account.username) : STORAGE;
  const previous = localStorage.getItem(key);
  return previous === null ? workspace() : parseBackup(previous);
}

function load() {
  try {
    const last = localStorage.getItem(LAST_ACCOUNT);
    account = last ? { username: last } : null;
    data = readStorage();
    storageError = false;
  } catch {
    storageError = true;
  }
}

async function save(next) {
  try {
    localStorage.setItem(account ? accountStorage(account.username) : STORAGE, JSON.stringify(next));
  } catch {
    throw new Error('本机浏览器无法保存，请检查站点存储权限或可用空间。');
  }
  data = next;
  storageError = false;
  showSync('local');
}

async function changeData(edit) {
  if (storageError) throw new Error('本机数据暂时无法读取，请先检查「数据与备份」。');
  const next = account ? structuredClone(data) : readStorage();
  const result = edit(next);
  await save(next);
  return result;
}

function showSync() {
  syncState = 'local';
  document.querySelector('.local-status span').textContent = account
    ? '个人空间保存在本机' : '数据保存在本机浏览器';
  document.querySelector('.local-status').dataset.sync = 'local';
}

const SIDEBAR_STATE = 'research-workbench.sidebar-hidden.v1';
function setSidebarHidden(hidden) {
  document.documentElement.classList.toggle('sidebar-hidden', hidden);
  const control = document.querySelector('.sidebar-toggle');
  if (control) {
    control.setAttribute('aria-expanded', String(!hidden));
    control.setAttribute('aria-label', hidden ? '展开导航栏' : '隐藏导航栏');
    control.textContent = hidden ? '›' : '‹';
  }
  try { localStorage.setItem(SIDEBAR_STATE, String(hidden)); } catch { /* The page still works without remembering this choice. */ }
}
function toggleSidebar() { setSidebarHidden(!document.documentElement.classList.contains('sidebar-hidden')); }

function updateAccount() {
  document.querySelector('#account-label').textContent = account ? account.username : '个人账号';
}

function hasLocalData() {
  try { return localStorage.getItem(STORAGE) !== null; } catch { return false; }
}

function readUsers() {
  try { return JSON.parse(localStorage.getItem(USERS) || '{}'); }
  catch { throw new Error('本机账号列表无法读取。'); }
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salt), c => c.charCodeAt(0)), iterations: 210000 }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

async function localAccount(register, username, password) {
  const name = username.trim().toLowerCase();
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(username.trim())) throw new Error('用户名需为 3–32 位字母、数字、下划线或连字符。');
  if (register && password.length < 8) throw new Error('密码至少需要 8 位。');
  const users = readUsers();
  if (register) {
    if (users[name]) throw new Error('该用户名已注册，请直接登录。');
    const saltBytes = crypto.getRandomValues(new Uint8Array(16));
    const salt = btoa(String.fromCharCode(...saltBytes));
    users[name] = { username: username.trim(), salt, hash: await passwordHash(password, salt) };
    localStorage.setItem(USERS, JSON.stringify(users));
  } else {
    const user = users[name];
    if (!user || await passwordHash(password, user.salt) !== user.hash) throw new Error('用户名或密码不正确。');
  }
  account = { username: users[name].username };
  localStorage.setItem(LAST_ACCOUNT, account.username);
  const key = accountStorage(account.username);
  if (!localStorage.getItem(key) && hasLocalData()) localStorage.setItem(key, localStorage.getItem(STORAGE));
  data = readStorage();
  storageError = false;
  updateAccount();
  showSync();
  closeDialog();
  render();
  notify(register ? '个人空间已创建并保存在本机' : '已进入你的个人空间');
}

function accountDialog() {
  const body = account
    ? `<p><strong>${esc(account.username)}</strong></p><p>这是此浏览器中的独立个人空间，数据保存在本机。</p>
       <div class="button-row">${button('退出个人空间', 'account-out')}</div>`
    : `<p>注册或登录后进入你的独立个人空间。账号和工作台数据只保存在当前浏览器，不需要云端服务。</p>
       <div class="button-row">${button('登录', 'account-in', '', 'primary')}${button('注册账号', 'account-register')}</div>`;
  dialog.innerHTML = `<div class="dialog-body"><h2 id="dialog-title">个人账号</h2>${body}<div class="button-row dialog-actions">${button('关闭', 'dismiss')}</div></div>`;
  if (!dialog.open) dialog.showModal();
}

function accountForm(register = false) {
  const title = register ? '注册本机个人空间' : '登录个人空间';
  const fields = text('用户名', 'username', '', 'required minlength="3" maxlength="32" autocomplete="username" autocapitalize="none" spellcheck="false"')
    + `<label class="field">密码<input type="password" name="password" required maxlength="128" autocomplete="${register ? 'new-password' : 'current-password'}" ${register ? 'minlength="8"' : ''}></label>`;
  form(title, fields, register ? '创建个人空间' : '登录', async (value, values) => {
    await localAccount(register, value('username'), String(values.get('password') ?? ''));
  }, '账号与数据保存在当前浏览器。密码不可找回，清除浏览器数据会删除本机账号，请定期导出备份。');
}

function findProject(dataset, id) {
  const project = dataset.projects.find(item => item.id === id);
  if (!project || project.deleted) throw new Error('这个项目已不可用。');
  return project;
}

function render({ focus = false, animate = false } = {}) {
  paintAppearance(data.appearance);
  const currentLink = navigation.querySelector('[aria-current="page"]');
  const nextLink = navigation.querySelector('a[href="#' + ui.page + '"]');
  if (currentLink !== nextLink) {
    currentLink?.removeAttribute('aria-current');
    nextLink?.setAttribute('aria-current', 'page');
  }
  const buttonInFocus = !dialog.open && main.contains(document.activeElement)
    && document.activeElement.matches('button[data-action]') ? document.activeElement : null;
  main.innerHTML = (storageError
    ? '<p class="storage-alert" role="alert">本机数据暂时无法读取。可以从「数据与备份」导出原始数据或恢复备份。</p>'
    : '') + renderers[ui.page](data, ui);
  if (animate && data.appearance.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    pageMotion?.cancel();
    pageMotion = main.animate([{ opacity: .82, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 200, easing: 'cubic-bezier(.2,.7,.25,1)' });
  }
  if (focus) main.focus({ preventScroll: true });
  else if (buttonInFocus) {
    [...main.querySelectorAll('button[data-action]')].find(item =>
      JSON.stringify(item.dataset) === JSON.stringify(buttonInFocus.dataset) && item.offsetWidth > 0)
      ?.focus({ preventScroll: true });
  }
}

function navigate(page) {
  if (ui.page !== page) {
    ui.page = page;
    history.pushState(null, '', '#' + page);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  render({ focus: true, animate: true });
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4300);
}

const text = (label, name, value = '', attrs = '') =>
  `<label class="field">${label}<input type="text" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const area = (label, name, value = '') =>
  `<label class="field">${label}<textarea name="${name}" maxlength="8000">${esc(value)}</textarea></label>`;
const dateField = (label, name, value, required = true) =>
  `<label class="field">${label}<input type="date" name="${name}" value="${esc(value)}" ${required ? 'required' : ''}></label>`;
const number = (label, name, value, max) =>
  `<label class="field">${label}<input type="number" name="${name}" min="0" max="${max}" step="1" value="${value}" required></label>`;
const select = (label, name, choices, selected) => `<label class="field">${label}<select name="${name}" required>
  ${choices.map(([key, value]) => `<option value="${esc(key)}" ${key === selected ? 'selected' : ''}>${esc(value)}</option>`).join('')}
  </select></label>`;

function closeDialog() {
  dialog.close();
}

function form(title, fields, submit, onSave, description = '', submitStyle = 'primary') {
  dialog.innerHTML = `<form class="dialog-body"><h2 id="dialog-title">${title}</h2>
    ${description ? `<p>${description}</p>` : ''}<div class="fields">${fields}</div>
    <p class="dialog-error" role="alert"></p>
    <div class="button-row dialog-actions">${button('取消', 'dismiss')}<button class="button ${submitStyle}" type="submit">${submit}</button></div></form>`;
  if (!dialog.open) dialog.showModal();
  const node = dialog.querySelector('form');
  (node.querySelector('input:not([type="hidden"]),textarea,select') ?? node.querySelector('button[data-action="dismiss"]'))?.focus();
  node.addEventListener('submit', async event => {
    event.preventDefault();
    const next = new FormData(node);
    const value = key => String(next.get(key) ?? '').trim();
    const submitButton = node.querySelector('button[type="submit"]');
    const idleLabel = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = '正在处理…';
    node.setAttribute('aria-busy', 'true');
    const errorNode = node.querySelector('.dialog-error');
    errorNode.textContent = '';
    try {
      const after = await onSave(value, next);
      if (dialog.open && dialog.contains(node)) closeDialog();
      if (typeof after === 'function') after();
    } catch (error) {
      errorNode.textContent = error.message || '无法保存，请重试。';
    } finally {
      if (dialog.open && dialog.contains(node)) {
        submitButton.disabled = false;
        submitButton.textContent = idleLabel;
        node.removeAttribute('aria-busy');
      }
    }
  });
  return node;
}

function projectForm(kind, existing = null) {
  const idea = kind === 'idea';
  form(existing ? '编辑档案' : idea ? '新建想法' : '新建项目',
    text(idea ? '想法标题' : '项目名称', 'title', existing?.title, 'required maxlength="120"')
      + area(idea ? '一句话描述' : '项目简介', 'summary', existing?.summary)
      + `<label class="field">主题文件夹<select name="themeId">${[['', '未归类'], ...data.themes.filter(theme => theme.kind === kind).map(theme => [theme.id, theme.title])].map(([key, label]) => `<option value="${esc(key)}" ${key === (existing?.themeId ?? (ui.themeId[kind] === '__uncategorized__' ? '' : ui.themeId[kind] || '')) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`,
    existing ? '保存档案' : '创建', async value => {
      if (!value('title')) throw new Error('请输入标题。');
      if (idea && !value('summary')) throw new Error('请用一句话描述这个想法。');
      const project = await changeData(next => {
        if (existing) {
          const current = findProject(next, existing.id);
          Object.assign(current, { title: value('title'), summary: value('summary'), themeId: value('themeId'), updated: today() });
          return current;
        }
        const created = makeProject(kind, value('title'), value('summary'));
        created.themeId = value('themeId');
        next.projects.unshift(created);
        return created;
      });
      ui.project[ui.page] = project.id;
      ui.noteDate = today();
      ui.mobileDetail = true;
      return () => { render(); notify(existing ? '档案已更新' : idea ? '想法已创建' : '项目已创建'); };
    });
}

function topicForm(kind, existing = null) {
  const fields = text('主题名称', 'title', existing?.title, 'required maxlength="80"')
    + area('主题描述（可选）', 'description', existing?.description ?? '');
  form(existing ? '编辑主题' : '新建主题', fields, existing ? '保存主题' : '创建主题', async value => {
    const title = value('title');
    if (!title) throw new Error('请输入主题名称。');
    let saved;
    await changeData(next => {
      if (existing) {
        saved = next.themes.find(item => item.id === existing.id && item.kind === kind);
        if (!saved) throw new Error('主题不存在或已删除。');
        Object.assign(saved, { title, description: value('description') });
      } else {
        saved = { id: crypto.randomUUID(), kind, title, description: value('description') };
        next.themes.push(saved);
      }
    });
    if (!existing) ui.themeId[kind] = saved.id;
    return () => { render(); notify(existing ? '主题已更新' : '主题已创建'); };
  });
}

function deleteThemeForm(kind, theme) {
  const count = data.projects.filter(project => project.themeId === theme.id && !project.deleted).length;
  form('删除主题', '', '删除主题', async () => {
    await changeData(next => {
      next.projects.forEach(project => { if (project.themeId === theme.id) project.themeId = ''; });
      next.themes = next.themes.filter(item => item.id !== theme.id);
    });
    ui.themeId[kind] = '';
    delete ui.project[kind];
    return () => { render(); notify('主题已删除，项目已移到未归类'); };
  }, `将删除主题「${esc(theme.title)}」。其中 ${count} 个项目会保留并移到「未归类」，不会删除项目。`, 'danger-solid');
}

function deleteProjectForm(project) {
  const label = project.kind === 'idea' ? '删除想法' : '删除项目';
  form(label, '', label, async () => {
    await changeData(next => setProjectDeleted(next, project.id, true));
    delete ui.project[ui.page];
    ui.mobileDetail = false;
    ui.noteDate = today();
    return () => { render({ focus: true }); notify('档案已移入「最近删除」'); };
  }, `「${esc(project.title)}」会移入「最近删除」。每日记录和投稿历史可随档案恢复，已记录的时长会保留。` +
    (data.timer?.project === project.id ? ' 当前计时将结束并保存。' : ''), 'danger-solid');
}

function deletedProjectsDialog() {
  const projects = data.projects.filter(project => project.deleted)
    .sort((left, right) => right.deleted.localeCompare(left.deleted));
  dialog.innerHTML = `<div class="dialog-body"><h2 id="dialog-title">最近删除</h2>
    ${projects.length ? `<ul class="entry-list">${projects.map(project => {
      const label = project.kind === 'idea' ? 'IDEA 想法' : project.finished ? '完结项目' : '在研项目';
      return `<li><div><strong>${esc(project.title)}</strong>
        <small>${label} · 删除于 ${project.deleted}</small></div>
        ${button('恢复', 'restore-project', `data-deleted-id="${esc(project.id)}" aria-label="恢复 ${esc(project.title)}"`)}</li>`;
    }).join('')}</ul>` : '<p>还没有删除的档案。</p>'}
    <div class="button-row dialog-actions">${button('关闭', 'dismiss')}</div></div>`;
  if (!dialog.open) dialog.showModal();
}

async function restoreProject(id) {
  await changeData(next => setProjectDeleted(next, id, false));
  render();
  deletedProjectsDialog();
  notify('档案已恢复到原来的栏目');
}

function taskForm(existing, quadrant = 'neither') {
  const fields = text('任务标题', 'title', existing?.title, 'required maxlength="120"')
    + select('象限', 'quadrant', Object.entries(QUADRANTS).map(([key, group]) => [key, group.label]), existing?.quadrant ?? quadrant)
    + `<label class="field">优先级星级<select name="priority">${[5,4,3,2,1].map(n => `<option value="${n}" ${(existing?.priority ?? 3) === n ? 'selected' : ''}>${'★'.repeat(n)}${'☆'.repeat(5-n)}（${n}星）</option>`).join('')}</select></label>`
    + `<label class="field">开始时间（可选）<input type="datetime-local" name="startAt" value="${esc(existing?.startAt ?? '')}"></label>`
    + `<label class="field">结束时间（可选）<input type="datetime-local" name="endAt" value="${esc(existing?.endAt ?? '')}"></label>`
    + area('备注（可选）', 'note', existing?.note)
    + (existing ? `<div>${button('删除任务', 'delete-task', `data-task="${esc(existing.id)}"`, 'danger')}</div>` : '');
  form(existing ? '编辑任务' : '新建任务', fields, existing ? '确认保存' : '确认新建', async value => {
    const fields = Object.fromEntries(['title', 'quadrant', 'note', 'priority', 'startAt', 'endAt'].map(key => [key, value(key)]));
    await changeData(next => saveTask(next, existing?.id, fields));
    return () => { render(); notify(existing ? '任务已更新' : '任务已添加'); };
  });
}

function deleteTaskForm(task) {
  form('删除任务', '', '删除任务', async () => {
    await changeData(next => removeTask(next, task.id));
    return () => { render({ focus: true }); notify('任务已删除'); };
  }, `「${esc(task.title)}」及其完成记录将从四象限和视图总览移除。`, 'danger-solid');
}

async function writeProgress(project, percent) {
  const complete = project.kind === 'active' && percent === 100;
  await changeData(next => {
    const target = findProject(next, project.id);
    if (target.kind !== project.kind) throw new Error('档案状态已变化，请重新打开。');
    setProgress(target, percent);
  });
  if (complete) {
    ui.folder = 'initial';
    ui.completedTab = 'submissions';
    ui.mobileDetail = true;
    ui.project.completed = project.id;
    return () => { navigate('completed'); notify('已移入初步完结'); };
  }
  return () => {
    render();
    notify(project.kind === 'idea' ? '想法成熟度已更新' : '研究进度已更新');
  };
}

function previewProgress(editor, input) {
  const value = input.valueAsNumber;
  const valid = Number.isInteger(value) && value >= 0 && value <= 100;
  const percent = valid ? value : Number(editor.dataset.saved);
  const confirm = editor.querySelector('[data-action="confirm-progress"]');
  confirm.disabled = !valid || percent === Number(editor.dataset.saved);
  editor.querySelector('[data-progress-warning]').hidden = !(valid && percent === 100 && confirm.dataset.archiveAtFull);
  for (const segment of editor.querySelectorAll('.segment')) {
    const step = Number(segment.dataset.percent);
    segment.style.setProperty('--fill', `${Math.max(0, Math.min(100, (percent - step + 10) * 10))}%`);
    segment.setAttribute('aria-pressed', String(percent === step));
  }
}

function focusProgressControl(control, action) {
  const marker = control.dataset.task ? 'task' : 'project';
  const row = control.closest('.todo-row');
  const rows = row ? [...main.querySelectorAll('.todo-row')] : [];
  const index = rows.indexOf(row);
  const key = control.dataset[marker];
  return () => {
    const selector = `[data-action="${action}"][data-${marker}="${CSS.escape(key)}"]`;
    const scope = index < 0 ? main : main.querySelectorAll('.todo-row')[index];
    (scope?.querySelector(selector) ?? main.querySelector(selector))?.focus({ preventScroll: true });
  };
}

function noteForm(project, date) {
  if (!isDate(date)) return;
  const existing = project.notes[date];
  const labels = noteLabels(existing?.kind ?? project.kind);
  const previous = !existing && previousNext(project, date);
  const fields = ['advance', 'blocker', 'next'].map((key, index) => area(labels[index], key, existing?.[key])).join('');
  form(existing ? '编辑每日记录' : '记录科研工作', fields, '保存卡片', async value => {
    const note = { advance: value('advance'), blocker: value('blocker'), next: value('next') };
    if (!Object.values(note).some(Boolean)) throw new Error('请至少填写一项内容。');
    await changeData(next => saveNote(findProject(next, project.id), date, note));
    ui.noteDate = date;
    return () => { render(); notify('每日卡片已保存'); };
  }, date + (previous ? ' · 上次的下一步　' + esc(previous) : ''));
}

function ideaToActive(project) {
  form('转为在研项目', '', '转为在研', async () => {
    await changeData(next => {
      const promoted = findProject(next, project.id);
      const sourceTheme = next.themes.find(theme => theme.kind === 'idea' && theme.id === promoted.themeId);
      promoteIdea(promoted);
      if (sourceTheme) {
        let targetTheme = next.themes.find(theme => theme.kind === 'active' && theme.title.toLowerCase() === sourceTheme.title.toLowerCase());
        if (!targetTheme) { targetTheme = { ...sourceTheme, id: crypto.randomUUID(), kind: 'active' }; next.themes.push(targetTheme); }
        promoted.themeId = targetTheme.id;
      }
    });
    ui.project.active = project.id;
    ui.mobileDetail = true;
    ui.noteDate = today();
    return () => { navigate('active'); notify('已转入在研项目'); };
  }, `「${esc(project.title)}」的探索记录会随档案保留。在研进度从 0% 开始。`);
}

function submissionForm(project) {
  const resubmit = Boolean(currentSubmission(project));
  form(resubmit ? '新增改投' : '新建投稿',
    text('期刊名称', 'journal', '', 'required maxlength="180"') + dateField('投稿日期', 'date', today()),
    '保存投稿', async value => {
      await changeData(next => addSubmission(findProject(next, project.id), value('journal'), value('date')));
      return () => { render(); notify('投稿记录已保存'); };
    });
}

function statusForm(project, status) {
  if (!['review', 'rejected', 'accepted'].includes(status)) return;
  const submissionId = currentSubmission(project)?.id;
  const label = STATUS[status];
  form('标记' + label, dateField(label + '日期', 'date', today()), '保存状态', async value => {
    const target = await changeData(next => {
      const latest = findProject(next, project.id);
      const submission = currentSubmission(latest);
      if (!submission || submission.id !== submissionId) throw new Error('当前投稿已变化，请重新打开。');
      setStatus(submission, status, value('date'));
      return folderOf(latest);
    });
    ui.folder = target;
    ui.completedTab = 'submissions';
    ui.project.completed = project.id;
    ui.mobileDetail = true;
    return () => { render(); notify('已移入' + FOLDERS[target]); };
  });
}

function roundForm(project, roundId) {
  const submission = currentSubmission(project);
  const existing = submission?.rounds.find(round => round.id === roundId);
  if (!submission) return;
  const label = roundLabel(existing ? submission.rounds.indexOf(existing) : submission.rounds.length);
  form((existing ? '编辑' : '记录') + label,
    dateField('收到返修日期', 'received', existing?.received ?? today())
      + dateField('返修截止日', 'due', existing?.due ?? '', false)
      + dateField('提交日期', 'sent', existing?.sent ?? '', false)
      + area('审稿意见与返修事项', 'comments', existing?.comments),
    '保存返修', async value => {
      await changeData(next => {
        const current = currentSubmission(findProject(next, project.id));
        if (!current || current.id !== submission.id) throw new Error('当前投稿已变化，请重新打开。');
        saveRound(current, roundId, Object.fromEntries(['received', 'due', 'sent', 'comments'].map(key => [key, value(key)])));
      });
      return () => { render(); notify(label + '已保存'); };
    });
}

function timeForm(entry, timer = false) {
  const projects = data.projects.filter(project => !project.deleted || project.id === entry?.project);
  if (!projects.length) {
    notify('请先新建一个在研项目或 IDEA 想法。');
    return;
  }
  const selected = entry?.project ?? projects.find(project => project.id === ui.project[ui.page])?.id ?? projects[0].id;
  const choices = projects.map(project => [project.id, project.title + (project.deleted ? '（已删除）' : '')]);
  const seconds = entry?.seconds ?? 0;
  const duration = `<div class="time-fields">${number('小时', 'hours', Math.floor(seconds / 3600), 24)}
    ${number('分钟', 'minutes', Math.floor(seconds / 60) % 60, 59)}${number('秒', 'seconds', seconds % 60, 59)}</div>`;
  form(timer ? '开始科研计时' : entry ? '编辑时长' : '补记科研时长',
    select('关联项目', 'project', choices, selected)
      + select('工作类型', 'activity', Object.entries(ACTIVITY), entry?.activity || 'research')
      + (timer ? '' : dateField('工作日期', 'date', entry?.date ?? ui.reviewDate) + duration)
      + text('备注（可选）', 'description', entry?.description, 'maxlength="350"'),
    timer ? '开始计时' : '保存时长', async value => {
      const metadata = { project: value('project'), activity: value('activity'), description: value('description') };
      await changeData(next => {
        if (timer) {
          if (next.timer) throw new Error('已经有一个正在运行的计时。');
          findProject(next, metadata.project);
          next.timer = { ...metadata, started: Date.now() };
        } else {
          if (metadata.project !== entry?.project) findProject(next, metadata.project);
          addTime(next, {
            ...metadata, id: entry?.id, date: value('date'),
            seconds: Number(value('hours')) * 3600 + Number(value('minutes')) * 60 + Number(value('seconds')),
          });
        }
      });
      if (!timer) pickDate(value('date'), 'day', false);
      return () => { render(); notify(timer ? '已开始计时' : '科研时长已保存'); };
    }, timer ? '结束计时时保存时长。跨越北京时间零点的记录会分到对应日期。' : '');
}

function reflectionForm() {
  const date = ui.reviewDate;
  const existing = data.reflections[date];
  form('每日复盘', area('今天最重要的推进', 'advance', existing?.advance)
    + area('明天先做什么', 'next', existing?.next), '保存复盘', async value => {
    const note = { advance: value('advance'), next: value('next') };
    if (!Object.values(note).some(Boolean)) throw new Error('请至少填写一项内容。');
    await changeData(next => { next.reflections[date] = note; });
    return () => { render(); notify('当日复盘已保存'); };
  }, date);
}

function themeForm() {
  const draft = { ...data.appearance };
  const options = Object.entries(THEMES);
  const fields = `<div class="field"><span>配色预设</span><div class="theme-presets" role="group" aria-label="配色预设">
    ${options.map(([key, preset]) => `<button type="button" class="theme-preset" data-preset="${key}"
      aria-pressed="false" style="--swatch-base:${preset.background};--swatch-accent:${preset.accent}">
      <span aria-hidden="true"></span>${preset.label}</button>`).join('')}</div></div>
    <div class="theme-colors">
      <label class="field">背景色<input type="color" name="background" value="${draft.background}"></label>
      <label class="field">强调色<input type="color" name="accent" value="${draft.accent}"></label>
    </div>
    ${select('背景显示范围', 'backgroundScope', [['workspace', '整个工作台（含导航）'], ['content-only', '仅主内容区']], draft.backgroundScope)}
    <div class="field"><label>自定义背景图片
      <input type="file" name="wallpaper" accept="image/png,image/jpeg,image/webp"></label>
      <div class="section-head"><span class="metadata" data-wallpaper-status></span>
        <button type="button" class="text-button" data-wallpaper-remove>移除背景图片</button></div></div>
    <div class="theme-transparency">
      <label class="field"><span>背景图片透明度 <output name="wallpaperTransparencyLabel">${draft.wallpaperTransparency}%</output></span>
        <input type="range" name="wallpaperTransparency" min="0" max="100" step="1" value="${draft.wallpaperTransparency}">
        <span class="metadata">0% 最清晰，100% 隐藏图片。</span></label>
      <label class="field"><span>卡片透明度 <output name="transparencyLabel">${draft.transparency}%</output></span>
        <input type="range" name="transparency" min="0" max="30" step="1" value="${draft.transparency}">
        <span class="metadata">调高可透出更多背景。</span></label>
    </div>
    <label class="checkbox"><input type="checkbox" name="motion" ${draft.motion ? 'checked' : ''}>启用轻微界面动效</label>`;
  const editor = form('外观与主题', fields, '保存主题', async () => {
    await changeData(next => { next.appearance = draft; });
    return () => { render(); notify('主题已保存'); };
  }, '修改时会实时预览。主题随这份工作台数据保存。');
  const picker = editor.elements.wallpaper;
  const remove = editor.querySelector('[data-wallpaper-remove]');
  const submit = editor.querySelector('[type="submit"]');
  const error = editor.querySelector('.dialog-error');

  function preview() {
    paintAppearance(draft);
    editor.elements.background.value = draft.background;
    editor.elements.accent.value = draft.accent;
    editor.elements.transparencyLabel.value = draft.transparency + '%';
    editor.elements.wallpaperTransparencyLabel.value = draft.wallpaperTransparency + '%';
    editor.querySelector('[data-wallpaper-status]').textContent = draft.wallpaper ? '已应用背景图片' : 'PNG、JPG 或 WebP，最大 15 MB';
    remove.hidden = !draft.wallpaper;
    editor.querySelectorAll('[data-preset]').forEach(control => {
      const preset = THEMES[control.dataset.preset];
      control.setAttribute('aria-pressed', preset.background === draft.background && preset.accent === draft.accent);
    });
  }
  editor.addEventListener('click', event => {
    const control = event.target.closest('[data-preset]');
    if (control) {
      const { background, accent } = THEMES[control.dataset.preset];
      Object.assign(draft, { background, accent });
      preview();
    }
  });
  editor.addEventListener('input', event => {
    const control = event.target;
    if (['transparency', 'wallpaperTransparency'].includes(control.name)) draft[control.name] = Number(control.value);
    else if (control.name === 'motion') draft.motion = control.checked;
    else if (['background', 'accent'].includes(control.name)) draft[control.name] = control.value;
    else return;
    preview();
  });
  editor.elements.backgroundScope.addEventListener('change', event => {
    draft.backgroundScope = event.target.value;
    preview();
  });
  remove.addEventListener('click', () => {
    draft.wallpaper = '';
    picker.value = '';
    error.textContent = '';
    preview();
  });
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    submit.disabled = picker.disabled = remove.disabled = true;
    error.textContent = '';
    try {
      const wallpaper = await prepareWallpaper(file);
      if (dialog.open && dialog.contains(editor)) {
        draft.wallpaper = wallpaper;
        preview();
      }
    } catch (reason) {
      error.textContent = reason.message || '无法读取这张背景图片。';
    } finally {
      submit.disabled = picker.disabled = remove.disabled = false;
      picker.value = '';
    }
  });
  preview();
}

function download(filename, content, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function backup() {

  if (storageError) {
    try {
      const raw = localStorage.getItem(STORAGE);
      if (raw === null) throw new Error('没有可导出的原始记录。');
      download('科研工作台-原始数据-' + today() + '.json', raw);
    } catch (error) { notify(error.message); }
    return;
  }
  download('科研工作台-整库备份-' + today() + '.json', JSON.stringify({
    format: 'research-workbench', appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data: account ? data : readStorage(),
  }, null, 2));
  const message = '已开始下载备份文件，请查看浏览器的下载列表。';
  const feedback = dialog.querySelector('[data-backup-feedback]');
  if (feedback) feedback.textContent = message;
  else notify(message);
}

function backupSummary(dataset) {
  const notes = dataset.projects.reduce((total, project) => total + Object.keys(project.notes).length, 0);
  const ratings = Object.keys(dataset.ratings).length;
  return `<ul class="backup-summary"><li><strong>${dataset.projects.length}</strong> 项目和想法</li>
    <li><strong>${notes}</strong> 日卡</li><li><strong>${ratings}</strong> 每日评价</li>
    <li><strong>${dataset.tasks.length}</strong> Todo 任务</li>
    <li><strong>${dataset.time.length}</strong> 时长记录</li></ul>`;
}

function restoreForm() {
  form('从备份恢复记录', '<label class="field">选择备份文件<input type="file" name="backup" accept=".json,application/json" required></label>',
  '查看备份内容', async (_, values) => {
    const file = values.get('backup');
    if (!file?.size) throw new Error('请选择一份备份文件。');
    let restored;
    try {
      restored = parseBackup(await file.text());
    } catch (error) {
      throw new Error(error instanceof SyntaxError ? '无法读取这份 JSON 备份。' : error.message);
    }
    return () => restorePreview(restored, file.name);
  }, '找到先前下载的「科研工作台-整库备份」JSON 文件。选好后可以先核对内容，再决定是否恢复。');
}

function restorePreview(restored, filename) {
  form('核对备份后恢复',
    `<div class="backup-step"><strong>${esc(filename)}</strong>${backupSummary(restored)}</div>
    <div class="backup-step backup-warning"><strong>恢复会替换当前入口的数据</strong>
    ${storageError ? '' : backupSummary(data)}
    ${button(storageError ? '下载当前原始数据' : '先下载当前备份', 'backup')}
    <p data-backup-feedback role="status"></p></div>`,
    '确认恢复', async () => {
      await save(restored);
      ui = initialUI();
      return () => { render(); notify('已从备份恢复记录和主题'); };
    });
}

function dataDialog() {
  dialog.innerHTML = `<div class="dialog-body"><h2 id="dialog-title">数据与备份</h2>
    <p>${account ? '此个人空间及其记录保存在当前浏览器。建议定期下载备份。' : '记录保存在当前浏览器。登录个人空间可与访客记录分开管理。'}</p>
    ${storageError ? '' : backupSummary(data)}
    <section class="backup-step"><h3>下载一份备份</h3>
      <p>生成一个 JSON 文件，包含项目、日卡、评价、投稿、时长、Todo 任务和主题。下载后可把文件复制到 E 盘的「数据备份」文件夹。</p>
      ${button(storageError ? '下载原始数据' : '下载备份文件', 'backup', '', 'primary')}
      <p data-backup-feedback role="status"></p></section>
    <section class="backup-step"><h3>用备份找回记录</h3>
      <p>在新的浏览器里选择之前下载的 JSON。核对内容后确认恢复，备份会替换该入口现有的数据。</p>
      ${button('选择备份文件', 'restore')}</section>
    <div class="button-row dialog-actions">${button('关闭', 'dismiss')}</div></div>`;
  if (!dialog.open) dialog.showModal();
}

function exportProject(project) {
  const filename = project.title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 70);
  download(filename + '-科研档案.json', JSON.stringify({
    format: 'research-workbench-project', version: 1, project,
    time: data.time.filter(entry => entry.project === project.id),
  }, null, 2));
  notify('项目档案已导出');
}

function pickDate(date, context, repaint = true) {
  if (!isDate(date)) return;
  if (context === 'note') ui.noteDate = date;
  else if (context === 'todo') ui.todoDate = date;
  else {
    ui.reviewDate = date;
    ui.month = date.slice(0, 7);
    ui.year = Number(date.slice(0, 4));
  }
  if (repaint) render();
}

let draggedSortItem = null;
function animateReorder(list, moving, target, after) {
  const before = new Map([...list.children].map(item => [item, item.getBoundingClientRect().top]));
  list.insertBefore(moving, after ? target.nextElementSibling : target);
  const moved = [...list.children];
  for (const item of moved) {
    const delta = before.get(item) - item.getBoundingClientRect().top;
    if (!delta) continue;
    item.style.transition = 'none';
    item.style.transform = `translateY(${delta}px)`;
    item.getBoundingClientRect();
    requestAnimationFrame(() => {
      item.style.transition = 'transform 190ms cubic-bezier(.2,.75,.3,1)';
      item.style.transform = '';
    });
  }
}
main.addEventListener('dragstart', event => {
  const item = event.target.closest('[data-sort-item]');
  if (!item) return;
  draggedSortItem = item;
  item.classList.add('is-dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', item.dataset.id);
});
main.addEventListener('dragover', event => {
  const target = event.target.closest('[data-sort-item]');
  if (!draggedSortItem || !target || target === draggedSortItem) return;
  const sourceList = draggedSortItem.closest('[data-sort-list]');
  const targetList = target.closest('[data-sort-list]');
  if (sourceList !== targetList || draggedSortItem.dataset.sortItem !== target.dataset.sortItem) return;
  event.preventDefault();
  const rect = target.getBoundingClientRect();
  animateReorder(sourceList, draggedSortItem, target, event.clientY > rect.top + rect.height / 2);
});
main.addEventListener('drop', async event => {
  const list = event.target.closest('[data-sort-list]');
  if (!draggedSortItem || !list) return;
  event.preventDefault();
  const itemType = list.dataset.sortList;
  const ids = [...list.querySelectorAll(`[data-sort-item="${itemType}"]`)].map(item => item.dataset.id);
  try {
    if (itemType === 'theme') {
      const kind = draggedSortItem.dataset.kind;
      await changeData(next => reorderThemes(next, kind, ids));
    } else if (itemType === 'project') {
      const themeId = ui.themeId[ui.page] === '__uncategorized__' ? '' : ui.themeId[ui.page];
      await changeData(next => reorderProjects(next, ui.page, themeId, ids));
    }
    render();
  } catch (error) { notify(error.message || '顺序保存失败。'); }
});
main.addEventListener('dragend', () => {
  draggedSortItem?.classList.remove('is-dragging');
  draggedSortItem = null;
});

document.addEventListener('click', async event => {
  const control = event.target.closest('[data-action]');
  if (!control || control.disabled) return;
  const args = control.dataset;
  const action = args.action;
  try {
    const project = args.project ? findProject(data, args.project) : null;
    switch (action) {
      case 'open-theme': {
        const kind = args.kind;
        ui.themeId[kind] = args.theme;
        const matching = data.projects.filter(item => item.kind === kind && !item.finished && !item.deleted
          && (args.theme === '__uncategorized__' ? !item.themeId : item.themeId === args.theme));
        ui.project[kind] = matching[0]?.id;
        ui.mobileDetail = false; render(); break;
      }
      case 'new-theme': topicForm(args.kind); break;
      case 'edit-theme': { const theme = data.themes.find(item => item.id === args.theme && item.kind === args.kind); if (theme) topicForm(args.kind, theme); break; }
      case 'delete-theme': { const theme = data.themes.find(item => item.id === args.theme && item.kind === args.kind); if (theme) deleteThemeForm(args.kind, theme); break; }
      case 'select-project':
        ui.project[ui.page] = project.id;
        ui.mobileDetail = true;
        ui.noteDate = today();
        render();
        break;
      case 'back-list': ui.mobileDetail = false; render(); break;
      case 'back-theme': ui.themeId[args.kind] = ''; ui.mobileDetail = false; render(); break;
      case 'create': projectForm(args.kind); break;
      case 'delete-project':
        control.closest('details').open = false;
        deleteProjectForm(project);
        break;
      case 'deleted-projects': deletedProjectsDialog(); break;
      case 'restore-project': await restoreProject(args.deletedId); break;
      case 'edit-project': projectForm(project.kind, project); break;
      case 'edit-note': noteForm(project, args.date); break;
      case 'toggle-progress': {
        const focus = focusProgressControl(control, 'toggle-progress');
        await changeData(next => {
          const item = project ? findProject(next, project.id) : findTask(next, args.task);
          item.showProgress = !(item.showProgress ?? (project ? true : item.progress != null));
        });
        render();
        focus();
        break;
      }
      case 'stage-progress': {
        const editor = control.closest('[data-progress-editor]');
        const input = editor.querySelector('[data-progress-value]');
        input.value = args.percent;
        previewProgress(editor, input);
        break;
      }
      case 'confirm-progress': {
        const input = control.closest('[data-progress-editor]').querySelector('[data-progress-value]');
        const focus = focusProgressControl(control, 'toggle-progress');
        if (project) (await writeProgress(project, input.valueAsNumber))();
        else {
          await changeData(next => setTaskProgress(findTask(next, args.task), input.valueAsNumber));
          render();
          notify('任务进度已更新');
        }
        focus();
        break;
      }
      case 'promote': ideaToActive(project); break;
      case 'folder':
        ui.folder = args.folder;
        ui.completedTab = 'submissions';
        ui.mobileDetail = false;
        render();
        break;
      case 'completed-tab': ui.completedTab = args.tab; render(); break;
      case 'add-submission': submissionForm(project); break;
      case 'submission-status': statusForm(project, args.status); break;
      case 'round': roundForm(project, args.round); break;
      case 'todo-tab': ui.todoTab = args.view; render({ animate: true }); break;
      case 'todo-view': ui.todoView = args.view; render({ animate: true }); break;
      case 'new-task': taskForm(null, args.quadrant); break;
      case 'edit-task': taskForm(findTask(data, args.task)); break;
      case 'delete-task': deleteTaskForm(findTask(data, args.task)); break;
      case 'toggle-task': {
        const task = findTask(data, args.task);
        await changeData(next => setTaskCompleted(next, task.id, !task.completed));
        render();
        if (!main.contains(document.activeElement)) {
          main.querySelector(`[data-action="fold-tasks"][data-quadrant="${task.quadrant}"]`)
            ?.focus({ preventScroll: true });
        }
        notify(task.completed ? '任务已移回待办' : '任务已完成');
        break;
      }
      case 'fold-tasks':
        if (ui.todoCompleted.has(args.quadrant)) ui.todoCompleted.delete(args.quadrant);
        else ui.todoCompleted.add(args.quadrant);
        render();
        break;
      case 'todo-calendar': pickDate(args.date, 'todo'); break;
      case 'todo-step-month':
      case 'todo-open-month': {
        const month = args.month ?? shiftMonth(ui.todoDate.slice(0, 7), Number(args.offset));
        ui.todoView = 'month';
        pickDate(month === today().slice(0, 7) ? today() : month + '-01', 'todo');
        break;
      }
      case 'todo-step-year': {
        const year = Math.min(9999, Math.max(1000, Number(ui.todoDate.slice(0, 4)) + Number(args.offset)));
        pickDate(year === Number(today().slice(0, 4)) ? today() : year + '-01-01', 'todo');
        break;
      }
      case 'review-view': ui.reviewView = args.view; render({ animate: true }); break;
      case 'rate-today':
        ui.reviewView = 'day';
        pickDate(today(), 'day', false);
        render({ animate: true });
        (main.querySelector('.rating-choice[aria-pressed="true"]') ?? main.querySelector('.rating-choice'))?.focus();
        break;
      case 'rate-day':
        await changeData(next => setRating(next, args.date, args.grade));
        render();
        notify(args.grade ? '已记录 ' + RATINGS[args.grade].name : '已取消这一天的评价');
        break;
      case 'select-calendar': pickDate(args.date, 'day'); break;
      case 'step-day': pickDate(args.date, args.context); break;
      case 'step-month': {
        const month = shiftMonth(ui.month, Number(args.offset));
        pickDate(month === today().slice(0, 7) ? today() : month + '-01', 'day');
        break;
      }
      case 'step-year':
        ui.year = Math.min(9999, Math.max(1000, ui.year + Number(args.offset)));
        render({ animate: true });
        break;
      case 'open-month':
        ui.reviewView = 'month';
        pickDate(args.month === today().slice(0, 7) ? today() : args.month + '-01', 'day', false);
        render({ animate: true });
        break;
      case 'edit-time': timeForm(data.time.find(entry => entry.id === args.entry)); break;
      case 'start-timer': timeForm(null, true); break;
      case 'stop-timer':
        await changeData(next => stopTimer(next));
        pickDate(today(), 'day');
        notify('计时结束，科研时长已保存');
        break;
      case 'reflection': reflectionForm(); break;
      case 'account': accountDialog(); break;
      case 'account-in': accountForm(); break;
      case 'account-register': accountForm(true); break;
      case 'account-out':
        localStorage.removeItem(LAST_ACCOUNT);
        account = null;
        load(); updateAccount(); showSync(); render(); accountDialog();
        break;
      case 'toggle-sidebar': toggleSidebar(); break;
      case 'data': dataDialog(); break;
      case 'appearance': themeForm(); break;
      case 'backup': backup(); break;
      case 'restore': restoreForm(); break;
      case 'dismiss': closeDialog(); break;
      case 'export-project': exportProject(project); break;
    }
  } catch (error) {
    notify(error.message || '操作未完成，请重试。');
  }
});

document.addEventListener('change', event => {
  if (event.target.matches('input[type="date"][data-context]')) pickDate(event.target.value, event.target.dataset.context);
});
main.addEventListener('input', event => {
  const input = event.target;
  if (input.matches('[data-progress-value]')) previewProgress(input.closest('[data-progress-editor]'), input);
});
window.addEventListener('hashchange', () => {
  const page = currentPage();
  if (ui.page === page) return;
  ui.page = page;
  ui.mobileDetail = false;
  render({ focus: true, animate: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
});
window.addEventListener('storage', event => {
  if (event.key === STORAGE || event.key === (account && accountStorage(account.username)) || event.key === null) { load(); updateAccount(); render(); }
});
dialog.addEventListener('cancel', event => {
  if (dialog.querySelector('button[type="submit"]:disabled')) event.preventDefault();
});
dialog.addEventListener('close', () => paintAppearance(data.appearance));

load();
try { setSidebarHidden(localStorage.getItem(SIDEBAR_STATE) === 'true'); } catch { setSidebarHidden(false); }
navigation.innerHTML = nav();
render();
updateAccount();
showSync();
setInterval(() => {
  const timer = main.querySelector('[data-running="true"]');
  if (timer) timer.textContent = timerType(data.timer);
}, 1000);
