import {
  ACTIVITY, STATUS, RATINGS, today, shiftDay, calendarDays, canSubmit, currentSubmission,
  folderOf, byProject, entriesForDay, monthEntries, secondsOf, formatDuration, ratingTotals,
} from './model.js?v=1.2.2-r2';

export const NAV = {
  active: ['在研项目', '▱'], idea: ['IDEA 想法', '♧'], completed: ['完结项目', ''],
  todo: ['Todo', '✓'], review: ['复盘', '<i></i><i></i><i></i>'],
};
export const FOLDERS = { initial: '初步完结', review: '外审项目', accepted: '录用项目' };
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, character => entities[character]);

export function button(label, action, attrs = '', style = '') {
  return `<button type="button" class="button ${style}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
}

export const link = (label, action, attrs = '', style = '') =>
  `<button type="button" class="text-button ${style}" data-action="${action}" ${attrs}>${esc(label)}</button>`;
const asProject = project => `data-project="${esc(project.id)}"`;
const asDate = date => `data-date="${date}"`;

export function nav() {
  return Object.entries(NAV).map(([key, [label, icon]]) => `<a class="nav-link" href="#${key}">
    <span class="icon icon-${key}" aria-hidden="true">${icon}</span>${label}</a>`).join('');
}

export function localDate(date) {
  const [, month, day] = date.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

export function roundLabel(index) {
  return (['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][index] ?? index + 1) + '返';
}

export function header(title, description, actions = '') {
  return `<div class="page-utilities button-row">${link('外观与主题', 'appearance')}${link('数据与备份', 'data')}${link('个人账号', 'account')}</div>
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
    <ul class="project-list sortable-list" data-sort-list="project">${projects.map(project => `<li draggable="true" data-sort-item="project" data-id="${esc(project.id)}"><button type="button" class="project-button" data-action="select-project"
      ${asProject(project)} aria-pressed="${project.id === selected.id}"><span class="drag-grip" aria-hidden="true">⠿</span><strong>${esc(project.title)}</strong>
      <span>${esc(secondary(project))}</span></button></li>`).join('')}</ul></aside>`;
}

export function progressControls(record, label, attrs, visible) {
  const value = record.progress ?? 0;
  const toggle = link('显示进度条', 'toggle-progress', `${attrs} role="switch" aria-checked="${visible}"`, 'progress-switch');
  if (!visible) return `<div class="progress-controls">${toggle}</div>`;
  const blocks = Array.from({ length: 10 }, (_, index) => {
    const percent = (index + 1) * 10;
    const fill = Math.max(0, Math.min(100, (value - index * 10) * 10));
    return `<button type="button" class="segment" data-action="stage-progress" data-percent="${percent}"
      title="${percent}%" aria-label="${label} ${percent}%" aria-pressed="${value === percent}" style="--fill:${fill}%"></button>`;
  }).join('');
  return `<div class="progress-controls" data-progress-editor data-saved="${value}"><div class="progress-caption"><span>${label}</span>${toggle}</div>
    <div class="segments" role="group" aria-label="${label}分段选择">${blocks}</div>
    <div class="progress-actions"><label class="progress-value"><input class="progress-number" data-progress-value type="number" min="0" max="100" step="1" value="${value}" aria-label="${label}百分比">%</label>
      ${link('清除', 'stage-progress', 'data-percent="0"')}
      ${button('确认', 'confirm-progress', `${attrs} disabled`, 'progress-confirm')}
    </div><p class="progress-warning" data-progress-warning role="status" hidden>确认 100% 后将移入初步完结。</p></div>`;
}

function progress(project) {
  const label = project.kind === 'idea' ? '想法成熟度' : '研究进度';
  const attrs = asProject(project) + (project.kind === 'active' ? ' data-archive-at-full="true"' : '');
  return `<section class="progress">${progressControls(project, label, attrs, project.showProgress ?? true)}</section>`;
}

export function noteLabels(kind) {
  return kind === 'idea' ? ['研究问题', '验证卡点', '下一步验证'] : ['今日推进', '当前卡点', '下一步'];
}

function noteLines(note) {
  const labels = noteLabels(note.kind);
  return `<dl class="note-lines">${['advance', 'blocker', 'next'].map((key, index) =>
    `<dt>${labels[index]}</dt><dd>${esc(note[key] || '—')}</dd>`).join('')}</dl>`;
}

export function dateToolbar(date, context) {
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
      ${link('导出档案', 'export-project', asProject(project))}
      ${link(project.kind === 'idea' ? '删除想法' : '删除项目', 'delete-project', asProject(project), 'danger')}
    </div></div>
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

function deletedProjectsButton() {
  return link('最近删除', 'deleted-projects');
}

function projectWorkspace(projects, selected, ui, caption, back, extra = '') {
  return `<div class="split" data-detail="${ui.mobileDetail}">
    ${listPanel(projects, selected, caption, project => `${project.progress}% · 更新于${localDate(project.updated)}`)}
    <article class="panel detail-panel">${link(back, 'back-list', '', 'mobile-back')}
      ${archiveHead(selected)}${extra}${progress(selected)}<hr class="detail-divider">${notesPanel(selected, ui.noteDate, true)}
    </article>
  </div>`;
}

function themeProjectCount(data, kind, themeId) {
  return data.projects.filter(project => project.kind === kind && !project.deleted && !project.finished
    && (themeId === '__uncategorized__' ? !project.themeId : project.themeId === themeId)).length;
}

function themePage(data, kind, ui) {
  const themes = data.themes.filter(theme => theme.kind === kind);
  const hasUnassigned = data.projects.some(project => project.kind === kind && !project.deleted && !project.finished && !project.themeId);
  const cards = [...themes.map(theme => ({ ...theme, special: false })),
    ...(hasUnassigned ? [{ id: '__uncategorized__', title: '未归类', description: '尚未放入主题的项目', kind, special: true }] : [])];
  const title = kind === 'idea' ? 'IDEA 想法' : '在研项目';
  const desc = kind === 'idea' ? '先选主题，再查看主题内的研究想法。' : '先选主题，再查看主题内的在研项目。';
  const add = button('新建主题', 'new-theme', `data-kind="${kind}"`, 'primary');
  return header(title, desc, add)
    + (cards.length ? `<ul class="theme-grid sortable-list" data-sort-list="theme">${cards.map(theme => `
      <li class="theme-card-wrap" ${theme.special ? '' : `draggable="true" data-sort-item="theme" data-id="${esc(theme.id)}" data-kind="${kind}"`}>
        <button type="button" class="theme-card" data-action="open-theme" data-kind="${kind}" data-theme="${esc(theme.id)}">
          ${theme.special ? '' : '<span class="drag-grip" aria-hidden="true">⠿</span>'}
          <span class="theme-card-copy"><strong>${esc(theme.title)}</strong><small>${esc(theme.description || '主题文件夹')}</small></span>
          <span class="theme-card-count">${themeProjectCount(data, kind, theme.id)} 个项目</span><span class="theme-chevron" aria-hidden="true">›</span>
        </button>${theme.special ? '' : `<div class="theme-card-actions">${link('编辑', 'edit-theme', `data-kind="${kind}" data-theme="${esc(theme.id)}"`)}${link('删除', 'delete-theme', `data-kind="${kind}" data-theme="${esc(theme.id)}"`, 'danger')}</div>`}
      </li>`).join('')}</ul>` : empty('还没有主题', '新建一个主题文件夹，再在主题内创建项目。'));
}

function projectThemePage(data, ui, kind) {
  const themeId = ui.themeId[kind];
  const theme = data.themes.find(item => item.id === themeId && item.kind === kind);
  const special = themeId === '__uncategorized__';
  const label = special ? '未归类' : theme?.title;
  if (!label && !special) { ui.themeId[kind] = ''; return themePage(data, kind, ui); }
  const projects = data.projects.filter(project => project.kind === kind && !project.finished && !project.deleted
    && (special ? !project.themeId : project.themeId === themeId));
  const selected = selectedProject(projects, ui.project[kind]);
  const title = kind === 'idea' ? 'IDEA 想法' : '在研项目';
  const create = button(kind === 'idea' ? '新建想法' : '新建项目', 'create', `data-kind="${kind}"`, 'primary');
  const actions = link('‹ 所有主题', 'back-theme', `data-kind="${kind}"`) + (theme ? link('编辑主题', 'edit-theme', `data-kind="${kind}" data-theme="${esc(theme.id)}"`) : '')
    + deletedProjectsButton() + (kind === 'active' ? timerButton(data.timer) : '') + create;
  return header(`${title} · ${esc(label)}`, theme?.description || '主题内项目沿用原有列表和详情布局，可拖动项目卡片调整顺序。', actions)
    + (!selected ? empty(kind === 'idea' ? '这个主题还没有想法' : '这个主题还没有项目', '新建一个项目，它会归入当前主题。')
      : projectWorkspace(projects, selected, ui, kind === 'idea' ? '想法档案' : '在研档案', title,
        kind === 'idea' ? `<div class="button-row idea-promote">${button('转为在研', 'promote', asProject(selected))}</div>` : ''));
}

export function renderActive(data, ui) {
  return ui.themeId.active ? projectThemePage(data, ui, 'active') : themePage(data, 'active', ui);
}

export function renderIdeas(data, ui) {
  return ui.themeId.idea ? projectThemePage(data, ui, 'idea') : themePage(data, 'idea', ui);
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
  const projects = data.projects.filter(project => !project.deleted && project.finished && folderOf(project) === ui.folder);
  const selected = selectedProject(projects, ui.project.completed);
  const folders = Object.entries(FOLDERS).map(([key, title]) => button(title, 'folder',
    `data-folder="${key}" aria-pressed="${key === ui.folder}"`)).join('');
  const top = header('完结项目', '查看研究档案、期刊投稿和返修历史。', deletedProjectsButton())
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

function ratingBadge(grade) {
  const rating = RATINGS[grade];
  if (!rating) return '';
  return `<span class="rating-badge" data-grade="${grade}"><span aria-hidden="true">${rating.symbol}</span>${rating.name}</span>`;
}

function dayRating(date, grade) {
  const available = date <= today();
  const choices = Object.entries(RATINGS).map(([key, rating]) => `<button type="button" class="rating-choice"
    data-action="rate-day" data-grade="${key}" ${asDate(date)} aria-pressed="${key === grade}" ${available ? '' : 'disabled'}>
    <span class="rating-symbol" aria-hidden="true">${rating.symbol}</span><span>${rating.name}</span></button>`).join('');
  return `<section class="panel rating-panel"><div class="section-head"><div><h3>每日评价</h3>
    <p class="hint">${available ? '给这一天的科研状态选一个等级。' : '到这一天再给它评分。'}</p></div>
    ${grade && available ? link('取消评价', 'rate-day', `data-grade="" ${asDate(date)}`) : ''}</div>
    <div class="rating-choices" role="group" aria-label="选择每日评价">${choices}</div></section>`;
}

const percentage = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

function ratingBar({ counts, total }) {
  return `<div class="rating-bar" aria-hidden="true">${Object.entries(counts).filter(([, count]) => count)
    .map(([grade, count]) => `<span data-grade="${grade}" style="flex-grow:${count}"></span>`).join('')}</div>`;
}

function ratingOverview(summary, title) {
  const { counts, total } = summary;
  return `<section class="panel"><div class="section-head"><h3>${title}</h3><span class="metadata">已评价 ${total} 天</span></div>
    <p class="hint">占比按已评价天数计算。</p>
    ${ratingBar(summary)}
    <ul class="rating-summary">${Object.entries(counts).map(([grade, count]) => `<li>${ratingBadge(grade)}
      <span>${count} 天</span><strong>${total ? percentage.format(count * 100 / total) + '%' : '—'}</strong></li>`).join('')}</ul></section>`;
}

function calendar(entries, ui, ratings) {
  const grouped = new Map();
  for (const entry of entries) grouped.set(entry.date, (grouped.get(entry.date) ?? 0) + entry.seconds);
  const current = today();
  const labels = ['一', '二', '三', '四', '五', '六', '日'].map(day => `<span class="weekday">${day}</span>`).join('');
  const days = calendarDays(ui.month).map(date => {
    if (!date) return '<span></span>';
    const seconds = grouped.get(date);
    const level = seconds === undefined ? 'empty' : seconds === 0 ? 'zero'
      : seconds < 3_600 ? 'one' : seconds < 7_200 ? 'two' : seconds < 10_800 ? 'three' : 'four';
    const duration = seconds === undefined ? '无记录' : formatDuration(seconds);
    const grade = ratings[date];
    const rating = RATINGS[grade];
    return `<button type="button" class="calendar-day" data-action="select-calendar" ${asDate(date)}
      data-level="${level}" data-today="${date === current}" aria-pressed="${date === ui.reviewDate}"
      aria-label="${date}，${duration}${rating ? '，评价 ' + rating.name : ''}">${Number(date.slice(-2))}
      ${rating ? `<span class="calendar-rating" data-grade="${grade}" aria-hidden="true">${rating.symbol}</span>` : ''}
      ${seconds === undefined ? '' : `<span>${formatDuration(seconds, true)}</span>`}</button>`;
  }).join('');
  const [year, month] = ui.month.split('-');
  return `<section class="panel"><div class="month-head">
    ${button('‹', 'step-month', 'data-offset="-1" aria-label="上个月"', 'date-step')}
    <h2>${year}年${Number(month)}月</h2>
    ${button('›', 'step-month', 'data-offset="1" aria-label="下个月"', 'date-step')}
    </div><div class="calendar">${labels}${days}</div><p class="hint">颜色深浅表示用时，右上角符号表示当天评价。</p></section>`;
}

function renderMonth(data, ui) {
  const entries = monthEntries(data, ui.month);
  const days = new Set(entries.filter(entry => entry.seconds > 0).map(entry => entry.date)).size;
  const picked = entriesForDay(data, ui.reviewDate);
  return `<div class="stack">
    <section class="panel stats"><div><h3>本月科研时长</h3><strong class="stat-value">${formatDuration(secondsOf(entries))}</strong></div>
      <div class="support-stat"><span class="metadata">科研天数</span><strong class="stat-value">${days} 天</strong></div></section>
    <div class="month-layout">${calendar(entries, ui, data.ratings)}
      <div class="stack"><section class="panel"><div class="section-head"><h3>${localDate(ui.reviewDate)}</h3>
        ${ratingBadge(data.ratings[ui.reviewDate])}</div>
        <strong class="stat-value">${picked.length ? formatDuration(secondsOf(picked)) : '—'}</strong>
        ${!picked.length ? '<p class="hint">这一天还没有时长记录。</p>' : ''}
        ${link('查看当日明细', 'review-view', 'data-view="day"')}</section>
        ${ratingOverview(ratingTotals(data, ui.month), '月度评价占比')}
        ${ranking(data, entries, '项目用时排行')}</div>
    </div></div>`;
}

function renderYear(data, ui) {
  const year = ui.year;
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const period = year + '-' + String(month).padStart(2, '0');
    const summary = ratingTotals(data, period);
    return `<button class="year-month" type="button" data-action="open-month" data-month="${period}">
      <strong>${month} 月</strong><span class="metadata">${summary.total} 天已评价</span>${ratingBar(summary)}</button>`;
  }).join('');
  return `<div class="stack"><section class="panel"><div class="month-head">
    ${button('‹', 'step-year', 'data-offset="-1" aria-label="上一年"', 'date-step')}
    <h2>${year} 年</h2>
    ${button('›', 'step-year', 'data-offset="1" aria-label="下一年"', 'date-step')}</div>
    <div class="year-months">${months}</div></section>
    ${ratingOverview(ratingTotals(data, String(year)), '年度评价占比')}</div>`;
}

function renderDay(data, ui) {
  const date = ui.reviewDate;
  const entries = entriesForDay(data, date);
  const notes = data.projects.filter(project => !project.deleted && project.notes[date]);
  const reflection = data.reflections[date];
  return `<div class="stack"><section class="panel stats">
    <div><h3>当日科研时长</h3><strong class="stat-value">${formatDuration(secondsOf(entries))}</strong>
    ${entries.length ? '' : '<p class="hint">这一天还没有时长记录。</p>'}</div>
    ${dateToolbar(date, 'day')}</section>
    ${dayRating(date, data.ratings[date])}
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
  const views = [['day', '日视图'], ['month', '月视图'], ['year', '年视图']];
  const toggle = `<div class="segmented-control" role="group" aria-label="复盘视图">
    ${views.map(([key, label]) => button(label, 'review-view', `data-view="${key}" aria-pressed="${ui.reviewView === key}"`)).join('')}</div>`;
  const report = { day: renderDay, month: renderMonth, year: renderYear };
  return header('复盘', '看清每天投入了多少时间，以及时间用在了哪里。',
    timerButton(data.timer) + button('补记时长', 'edit-time'))
    + `<div class="section-head review-toggle">${toggle}${button('给今天打分', 'rate-today', '', 'primary')}</div>`
    + report[ui.reviewView](data, ui);
}
