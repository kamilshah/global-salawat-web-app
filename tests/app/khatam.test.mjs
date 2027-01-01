// A person's own Khatam, kept on the device only, in a real browser against the real handlers (#187). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { dump } from '../db/lib/database.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { audit } from './lib/audit.mjs';
import { PERSON, buildApp, chrome, only, serve, until } from './lib/page.mjs';

const binary = findBrowser();
const DB = 'global-salawat-khatam';
/** Runs code with the records of the device's store, and gives every record there afterwards: [[account, items], ...]. */
const records = (code = '') => `new Promise((resolve, reject) => { const o = indexedDB.open('${DB}', 1); o.onerror = () => reject(o.error); o.onupgradeneeded = () => o.result.createObjectStore('counts', { keyPath: 'account' }); o.onsuccess = () => { const s = o.result.transaction('counts', 'readwrite').objectStore('counts'); ${code}; const all = s.getAll(); all.onsuccess = () => { o.result.close(); resolve(all.result.map((x) => [x.account, x.items])); }; }; })`;
const OTHER = ['somebody-else', [{ place: { surah: 2, ayah: 5 }, done: ['1:1'] }]];
const putOther = records(`s.put({ account: '${OTHER[0]}', items: ${JSON.stringify(OTHER[1])} })`);
const FAILING = 'globalThis.failing = false; for (const act of ["put", "delete", "get"]) { const real = IDBObjectStore.prototype[act]; IDBObjectStore.prototype[act] = function (...a) { if (globalThis.failing === true || globalThis.failing === act) throw new Error("made-up failure"); return real.apply(this, a); }; }';

test('My Khatam', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  const page = (name, run, { at = '#khatam', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    const p = await browser.open(`${s.url}/${at}`, options);
    Object.assign(p, {
      held: () => p.evaluate(records()),
      /** In this list, so many are ticked. */
      async ticks(list, count) { await p.click('button', list); await until(() => p.evaluate(`document.querySelector('[aria-pressed=true]').textContent === '${list}' && document.querySelectorAll('.ticks input:checked').length === ${count}`), `${count} ticked ${list}`); },
      /** Chooses as a person does, and presses Save. */
      async save(surah, ayah) {
        await p.find('combobox', 'Surah');
        await p.evaluate(`{ const e = document.querySelector('#surah'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, '${surah}'); e.dispatchEvent(new Event('change', { bubbles: true })); }`);
        await p.click('textbox', 'Ayah');
        await p.evaluate("document.querySelector('#ayah').select()");
        await p.type(String(ayah));
        await p.click('button', 'Save');
      },
    });
    await run(p, s);
  });

  await Promise.all([
    page('from Home, a place is saved with its juz, is there after opening the app again, and can go back', async (p) => {
      await p.click('link', 'My Khatam');
      await p.find('heading', 'My Khatam');
      await p.shows('Nothing saved yet');
      await p.shows('Only on this device.');
      await p.save(2, 142);
      await p.shows('Al-Baqara, ayah 142, in juz 2');
      await p.shows('Saved.');
      await p.reload();
      await p.shows('Al-Baqara, ayah 142, in juz 2');
      assert.deepEqual(await p.evaluate("[document.querySelector('#surah').value, document.querySelector('#ayah').value]"), ['2', '142']);
      await p.save(2, 141);
      await p.shows('Al-Baqara, ayah 141, in juz 1');
      assert.deepEqual(await p.held(), [[PERSON.account, [{ place: { surah: 2, ayah: 141 }, done: [] }]]]);
      assert.deepEqual(p.said, []);
    }, { at: '' }),

    page('an ayah that the surah does not have is not saved, and the screen says which it has', async (p) => {
      await p.click('button', 'Save');
      await p.shows('Choose a surah.');
      for (const wrong of ['8', '0', '1.5', 'x', '']) {
        await p.save(1, wrong || ' ');
        await p.shows('Al-Faatiha has ayahs 1 to 7.');
        assert.equal((await p.find('textbox', 'Ayah')).invalid, 'true');
      }
      assert.deepEqual(await p.held(), []);
      await p.save(1, 7);
      await p.shows(/Al-Faatiha, ayah 7/);
      assert.ok(!(await p.text()).includes('has ayahs'));
    }),

    page('a juz is marked off with the surahs in it, and the chart and both lists say so', async (p) => {
      await p.shows('0 of 30 juz');
      await p.click('checkbox', 'Juz 30');
      await p.shows('1 of 30 juz');
      await p.shows('37 of 114 surahs');
      await p.find('image', '1 of 30 juz done');
      assert.deepEqual(await p.evaluate("[...document.querySelectorAll('.bar span')].map((e) => Number(e.className === 'done')).join('')"), `${'0'.repeat(29)}1`);
      await p.reload();
      await p.shows('1 of 30 juz');
      await p.ticks('By juz', 1);
      await p.click('button', 'By surah');
      await p.ticks('By surah', 37);
      await p.click('checkbox', '114. An-Naas');
      await p.shows('36 of 114 surahs');
      await p.shows('0 of 30 juz');
      await p.click('button', 'By juz');
      await p.find('checkbox', 'Juz 30, part done');
      assert.deepEqual(p.said, []);
    }),

    page('a surah over more than one juz is marked off whole, and a juz that it only touches is part done', async (p) => {
      await p.click('button', 'By surah');
      await p.click('checkbox', '2. Al-Baqara');
      await p.shows('1 of 114 surahs');
      await p.shows('1 of 30 juz');
      await p.click('button', 'By juz');
      for (const name of ['Juz 1, part done', 'Juz 3, part done', 'Juz 4']) assert.equal((await p.find('checkbox', name)).checked, 'false', name);
      assert.equal((await p.find('checkbox', 'Juz 2')).checked, 'true');
    }),

    page('saving a place marks nothing off by itself, and everything up to it only when asked', async (p) => {
      await p.click('checkbox', 'Juz 30');
      await p.shows('1 of 30 juz');
      await p.save(2, 260);
      await p.shows('Al-Baqara, ayah 260, in juz 3');
      await p.shows('1 of 30 juz');
      await p.click('button', 'Mark off everything up to here');
      await p.shows('3 of 30 juz');
      await p.shows('38 of 114 surahs');
      assert.ok(!(await p.text()).includes('Mark off everything'));
      await p.save(1, 7);
      await p.shows('Al-Faatiha, ayah 7');
      await p.shows('3 of 30 juz');
    }),

    page('it is complete when all is marked off, and starting again asks first', async (p) => {
      await p.save(114, 6);
      await p.shows('An-Naas, ayah 6, in juz 30');
      assert.ok(!(await p.text()).includes('Khatam complete'));
      await p.click('button', 'Mark off everything up to here');
      await p.shows('Khatam complete');
      await p.shows('30 of 30 juz');
      await p.click('button', 'Start again');
      await p.find('heading', 'Clear your Khatam?');
      assert.deepEqual(await p.evaluate(`(${audit})()`), []);
      const [[, [before]]] = await p.held();
      assert.deepEqual([before.place, before.done.length], [{ surah: 114, ayah: 6 }, 135]);
      await p.click('button', 'Keep it');
      assert.deepEqual(await p.held(), [[PERSON.account, [before]]]);
      await p.click('button', 'Start again');
      await p.click('button', 'Clear it');
      await p.shows('Nothing saved yet');
      assert.equal(await p.evaluate('document.activeElement.textContent'), 'My Khatam');
      assert.deepEqual(await p.evaluate("[document.querySelector('#surah').value, document.querySelector('#ayah').value]"), ['', '']);
      assert.deepEqual(await p.held(), []);
    }),

    page('two tabs add to each other, as nothing is written over unseen', async (p) => {
      await p.shows('Nothing saved yet');
      const other = await p.tab();
      await other.shows('Nothing saved yet');
      await p.click('checkbox', 'Juz 30');
      await p.shows('1 of 30 juz');
      await other.click('checkbox', 'Juz 29');
      await other.shows('2 of 30 juz');
    }),

    page('nothing is sent: it works offline, and the server holds and hears nothing of it', async (p, s) => {
      await p.shows('Nothing saved yet');
      const before = JSON.stringify(dump(s.sqlite));
      p.asked.length = 0;
      await p.save(18, 10);
      await p.shows('Al-Kahf, ayah 10');
      await p.offline(true);
      await p.click('checkbox', 'Juz 15');
      await p.shows('1 of 30 juz');
      await p.save(18, 110);
      await p.shows('Al-Kahf, ayah 110');
      await p.click('link', 'Home');
      await p.find('heading', 'Home');
      await p.click('link', 'My Khatam');
      await p.shows('Al-Kahf, ayah 110');
      assert.deepEqual(p.asked.filter((url) => !/\/v1\/(me\/totals|public-total|total)/.test(url) && !/\.jpg$/.test(url)), []);
      assert.equal(JSON.stringify(dump(s.sqlite)), before);
    }),

    page('another account on the device sees neither the place nor that there is one', async (p) => {
      await p.shows('Nothing saved yet');
      await p.evaluate(putOther);
      await p.reload();
      await p.shows('Nothing saved yet');
      assert.ok(!(await p.text()).includes('Al-Baqara, ayah'));
      await p.shows('0 of 114 surahs');
      await p.click('link', 'Home');
      await p.shows(/Today\s+0/);
      assert.ok(!(await p.text()).includes('another account'));
      await p.click('link', 'My Khatam');
      await p.save(3, 1);
      await p.shows('Aal-i-Imraan, ayah 1');
      assert.deepEqual(await p.held(), [[PERSON.account, [{ place: { surah: 3, ayah: 1 }, done: [] }]], OTHER]);
    }),

    ...[['here', async (p) => {
      await p.click('link', 'Account');
      await p.click('link', 'Delete account');
      await p.click('checkbox', /can’t be undone/);
      await p.click('button', 'Delete my account');
    }], ['on another device', async (p, s) => {
      assert.ok((await fetch(`${s.url}/v1/me/delete`, { method: 'POST', headers: s.headers, body: '{}' })).ok);
      await p.reload();
    }]].map(([where, act]) => page(`deleting the account ${where} clears its place from this device, and no other’s`, async (p, s) => {
      await p.save(3, 1);
      await p.shows('Aal-i-Imraan, ayah 1');
      await p.evaluate(putOther);
      await act(p, s);
      await p.find('heading', 'Account deleted');
      assert.deepEqual(await p.held(), [OTHER]);
    })),

    page('a device that can’t save, clear or read says so, and never shows an unsaved place as saved', async (p) => {
      await p.save(3, 1);
      await p.shows('Aal-i-Imraan, ayah 1');
      await p.evaluate('globalThis.failing = true');
      await p.save(3, 2);
      await p.shows('Not saved. This device couldn’t keep it.');
      let text = await p.text();
      assert.ok(text.includes('ayah 1') && !text.includes('ayah 2') && !text.includes('Saved.'), text);
      await p.click('checkbox', 'Juz 30');
      await p.shows('Not marked. This device couldn’t keep it.');
      await p.shows('0 of 30 juz');
      await p.ticks('By juz', 0);
      await p.click('button', 'Start again');
      await p.click('button', 'Clear it');
      await p.shows('This device couldn’t clear it.');
      await p.shows('Aal-i-Imraan, ayah 1');
      await p.click('link', 'Home');
      await p.find('heading', 'Home');
      await p.click('link', 'My Khatam');
      await p.shows('This device can’t read your Khatam.');
      text = await p.text();
      assert.ok(!text.includes('Nothing saved yet'), text);
      await p.evaluate('globalThis.failing = false');
      await p.click('button', 'Try again');
      await p.shows('Aal-i-Imraan, ayah 1');
    }, { before: FAILING }),

    page('what the device holds that is no place of the Quran is not shown', async (p) => {
      await p.evaluate(records(`s.put({ account: '${PERSON.account}', items: [{ place: { surah: 1, ayah: 8 }, done: ['1:1', '1:2', 'x', 7] }] })`));
      await p.reload();
      await p.shows('1 of 114 surahs');
      assert.ok(!(await p.text()).includes('ayah 8'));
      await p.ticks('By surah', 1);
    }),

    ...[['in light', {}], ['in dark', { dark: true }], ['320 pixels wide', { width: 320, height: 640 }],
      ['at 200% text size', { before: 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; });' }]]
      .map(([name, options]) => page(`the screen ${name}: contrast, sizes, names, and nothing cut off`, async (p) => {
        await p.shows('Nothing saved yet');
        await p.click('button', 'Save');
        await p.shows('Choose a surah.');
        assert.deepEqual(await p.evaluate(`(${audit})()`), []);
        await p.save(114, 6);
        await p.click('checkbox', 'Juz 2');
        await p.shows('1 of 30 juz');
        assert.deepEqual(await p.evaluate(`(${audit})()`), []);
        await p.click('button', 'By surah');
        await p.find('checkbox', '2. Al-Baqara, part done');
        assert.deepEqual(await p.evaluate(`(${audit})()`), []);
        await p.click('button', 'Mark off everything up to here');
        await p.shows('Khatam complete');
        assert.deepEqual(await p.evaluate(`(${audit})()`), []);
        const tree = await p.tree();
        assert.deepEqual(tree.filter((n) => ['button', 'link', 'textbox', 'combobox', 'checkbox', 'image', 'heading'].includes(n.role) && !n.name), []);
        assert.equal(tree.filter((n) => n.role === 'heading' && n.level === 1).length, 1);
        assert.match(await p.evaluate('document.title'), /^My Khatam/);
        await until(() => p.evaluate("document.querySelector('nav a[aria-current=page]')?.textContent === 'Home'"), 'Home to be marked in the navigation');
      }, options)),
  ]);
});
