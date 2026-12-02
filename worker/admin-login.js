const adminSessionCookie = '__Host-caleb-admin-session';
const adminSessionSeconds = 8 * 60 * 60;
const adminEncoder = new TextEncoder();
const adminDecoder = new TextDecoder();

function setAdminCookie(value, seconds) {
  return `${adminSessionCookie}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

function adminBase64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function adminUnbase64(value) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

function adminSessionMessage(payload) {
  return adminEncoder.encode('email-admin-session:' + payload);
}

function registeredAdmin(db, email) {
  return db.prepare("SELECT 1 FROM site_member WHERE email=? AND role='admin'").bind(email).first();
}

async function adminLogin(request, env) {
  if (!env.TEAM_ACCESS_KEY) fail('管理者登入暫時無法使用。', 503);
  const {email: input} = await readBody(request, 512);
  const email = clean(input, 160).toLowerCase();
  if (!/^[^\s@]+@gmail\.com$/.test(email)) fail('請輸入有效的 Gmail 地址。');
  if (!await registeredAdmin(env.DB, email)) fail('這個地址目前無法登入後台。請核對輸入的地址。', 403);
  const exp = Math.floor(Date.now() / 1000) + adminSessionSeconds;
  const payload = adminBase64(adminEncoder.encode(JSON.stringify({email, exp})));
  const key = await calendarSigningKey(env.TEAM_ACCESS_KEY);
  const signature = adminBase64(await crypto.subtle.sign('HMAC', key, adminSessionMessage(payload)));
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Set-Cookie', setAdminCookie(payload + '.' + signature, adminSessionSeconds));
  return Response.json({ok: true}, {headers: responseHeaders});
}

async function adminIdentity(request, env) {
  const prefix = adminSessionCookie + '=';
  const value = request.headers.get('cookie')?.split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(prefix))?.slice(prefix.length);
  if (!value || !env.TEAM_ACCESS_KEY || value.length > 1000 || !/^[\w-]+\.[\w-]+$/.test(value)) return null;
  const [payload, signature] = value.split('.');
  let claims;
  try {
    const key = await calendarSigningKey(env.TEAM_ACCESS_KEY);
    const valid = await crypto.subtle.verify('HMAC', key, adminUnbase64(signature), adminSessionMessage(payload));
    if (valid) claims = JSON.parse(adminDecoder.decode(adminUnbase64(payload)));
  } catch {
    return null;
  }
  if (!claims || claims.exp <= Date.now() / 1000 || !await registeredAdmin(env.DB, claims.email)) return null;
  return {email: claims.email, provider: 'email'};
}

function adminLoginPage() {
  const loginHeaders = new Headers(headers);
  loginHeaders.set('Content-Type', 'text/html; charset=utf-8');
  loginHeaders.set('Content-Security-Policy', headers['Content-Security-Policy'] + "; frame-ancestors 'none'");
  return new Response(`<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>管理者登入｜CLC 加樂團契</title>
<link rel="stylesheet" href="/styles.css">
<script defer src="/admin-login.js"></script>
</head>
<body class="public-shell">
<main>
<section class="panel sign-in">
<h1>加樂福音車管理後台</h1>
<form id="admin-login" method="post">
<label>已登記的 Gmail<input name="email" type="email" autocomplete="username" maxlength="160" required></label>
<p id="admin-login-status" role="status" aria-live="polite"></p>
<button type="submit" class="button primary">登入後台</button>
</form>
<p><a href="/">返回首頁</a></p>
</section>
</main>
</body>
</html>`, {headers: loginHeaders});
}

function adminLogout(request) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Set-Cookie', setAdminCookie('', 0));
  return Response.json({url: identity(request) ? '/signout-with-chatgpt?return_to=%2Fwelcome' : '/welcome'}, {headers: responseHeaders});
}

export {adminIdentity, adminLogin, adminLoginPage, adminLogout};
