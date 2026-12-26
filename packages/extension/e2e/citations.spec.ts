import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = process.env.E2E_EXT_DIR ? resolve(process.env.E2E_EXT_DIR) : resolve(import.meta.dirname, '..', 'dist-e2e', 'chrome');
const FIX = resolve(import.meta.dirname, '..', '..', 'accuracy', 'fixtures', 'citations');
const FILES = ['wikipedia-ketogenic-diet.html', 'wikipedia-intermittent-fasting.html', 'pubmed-search.html', 'news-conversation.html'];
const BUDGET_MS = 200;

let server: Server;
let port = 0;
let context: BrowserContext;
let sw: Worker;
let userDir: string;

test.skip(!existsSync(FIX), 'accuracy citation fixtures missing');

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const file = join(FIX, (req.url ?? '/').slice(1).split('?')[0] ?? '');
    if (!FILES.some((f) => file.endsWith(f)) || !existsSync(file)) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as { port: number }).port;
  userDir = mkdtempSync(join(tmpdir(), 'jc-e2e-cit-'));
  context = await chromium.launchPersistentContext(userDir, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--host-resolver-rules=MAP *.test 127.0.0.1'],
  });
  sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
});

test.afterAll(async () => {
  await context?.close();
  server?.close();
  if (userDir) rmSync(userDir, { recursive: true, force: true });
});

for (const file of FILES) {
  test(`scans ${file} within the blocking budget`, async () => {
    const page = await context.newPage();
    await page.goto(`http://fixtures.test:${port}/${file}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const w = window as unknown as { __lt: number[] };
      w.__lt = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__lt.push(e.duration))).observe({ type: 'longtask' });
    });
    const t0 = Date.now();
    await sw.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url: `${url}*` });
      if (!tab?.id) throw new Error('tab not found');
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['citations.js'] });
      await chrome.tabs.sendMessage(tab.id, { type: 'content/scan' });
    }, page.url());
    await page.waitForTimeout(1500);
    const initial = await page.evaluate(() => (window as unknown as { __lt: number[] }).__lt.slice());
    for (let y = 0; y < 40; y++) {
      await page.mouse.wheel(0, 1600);
      await page.waitForTimeout(60);
    }
    await expect.poll(() => page.locator('[data-jc-marker]').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    const all = await page.evaluate(() => (window as unknown as { __lt: number[] }).__lt.slice());
    const states = await page.evaluate(() =>
      [...document.querySelectorAll('[data-jc-marker]')].reduce<Record<string, number>>((acc, el) => {
        const s = (el as HTMLElement).dataset.state ?? '?';
        acc[s] = (acc[s] ?? 0) + 1;
        return acc;
      }, {}),
    );
    const tbt = (xs: number[]) => xs.reduce((s, d) => s + Math.max(0, d - 50), 0);
    console.log(
      `${file}: markers ${JSON.stringify(states)}, initial scan TBT ${tbt(initial).toFixed(0)} ms, ` +
        `whole session TBT ${tbt(all).toFixed(0)} ms, long tasks ${all.length}, ${Date.now() - t0} ms`,
    );
    expect(tbt(initial)).toBeLessThan(BUDGET_MS);
    await page.close();
  });
}
