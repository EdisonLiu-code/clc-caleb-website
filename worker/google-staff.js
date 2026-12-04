import {createRemoteJWKSet, jwtVerify, SignJWT} from 'jose';
import app, {findSiteMember} from '../dist/server/index.js';
import {withEmbedHeaders} from './embed-headers.js';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const loginCookie = '__Host-caleb-google-login';
const sessionCookie = '__Host-caleb-google-session';
const embeddedCookie = '__Host-caleb-embedded-session';
const sessionSeconds = 8 * 60 * 60;
const maxCredentialBytes = 12_000;
const noStore = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};
const clientIdPattern = /^\d+-[a-z\d_-]+\.apps\.googleusercontent\.com$/i;
const randomTokenPattern = /^[\da-f]{64}$/;

function cookieValue(request, name) {
  const prefix = name + '=';
  return request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length);
}

function cookie(name, value, age) {
  const crossSite = name === embeddedCookie ? 'SameSite=None; Partitioned' : 'SameSite=Lax';
  return `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; ${crossSite}`;
}

function popupOrigin(requested, env) {
  try {
    const returnTo = new URL(requested);
    const site = new URL(env.PAGES_SITE_URL);
    if (returnTo.origin === site.origin && returnTo.pathname === site.pathname
      && !returnTo.username && !returnTo.password) return site.origin;
  } catch {}
  return null;
}

function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}


function error(message, status) {
  return Response.json({error: message}, {status, headers: noStore});
}

function redirect(url) {
  return new Response(null, {status: 302, headers: {...noStore, Location: new URL('/rides', url).href}});
}

function embeddedSignInPage(env) {
  const pagesOrigin = popupOrigin(env.PAGES_SITE_URL, env);
  const pagesUrl = pagesOrigin ? new URL(env.PAGES_SITE_URL).href : '/';
  return new Response(`<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/styles.css">
    <title>加樂團契福音車</title><main class="panel sign-in"><h1>福音車同工專區</h1>
    <p>此瀏覽器未保留嵌入頁面的登入。可在新視窗繼續使用。</p>
    <a class="button primary" href="/admin-login" target="_blank" rel="noopener">在新視窗登入</a>
    <a class="button" href="${pagesUrl}">返回福音車首頁</a></main></html>`, {
    headers: {...noStore, 'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'"}
  });
}

function signInPage(clientId, inLine, openerOrigin) {
  const nonce = inLine ? '' : randomToken();
  const headers = {
    ...noStore,
    'Content-Type': 'text/html; charset=utf-8',
    ...(!openerOrigin && {'Cross-Origin-Opener-Policy': 'same-origin-allow-popups'}),
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "default-src 'none'; script-src 'self' https://accounts.google.com/gsi/client; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; style-src 'self' https://accounts.google.com/gsi/style; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    ...(!inLine && {'Set-Cookie': cookie(loginCookie, nonce, 600)})
  };
  return new Response(`<!doctype html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>加樂團契福音車｜同工登入</title>
  <link rel="stylesheet" href="/styles.css">
  ${inLine ? '' : `<script src="/google-login.js" defer></script>
  <script src="https://accounts.google.com/gsi/client" defer></script>`}
</head>
<body>
  <main class="panel sign-in">
    <h1>加樂團契福音車</h1>
    ${inLine ? `<p>請在手機瀏覽器使用 Google 帳號登入。</p>
    <a class="button primary" href="/admin-login?openExternalBrowser=1">在手機瀏覽器開啟</a>
    <p class="muted">如果沒有跳轉，請從 LINE 的「⋯」選單選擇「在瀏覽器開啟」。</p>` : `<p>請選擇已登記的 Google 帳號。</p>
    <div id="g_id_onload" data-client_id="${clientId}" data-nonce="${nonce}" data-callback="handleGoogleCredential" data-auto_prompt="false"></div>
    <div class="g_id_signin" data-type="standard" data-text="signin_with" data-locale="zh_TW"></div>
    <p id="google-login-status" role="status" aria-live="polite"></p>`}
  </main>
</body>
</html>`, {headers});
}

async function readCredential(request) {
  if (!request.body || Number(request.headers.get('Content-Length')) > maxCredentialBytes) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxCredentialBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, {stream: true});
    }
    const credential = JSON.parse(text + decoder.decode())?.credential;
    return typeof credential === 'string' && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential) ? credential : null;
  } catch {
    return null;
  }
}

async function verifyGoogle(credential, clientId, nonce) {
  const {payload} = await jwtVerify(credential, googleKeys, {
    algorithms: ['RS256'],
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
    requiredClaims: ['sub', 'iat', 'exp', 'nonce', 'email', 'email_verified'],
    maxTokenAge: '5 minutes',
    clockTolerance: 10
  });
  if (payload.aud !== clientId || payload.nonce !== nonce || payload.email_verified !== true
    || typeof payload.email !== 'string' || typeof payload.sub !== 'string' || !payload.sub) return null;
  const email = payload.email.trim().toLowerCase();
  // Google 是 Gmail 與 Google Workspace 帳號郵件地址的身分驗證來源。
  if (!email.endsWith('@gmail.com') && (typeof payload.hd !== 'string' || !payload.hd)) return null;
  return {email, sub: payload.sub};
}

function sessionToken(account, key, origin) {
  return new SignJWT({email: account.email})
    .setProtectedHeader({alg: 'HS256', typ: 'JWT'})
    .setIssuer(origin)
    .setAudience(origin)
    .setSubject(account.sub)
    .setIssuedAt()
    .setExpirationTime(`${sessionSeconds}s`)
    .sign(key);
}

async function authorizePopup(account, env, openerOrigin) {
  const code = randomToken();
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('DELETE FROM google_embedded_login WHERE expires_at <= ?').bind(now).run();
  await env.DB.prepare('INSERT INTO google_embedded_login (code,email,subject,expires_at) VALUES (?,?,?,?)')
    .bind(code, account.email, account.sub, now + 90).run();
  return {type: 'clc-auth-complete', code, targetOrigin: openerOrigin};
}

async function redeemPopup(request, env, key, origin) {
  const pagesOrigin = popupOrigin(env.PAGES_SITE_URL, env);
  if (request.method !== 'POST' || !pagesOrigin || request.headers.get('Origin') !== pagesOrigin
    || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return error('請從福音車網站重新開啟登入。', 403);
  }
  const reader = request.body?.getReader();
  if (!reader) return error('登入資料不完整。', 400);
  const decoder = new TextDecoder();
  let body = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value.length > 128 || body.length + value.length > 128) {
        await reader.cancel();
        return error('登入資料不完整。', 400);
      }
      body += decoder.decode(value);
    }
  } catch {
    return error('登入資料不完整。', 400);
  }
  const code = new URLSearchParams(body).get('code');
  if (!randomTokenPattern.test(code || '')) return error('登入資料不完整。', 400);
  const account = await env.DB.prepare('DELETE FROM google_embedded_login WHERE code = ? AND expires_at > ? RETURNING email, subject AS sub')
    .bind(code, Math.floor(Date.now() / 1000)).first();
  if (!account || !await findSiteMember(env, account.email)) return error('登入確認已失效，請重新登入。', 403);
  const session = await sessionToken(account, key, origin);
  const inline = new URL(request.url).searchParams.get('client') === 'pages';
  return new Response(null, {status: inline ? 204 : 303, headers: {...noStore,
    ...(!inline && {Location: '/rides'}),
    'Set-Cookie': cookie(embeddedCookie, session, sessionSeconds)}});
}

async function createSession(request, env, key, origin) {
  const nonce = cookieValue(request, loginCookie);
  if (!nonce || !randomTokenPattern.test(nonce)) return error('登入頁已過期，請重新整理後再試。', 400);
  const credential = await readCredential(request);
  if (!credential) return error('登入資料不完整，請重新登入。', 400);
  let account;
  try {
    account = await verifyGoogle(credential, env.GOOGLE_OAUTH_CLIENT_ID, nonce);
  } catch {
    return error('Google 驗證沒有完成，請重新登入。', 401);
  }
  if (!account) return error('請使用已驗證的 Gmail 或 Google Workspace 帳號。', 401);
  if (!await findSiteMember(env, account.email)) return error('這個帳號尚未加入同工名單，請聯絡管理員。', 403);
  const url = new URL(request.url);
  const openerOrigin = url.searchParams.get('popup') === '1' && popupOrigin(url.searchParams.get('return_to'), env);
  const headers = new Headers(noStore);
  headers.append('Set-Cookie', cookie(loginCookie, '', 0));
  const token = await sessionToken(account, key, origin);
  headers.append('Set-Cookie', cookie(sessionCookie, token, sessionSeconds));
  return Response.json(openerOrigin ? await authorizePopup(account, env, openerOrigin) : {url: '/rides'}, {headers});
}

async function readSession(request, key, origin, fromPages) {
  const token = cookieValue(request, embeddedCookie) || (!fromPages && cookieValue(request, sessionCookie));
  if (!token || token.length > 2048) return null;
  try {
    const {payload} = await jwtVerify(token, key, {
      algorithms: ['HS256'], issuer: origin, audience: origin, requiredClaims: ['sub', 'exp', 'email']
    });
    return typeof payload.email === 'string' ? payload : null;
  } catch {
    return null;
  }
}

async function addPublicCalendars(response, env) {
  if (!response.ok || env.TEAM_ACCESS_KEY || !env.CALEB_PUBLIC_API_ORIGIN) return response;
  try {
    const publicUrl = new URL('/api/public-workspace', env.CALEB_PUBLIC_API_ORIGIN);
    const publicResponse = await fetch(publicUrl, {signal: AbortSignal.timeout(2000)});
    if (!publicResponse.ok) return response;
    const {calendars} = await publicResponse.json();
    const links = calendars.filter(item =>
      /^\/api\/team-calendar\/[^/]+\/[a-f0-9]{64}$/.test(item.path)
    ).map(({id, name, path}) => ({id, name, path: new URL(path, publicUrl).href}));
    const data = await response.clone().json();
    return Response.json({...data, calendars: links}, {headers: response.headers});
  } catch {
    return response;
  }
}

const googleStaff = {
  async fetch(request, env, fromPages) {
    const url = new URL(request.url);
    if (url.origin !== env.GOOGLE_STAFF_ORIGIN) return error('找不到此頁面。', 404);
    if (!clientIdPattern.test(env.GOOGLE_OAUTH_CLIENT_ID || '') ||
      !randomTokenPattern.test(env.GOOGLE_SESSION_SECRET || '') || !env.DB) {
      return error('Google 登入設定尚未完成。', 503);
    }
    const {pathname, origin} = url;
    const {method} = request;
    const staffPages=['/','/admin-login','/google-login','/signin-with-chatgpt','/rides','/roster','/drivers','/checkins',
      '/shifts','/safety','/manage','/members','/intake','/about','/apply','/volunteer'];
    if (method==='GET' && request.headers.get('Sec-Fetch-Dest')==='document' && staffPages.includes(pathname)
      && !(url.searchParams.get('popup')==='1' && popupOrigin(url.searchParams.get('return_to'),env))
      && popupOrigin(env.PAGES_SITE_URL,env)) {
      const site=new URL(env.PAGES_SITE_URL);
      site.searchParams.set('view',staffPages.indexOf(pathname)>=4?pathname.slice(1):'rides');
      if (url.searchParams.get('openExternalBrowser')==='1') site.searchParams.set('openExternalBrowser','1');
      return new Response(null,{status:302,headers:{...noStore,Location:site.href}});
    }
    const key = new TextEncoder().encode(env.GOOGLE_SESSION_SECRET);
    if (pathname === '/auth/embedded') return redeemPopup(request, env, key, origin);
    if (['/api/google-login', '/api/admin-logout'].includes(pathname)) {
      if (method !== 'POST') return error('此端點不支援此方法。', 405);
      if ((!fromPages && request.headers.get('Origin') !== origin) || !request.headers.get('Content-Type')?.startsWith('application/json')) {
        return error('請從網站頁面重新登入。', 403);
      }
      if (pathname === '/api/google-login') return createSession(request, env, key, origin);
      const headers = new Headers(noStore);
      headers.append('Set-Cookie', cookie(sessionCookie, '', 0));
      headers.append('Set-Cookie', cookie(embeddedCookie, '', 0));
      const pagesOrigin = popupOrigin(env.PAGES_SITE_URL, env);
      const embedded = cookieValue(request, embeddedCookie);
      return Response.json({url: embedded && pagesOrigin ? env.PAGES_SITE_URL : '/admin-login'}, {headers});
    }
    if (['GET', 'HEAD'].includes(method) && ['/styles.css', '/google-login.js'].includes(pathname)) {
      return app.fetch(request, env);
    }
    if (pathname === '/api/admin-login') return error('找不到此頁面。', 404);
    const session = await readSession(request, key, origin, fromPages);
    if (pathname.startsWith('/api/') && !session) return error('請先用 Google 帳號登入。', 401);
    const member = session && await findSiteMember(env, session.email);
    const loginPage = ['/admin-login', '/google-login', '/signin-with-chatgpt'].includes(pathname);
    const openerOrigin = loginPage && url.searchParams.get('popup') === '1' && popupOrigin(url.searchParams.get('return_to'), env);
    if (member) {
      if (openerOrigin && method === 'GET') {
        return signInPage(env.GOOGLE_OAUTH_CLIENT_ID, /\bLine\//i.test(request.headers.get('User-Agent') || ''), openerOrigin);
      }
      if (loginPage) return redirect(url);
      const headers = new Headers(request.headers);
      headers.delete('Cookie');
      if (fromPages && !['GET','HEAD'].includes(method)) headers.set('Origin',origin);
      headers.set('oai-authenticated-user-id', session.sub);
      headers.set('oai-authenticated-user-email', member.email);
      const response = await app.fetch(new Request(request, {headers}), env);
      return pathname === '/api/state' && method === 'GET' ? addPublicCalendars(response, env) : response;
    }
    if (pathname.startsWith('/api/')) return error('這個帳號尚未加入同工名單，請聯絡管理員。', 403);
    if (method === 'GET' && request.headers.get('Sec-Fetch-Dest') === 'iframe') return embeddedSignInPage(env);
    const inLine = /\bLine\//i.test(request.headers.get('User-Agent') || '');
    return method === 'GET' ? signInPage(env.GOOGLE_OAUTH_CLIENT_ID, inLine, openerOrigin) : error('請先用 Google 帳號登入。', 401);
  }
};


const pagesStaffRoutes = new Map([
  ['/auth/embedded',['POST']], ['/api/state',['GET']], ['/api/admin-logout',['POST']],
  ['/api/dispatch-roster',['PUT']], ['/api/sr-dispatch',['POST']], ['/api/rides',['PUT']],
  ['/api/actual',['PUT']], ['/api/vehicle-checkin',['POST']], ['/api/members',['GET','PUT','DELETE']],
  ['/api/intake',['GET','PATCH']], ['/api/safety-guide',['GET']], ['/api/safety-guide.pdf',['GET']]
]);

export default {
  async fetch(request, env) {
    const pagesOrigin = popupOrigin(env.PAGES_SITE_URL, env);
    const url = new URL(request.url);
    const source = request.headers.get('Origin');
    const methods = pagesStaffRoutes.get(url.pathname);
    const crossOrigin = source && source !== url.origin;
    if (methods && crossOrigin) {
      if (source !== pagesOrigin) return error('請從福音車網站操作。',403);
      const method = request.method === 'OPTIONS' ? request.headers.get('Access-Control-Request-Method') : request.method;
      if (!methods.includes(method)) return error('此端點不支援此方法。',405);
      const cors = {'Access-Control-Allow-Origin':pagesOrigin,'Access-Control-Allow-Credentials':'true','Vary':'Origin'};
      if (request.method === 'OPTIONS') {
        return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':methods.join(', '),
          'Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'}});
      }
      const response = await googleStaff.fetch(request,env,true);
      const headers = new Headers(response.headers);
      for (const [name,value] of Object.entries(cors)) headers.set(name,value);
      return withEmbedHeaders(new Response(response.body,{status:response.status,headers}),pagesOrigin);
    }
    const response = await googleStaff.fetch(request,env,false);
    if (response.headers.get('Content-Security-Policy')?.includes("frame-ancestors 'none'")) return response;
    return withEmbedHeaders(response,pagesOrigin);
  }
};
