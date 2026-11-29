import {
  ACTIVITY, STATUS, workspace, today, shiftMonth, isDate, makeProject, currentSubmission, folderOf,
  setProgress, promoteIdea, saveNote, addSubmission, setStatus, saveRound, addTime, stopTimer, parseBackup,
} from './model.js';
import {
  NAV, FOLDERS, button, esc, nav, previousNext, noteLabels, roundLabel, timerType,
  renderActive, renderIdeas, renderCompleted, renderReview,
} from './views.js';

const STORAGE = 'daily-phd-research-workbench.v1';
const main = document.querySelector('#main');
const navigation = document.querySelector('#navigation');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const renderers = { active: renderActive, idea: renderIdeas, completed: renderCompleted, review: renderReview };
const currentPage = () => Object.hasOwn(NAV, location.hash.slice(1)) ? location.hash.slice(1) : 'active';

function initialUI() {
  const date = today();
  return {
    page: currentPage(), folder: 'initial', completedTab: 'submissions', reviewView: 'month',
    noteDate: date, reviewDate: date, month: date.slice(0, 7), project: {}, mobileDetail: false,
  };
}

let ui = initialUI();
let data = workspace();
let storageError = false;
let toastTimer;

function readStorage() {
  const previous = localStorage.getItem(STORAGE);
  return previous === null ? workspace() : parseBackup(previous);
}

function load() {
  try {
    data = readStorage();
    storageError = false;
  } catch {
    storageError = true;
  }
}

function save(next) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(next));
  } catch {
    throw new Error('本机浏览器无法保存，请检查站点存储权限或可用空间。');
  }
  data = next;
  storageError = false;
}

function changeData(edit) {
  if (storageError) throw new Error('本机数据暂时无法读取，请先检查「数据与备份」。');
  const next = readStorage();
  const result = edit(next);
  save(next);
  return result;
}

function findProject(dataset, id) {
  const project = dataset.projects.find(item => item.id === id);
  if (!project) throw new Error('这个项目已不可用。');
  return project;
}

function render({ focus = false } = {}) {
  navigation.innerHTML = nav(ui.page);
  const buttonInFocus = !dialog.open && main.contains(document.activeElement)
    && document.activeElement.matches('button[data-action]') ? document.activeElement : null;
  main.innerHTML = (storageError
    ? '<p class="storage-alert" role="alert">本机数据暂时无法读取。可以从「数据与备份」导出原始数据或恢复备份。</p>'
    : '') + renderers[ui.page](data, ui);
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
  render({ focus: true });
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

function form(title, fields, submit, onSave, description = '') {
  dialog.innerHTML = `<form class="dialog-body"><h2 id="dialog-title">${title}</h2>
    ${description ? `<p>${description}</p>` : ''}<div class="fields">${fields}</div>
    <p class="dialog-error" role="alert"></p>
    <div class="button-row dialog-actions">${button('取消', 'dismiss')}<button class="button primary" type="submit">${submit}</button></div></form>`;
  if (!dialog.open) dialog.showModal();
  const node = dialog.querySelector('form');
  node.querySelector('input:not([type="hidden"]),textarea,select')?.focus();
  node.addEventListener('submit', async event => {
    event.preventDefault();
    const next = new FormData(node);
    const value = key => String(next.get(key) ?? '').trim();
    const submitButton = node.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    const errorNode = node.querySelector('.dialog-error');
    errorNode.textContent = '';
    try {
      const after = await onSave(value, next);
      if (dialog.open && dialog.contains(node)) closeDialog();
      if (typeof after === 'function') after();
    } catch (error) {
      errorNode.textContent = error.message || '无法保存，请重试。';
      submitButton.disabled = false;
    }
  });
}

function projectForm(kind, existing = null) {
  const idea = kind === 'idea';
  form(existing ? '编辑档案' : idea ? '新建想法' : '新建项目',
    text(idea ? '想法标题' : '项目名称', 'title', existing?.title, 'required maxlength="120"')
      + area(idea ? '一句话描述' : '项目简介', 'summary', existing?.summary),
    existing ? '保存档案' : '创建', value => {
      if (!value('title')) throw new Error('请输入标题。');
      if (idea && !value('summary')) throw new Error('请用一句话描述这个想法。');
      const project = changeData(next => {
        if (existing) {
          const current = findProject(next, existing.id);
          Object.assign(current, { title: value('title'), summary: value('summary'), updated: today() });
          return current;
        }
        const created = makeProject(kind, value('title'), value('summary'));
        next.projects.unshift(created);
        return created;
      });
      ui.project[ui.page] = project.id;
      ui.noteDate = today();
      ui.mobileDetail = true;
      return () => { render(); notify(existing ? '档案已更新' : idea ? '想法已创建' : '项目已创建'); };
    });
}

function writeProgress(project, percent) {
  const complete = project.kind === 'active' && percent === 100;
  changeData(next => {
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

function confirmProgress(project, percent) {
  if (project.kind === 'active' && percent === 100) {
    form('确认研究已完成', '', '确认完成', () => writeProgress(project, 100),
      `「${esc(project.title)}」将移入初步完结，并开启投稿记录。原档案与每日卡片会一并保留。`);
  } else {
    writeProgress(project, percent)();
  }
}

function noteForm(project, date) {
  if (!isDate(date)) return;
  const existing = project.notes[date];
  const labels = noteLabels(existing?.kind ?? project.kind);
  const previous = !existing && previousNext(project, date);
  const fields = ['advance', 'blocker', 'next'].map((key, index) => area(labels[index], key, existing?.[key])).join('');
  form(existing ? '编辑每日记录' : '记录科研工作', fields, '保存卡片', value => {
    const note = { advance: value('advance'), blocker: value('blocker'), next: value('next') };
    if (!Object.values(note).some(Boolean)) throw new Error('请至少填写一项内容。');
    changeData(next => saveNote(findProject(next, project.id), date, note));
    ui.noteDate = date;
    return () => { render(); notify('每日卡片已保存'); };
  }, date + (previous ? ' · 上次的下一步　' + esc(previous) : ''));
}

function ideaToActive(project) {
  form('转为在研项目', '', '转为在研', () => {
    changeData(next => promoteIdea(findProject(next, project.id)));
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
    '保存投稿', value => {
      changeData(next => addSubmission(findProject(next, project.id), value('journal'), value('date')));
      return () => { render(); notify('投稿记录已保存'); };
    });
}

function statusForm(project, status) {
  if (!['review', 'rejected', 'accepted'].includes(status)) return;
  const submissionId = currentSubmission(project)?.id;
  const label = STATUS[status];
  form('标记' + label, dateField(label + '日期', 'date', today()), '保存状态', value => {
    const target = changeData(next => {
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
    '保存返修', value => {
      changeData(next => {
        const current = currentSubmission(findProject(next, project.id));
        if (!current || current.id !== submission.id) throw new Error('当前投稿已变化，请重新打开。');
        saveRound(current, roundId, Object.fromEntries(['received', 'due', 'sent', 'comments'].map(key => [key, value(key)])));
      });
      return () => { render(); notify(label + '已保存'); };
    });
}

function timeForm(entry, timer = false) {
  if (!data.projects.length) {
    notify('请先新建一个在研项目或 IDEA 想法。');
    return;
  }
  const selected = entry?.project || ui.project[ui.page] || data.projects[0].id;
  const choices = data.projects.map(project => [project.id, project.title]);
  const seconds = entry?.seconds ?? 0;
  const duration = `<div class="time-fields">${number('小时', 'hours', Math.floor(seconds / 3600), 24)}
    ${number('分钟', 'minutes', Math.floor(seconds / 60) % 60, 59)}${number('秒', 'seconds', seconds % 60, 59)}</div>`;
  form(timer ? '开始科研计时' : entry ? '编辑时长' : '补记科研时长',
    select('关联项目', 'project', choices, selected)
      + select('工作类型', 'activity', Object.entries(ACTIVITY), entry?.activity || 'research')
      + (timer ? '' : dateField('工作日期', 'date', entry?.date ?? ui.reviewDate) + duration)
      + text('备注（可选）', 'description', entry?.description, 'maxlength="350"'),
    timer ? '开始计时' : '保存时长', value => {
      const metadata = { project: value('project'), activity: value('activity'), description: value('description') };
      changeData(next => {
        if (timer) {
          if (next.timer) throw new Error('已经有一个正在运行的计时。');
          findProject(next, metadata.project);
          next.timer = { ...metadata, started: Date.now() };
        } else {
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
    + area('明天先做什么', 'next', existing?.next), '保存复盘', value => {
    const note = { advance: value('advance'), next: value('next') };
    if (!Object.values(note).some(Boolean)) throw new Error('请至少填写一项内容。');
    changeData(next => { next.reflections[date] = note; });
    return () => { render(); notify('当日复盘已保存'); };
  }, date);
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
    format: 'research-workbench', exportedAt: new Date().toISOString(), data: readStorage(),
  }, null, 2));
}

function restoreForm() {
  form('恢复整库备份', '<label class="field">选择备份文件<input type="file" name="backup" accept=".json,application/json" required></label>'
    + '<label class="checkbox"><input type="checkbox" required> 我确认用此备份替换当前浏览器中的工作台数据</label>',
  '恢复数据', async (_, values) => {
    const file = values.get('backup');
    if (!file?.size) throw new Error('请选择一份备份文件。');
    let restored;
    try {
      restored = parseBackup(await file.text());
    } catch (error) {
      throw new Error(error instanceof SyntaxError ? '无法读取这份 JSON 备份。' : error.message);
    }
    save(restored);
    ui = initialUI();
    return () => { render(); notify('整库备份已恢复'); };
  }, '恢复会替换当前记录。建议先导出一份现有备份。');
}

function dataDialog() {
  dialog.innerHTML = `<div class="dialog-body"><h2 id="dialog-title">数据与备份</h2>
    <p>项目、每日卡片、投稿及科研时长保存在当前浏览器。更换设备或浏览器时，可用整库备份恢复。</p>
    <div class="button-row">${button(storageError ? '导出原始数据' : '导出整库备份', 'backup', '', 'primary')}
    ${button('导入并恢复', 'restore')}${button('关闭', 'dismiss')}</div></div>`;
  dialog.showModal();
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
  else {
    ui.reviewDate = date;
    ui.month = date.slice(0, 7);
  }
  if (repaint) render();
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control || control.disabled) return;
  const args = control.dataset;
  const action = args.action;
  try {
    const project = args.project ? findProject(data, args.project) : null;
    switch (action) {
      case 'select-project':
        ui.project[ui.page] = project.id;
        ui.mobileDetail = true;
        ui.noteDate = today();
        render();
        if (ui.page === 'idea') main.querySelector('#idea-notes')?.scrollIntoView({ block: 'nearest' });
        break;
      case 'back-list': ui.mobileDetail = false; render(); break;
      case 'create': projectForm(args.kind); break;
      case 'edit-project': projectForm(project.kind, project); break;
      case 'edit-note': noteForm(project, args.date); break;
      case 'set-progress': confirmProgress(project, Number(args.percent)); break;
      case 'custom-progress':
        form('更新百分比', number('百分比（0–100）', 'value', project.progress, 100), '保存', value => {
          const percent = Number(value('value'));
          return project.kind === 'active' && percent === 100
            ? () => confirmProgress(project, percent) : writeProgress(project, percent);
        });
        break;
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
      case 'review-view': ui.reviewView = args.view; render(); break;
      case 'select-calendar': pickDate(args.date, 'day'); break;
      case 'step-day': pickDate(args.date, args.context); break;
      case 'step-month': {
        const month = shiftMonth(ui.month, Number(args.offset));
        pickDate(month === today().slice(0, 7) ? today() : month + '-01', 'day');
        break;
      }
      case 'edit-time': timeForm(data.time.find(entry => entry.id === args.entry)); break;
      case 'start-timer': timeForm(null, true); break;
      case 'stop-timer':
        changeData(next => stopTimer(next));
        pickDate(today(), 'day');
        notify('计时结束，科研时长已保存');
        break;
      case 'reflection': reflectionForm(); break;
      case 'data': dataDialog(); break;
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
window.addEventListener('hashchange', () => {
  const page = currentPage();
  if (ui.page === page) return;
  ui.page = page;
  ui.mobileDetail = false;
  render({ focus: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
});
window.addEventListener('storage', event => {
  if (event.key === STORAGE || event.key === null) { load(); render(); }
});
dialog.addEventListener('cancel', event => {
  if (dialog.querySelector('button[type="submit"]:disabled')) event.preventDefault();
});

load();
render();
setInterval(() => {
  const timer = main.querySelector('[data-running="true"]');
  if (timer) timer.textContent = timerType(data.timer);
}, 1000);
