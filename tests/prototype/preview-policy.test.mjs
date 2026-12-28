// The prototype under the page policy of its previews, in a real browser: every screen works, and a script can't ask another address.
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import test from 'node:test';
import { prepare } from '../../scripts/preview-site.mjs';
import { chrome, until } from '../app/lib/page.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
const binary = findBrowser();

async function listen(t, answer) {
  const server = createServer(answer);
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

test('the prototype under the page policy of its previews', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)' }, async (t) => {
  const browser = await chrome(binary);
  t.after(browser.close);
  /** The checked copy, served as Cloudflare does: with what _headers says, or without it. */
  const site = async (t, policy = true) => {
    const root = mkdtempSync(join(tmpdir(), 'preview-policy-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const dir = join(root, 'site');
    prepare('.', '.', dir);
    const [, name, value] = /^ {2}([\w-]+): (.*)$/m.exec(readFileSync(join(dir, '_headers'), 'utf8'));
    const url = await listen(t, (request, response) => {
      const file = request.url === '/' ? 'index.html' : request.url.slice(1);
      try {
        response.writeHead(200, { 'content-type': TYPES[extname(file)], ...(policy && { [name]: value }) }).end(readFileSync(join(dir, file)));
      } catch { response.writeHead(404).end(); }
    });
    return { dir, url };
  };

  await t.test('every screen is drawn, and nothing is refused', async (t) => {
    const { url } = await site(t);
    const page = await browser.open(url);
    await page.shows('Global Salawat');
    const screens = [...readFileSync('design/prototype/app.js', 'utf8').matchAll(/views\.([a-z]+) =/g)].map((m) => m[1]);
    assert.ok(screens.length > 20);
    for (const screen of screens) {
      await page.evaluate(`location.hash = '${screen}'`);
      await until(() => page.evaluate("document.querySelector('#main h1')?.textContent"), `a heading on ${screen}`);
    }
    await page.evaluate("location.hash = 'home'");
    await until(() => page.evaluate('[...document.images].length > 0 && [...document.images].every((i) => i.complete && i.naturalWidth > 0)'), 'the images');
    assert.deepEqual(page.said, []);
  });

  for (const [name, policy, arrives] of [['a script that asks another address is stopped', true, false], ['without the policy it would arrive, so the check above can tell', false, true]]) {
    await t.test(name, async (t) => {
      const asked = [];
      const other = await listen(t, (request, response) => { asked.push(request.url); response.end(); });
      const { dir, url } = await site(t, policy);
      appendFileSync(join(dir, 'app.js'), `\nfetch('${other}/fetch', { mode: 'no-cors' }).catch(() => {}).then(() => { new Image().src = '${other}/image'; navigator.sendBeacon('${other}/beacon', 'x'); setTimeout(() => { document.title = 'tried'; }, 500); });`);
      const page = await browser.open(url);
      await until(() => page.evaluate("document.title === 'tried'"), 'the script to have tried');
      assert.deepEqual(asked.sort(), arrives ? ['/beacon', '/fetch', '/image'] : []);
    });
  }
});
