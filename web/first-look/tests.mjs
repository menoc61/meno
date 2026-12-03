import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import worker from './dist/server/index.js';

const request = (path, init) => worker.fetch(new Request(`https://first-look.test${path}`, init), {});

test('built first-look Worker serves the site and does not depend on a database', async () => {
  const homeResponse = await request('/');
  assert.equal(homeResponse.status, 200);
  const home = await homeResponse.text();
  assert.match(home, /id="film-player"/);
  assert.match(home, /id="interest"/);
  assert.match(home, /Prepare email draft/);
  assert.doesNotMatch(home, /data-turnstile-slot|\/api\/interest/);
  assert.match(home, /Coming soon/);

  for (const path of ['/model', '/mission', '/contact', '/privacy']) {
    assert.equal((await request(path)).status, 200, path);
  }
  const contact = await (await request('/contact')).text();
  assert.match(contact, /id="contact-form"/);
  assert.match(contact, /Prepare email draft/);

  assert.deepEqual(await (await request('/api/site-config')).json(), { contactEmail: null });
  assert.equal((await request('/api/site-config', { method: 'HEAD' })).body, null);
  const configured = await worker.fetch(new Request('https://first-look.test/api/site-config'), { CONTACT_EMAIL: 'team@example.test' });
  assert.deepEqual(await configured.json(), { contactEmail: 'team@example.test' });
  assert.equal((await request('/api/interest')).status, 404);
  assert.equal((await request('/api/interest', { method: 'POST' })).status, 405);

  const forms = await (await request('/site-forms.js')).text();
  assert.match(forms, /mailto:/);
  assert.match(forms, /press Send to complete/);

  for (const name of ['menocorp-header-dark.svg', 'meno-app-icon-light.svg', 'manrope.woff2', 'portrait-fashion.mp4', 'portrait-diverse.mp4', 'creator-source.mp4', 'portrait-source.mp4', 'creator-vertical.mp4', 'duo-creator.mp4']) {
    assert.equal((await request(`/${name}`)).status, 200, name);
  }
  assert.equal((await (await request('/meno-brand-kit.zip', { method: 'HEAD' })).headers.get('content-type')), 'application/zip');
  assert.equal((await (await request('/portrait-source.jpg', { method: 'HEAD' })).headers.get('content-type')), 'image/jpeg');

  const segment = await request('/creator-source.mp4', { headers: { range: 'bytes=3-18' } });
  assert.equal(segment.status, 206);
  assert.equal((await segment.arrayBuffer()).byteLength, 16);
  assert.equal(existsSync('data'), false);
});
