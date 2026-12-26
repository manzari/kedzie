// Uploads the Mozilla-signed xpi and the update manifest Firefox polls to the Forgejo package registry.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const fail = (msg) => {
  console.error(`publish-firefox: ${msg}`);
  process.exit(1);
};

const DIST = 'packages/extension/dist';
const manifest = JSON.parse(readFileSync(`${DIST}/firefox/manifest.json`, 'utf8'));
const { version } = manifest;
const { id, update_url: updateUrl } = manifest.browser_specific_settings.gecko;

// The update URL is the single source of truth for host, owner and package name.
const m = /^(https:\/\/[^/]+)\/api\/packages\/([^/]+)\/generic\/([^/]+)-updates\/[^/]+\/[^/]+$/.exec(updateUrl ?? '');
if (!m) fail('gecko.update_url in the built manifest is not a Forgejo generic package URL. Build with UPDATE_URL set.');
const [, origin, owner, pkg] = m;
const host = new URL(origin).host;

// Falls back to the login the Forgejo CLI (fj) stored for this host.
const fjToken = () => {
  try {
    return JSON.parse(readFileSync(process.env.FJ_KEYS, 'utf8')).hosts?.[host]?.token;
  } catch {}
};
const token = process.env.FORGEJO_TOKEN || fjToken();
if (!token) fail(`no Forgejo credentials: set FORGEJO_TOKEN (write:package) or log in with fj -H ${host} auth add-key.`);

let files = [];
try {
  files = readdirSync(`${DIST}/signed`);
} catch {}
const matches = files.filter((f) => f.endsWith('.xpi') && f.includes(version));
if (matches.length !== 1) fail(`expected one signed .xpi for ${version} in ${DIST}/signed, found ${matches.length}.`);

const xpi = readFileSync(`${DIST}/signed/${matches[0]}`);
if (!xpi.includes('META-INF/mozilla.rsa')) fail(`${matches[0]} is not signed by Mozilla.`);
const sha256 = createHash('sha256').update(xpi).digest('hex');

const request = (method, url, body) => fetch(url, { method, headers: { Authorization: `token ${token}` }, body });
const check = async (res, what) => {
  if (!res.ok) fail(`${what}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
};

const xpiUrl = `${origin}/api/packages/${owner}/generic/${pkg}/${version}/${pkg}-${version}.xpi`;
const uploaded = await request('PUT', xpiUrl, xpi);
if (uploaded.status === 409) {
  const existing = await request('GET', xpiUrl);
  await check(existing, 'reading the published xpi');
  const published = createHash('sha256').update(Buffer.from(await existing.arrayBuffer())).digest('hex');
  if (published !== sha256) fail(`${version} is already published with different contents. Bump the version.`);
} else {
  await check(uploaded, 'uploading the xpi');
}

const updates = { addons: { [id]: { updates: [{ version, update_link: xpiUrl, update_hash: `sha256:${sha256}` }] } } };
const removed = await request('DELETE', updateUrl);
if (removed.status !== 404) await check(removed, 'removing the old update manifest');
await check(await request('PUT', updateUrl, JSON.stringify(updates, null, 2) + '\n'), 'uploading the update manifest');

console.log(`Published ${version}\n  ${xpiUrl}\n  ${updateUrl}`);
