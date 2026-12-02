const storage = 'daily-phd-research-workbench.v1';
const account = 'research-workbench.last-account.v1';
const ledger = 'research-workbench.desktop-acked.v1';
let busy = false;
const activeKey = () => {
  const user = localStorage.getItem(account);
  return user ? storage + '.account.' + encodeURIComponent(user.toLowerCase()) : '';
};
const accountScope = async key => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.origin + '/' + key))), byte => byte.toString(16).padStart(2, '0')).join('');
const currentMinute = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const read = key => JSON.parse(localStorage.getItem(key));
const snapshot = data => (data?.tasks ?? []).map(task => ({
  id: task.id, title: task.title, note: task.note, quadrant: task.quadrant, priority: task.priority,
  startAt: task.startAt, endAt: task.endAt, completed: task.completed, progress: task.progress,
  showProgress: task.showProgress ?? (task.progress != null), remind: task.remind,
}));

async function sync() {
  if (busy || !chrome.runtime?.id) return;
  busy = true;
  try {
    await navigator.locks.request(ledger, { ifAvailable: true }, async lock => {
      if (!lock) return;
      const key = activeKey();
      const space = await accountScope(key);
      if (activeKey() !== key) return;
      const data = key ? read(key) : null;
      if (data && (!Array.isArray(data.projects) || (data.tasks !== undefined && !Array.isArray(data.tasks)))) return;
      const acked = read(ledger) ?? [];
      const reply = await chrome.runtime.sendMessage({ kind: 'sync', payload: { space, signedIn: Boolean(key), edits: true, tasks: snapshot(data), ack: acked.slice(-200) } });
      if (!key || !reply?.operations?.length || activeKey() !== key) return;
      const oldValue = localStorage.getItem(key);
      const current = oldValue === null
        ? { version: 1, projects: [], tasks: [], time: [], reflections: {}, timer: null }
        : JSON.parse(oldValue);
      if (!current || !Array.isArray(current.projects) || (current.tasks !== undefined && !Array.isArray(current.tasks))) return;
      current.tasks ??= [];
      const before = new Set(acked);
      let changed = false;
      for (const op of reply.operations) {
        if (op.space !== space || before.has(op.id)) continue;
        const task = current.tasks.find(item => item.id === op.task);
        if (op.kind === 'add' && !current.tasks.some(item => item.id === op.id)) {
          current.tasks.push({ ...op.fields, id: op.id, completed: '', progress: 0, showProgress: false }); changed = true;
        } else if (task && op.kind === 'complete' && !task.completed) { task.completed = currentMinute(); changed = true; }
        else if (task && op.kind === 'progress' && !task.completed) { task.progress = op.value; changed = true; }
        else if (task && op.kind === 'remind' && !task.completed) { task.remind = op.value; changed = true; }
        else if (task && op.kind === 'edit' && !task.completed) {
          Object.assign(task, op.fields);
          if (task.startAt || task.endAt) delete task.planned;
          changed = true;
        }
        before.add(op.id);
      }
      if (changed) {
        const newValue = JSON.stringify(current);
        localStorage.setItem(key, newValue);
        window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue, url: location.href }));
      }
      const ack = [...before].slice(-200);
      localStorage.setItem(ledger, JSON.stringify(ack));
      await chrome.runtime.sendMessage({ kind: 'sync', payload: { space, signedIn: true, edits: true, tasks: snapshot(current), ack } });
    });
  } catch { /* The next tick resumes synchronization after the local app restarts. */ }
  finally { busy = false; }
}

window.addEventListener('focus', sync);
window.addEventListener('storage', event => { if (event.key === activeKey() || event.key === account) sync(); });
setInterval(sync, 2500);
sync();
