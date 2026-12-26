// Screenshots for the landing page (promo/images). Run with `npm run promo:shots`; not part of `npm run e2e`.
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = resolve(process.env.E2E_EXT_DIR ?? join(import.meta.dirname, '..', 'dist', 'promo', 'chrome'));
const OUT = resolve(import.meta.dirname, '..', '..', '..', 'promo', 'images');
// 640x400 CSS pixels rendered at 1400x875, the size the landing page's browser frames expect.
const VIEW = { width: 640, height: 400 };
const FRAME = { viewport: VIEW, deviceScaleFactor: 2.1875 };

const ARTICLE_CSS = `
  body { margin: 0; font: 14px/1.55 Georgia, 'Times New Roman', serif; color: #1d2026; background: #fff; }
  main { max-width: 700px; margin: 0 auto; padding: 24px 20px; }
  ol { padding-left: 26px; }
  h1 { font-size: 23px; line-height: 1.25; margin: 0 0 6px; }
  h2 { font: 600 13px/1.4 system-ui, sans-serif; letter-spacing: 0.06em; text-transform: uppercase; color: #5a5d63; margin: 22px 0 8px; }
  p { margin: 0 0 10px; color: #44474e; }
  li { margin: 0 0 12px; }
  a { color: #1a4fd6; }
  @media (prefers-color-scheme: dark) {
    body { background: #1b1c1f; color: #ececf0; }
    p, h2 { color: #a7abb3; }
    a { color: #8fb0ff; }
  }`;

const meta = (title: string, tags: Record<string, string>) =>
  `<head><title>${title}</title>${Object.entries(tags)
    .map(([k, v]) => `<meta name="${k}" content="${v}">`)
    .join('')}</head><body><p>Article</p></body>`;

const REFS = {
  listed: 'Example A. (2021). <a href="https://elifesciences.org/articles/1">eLife</a>.',
  flagged: 'Example B. (2020). <a href="https://journal-of-test-flagging.example/a/1">Journal of Test Flagging</a>.',
  disputed: 'Example C. (2019). <a href="https://journal-of-test-disputes.example/x">Journal of Test Disputes</a>.',
  retracted: 'Example D. (2021). <a href="https://doi.org/10.5555/test.retracted.1">doi:10.5555/test.retracted.1</a>',
};

// The last reference is the one whose card is shown, so the card covers no other marker.
const reading = (order: (keyof typeof REFS)[]) => `<head><title>Reading list</title><style>${ARTICLE_CSS}</style></head><body><main>
    <h1>Reading list for the seminar</h1>
    <p>Sample page. The first journal is real; every article, author and DOI is invented, and so are the other journals.</p>
    <h2>References</h2><ol>${order.map((k) => `<li>${REFS[k]}</li>`).join('')}</ol></main></body>`;

const PAGES: Record<string, string> = {
  'listed.test': meta('Listed', { citation_journal_title: 'eLife', citation_issn: '2050-084X' }),
  'unknown.test': meta('Unknown', { citation_journal_title: 'Annals of Unlisted Examples', citation_issn: '9000-0056' }),
  'retracted.test': meta('Retracted', {
    citation_journal_title: 'Journal of Example Studies',
    citation_issn: '9000-0048',
    citation_doi: '10.5555/test.retracted.1',
  }),
  'disputed.test': meta('Disputed', { citation_journal_title: 'Journal of Test Disputes', citation_issn: '9000-0021' }),
  'reading.test': reading(['listed', 'flagged', 'disputed', 'retracted']),
  'reading-dark.test': reading(['listed', 'retracted', 'disputed', 'flagged']),
};

let server: Server;
let port = 0;
let context: BrowserContext;
let sw: Worker;
let extId = '';
let userDir: string;
let canvas: Page;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const host = (req.headers.host ?? '').split(':')[0] ?? '';
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="en">${PAGES[host] ?? '<head><title>?</title></head><body></body>'}</html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as { port: number }).port;
  userDir = mkdtempSync(join(tmpdir(), 'jc-promo-'));
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    headless: true,
    ...FRAME,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP *.test 127.0.0.1, MAP *.example 127.0.0.1, MAP elifesciences.org 127.0.0.1'],
  });
  sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extId = new URL(sw.url()).host;
  await expect
    .poll(() => sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length), { timeout: 15_000 })
    .toBeGreaterThan(0);
  canvas = await context.newPage();
  await canvas.goto(`http://blank.test:${port}/`);
  mkdirSync(OUT, { recursive: true });
});

test.afterAll(async () => {
  await context?.close();
  server?.close();
  if (userDir) rmSync(userDir, { recursive: true, force: true });
});

// Playwright writes PNG or JPEG only; Chromium's canvas encodes the WebP.
async function save(page: Page, name: string): Promise<void> {
  const png = await page.screenshot({ type: 'png' });
  const webp = await canvas.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.92).split(',')[1] ?? '';
  }, png.toString('base64'));
  expect(webp.length).toBeGreaterThan(1000);
  writeFileSync(join(OUT, `${name}.webp`), Buffer.from(webp, 'base64'));
}

async function tabIdFor(url: string): Promise<number> {
  return sw.evaluate(async (u) => (await chrome.tabs.query({ url: `${u}*` }))[0]?.id ?? -1, url);
}

// The popup page opened in a tab, drawn as the floating panel it is in the toolbar.
async function popupShot(name: string, host: string, heading: string): Promise<void> {
  const page = await context.newPage();
  await page.goto(`http://${host}:${port}/article`);
  const tabId = await tabIdFor(page.url());
  await expect
    .poll(
      () =>
        sw.evaluate(async (id) => {
          const key = `tab:${id}`;
          return !!(((await chrome.storage.session.get(key))[key] ?? {}) as { verdict?: unknown }).verdict;
        }, tabId),
      { timeout: 15_000 },
    )
    .toBe(true);
  const popup = await context.newPage();
  await popup.emulateMedia({ colorScheme: 'light' });
  await popup.goto(`chrome-extension://${extId}/popup/popup.html?tab=${tabId}`);
  await expect(popup.locator('h1')).toHaveText(heading);
  await popup.addStyleTag({
    content: `html { height: ${VIEW.height}px; display: flex; align-items: center; background: linear-gradient(135deg, #f2f5ff, #dde5ff); }
      body { margin: 0 auto; border-radius: 12px; overflow: hidden; box-shadow: 0 0 0 1px rgba(20, 28, 66, 0.1), 0 18px 48px rgba(20, 28, 66, 0.24); }`,
  });
  await save(popup, name);
  await popup.close();
  await page.close();
}

async function citationsShot(name: string, scheme: 'light' | 'dark', host: string, states: string[]): Promise<void> {
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto(`http://${host}:${port}/list`);
  await sw.evaluate(async (u) => {
    const [t] = await chrome.tabs.query({ url: `${u}*` });
    await chrome.scripting.executeScript({ target: { tabId: t!.id! }, files: ['citations.js'] });
    await chrome.tabs.sendMessage(t!.id!, { type: 'content/scan' });
  }, page.url());
  const markers = page.locator('[data-jc-marker]');
  await expect.poll(() => markers.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
  await expect
    .poll(() => markers.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.state)), { timeout: 15_000 })
    .toEqual(states);
  await markers.last().hover();
  await page.waitForTimeout(300);
  await save(page, name);
  await page.close();
}

test('popup: listed', () => popupShot('popup-listed', 'listed.test', 'Listed in DOAJ and MEDLINE'));
test('popup: unknown', () => popupShot('popup-unknown', 'unknown.test', 'Unknown'));
test('popup: retracted', () => popupShot('popup-retracted', 'retracted.test', 'Flagged: retracted'));
test('popup: disputed', () => popupShot('popup-disputed', 'disputed.test', 'Disputed'));
test('citations: light', () => citationsShot('citations', 'light', 'reading.test', ['listed', 'flagged', 'disputed', 'flagged']));
test('citations: dark', () => citationsShot('citations-dark', 'dark', 'reading-dark.test', ['listed', 'flagged', 'disputed', 'flagged']));

test('settings', async () => {
  const page = await context.newPage();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`chrome-extension://${extId}/options/options.html`);
  await expect(page.locator('#sources li').first()).toBeVisible();
  await save(page, 'settings');
  await page.close();
});
