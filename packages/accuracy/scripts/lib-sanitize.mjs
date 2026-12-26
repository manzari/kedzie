import { JSDOM } from 'jsdom';

export function sanitize(html, url, maxBytes) {
  const dom = new JSDOM(html, { url });
  const doc = dom.window.document;
  doc.querySelectorAll('script').forEach((s) => {
    if ((s.getAttribute('type') || '').toLowerCase() !== 'application/ld+json') s.remove();
  });
  doc.querySelectorAll('style, svg, noscript, iframe, template, canvas, video, audio, picture source').forEach((e) => e.remove());
  const walker = doc.createTreeWalker(doc, 128);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.remove());
  doc.querySelectorAll('*').forEach((e) => {
    for (const a of [...e.attributes]) {
      if (/^on/i.test(a.name) || (a.value.length > 2000 && a.name !== 'content')) e.removeAttribute(a.name);
      else if (a.name === 'style') e.removeAttribute('style');
    }
    if (e.tagName === 'IMG' && (e.getAttribute('src') || '').startsWith('data:')) e.removeAttribute('src');
  });
  doc.querySelectorAll('link[rel~="stylesheet"], link[rel~="preload"], link[rel~="modulepreload"], link[rel~="prefetch"]').forEach((e) => e.remove());
  const out = () => '<!doctype html>\n' + doc.documentElement.outerHTML;
  let s = out();
  const steps = ['nav, footer, aside, form', 'img', 'ul, ol, table', 'section, div, p'];
  for (const sel of steps) {
    if (Buffer.byteLength(s) <= maxBytes) break;
    if (sel === 'section, div, p') {
      const body = doc.body;
      while (body && Buffer.byteLength(s) > maxBytes && body.lastElementChild) {
        body.lastElementChild.remove();
        s = out();
      }
    } else {
      doc.body?.querySelectorAll(sel).forEach((e) => {
        if (!e.querySelector('h1, [itemprop], [data-title], cite, .reference-text, a[href*="doi.org"], .gs_a, .docsum-content')) e.remove();
      });
      s = out();
    }
  }
  return s;
}
