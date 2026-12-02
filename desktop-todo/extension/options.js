const form = document.querySelector('form');
const token = document.querySelector('#token');
const status = document.querySelector('#status');
form.addEventListener('submit', async event => {
  event.preventDefault();
  await chrome.storage.local.set({ token: token.value.trim() });
  const result = await chrome.runtime.sendMessage({ kind: 'test' });
  status.textContent = result?.error ? '连接失败：' + result.error : '配对成功。用原快捷方式打开并刷新工作台。';
  if (!result?.error) token.value = '';
});
