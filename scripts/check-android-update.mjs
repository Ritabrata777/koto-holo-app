import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: process.env.PW || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(5000);
  let minimum = 1000003;
  await page.addInitScript(() => {
    window.isTauri = true;
    window.__TAURI_INTERNALS__ = { invoke: async (_, { action, payload }) => {
      switch (action) {
        case 'appVersion': return { code: 1000003, name: '1.0.3', upgraded: localStorage.pending === 'yes' };
        case 'notesShown': localStorage.pending = 'no'; return;
        case 'downloadProgress': return { percent: 42 };
        case 'downloadUpdate':
          if (payload.minimum !== 1000004) throw Error('Unexpected minimum');
          if (window.rejectDownload) throw Error('Failed verification');
          return new Promise(resolve => { window.finishDownload = resolve; });
        case 'installUpdate': return { settings: !window.allowed };
        default: return {};
      }
    }};
  });
  await page.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/hs_android_min_version')) {
      return route.fulfill({ json: minimum, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    if (u.pathname === '/assets/js/app.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.appLoaded=true' });
    if (u.host === 'app.test') return route.fulfill({ path: 'dist-android' + (u.pathname === '/' ? '/index.html' : u.pathname) }).catch(() => route.abort());
    return route.abort();
  });
  const notes = page.getByText('What’s new');
  const loaded = () => page.waitForFunction(() => window.appLoaded);
  await page.goto('https://app.test/');
  await loaded();
  assert.equal(await notes.count(), 0);
  minimum = 1000004;
  await page.reload();
  await page.evaluate(() => { window.rejectDownload = true; });
  await page.getByText('Download update').click();
  await page.getByText(/Could not download/).waitFor();
  await page.evaluate(() => { window.rejectDownload = false; });
  await page.getByText('Download update').click();
  await page.getByText('Downloading 42%').waitFor();
  await page.evaluate(() => window.finishDownload());
  await page.getByText('Install update', { exact: true }).click();
  await page.getByText(/Allow installs/).waitFor();
  await page.evaluate(() => { window.allowed = true; });
  await page.getByText('Install update', { exact: true }).click();
  await page.getByText(/If you cancelled/).waitFor();
  assert.equal(await notes.count(), 0);
  assert.equal(await page.locator('#app').count(), 0);
  minimum = 1000003;
  await page.reload();
  await loaded();
  assert.equal(await notes.count(), 0);
  await page.evaluate(() => { localStorage.pending = 'yes'; });
  await page.reload();
  await notes.waitFor();
  await page.getByText('Continue').click();
  await loaded();
  await page.reload();
  await loaded();
  assert.equal(await notes.count(), 0);
  console.log('Passed fresh install, failure, progress, permission, cancellation, upgrade and repeat launch.');
} finally { await browser.close(); }
