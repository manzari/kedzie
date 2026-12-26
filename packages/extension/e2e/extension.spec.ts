import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = resolve(import.meta.dirname, '..', 'dist-e2e', 'chrome');

const PAGES: Record<string, string> = {
  'plos.test': `<meta name="citation_journal_title" content="PLOS ONE"><meta name="citation_issn" content="1932-6203"><title>Listed</title>`,
  'pub.test': `<meta name="citation_journal_title" content="Journal of Test Flagging"><meta name="citation_issn" content="9000-0013"><title>Flagged</title>`,
  'journal-of-test-clone.test': `<title>Clone</title>`,
  'nothing.test': `<title>Unlisted</title>`,
};

let server: Server;
let port = 0;
let context: BrowserContext;
let sw: Worker;
let userDir: string;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const host = (req.headers.host ?? '').split(':')[0] ?? '';
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><html><head>${PAGES[host] ?? '<title>?</title>'}</head><body><p>Fixture</p></body></html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as { port: number }).port;
  userDir = mkdtempSync(join(tmpdir(), 'jc-e2e-'));
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--host-resolver-rules=MAP *.test 127.0.0.1, MAP *.example 127.0.0.1',
    ],
  });
  sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await expect
    .poll(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length), { timeout: 15_000 })
    .toBeGreaterThan(0);
});

test.afterAll(async () => {
  await context?.close();
  server?.close();
  if (userDir) rmSync(userDir, { recursive: true, force: true });
});

async function open(host: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`http://${host}:${port}/article`);
  return page;
}

interface Stored {
  verdict?: { state: string; label: string };
}

async function verdictFor(host: string): Promise<Stored> {
  let found: Stored = {};
  await expect
    .poll(
      async () => {
        found = await sw.evaluate(async (h) => {
          const tabs = await chrome.tabs.query({});
          const tab = tabs.find((t) => t.url?.includes(`//${h}:`));
          if (!tab?.id) return {};
          const key = `tab:${tab.id}`;
          return ((await chrome.storage.session.get(key))[key] ?? {}) as Stored;
        }, host);
        return found.verdict?.label;
      },
      { timeout: 15_000 },
    )
    .toBeTruthy();
  return found;
}

test('listed journal by ISSN', async () => {
  await open('plos.test');
  const s = await verdictFor('plos.test');
  expect(s.verdict?.state).toBe('listed');
  expect(s.verdict?.label).toBe('Listed in DOAJ');
});

test('flagged invented blacklisted journal', async () => {
  await open('pub.test');
  const s = await verdictFor('pub.test');
  expect(s.verdict?.state).toBe('flagged');
  expect(s.verdict?.label).toBe('Flagged');
});

test('possible clone site for the invented hijacked domain', async () => {
  await open('journal-of-test-clone.test');
  const s = await verdictFor('journal-of-test-clone.test');
  expect(s.verdict?.label).toBe('Flagged: possible clone site');
});

test('unknown for an unlisted page', async () => {
  await open('nothing.test');
  const s = await verdictFor('nothing.test');
  expect(s.verdict?.state).toBe('unknown');
});

test('popup renders the verdict label and the caveat', async () => {
  await open('plos.test');
  await verdictFor('plos.test');
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({})).find((t) => t.url?.includes('//plos.test:'))?.id);
  const id = new URL(sw.url()).host;
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${id}/popup/popup.html?tab=${tabId}`);
  await expect(popup.locator('h1')).toHaveText('Listed in DOAJ');
  await expect(popup.getByText('A listed journal can still publish a weak paper.')).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Scan citations' })).toBeVisible();
  await expect(popup.getByRole('link', { name: 'Report an error' })).toBeVisible();
});
