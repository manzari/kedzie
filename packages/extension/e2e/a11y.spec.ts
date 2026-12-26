import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = resolve(import.meta.dirname, '..', 'dist-e2e', 'chrome');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const PAGES: Record<string, string> = {
  'plos.test': `<head><title>Listed</title><meta name="citation_issn" content="1932-6203"></head><body><p>Article</p></body>`,
  'pub.test': `<head><title>Flagged</title><meta name="citation_issn" content="9000-0013"></head><body><p>Article</p></body>`,
  'news.test': `<head><title>News</title></head><body><h1>Story</h1><h2>References</h2><ol>
    <li>Alpha A. (2020). A study. <a href="https://journal-of-test-flagging.example/a/1">Journal of Test Flagging</a>.</li>
    <li>Beta B. (2021). Another study. <a href="https://elifesciences.org/articles/1">eLife</a>.</li>
    <li>Gamma C. (2019). Contested. <a href="https://journal-of-test-disputes.example/x">Journal of Test Disputes</a>.</li>
    <li>Delta D. (2021). Retracted work. <a href="https://doi.org/10.5555/test.retracted.1">doi:10.5555/test.retracted.1</a></li>
  </ol></body>`,
};

let server: Server;
let port = 0;
let context: BrowserContext;
let sw: Worker;
let extId = '';
let userDir: string;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const host = (req.headers.host ?? '').split(':')[0] ?? '';
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="en">${PAGES[host] ?? '<head><title>?</title></head><body></body>'}</html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as { port: number }).port;
  userDir = mkdtempSync(join(tmpdir(), 'jc-a11y-'));
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP *.test 127.0.0.1, MAP *.example 127.0.0.1, MAP elifesciences.org 127.0.0.1'],
  });
  sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extId = new URL(sw.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  server?.close();
  if (userDir) rmSync(userDir, { recursive: true, force: true });
});

async function audit(page: Page, include?: string) {
  const builder = new AxeBuilder({ page }).withTags(TAGS);
  if (include) builder.include(include);
  const { violations } = await builder.analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of violations) console.log(`${v.impact}: ${v.id} (${v.nodes.length}) ${v.help}`);
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

async function tabIdFor(url: string): Promise<number> {
  return sw.evaluate(async (u) => (await chrome.tabs.query({ url: `${u}*` }))[0]?.id ?? -1, url);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const host of ['plos.test', 'pub.test', 'news.test']) {
    test(`popup for ${host} (${scheme})`, async () => {
      const page = await context.newPage();
      await page.goto(`http://${host}:${port}/a`);
      await page.waitForTimeout(800);
      const popup = await context.newPage();
      await popup.emulateMedia({ colorScheme: scheme });
      await popup.goto(`chrome-extension://${extId}/popup/popup.html?tab=${await tabIdFor(page.url())}`);
      await popup.waitForTimeout(800);
      await audit(popup);
      await popup.close();
      await page.close();
    });
  }

  test(`options page (${scheme})`, async () => {
    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`chrome-extension://${extId}/options/options.html`);
    await page.waitForTimeout(800);
    await audit(page);
    await page.close();
  });

  test(`citation markers and card (${scheme})`, async () => {
    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`http://news.test:${port}/a`);
    await sw.evaluate(async (u) => {
      const [t] = await chrome.tabs.query({ url: `${u}*` });
      await chrome.scripting.executeScript({ target: { tabId: t!.id! }, files: ['citations.js'] });
      await chrome.tabs.sendMessage(t!.id!, { type: 'content/scan' });
    }, page.url());
    await expect.poll(() => page.locator('[data-jc-marker]').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
    const states = await page.locator('[data-jc-marker]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.state));
    expect(states).toEqual(expect.arrayContaining(['flagged', 'listed', 'disputed']));
    await page.locator('[data-jc-marker]').first().hover();
    await page.waitForTimeout(300);
    await audit(page);
    await page.close();
  });
}
