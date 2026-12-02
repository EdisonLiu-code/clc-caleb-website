const form = document.querySelector('#admin-login');
const status = document.querySelector('#admin-login-status');
const submit = form.querySelector('button[type=submit]');

form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  status.textContent = '';
  const email = new FormData(form).get('email');
  try {
    const response = await fetch('/api/admin-login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email})
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    location.replace('/manage');
  } catch (error) {
    status.textContent = error.message || '暫時無法登入，請稍後再試。';
    submit.disabled = false;
  }
});
