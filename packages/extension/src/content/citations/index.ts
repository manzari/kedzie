import type { ContentCommand, Request, ResponseFor, Settings } from '../../shared/messages.ts';
import { Scanner } from './scanner.ts';
import type { Send } from './scanner.ts';

const GUARD = '__journalCheckCitations';

const send: Send = async <R extends Request>(req: R) => {
  try {
    return (await chrome.runtime.sendMessage(req)) as ResponseFor<R>;
  } catch {
    return undefined;
  }
};

async function getSettings(): Promise<Settings | undefined> {
  return send({ type: 'settings/get' });
}

function init(): void {
  const scanner = new Scanner({ send });

  const run = async (): Promise<void> => {
    const settings = await getSettings();
    if (settings) await scanner.scan(settings);
  };

  chrome.runtime.onMessage.addListener((msg: ContentCommand, _sender, sendResponse) => {
    if (msg?.type === 'content/scan') {
      void run();
      sendResponse({ ok: true });
    } else if (msg?.type === 'content/clear') {
      scanner.clear();
      sendResponse({ ok: true });
    }
    return false;
  });

  void getSettings().then((s) => {
    if (s?.scanMode === 'auto') void scanner.scan(s);
  });
}

const g = globalThis as Record<string, unknown>;
if (!g[GUARD]) {
  g[GUARD] = true;
  init();
}
