import type { Request, ResponseFor } from './messages.ts';

export async function send<R extends Request>(req: R): Promise<ResponseFor<R>> {
  const res = (await chrome.runtime.sendMessage(req)) as ResponseFor<R> | { error: string } | undefined;
  if (!res) throw new Error('No response from the background worker');
  if (typeof res === 'object' && 'error' in res && typeof res.error === 'string') throw new Error(res.error);
  return res as ResponseFor<R>;
}
