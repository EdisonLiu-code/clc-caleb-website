import app, {findSiteMember} from '../dist/server/index.js';
import {isPagesOrigin, withEmbedHeaders} from './embed-headers.js';

const publicRoutes = new Map([
  ['/api/public-workspace', 'GET'],
  ['/api/public-schedule', 'GET'],
  ['/api/public-safety-guide', 'GET'],
  ['/api/team-state', 'POST'],
  ['/api/vehicle-checkin', 'POST'],
  ['/api/intake', 'POST']
]);

function withoutIdentity(request) {
  const headers = new Headers(request.headers);
  for (const name of ['cookie', 'oai-authenticated-user-id', 'oai-authenticated-user-email']) {
    headers.delete(name);
  }
  return headers;
}

function reject(status, message) {
  return Response.json({error: message}, {status, headers: {'Cache-Control': 'no-store'}});
}

async function publicApi(request, env, url) {
  if (url.pathname === '/api/line-webhook') {
    if (request.method !== 'POST') return reject(405, '此端點不支援此方法。');
    return app.fetch(new Request(request, {headers: withoutIdentity(request)}), env);
  }
  const origin = request.headers.get('Origin');
  const allowed = env.PAGES_ORIGIN;
  if (!allowed || (origin && !isPagesOrigin(origin, allowed))) return reject(403, '請從網站頁面重新操作。');
  const routeMethod = publicRoutes.get(url.pathname);
  const calendar = /^\/api\/team-calendar\/[^/]+\/[a-f0-9]{64}(\.ics|\/google)$/.test(url.pathname);
  if (!routeMethod && !calendar) return reject(404, '找不到此頁面。');
  const cors = new Headers({Vary: 'Origin'});
  if (origin) cors.set('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') {
    if (!origin || !routeMethod || request.headers.get('Access-Control-Request-Method') !== routeMethod) {
      return reject(405, '此端點不支援此方法。');
    }
    cors.set('Access-Control-Allow-Methods', routeMethod);
    cors.set('Access-Control-Allow-Headers', 'Content-Type');
    return new Response(null, {status: 204, headers: cors});
  }
  if (request.method !== routeMethod && !(calendar && ['GET', 'HEAD'].includes(request.method))) {
    return reject(405, '此端點不支援此方法。');
  }
  const headers = withoutIdentity(request);
  if (request.method === 'POST') {
    if (!isPagesOrigin(origin, allowed)) return reject(403, '請從網站頁面重新操作。');
    headers.set('Origin', url.origin);
  }
  const response = await app.fetch(new Request(request, {headers}), env);
  const resultHeaders = new Headers(response.headers);
  for (const [name, value] of cors) resultHeaders.set(name, value);
  return new Response(response.body, {status: response.status, headers: resultHeaders});
}

async function staffApi(request, env, ctx, url) {
  if (!env.ACCESS_AUDIENCE || ctx?.access?.aud !== env.ACCESS_AUDIENCE) {
    return reject(403, '請先登入同工專區。');
  }
  const identity = await ctx.access.getIdentity();
  const email = identity?.email?.trim().toLowerCase();
  if (!email) return reject(403, '請先登入同工專區。');
  // Access verifies identity. The website members table controls access to staff pages.
  // Private API routes check the same table and enforce each member's role.
  if (!url.pathname.startsWith('/api/')) {
    if (!env.DB) return reject(503, '網站資料庫尚未就緒。');
    if (!await findSiteMember(env, email)) return reject(403, '這個帳號尚未加入同工名單，請聯絡管理員。');
  }
  if (url.pathname === '/admin-login' || url.pathname === '/signin-with-chatgpt') {
    return Response.redirect(new URL('/rides', url), 302);
  }
  if (['/api/admin-login', '/api/admin-logout', '/google-login'].includes(url.pathname)) {
    return reject(404, '找不到此頁面。');
  }
  const headers = withoutIdentity(request);
  headers.set('oai-authenticated-user-id', email);
  headers.set('oai-authenticated-user-email', email);
  return app.fetch(new Request(request, {headers}), env);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (env.ACCESS_AUDIENCE) return staffApi(request, env, ctx, url);
    return withEmbedHeaders(await publicApi(request, env, url), env.PAGES_ORIGIN);
  }
};
