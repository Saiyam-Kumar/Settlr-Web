/**
 * FILE: server/test/auth.test.js
 *
 * WHAT:  Automatic checks for the auth endpoints that happen BEFORE the database is
 *        touched: validation, the login gate, forged tokens, logout and error shapes.
 *        So these tests run without MongoDB.
 * HOW:   supertest sends fake HTTP requests straight into createApp(), with no real
 *        server or port. We set the environment variables FIRST, then import the app
 *        (dynamic import) because env.js reads them the moment it is loaded.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

let app;
before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = 'mongodb://localhost:27017/settlr-test';
  process.env.JWT_SECRET = 'x'.repeat(40);
  const { createApp } = await import('../src/app.js');
  app = createApp();
});

test('health check works and hides the framework', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.headers['x-powered-by'], undefined);
});

test('register rejects bad input with field errors', async () => {
  const res = await request(app).post('/api/auth/register').send({ name: '', email: 'nope', password: 'short' });
  assert.equal(res.status, 400);
  assert.ok(res.body.fields.email);
  assert.ok(res.body.fields.password);
  assert.ok(res.body.fields.name);
});

test('login rejects missing fields', async () => {
  const res = await request(app).post('/api/auth/login').send({});
  assert.equal(res.status, 400);
});

test('me requires a session', async () => {
  const res = await request(app).get('/api/auth/me');
  assert.equal(res.status, 401);
});

test('a forged token is rejected', async () => {
  const res = await request(app).get('/api/auth/me').set('Cookie', 'token=not-a-real-token');
  assert.equal(res.status, 401);
});

test('google sign-in reports when it is not configured', async () => {
  const res = await request(app).post('/api/auth/google').send({ credential: 'abc' });
  assert.equal(res.status, 501);
});

test('logout clears the cookie', async () => {
  const res = await request(app).post('/api/auth/logout');
  assert.equal(res.status, 200);
  assert.match(res.headers['set-cookie'][0], /token=;/);
});

test('unknown routes return 404 JSON', async () => {
  const res = await request(app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.message, 'Not found.');
});

test('malformed JSON returns 400', async () => {
  const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
  assert.equal(res.status, 400);
});