import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';
import {localDatabase} from '../scripts/sqlite.mjs';

test('Gmail lookup opens an admin session only for active administrators', async () => {
  const origin = 'https://caleb.example.test';
  const DB = localDatabase();
  const email = 'registered@gmail.com';
  const env = {DB, TEAM_ACCESS_KEY: 'test-secret'};
  await DB.prepare("INSERT INTO site_member(email,name,role) VALUES (?, '測試管理員', 'admin')").bind(email).run();
  await DB.prepare("INSERT INTO site_member(email,name,role) VALUES ('driver@gmail.com', '司機', 'driver')").run();
  const call = (path, options) => worker.fetch(new Request(origin + path, options), env);
  const post = (path, body, options = {}) => call(path, {
    method: 'POST',
    headers: {origin, 'content-type': 'application/json', ...options.headers},
    body: JSON.stringify(body)
  });

  const page = await (await call('/admin-login')).text();
  assert.match(page, /type="email"/);
  assert.doesNotMatch(page, /accounts\.google\.com/);
  assert.equal((await call('/api/state')).status, 401);
  assert.equal((await post('/api/admin-login', {email: 'unknown@gmail.com'})).status, 403);
  assert.equal((await post('/api/admin-login', {email: 'driver@gmail.com'})).status, 403);
  assert.equal((await post('/api/admin-login', {email}, {headers: {origin: 'https://other.test'}})).status, 403);

  const login = await post('/api/admin-login', {email: ' REGISTERED@GMAIL.COM '});
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const state = await call('/api/state', {headers: {cookie}});
  assert.equal(state.status, 200);
  assert.equal((await state.json()).member.role, 'admin');
  assert.equal((await call('/api/state', {headers: {cookie: cookie + 'a'}})).status, 401);
  const logout = await post('/api/admin-logout', {}, {headers: {cookie}});
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);

  await DB.prepare("UPDATE site_member SET role='coordinator' WHERE email=?").bind(email).run();
  assert.equal((await call('/api/state', {headers: {cookie}})).status, 401);
});
