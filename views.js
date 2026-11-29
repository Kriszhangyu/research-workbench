import {
  ACTIVITY, STATUS, today, shiftDay, calendarDays, canSubmit, currentSubmission,
  folderOf, byProject, entriesForDay, monthEntries, secondsOf, formatDuration,
} from './model.js';

export const NAV = {
  active: ['在研项目', '▱'], idea: ['IDEA 想法', '♧'], completed: ['完结项目', ''],
  review: ['复盘', '<i></i><i></i><i></i>'],
};
export const FOLDERS = { initial: '初步完结', review: '外审项目', accepted: '录用项目' };
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, character => entities[character]);

export function button(label, action, attrs = '', style = '') {
  return `<button type="button" class="button ${style}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
}

const link = (label, action, attrs = '', style = '') =>
  `<button type="button" class="text-button ${style}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
const asProject = project => `data-project="${esc(project.id)}"`;
const asDate = date => `data-date="${date}"`;

export function nav(current) {
  return Object.entries(NAV).map(([key, [label, icon]]) => `<a class="nav-link" href="#${key}"
    ${key === current ? 'aria-current="page"' : ''}><span class="icon icon-${key}" aria-hidden="true">${icon}</span>${label}</a>`).join('');
}

function localDate(date) {
  const [, month, day] = date.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

export function roundLabel(index) {
  return (['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][index] ?? index + 1) + '返';
}

function header(title, description, actions = '') {
  return `<div class="page-utilities button-row">${link('数据与备份', 'data')}</div>
    <header class="page-title"><div><h1>${title}</h1><p>${description}</p></div>
    <div class="button-row">${actions}</div></header>`;
}

function empty(title, message) {
  return `<section class="panel empty"><h2>${title}</h2><p>${message}</p></section>`;
}

function selectedProject(projects, id) {
  return projects.find(project => project.id === id) ?? projects[0];
}

function listPanel(projects, selected, caption, secondary) {
  return `<aside class="list-panel" aria-label="${caption}"><div class="list-heading">${caption} · ${projects.length}</div>
    <ul class="project-list">${projects.map(project => `<li><button type="button" class="project-button" data-action="select-project"
      ${asProject(project)} aria-pressed="${project.id === selected.id}"><strong>${esc(project.title)}</strong>
      <span>${esc(secondary(project))}</span></button></li>`).join('')}</ul></aside>`;
}

function progress(project) {
  const label = project.kind === 'idea' ? '想法成熟度' : '研究进度';
  const attrs = asProject(project);
  const blocks = Array.from({ length: 10 }, (_, index) => {
    const percent = (index + 1) * 10;
    const fill = Math.max(0, Math.min(100, (project.progress - index * 10) * 10));
    return `<button type="button" class="segment" data-action="set-progress" ${attrs} data-percent="${percent}"
      title="设为 ${percent}%" aria-label="设置${label}为 ${percent}%" style="--fill:${fill}%"></button>`;
  }).join('');
  return `<section class="progress"><div class="progress-caption"><span>${label}</span>
    <button class="progress-number" type="button" data-action="custom-progress" ${attrs}
      title="输入百分比" aria-label="输入百分比，当前 ${project.progress}%">${project.progress}%</button></div>
    <div class="segments" role="group" aria-label="${label}分段选择">${blocks}</div></section>`;
}

export function noteLabels(kind) {
  return kind === 'idea' ? ['研究问题', '验证卡点', '下一步验证'] : ['今日推进', '当前卡点', '下一步'];
}

function noteLines(note) {
  const labels = noteLabels(note.kind);
  return `<dl class="note-lines">${['advance', 'blocker', 'next'].map((key, index) =>
    `<dt>${labels[index]}</dt><dd>${esc(note[key] || '—')}</dd>`).join('')}</dl>`;
}

function dateToolbar(date, context) {
  const attrs = `data-context="${context}"`;
  return `<div class="date-toolbar ${context === 'day' ? 'month-navigator' : ''}">
    ${button('‹', 'step-day', `${attrs} ${asDate(shiftDay(date, -1))} aria-label="前一天"`, 'date-step')}
    <input type="date" aria-label="选择日期" ${attrs} value="${date}">
    ${button('›', 'step-day', `${attrs} ${asDate(shiftDay(date, 1))} aria-label="后一天"`, 'date-step')}
    ${link('今天', 'step-day', `${attrs} ${asDate(today())}`)}</div>`;
}

function priorDate(project, date) {
  return Object.keys(project.notes).filter(key => key < date).sort().at(-1);
}

export function previousNext(project, date) {
  return project.notes[priorDate(project, date)]?.next ?? '';
}

function notesPanel(project, date, editable) {
  const note = project.notes[date];
  const recent = priorDate(project, date);
  const previous = previousNext(project, date);
  const isToday = date === today();
  const attrs = asProject(project);
  return `<section><div class="section-head"><h3>每日记录</h3>
    ${recent ? link('上一张卡片', 'step-day', `data-context="note" ${asDate(recent)}`) : ''}</div>
    ${dateToolbar(date, 'note')}
    <div class="note-card"><div class="card-head"><h3>${isToday ? '今日记录' : '每日记录'}</h3>
    <time class="metadata" datetime="${date}">${localDate(date)}</time></div>
    ${!note && previous ? `<p class="hint">上次的下一步　${esc(previous)}</p>` : ''}
    ${note ? noteLines(note) : '<p class="hint">这一天还没有记录。</p>'}
    ${editable ? `<div class="button-row note-foot">
      ${isToday ? '' : link('记录今天', 'edit-note', `${attrs} ${asDate(today())}`)}
      ${button(note ? '编辑记录' : isToday ? '记录今天' : '补记这一天', 'edit-note', `${attrs} ${asDate(date)}`, 'primary')}</div>` : ''}
    </div></section>`;
}

function archiveHead(project) {
  return `<div class="section-head"><h2 class="project-title">${esc(project.title)}</h2>
    <div class="button-row">${link('编辑档案', 'edit-project', asProject(project))}
      ${link('导出档案', 'export-project', asProject(project))}</div></div>
    ${project.summary ? `<p class="summary">${esc(project.summary)}</p>` : ''}
    ${project.idea ? `<p class="hint">转自 IDEA · ${localDate(project.idea.promoted)} · 转入时成熟度 ${project.idea.maturity}%</p>` : ''}`;
}

export function timerType(timer) {
  if (!timer) return '开始计时';
  const elapsed = Math.max(0, Date.now() - timer.started);
  const hours = String(Math.floor(elapsed / 3_600_000)).padStart(2, '0');
  const minutes = String(Math.floor(elapsed / 60_000) % 60).padStart(2, '0');
  const seconds = String(Math.floor(elapsed / 1_000) % 60).padStart(2, '0');
  return `结束计时 ${hours}:${minutes}:${seconds}`;
}

function timerButton(timer) {
  return button(timerType(timer), timer ? 'stop-timer' : 'start-timer', `data-running="${Boolean(timer)}"`, 'timer-button');
}

export function renderActive(data, ui) {
  const projects = data.projects.filter(project => project.kind === 'active' && !project.finished);
  const selected = selectedProject(projects, ui.project.active);
  const create = button('新建项目', 'create', 'data-kind="active"', 'primary');
  return header('在研项目', '查看项目进度与每日工作记录。', timerButton(data.timer) + create)
    + (!selected ? empty('还没有在研项目', '新建一个项目，就能更新进度并记录每天的研究工作。')
      : `<div class="split" data-detail="${ui.mobileDetail}">
        ${listPanel(projects, selected, '在研档案', project => `${project.progress}% · 更新于${localDate(project.updated)}`)}
        <article class="panel detail-panel">${link('返回在研项目', 'back-list', '', 'mobile-back')}
          ${archiveHead(selected)}${progress(selected)}<hr class="detail-divider">${notesPanel(selected, ui.noteDate, true)}
        </article></div>`);
}

export function renderIdeas(data, ui) {
  const projects = data.projects.filter(project => project.kind === 'idea');
  const selected = selectedProject(projects, ui.project.idea);
  const create = button('新建想法', 'create', 'data-kind="idea"', 'primary');
  return header('IDEA 想法', '收集问题、验证思路，并决定何时立项。', create)
    + (!selected ? empty('还没有研究想法', '先记下一句话，之后再补充研究问题和下一步验证。')
      : `<div class="idea-grid">${projects.map(project => `<article class="idea-card ${project.id === selected.id ? 'selected' : ''}">
        <div class="section-head"><div class="idea-label"><span class="idea-dot" aria-hidden="true"></span>
          <h2><button type="button" class="idea-title" data-action="select-project" ${asProject(project)}
            aria-pressed="${project.id === selected.id}">${esc(project.title)}</button></h2></div></div>
        ${project.summary ? `<p class="summary">${esc(project.summary)}</p>` : ''}
        ${progress(project)}
        <div class="button-row">${link('打开记录', 'select-project', asProject(project))}
          ${button('转为在研', 'promote', asProject(project))}</div>
        </article>`).join('')}</div>
        <article class="panel" id="idea-notes">${archiveHead(selected)}<hr class="detail-divider">${notesPanel(selected, ui.noteDate, true)}</article>`);
}

function timeline(project, submission, current) {
  const events = submission.events.map(event => ({ ...event, type: 'event' }));
  submission.rounds.forEach((round, index) => {
    events.push({ type: 'received', date: round.received, round, index });
    if (round.sent) events.push({ type: 'sent', date: round.sent, index });
  });
  const order = item => {
    if (item.type === 'received') return 2 + item.index * 2;
    if (item.type === 'sent') return 3 + item.index * 2;
    if (item.status === 'submitted') return 0;
    if (item.status === 'review') return 1;
    return Number.MAX_SAFE_INTEGER;
  };
  events.sort((left, right) => left.date.localeCompare(right.date) || order(left) - order(right));
  return `<ol class="timeline">${events.map(item => {
    const title = item.type === 'event' ? STATUS[item.status]
      : roundLabel(item.index) + (item.type === 'sent' ? '已提交' : '');
    const round = item.round;
    return `<li><div class="event-title"><strong>${title}</strong><time datetime="${item.date}">${item.date}</time></div>
      ${round?.due ? `<p>返修截止 ${round.due}</p>` : ''}
      ${round?.comments ? `<p>${esc(round.comments)}</p>` : ''}
      ${round && current && submission.status === 'review'
        ? link(round.sent ? '编辑返修' : '填写提交日期', 'round', `${asProject(project)} data-round="${esc(round.id)}"`) : ''}
      </li>`;
  }).join('')}</ol>`;
}

function submissionView(project, submission, current) {
  const attrs = asProject(project);
  const action = (key, style = '') => button(STATUS[key], 'submission-status', `${attrs} data-status="${key}"`, style);
  let actions = '';
  if (current && submission.status === 'submitted') actions = action('review', 'primary') + action('accepted') + action('rejected');
  if (current && submission.status === 'review') {
    const last = submission.rounds.at(-1);
    const roundAction = !last || last.sent
      ? button('记录' + roundLabel(submission.rounds.length), 'round', attrs, 'primary')
      : button('提交' + roundLabel(submission.rounds.length - 1), 'round', `${attrs} data-round="${esc(last.id)}"`, 'primary');
    actions = roundAction + action('accepted') + action('rejected');
  }
  return `<details class="submission" ${current ? 'open' : ''}>
    <summary>${esc(submission.journal)}<span class="status-chip" data-status="${submission.status}">${STATUS[submission.status]}</span></summary>
    ${timeline(project, submission, current)}
    ${actions ? `<div class="button-row">${actions}</div>` : ''}</details>`;
}

export function renderCompleted(data, ui) {
  const projects = data.projects.filter(project => project.finished && folderOf(project) === ui.folder);
  const selected = selectedProject(projects, ui.project.completed);
  const folders = Object.entries(FOLDERS).map(([key, title]) => button(title, 'folder',
    `data-folder="${key}" aria-pressed="${key === ui.folder}"`)).join('');
  const top = header('完结项目', '查看研究档案、期刊投稿和返修历史。')
    + `<div class="folder-strip" role="group" aria-label="完结项目文件夹">${folders}</div>`;
  if (!selected) {
    return top + empty(`${FOLDERS[ui.folder]}暂无项目`, {
      initial: '在研项目确认 100% 完成后，会出现在这里。',
      review: '将当前投稿标记为外审后，项目会出现在这里。',
      accepted: '将当前投稿标记为接受后，项目会出现在这里。',
    }[ui.folder]);
  }
  const current = currentSubmission(selected);
  const archived = ui.completedTab === 'archive';
  const tabs = [['submissions', '投稿记录'], ['archive', '研究档案']].map(([key, label]) =>
    button(label, 'completed-tab', `data-tab="${key}" aria-pressed="${ui.completedTab === key}"`)).join('');
  const add = canSubmit(selected)
    ? button(current ? '新增改投' : '新建投稿', 'add-submission', asProject(selected), 'primary') : '';
  const entries = selected.submissions.slice().reverse().map(item => submissionView(selected, item, item === current)).join('');
  return top + `<div class="split" data-detail="${ui.mobileDetail}">
    ${listPanel(projects, selected, FOLDERS[ui.folder], project => {
      const latest = currentSubmission(project);
      return latest ? STATUS[latest.status] + ' · ' + latest.journal : '待投稿';
    })}
    <article class="panel detail-panel">${link('返回项目列表', 'back-list', '', 'mobile-back')}
      ${archiveHead(selected)}<p class="hint">初步完结于 ${selected.finished}</p><hr class="detail-divider">
      <div class="section-head"><div class="segmented-control" role="group" aria-label="项目详情">${tabs}</div>${archived ? '' : add}</div>
      ${archived ? notesPanel(selected, ui.noteDate, false)
        : entries ? `<div class="submission-list">${entries}</div>` : '<p class="hint">还没有投稿记录。</p>'}
    </article></div>`;
}

const titleFor = (data, id) => data.projects.find(project => project.id === id)?.title ?? '项目';

function ranking(data, entries, title) {
  const items = byProject(entries);
  return `<section class="panel"><h3>${title}</h3>
    ${items.length ? `<ul class="rank-list">${items.map(([id, seconds]) =>
      `<li><span>${esc(titleFor(data, id))}</span><span>${formatDuration(seconds)}</span></li>`).join('')}</ul>`
    : '<p class="hint">还没有时长记录。</p>'}</section>`;
}

function calendar(entries, ui) {
  const grouped = new Map();
  for (const entry of entries) grouped.set(entry.date, (grouped.get(entry.date) ?? 0) + entry.seconds);
  const labels = ['一', '二', '三', '四', '五', '六', '日'].map(day => `<span class="weekday">${day}</span>`).join('');
  const days = calendarDays(ui.month).map(date => {
    if (!date) return '<span></span>';
    const seconds = grouped.get(date);
    const level = seconds === undefined ? 'empty' : seconds === 0 ? 'zero'
      : seconds < 3_600 ? 'one' : seconds < 7_200 ? 'two' : seconds < 10_800 ? 'three' : 'four';
    const duration = seconds === undefined ? '无记录' : formatDuration(seconds);
    return `<button type="button" class="calendar-day" data-action="select-calendar" ${asDate(date)}
      data-level="${level}" data-today="${date === today()}" aria-pressed="${date === ui.reviewDate}"
      aria-label="${date}，${duration}">${Number(date.slice(-2))}
      ${seconds === undefined ? '' : `<span>${formatDuration(seconds, true)}</span>`}</button>`;
  }).join('');
  const [year, month] = ui.month.split('-');
  return `<section class="panel"><div class="month-head">
    ${button('‹', 'step-month', 'data-offset="-1" aria-label="上个月"', 'date-step')}
    <h2>${year}年${Number(month)}月</h2>
    ${button('›', 'step-month', 'data-offset="1" aria-label="下个月"', 'date-step')}
    </div><div class="calendar">${labels}${days}</div><p class="hint">蓝色越深，当日科研时长越长。</p></section>`;
}

function renderMonth(data, ui) {
  const entries = monthEntries(data, ui.month);
  const days = new Set(entries.filter(entry => entry.seconds > 0).map(entry => entry.date)).size;
  const picked = entriesForDay(data, ui.reviewDate);
  return `<div class="stack">
    <section class="panel stats"><div><h3>本月科研时长</h3><strong class="stat-value">${formatDuration(secondsOf(entries))}</strong></div>
      <div class="support-stat"><span class="metadata">科研天数</span><strong class="stat-value">${days} 天</strong></div></section>
    <div class="month-layout">${calendar(entries, ui)}
      <div class="stack"><section class="panel"><h3>${localDate(ui.reviewDate)}</h3>
        <strong class="stat-value">${picked.length ? formatDuration(secondsOf(picked)) : '—'}</strong>
        ${!picked.length ? '<p class="hint">这一天还没有记录。</p>' : ''}
        ${link('查看当日明细', 'review-view', 'data-view="day"')}</section>
        ${ranking(data, entries, '项目用时排行')}</div>
    </div></div>`;
}

function renderDay(data, ui) {
  const date = ui.reviewDate;
  const entries = entriesForDay(data, date);
  const notes = data.projects.filter(project => project.notes[date]);
  const reflection = data.reflections[date];
  return `<div class="stack"><section class="panel stats">
    <div><h3>当日科研时长</h3><strong class="stat-value">${formatDuration(secondsOf(entries))}</strong>
    ${entries.length ? '' : '<p class="hint">这一天还没有时长记录。</p>'}</div>
    ${dateToolbar(date, 'day')}</section>
    <div class="month-layout"><div class="stack">
      <section class="panel"><h3>时长明细</h3>
      ${entries.length ? `<ul class="entry-list">${entries.map(entry => `<li><div>
        <strong>${esc(titleFor(data, entry.project))}</strong><small>${ACTIVITY[entry.activity]}${entry.description ? ' · ' + esc(entry.description) : ''}</small>
        </div><div><span>${formatDuration(entry.seconds)}</span>
        ${link('编辑', 'edit-time', `data-entry="${esc(entry.id)}"`)}</div></li>`).join('')}</ul>`
      : '<p class="hint">可以使用计时器或补记已有工作。</p>'}</section>
      <section class="panel"><h3>当天项目卡片</h3>
        ${notes.length ? notes.map(project => `<div class="note-card"><h3>${esc(project.title)}</h3>
          ${noteLines(project.notes[date])}</div>`).join('')
          : '<p class="hint">这一天还没有项目卡片。</p>'}</section>
    </div><div class="stack">${ranking(data, entries, '各项目用时')}
      <section class="panel"><div class="section-head"><h3>每日复盘</h3>${link(reflection ? '编辑' : '写复盘', 'reflection')}</div>
        <ul class="review-notes"><li><strong>今天最重要的推进</strong><p>${esc(reflection?.advance || '—')}</p></li>
        <li><strong>明天先做什么</strong><p>${esc(reflection?.next || '—')}</p></li></ul></section></div>
    </div></div>`;
}

export function renderReview(data, ui) {
  const toggle = `<div class="segmented-control" role="group" aria-label="复盘视图">
    ${button('日视图', 'review-view', `data-view="day" aria-pressed="${ui.reviewView === 'day'}"`)}
    ${button('月视图', 'review-view', `data-view="month" aria-pressed="${ui.reviewView === 'month'}"`)}</div>`;
  return header('复盘', '看清每天投入了多少时间，以及时间用在了哪里。',
    timerButton(data.timer) + button('补记时长', 'edit-time', '', 'primary'))
    + `<div class="section-head review-toggle">${toggle}</div>`
    + (ui.reviewView === 'day' ? renderDay(data, ui) : renderMonth(data, ui));
}
