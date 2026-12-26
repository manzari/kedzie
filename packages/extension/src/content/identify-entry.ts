import { identify } from './identify.ts';
import type { Request } from '../shared/messages.ts';

const msg: Request = { type: 'page/identified', page: identify(document, location.href) };
chrome.runtime.sendMessage(msg).catch(() => undefined);
