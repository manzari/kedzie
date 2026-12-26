// Uploads the pipeline's index.json and index.meta.json to the Forgejo generic package INDEX_URL points at.
// Needs INDEX_URL (https://<host>/api/packages/<owner>/generic/<name>/<version>) and FORGEJO_TOKEN (write:package).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const fail = (msg) => {
  console.error(`publish-index: ${msg}`);
  process.exit(1);
};

const base = (process.env.INDEX_URL || '').replace(/\/+$/, '');
if (!/^https:\/\/[^/]+\/api\/packages\/[^/]+\/generic\/[^/]+\/[^/]+$/.test(base)) fail('INDEX_URL is not a Forgejo generic package URL.');
const token = process.env.FORGEJO_TOKEN;
if (!token) fail('set FORGEJO_TOKEN (write:package).');

const dir = process.env.INDEX_DIR || 'packages/pipeline/out';
const index = readFileSync(`${dir}/index.json`);
const meta = JSON.parse(readFileSync(`${dir}/index.meta.json`, 'utf8'));
if (createHash('sha256').update(index).digest('hex') !== meta.sha256) fail('index.json does not match index.meta.json.');
if (!meta.signature) console.warn('publish-index: index is not signed (INDEX_SIGNING_KEY was not set for the pipeline run).');

const request = (method, url, body) => fetch(url, { method, headers: { Authorization: `token ${token}` }, body });
const put = async (name, body) => {
  const url = `${base}/${name}`;
  const removed = await request('DELETE', url);
  if (removed.status !== 404 && !removed.ok) fail(`removing ${name}: HTTP ${removed.status}`);
  const res = await request('PUT', url, body);
  if (!res.ok) fail(`uploading ${name}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
};

// Meta last: clients fetch index.json only after seeing a newer meta.
await put('index.json', index);
await put('index.meta.json', JSON.stringify(meta));
console.log(`Published index built ${meta.builtAt}\n  ${base}/index.json`);
