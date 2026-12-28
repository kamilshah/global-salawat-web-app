// Runs a page of this repository in the Chromium or Chrome already on the machine, without a package. The page is served on
// 127.0.0.1 only and posts its results back.
import { spawn } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];

// The browser looks for updates by itself. No other address than this machine can be found from it.
export const ALONE = ['--disable-background-networking', '--disable-component-update', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'];

/** The browser to use, or null. CHROME_BIN wins. */
export function findBrowser() {
  const folders = (process.env.PATH ?? '').split(delimiter);
  const places = [process.env.CHROME_BIN, ...NAMES.flatMap((n) => folders.map((f) => join(f, n))), '/opt/pw-browsers/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return places.find((path) => {
    try { if (path) accessSync(path, constants.X_OK); return Boolean(path); } catch { return false; }
  }) ?? null;
}

/** A browser profile that lasts until close(). run(query) starts the browser, waits for the results and kills it. */
export async function browser(binary) {
  const profile = mkdtempSync(join(tmpdir(), 'client-browser-'));
  let report;
  const server = createServer(async (request, response) => {
    if (request.method === 'POST') {
      let text = '';
      for await (const chunk of request) text += chunk;
      response.end();
      report(JSON.parse(text));
      return;
    }
    const path = normalize(new URL(request.url, 'http://x').pathname);
    if (path === '/page') return response.setHeader('content-type', 'text/html').end('<!doctype html><script type="module" src="/tests/client/lib/page.mjs"></script>');
    try {
      if (!/^\/(src|tests)\/client\/[\w./-]+\.mjs$/.test(path)) throw new Error('not served');
      response.setHeader('content-type', 'text/javascript').end(readFileSync(join(ROOT, path)));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}/page`;

  async function run(query) {
    // --no-sandbox: the sandbox does not start as root or in many CI machines. Only this repository's own page is opened.
    const child = spawn(binary, ['--headless', '--no-sandbox', '--disable-gpu', '--no-first-run', ...ALONE, `--user-data-dir=${profile}`, `${url}?${query}`], { stdio: 'ignore', detached: true });
    const closed = new Promise((resolve) => { child.on('close', resolve); });
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        report = resolve;
        timer = setTimeout(() => reject(new Error('the browser gave no result in 30 seconds')), 30_000);
        child.on('error', reject);
      });
    } finally {
      clearTimeout(timer);
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it has already ended */ }
      await closed;
    }
  }
  const close = () => {
    server.closeAllConnections();
    server.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  return { run, close };
}
