const origin = 'https://kriszhangyu.github.io/research-workbench/';
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  const tabAllowed = sender.tab && sender.url?.startsWith(origin);
  const setupAllowed = sender.url === chrome.runtime.getURL('options.html');
  if (!(tabAllowed && msg?.kind === 'sync') && !(setupAllowed && msg?.kind === 'test')) return;
  (async () => {
    const { token } = await chrome.storage.local.get('token');
    if (!/^[0-9a-f]{64}$/.test(token ?? '')) throw new Error('尚未配对。');
    const sync = msg.kind === 'sync';
    const reply = await fetch(`http://127.0.0.1:8739/${sync ? 'sync' : 'state'}`, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2500), ...(sync ? { method: 'POST', body: JSON.stringify(msg.payload) } : {}),
    });
    const result = await reply.json();
    if (!reply.ok) throw new Error(result.error);
    return sync ? { operations: result.operations } : { linked: result.linked };
  })().then(respond, error => respond({ error: error.message }));
  return true;
});
