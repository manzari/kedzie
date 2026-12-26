import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import { Builder, By, until, type WebDriver } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';

const EXT = resolve(import.meta.dirname, '..', '..', 'dist-e2e', 'firefox');
// Temporary installs get host_permissions (<all_urls>) granted by Firefox, so no grant step is needed.
const EXT_ID = 'kedzie@manzari.dev';
const UUID = '5d2f3c1e-8a4b-4f6e-9c0d-1a2b3c4d5e6f';

const PAGES: Record<string, string> = {
  'plos.test': `<meta name="citation_journal_title" content="PLOS ONE"><meta name="citation_issn" content="1932-6203"><title>Listed</title>`,
  'pub.test': `<meta name="citation_journal_title" content="Journal of Test Flagging"><meta name="citation_issn" content="9000-0013"><title>Flagged</title>`,
  'journal-of-test-clone.test': `<title>Clone</title>`,
  'nothing.test': `<title>Unlisted</title>`,
};

let server: Server;
let driver: WebDriver;
let mainTab = '';

before(async () => {
  server = createServer((req, res) => {
    const host = (req.headers.host ?? '').split(':')[0] ?? '';
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><html><head>${PAGES[host] ?? '<title>?</title>'}</head><body><p>Fixture</p></body></html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;

  // PAC sends the invented hosts to the fixture server, which acts as the HTTP proxy.
  const pac = `function FindProxyForURL(u,h){return /\\.(test|example)$/.test(h)?"PROXY 127.0.0.1:${port}":"DIRECT";}`;
  // Marionette refuses navigation to moz-extension:// pages without this.
  process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = '1';
  const options = new firefox.Options().addArguments('-headless');
  options.setPreference('network.proxy.type', 2);
  options.setPreference('network.proxy.autoconfig_url', `data:text/plain,${encodeURIComponent(pac)}`);
  options.setPreference('extensions.webextensions.uuids', JSON.stringify({ [EXT_ID]: UUID }));
  options.setPreference('xpinstall.signatures.required', false);
  driver = await new Builder().forBrowser('firefox').setFirefoxOptions(options).build();
  await (driver as unknown as firefox.Driver).installAddon(EXT, true);
  mainTab = await driver.getWindowHandle();
});

after(async () => {
  await driver?.quit();
  server?.close();
});

const popupUrl = (q = '') => `moz-extension://${UUID}/popup/popup.html${q}`;

async function extCall<T>(script: string, ...args: unknown[]): Promise<T> {
  await driver.switchTo().newWindow('tab');
  try {
    await driver.get(popupUrl());
    return (await driver.executeAsyncScript(script, ...args)) as T;
  } finally {
    await driver.close();
    await driver.switchTo().window(mainTab);
  }
}

interface Stored {
  verdict?: { state: string; label: string };
}

async function openAndRead(host: string): Promise<{ stored: Stored; tabId: number | undefined }> {
  await driver.switchTo().window(mainTab);
  await driver.get(`http://${host}/article`);
  const deadline = Date.now() + 20_000;
  let last: { stored: Stored; tabId: number | undefined } = { stored: {}, tabId: undefined };
  while (Date.now() < deadline) {
    last = await extCall(
      `const done = arguments[arguments.length - 1];
       (async () => {
         const tabs = await chrome.tabs.query({});
         const tab = tabs.find((t) => t.url && new URL(t.url).hostname === arguments[0]);
         if (!tab?.id) return { stored: {}, tabId: undefined };
         const key = 'tab:' + tab.id;
         return { stored: (await chrome.storage.session.get(key))[key] ?? {}, tabId: tab.id };
       })().then(done, (e) => done({ stored: { error: String(e) }, tabId: undefined }));`,
      host,
    );
    if (last.stored.verdict?.label) return last;
    await new Promise((r) => setTimeout(r, 500));
  }
  return last;
}

describe('Firefox extension e2e', () => {
  test('listed journal by ISSN', async () => {
    const { stored } = await openAndRead('plos.test');
    assert.equal(stored.verdict?.state, 'listed');
    assert.equal(stored.verdict?.label, 'Listed in DOAJ');
  });

  test('flagged invented blacklisted journal', async () => {
    const { stored } = await openAndRead('pub.test');
    assert.equal(stored.verdict?.state, 'flagged');
    assert.equal(stored.verdict?.label, 'Flagged');
  });

  test('possible clone site for the invented hijacked domain', async () => {
    const { stored } = await openAndRead('journal-of-test-clone.test');
    assert.equal(stored.verdict?.label, 'Flagged: possible clone site');
  });

  test('unknown for an unlisted page', async () => {
    const { stored } = await openAndRead('nothing.test');
    assert.equal(stored.verdict?.state, 'unknown');
  });

  test('popup renders the verdict label and the caveat', async () => {
    const { tabId } = await openAndRead('plos.test');
    assert.ok(tabId);
    await driver.switchTo().newWindow('tab');
    await driver.get(popupUrl(`?tab=${tabId}`));
    const h1 = await driver.wait(until.elementLocated(By.css('h1')), 10_000);
    await driver.wait(async () => (await h1.getText()) === 'Listed in DOAJ', 10_000);
    const body = await driver.findElement(By.css('body')).getText();
    assert.match(body, /A listed journal can still publish a weak paper\./);
    assert.match(body, /Scan citations/);
    assert.match(body, /Report an error/);
  });
});
