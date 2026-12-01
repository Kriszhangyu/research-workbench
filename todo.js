import { QUADRANTS, calendarDays, taskTotals, today } from './model.js?v=1.2.1';
import { button, dateToolbar, esc, header, link, localDate } from './views.js?v=1.2.1';

export const TODO_VIEWS = { day: '日视图', month: '月视图', year: '年视图' };

function viewSwitch(choices, current, action, label) {
  return `<div class="segmented-control" role="group" aria-label="${label}">${Object.entries(choices).map(
    ([key, name]) => button(name, action, `data-view="${key}" aria-pressed="${current === key}"`),
  ).join('')}</div>`;
}

function taskRow(task, referenceDate) {
  const done = Boolean(task.completed);
  const late = !done && task.planned && task.planned < referenceDate;
  const attrs = `data-task="${esc(task.id)}"`;
  return `<li class="todo-row" data-done="${done}">
    ${button(done ? '✓' : '', 'toggle-task',
      `${attrs} role="checkbox" aria-checked="${done}" aria-label="${esc(task.title)}"`, 'todo-check')}
    <div class="todo-row-body"><strong class="todo-task-title">${esc(task.title)}</strong>
      ${task.note ? `<p class="todo-note">${esc(task.note)}</p>` : ''}
      ${task.planned || done ? `<div class="todo-task-dates">
        ${task.planned ? `<span>计划 ${localDate(task.planned)}</span>` : ''}
        ${done ? `<span>完成 ${localDate(task.completed)}</span>` : ''}
        ${late ? '<span class="todo-overdue">逾期</span>' : ''}</div>` : ''}
    </div>
    ${link('编辑', 'edit-task', `${attrs} aria-label="编辑 ${esc(task.title)}"`)}
  </li>`;
}

function taskList(tasks, message, referenceDate) {
  return tasks.length
    ? `<ul class="todo-list">${tasks.map(task => taskRow(task, referenceDate)).join('')}</ul>`
    : `<p class="hint todo-empty">${message}</p>`;
}

function plannedFirst(left, right) {
  if (!left.planned) return Number(Boolean(right.planned));
  if (!right.planned) return -1;
  return left.planned.localeCompare(right.planned);
}

function board(tasks, ui) {
  const referenceDate = today();
  return `<div class="todo-board">${Object.entries(QUADRANTS).map(([key, group]) => {
    const inQuadrant = tasks.filter(task => task.quadrant === key);
    const pending = inQuadrant.filter(task => !task.completed).sort(plannedFirst);
    const done = inQuadrant.filter(task => task.completed)
      .sort((left, right) => right.completed.localeCompare(left.completed));
    const open = ui.todoCompleted.has(key);
    const attrs = `data-quadrant="${key}"`;
    return `<section class="panel quadrant" ${attrs} aria-labelledby="todo-${key}">
      <div class="section-head quadrant-heading">
        <h2 id="todo-${key}"><span class="quadrant-number" aria-hidden="true">${group.numeral}</span>${group.label}</h2>
        ${button('＋', 'new-task', `${attrs} aria-label="在${group.label}新增任务"`, 'todo-add')}
      </div>
      ${taskList(pending, '暂无待办任务。', referenceDate)}
      <div class="todo-completed">
        ${link(`已完成 ${done.length}`, 'fold-tasks',
          `${attrs} aria-expanded="${open}" aria-controls="todo-done-${key}"`, 'todo-fold')}
        <div id="todo-done-${key}" ${open ? '' : 'hidden'}>${open ? taskList(done, '暂无已完成任务。', referenceDate) : ''}</div>
      </div>
    </section>`;
  }).join('')}</div>`;
}

function completionRate({ planned, doneFromPlan }) {
  return planned ? new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })
    .format(doneFromPlan / planned) : '—';
}

function periodStats(tasks, period) {
  const totals = taskTotals(tasks, period);
  return `<section class="panel todo-stats" aria-label="任务统计">
    <div><span>计划任务</span><strong>${totals.planned}</strong></div>
    <div><span>实际完成</span><strong>${totals.completed}</strong></div>
    <div><span>计划任务完成率</span><strong>${completionRate(totals)}</strong></div>
  </section>`;
}

function dayDetails(tasks, date, compact = false) {
  const planned = tasks.filter(task => task.planned === date);
  const completed = tasks.filter(task => task.completed === date);
  const overdue = tasks.filter(task => !task.completed && task.planned && task.planned < date).sort(plannedFirst);
  const sections = [
    ['当天计划', planned, '这一天没有安排任务。'],
    ['当天实际完成', completed, '这一天没有完成记录。'],
    ['截至当天的逾期待办', overdue, '没有逾期待办。'],
  ];
  return `<div class="stack todo-day-details">${sections.slice(0, compact ? 2 : 3).map(
    ([label, items, message]) => `<section class="panel"><div class="section-head">
      <h3>${label}</h3><span class="metadata">${items.length} 项</span></div>
      ${taskList(items, message, date)}</section>`,
  ).join('')}</div>`;
}

function periodHeader(period, label, title, action) {
  const [previous, next] = label === '月' ? ['上个月', '下个月'] : ['上一年', '下一年'];
  const [year, month] = period.split('-');
  return `<div class="month-head">
    ${button('‹', action, `data-offset="-1" aria-label="${previous}"`, 'date-step')}
    <${title}>${year}年${month ? Number(month) + '月' : ''}</${title}>
    ${button('›', action, `data-offset="1" aria-label="${next}"`, 'date-step')}
  </div>`;
}

function monthView(tasks, date) {
  const period = date.slice(0, 7);
  const current = today();
  const weekdays = [...'一二三四五六日'].map(label => `<span class="weekday">${label}</span>`).join('');
  const days = calendarDays(period).map(day => {
    if (!day) return '<span></span>';
    const { planned, completed } = taskTotals(tasks, day);
    return `<button type="button" class="calendar-day todo-calendar-day" data-action="todo-calendar"
      data-date="${day}" data-today="${current === day}" data-level="${completed ? 'one' : 'empty'}"
      aria-pressed="${date === day}" aria-label="${day}，计划 ${planned} 项，完成 ${completed} 项">
      <strong>${Number(day.slice(-2))}</strong>
      ${planned ? `<span>计划 ${planned}</span>` : ''}
      ${completed ? `<span>完成 ${completed}</span>` : ''}
    </button>`;
  }).join('');
  return `${periodStats(tasks, period)}
    <div class="month-layout todo-month">
      <section class="panel todo-calendar-panel">${periodHeader(period, '月', 'h2', 'todo-step-month')}
        <div class="calendar">${weekdays}${days}</div>
      </section>
      <div class="stack"><div class="section-head todo-selected-day"><h2>${localDate(date)}</h2>
        ${link('查看日视图', 'todo-view', 'data-view="day"')}</div>
        ${dayDetails(tasks, date, true)}
      </div>
    </div>`;
}

function yearView(tasks, year) {
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const period = year + '-' + String(month).padStart(2, '0');
    const totals = taskTotals(tasks, period);
    return `<button type="button" class="year-month todo-year-month" data-action="todo-open-month" data-month="${period}">
      <strong>${month}月</strong>
      <span>计划 ${totals.planned} · 完成 ${totals.completed}</span>
      <span class="metadata">计划完成率 ${completionRate(totals)}</span>
    </button>`;
  }).join('');
  return `${periodStats(tasks, year)}
    <section class="panel">${periodHeader(year, '年', 'h2', 'todo-step-year')}
      <div class="year-months">${months}</div></section>`;
}

function overview(tasks, ui) {
  const date = ui.todoDate;
  const reports = {
    day: () => periodStats(tasks, date)
      + `<section class="panel todo-date-panel">${dateToolbar(date, 'todo')}</section>` + dayDetails(tasks, date),
    month: () => monthView(tasks, date),
    year: () => yearView(tasks, date.slice(0, 4)),
  };
  return `<div class="stack">${viewSwitch(TODO_VIEWS, ui.todoView, 'todo-view', '时间范围')}
    ${reports[ui.todoView]()}</div>`;
}

export function renderTodo(data, ui) {
  const inTasks = ui.todoTab === 'tasks';
  const attrs = inTasks ? '' : `data-date="${ui.todoDate}"`;
  return header('Todo', '安排待办事项，查看任务完成情况。', button('新建任务', 'new-task', attrs, 'primary'))
    + `<div class="todo-toolbar">${viewSwitch({ tasks: '任务', overview: '视图总览' },
      ui.todoTab, 'todo-tab', 'Todo 页面')}</div>`
    + (inTasks ? board(data.tasks, ui) : overview(data.tasks, ui));
}
