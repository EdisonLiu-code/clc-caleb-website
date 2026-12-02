import test from 'node:test';
import assert from 'node:assert/strict';
import {exportJWK, generateKeyPair, SignJWT} from 'jose';
import googleStaff from '../worker/google-staff.js';
import {localDatabase} from '../scripts/sqlite.mjs';

test('Google login verifies the account, grants registered roles, and clears the session at logout', async t => {
  const DB = localDatabase();
  const origin = 'https://staff.example.test';
  const publicOrigin = 'https://public-api.example.test';
  const email = 'coordinator@example.org';
  const clientId = '12345-test.apps.googleusercontent.com';
  const env = {
    DB,
    GOOGLE_STAFF_ORIGIN: origin,
    GOOGLE_OAUTH_CLIENT_ID: clientId,
    GOOGLE_SESSION_SECRET: 'a'.repeat(64),
    CALEB_PUBLIC_API_ORIGIN: publicOrigin,
    PAGES_SITE_URL: 'https://pages.example.test/caleb/',
    BOOTSTRAP_OWNER: 'disabled'
  };
  await DB.prepare("INSERT INTO site_member (email,name,role) VALUES (?,?,'admin')").bind(email,'管理員').run();
  const send = (path, options, configuration = env) => googleStaff.fetch(new Request(origin + path, options), configuration);
  const forgeHeaders = {'oai-authenticated-user-id': 'fake-user', 'oai-authenticated-user-email': email};

  assert.equal((await send('/api/state', {headers: forgeHeaders}, {...env, GOOGLE_OAUTH_CLIENT_ID: undefined})).status, 503);
  assert.equal((await send('/api/state', {headers: forgeHeaders})).status, 401);
  assert.equal((await send('/api/safety-guide.pdf', {headers: forgeHeaders})).status, 401);

  const linePage = await send('/admin-login?openExternalBrowser=1', {headers:{'User-Agent':'Mozilla/5.0 Mobile Line/15.0.0'}});
  assert.equal(linePage.status, 200);
  assert.equal(linePage.headers.has('Set-Cookie'), false);
  const lineHtml = await linePage.text();
  assert.match(lineHtml, /href="\/admin-login\?openExternalBrowser=1"/);
  assert.doesNotMatch(lineHtml, /g_id_signin|accounts\.google\.com\/gsi\/client/);

  const page = await send('/admin-login?openExternalBrowser=1');
  assert.equal(page.status, 200);
  const loginCookie = page.headers.get('Set-Cookie').split(';')[0];
  const nonce = loginCookie.split('=')[1];
  assert.match(await page.text(), /data-client_id="12345-test\.apps\.googleusercontent\.com"/);

  const {publicKey, privateKey} = await generateKeyPair('RS256', {extractable:true});
  const jwk = await exportJWK(publicKey);
  jwk.kid = 'google-key-test';
  const calendarPath = '/api/team-calendar/driver/' + 'a'.repeat(64);
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({keys:[jwk]});
    assert.equal(String(url), publicOrigin + '/api/public-workspace');
    return Response.json({calendars:[{id:'driver',name:'測試司機',path:calendarPath}]});
  });
  const makeCredential = (claims = {}, audience = clientId) => new SignJWT({
    email, email_verified: true, hd: 'example.org', nonce, ...claims
  })
    .setProtectedHeader({alg:'RS256', kid:jwk.kid})
    .setIssuer('https://accounts.google.com').setSubject('known-user')
    .setAudience(audience).setIssuedAt().setExpirationTime('5m').sign(privateKey);
  const options = (body = {}, cookie = loginCookie, source = origin) => ({
    method:'POST', headers:{Origin:source, 'Content-Type':'application/json', Cookie:cookie},
    body:JSON.stringify(body)
  });
  const login = (credential, source) => send('/api/google-login', options({credential}, loginCookie, source));

  assert.equal((await login(await makeCredential(), 'https://other.example.test')).status, 403);
  assert.equal((await login(await makeCredential({nonce: 'wrong-nonce'}))).status, 401);
  assert.equal((await login(await makeCredential({},'wrong-client'))).status, 401);
  assert.equal((await login(await makeCredential({email_verified: false}))).status, 401);
  assert.equal((await login(await makeCredential({hd: null}))).status, 401);
  assert.equal((await login(await makeCredential({email:'unregistered@gmail.com',hd:null}))).status, 403);

  const success = await login(await makeCredential());
  assert.equal(success.status, 200);
  assert.equal((await success.json()).url, '/rides');
  const session = success.headers.getSetCookie().find(value => value.startsWith('__Host-caleb-google-session='));
  assert.match(session, /; HttpOnly; Secure; SameSite=Lax/);
  const sessionPair = session.split(';')[0];
  const signedIn = {headers:{Cookie:sessionPair}};
  const rides = await send('/rides', signedIn);
  assert.equal(rides.status, 200);
  const state = await (await send('/api/state', signedIn)).json();
  assert.equal(state.member.role, 'admin');
  assert.equal(state.member.loginProvider, 'google');
  assert.equal(state.state.weeks[0].trips.length, 3);
  assert.equal(state.calendars[0].path, publicOrigin + calendarPath);
  assert.equal((await send('/api/members', signedIn)).status, 200);

  const popupParams = '?popup=1&return_to=' + encodeURIComponent(env.PAGES_SITE_URL);
  const popup = await send('/admin-login' + popupParams);
  assert.equal(popup.headers.get('Cross-Origin-Opener-Policy'), null);
  assert.match(popup.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  const popupCookie = popup.headers.getSetCookie()[0].split(';')[0];
  const popupCredential = await makeCredential({nonce: popupCookie.split('=')[1]});
  const grant = await send('/api/google-login' + popupParams, options({credential: popupCredential}, popupCookie));
  assert.equal(grant.status, 200);
  const completion = await grant.json();
  assert.equal(completion.type, 'clc-auth-complete');
  assert.equal(completion.targetOrigin, 'https://pages.example.test');
  const exchange = (source, code = completion.code) => send('/auth/embedded', {
    method: 'POST', headers: {Origin: source, 'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({code})
  });
  assert.equal((await exchange('https://other.example.test')).status, 403);
  const embedded = await exchange(completion.targetOrigin);
  assert.equal(embedded.status, 303);
  assert.equal(embedded.headers.get('Location'), '/rides');
  const embeddedSession = embedded.headers.getSetCookie()[0];
  assert.match(embeddedSession, /; HttpOnly; Secure; SameSite=None; Partitioned$/);
  assert.equal((await exchange(completion.targetOrigin)).status, 403);
  const embeddedOptions = {headers: {Cookie: embeddedSession.split(';')[0], 'Sec-Fetch-Dest': 'iframe'}};
  const embeddedRides = await send('/rides', embeddedOptions);
  assert.match(embeddedRides.headers.get('Content-Security-Policy'), /frame-ancestors 'self' https:\/\/clc-dx04\.pages\.dev/);
  assert.equal(embeddedRides.headers.has('X-Frame-Options'), false);
  assert.equal((await (await send('/api/state', embeddedOptions)).json()).member.role, 'admin');
  const embeddedLogout = await send('/api/admin-logout', options({}, embeddedOptions.headers.Cookie));
  assert.equal((await embeddedLogout.json()).url, env.PAGES_SITE_URL);
  assert.match(embeddedLogout.headers.getSetCookie().find(value => value.startsWith('__Host-caleb-embedded-session=')), /Max-Age=0.*Partitioned$/);

  const pagesRequest={Origin:completion.targetOrigin};
  const crossState=await send('/api/state',{headers:{...pagesRequest,Cookie:embeddedOptions.headers.Cookie}});
  assert.equal(crossState.status,200);
  assert.equal(crossState.headers.get('Access-Control-Allow-Origin'),completion.targetOrigin);
  assert.equal(crossState.headers.get('Access-Control-Allow-Credentials'),'true');
  assert.equal((await send('/api/state',{headers:{...pagesRequest,Cookie:sessionPair}})).status,401);
  const preflight=await send('/api/dispatch-roster',{method:'OPTIONS',headers:{...pagesRequest,'Access-Control-Request-Method':'PUT'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Methods'),'PUT');
  const foreignOrigin=await send('/api/state',{headers:{Origin:'https://unrelated.example',Cookie:embeddedOptions.headers.Cookie}});
  assert.equal(foreignOrigin.status,403);
  assert.equal(foreignOrigin.headers.get('Access-Control-Allow-Origin'),null);
  const oldEntry=await send('/admin-login',{headers:{'Sec-Fetch-Dest':'document'}});
  assert.equal(oldEntry.headers.get('Location'),env.PAGES_SITE_URL+'?view=rides');

  const invalidReturn = '/admin-login?popup=1&return_to=https%3A%2F%2Fpages.example.test%2Fother%2F';
  assert.equal((await send(invalidReturn)).headers.get('Cross-Origin-Opener-Policy'), 'same-origin-allow-popups');
  const signedOutFrame = await send('/rides', {headers: {'Sec-Fetch-Dest': 'iframe'}});
  assert.match(await signedOutFrame.text(), /在新視窗登入/);

  const logout = await send('/api/admin-logout', options({}, sessionPair));
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
  await DB.prepare('DELETE FROM site_member WHERE email=?').bind(email).run();
  assert.equal((await send('/api/state', signedIn)).status, 403);
});
