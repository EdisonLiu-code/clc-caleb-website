window.handleGoogleCredential = async ({credential}) => {
  const status = document.getElementById('google-login-status');
  status.textContent = '正在驗證 Google 帳號…';
  try {
    const params = new URLSearchParams(window.location.search);
    const response = await fetch('/api/google-login?' + params, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({credential})
    });
    const result = await response.json();
    if (!response.ok) {
      status.textContent = result.error;
      return;
    }
    if (result.type === 'clc-auth-complete' && window.opener) {
      window.opener.postMessage({type: result.type, code: result.code}, result.targetOrigin);
      window.close();
      return;
    }
    window.location.assign('/rides');
  } catch {
    status.textContent = '目前無法登入，請稍後再試。';
  }
};
