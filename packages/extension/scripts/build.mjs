import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifest, LOOKUP_HOSTS } from './manifest.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const reportUrl = process.env.REPORT_URL || 'https://github.com/manzari/kedzie/issues/new';
const e2e = process.env.E2E === '1';
const trim = (u) => (u || '').replace(/\/+$/, '');
// e2e builds must not reach the real services: point lookups at a closed local port.
const crossrefUrl = trim(process.env.CROSSREF_URL) || (e2e ? 'http://127.0.0.1:9' : LOOKUP_HOSTS[0]);
const ncbiUrl = trim(process.env.NCBI_URL) || (e2e ? 'http://127.0.0.1:9' : LOOKUP_HOSTS[1]);
const indexUrl = trim(process.env.INDEX_URL);
if (indexUrl && !/^https:\/\//.test(indexUrl) && !e2e) throw new Error('INDEX_URL must be https://');
const hostUrls = [crossrefUrl, ncbiUrl, indexUrl].filter(Boolean);
const targets = { chrome: 'chrome120', firefox: 'firefox142' };

const pipelineIndex = join(root, '..', 'pipeline', 'out', 'index.json');
const indexPath =
  process.env.INDEX_PATH || (!e2e && existsSync(pipelineIndex) ? pipelineIndex : join(root, 'data', 'sample-index.json'));
const indexBytes = readFileSync(indexPath);
const indexJson = JSON.parse(indexBytes.toString('utf8'));
const indexGz = gzipSync(indexBytes, { level: 9 });
const indexMeta = { format: 1, builtAt: indexJson.builtAt, sha256: createHash('sha256').update(indexBytes).digest('hex') };

const distDir = process.env.DIST_DIR || 'dist';
const only = process.argv[2];
for (const [browser, target] of Object.entries(targets)) {
  if (only && only !== browser) continue;
  const out = join(root, distDir, browser);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: {
      background: join(root, 'src/background/index.ts'),
      identify: join(root, 'src/content/identify-entry.ts'),
      citations: join(root, 'src/content/citations/index.ts'),
      'popup/popup': join(root, 'src/popup/popup.ts'),
      'options/options': join(root, 'src/options/options.ts'),
    },
    outdir: out,
    bundle: true,
    format: 'iife',
    target,
    minify: false,
    sourcemap: false,
    logLevel: 'warning',
    define: {
      __REPORT_URL__: JSON.stringify(reportUrl),
      __INDEX_PUBLIC_KEY__: JSON.stringify(process.env.INDEX_PUBLIC_KEY || ''),
      __INDEX_URL__: JSON.stringify(indexUrl),
      __CONTACT_EMAIL__: JSON.stringify(process.env.CONTACT_EMAIL || ''),
      __CROSSREF_URL__: JSON.stringify(crossrefUrl),
      __NCBI_URL__: JSON.stringify(ncbiUrl),
    },
  });
  for (const dir of ['popup', 'options']) {
    for (const ext of ['html', 'css']) cpSync(join(root, 'src', dir, `${dir}.${ext}`), join(out, dir, `${dir}.${ext}`));
  }
  cpSync(join(root, 'src', 'shared', 'theme.css'), join(out, 'theme.css'));
  cpSync(join(root, 'icons'), join(out, 'icons'), { recursive: true });
  mkdirSync(join(out, 'data'), { recursive: true });
  writeFileSync(join(out, 'data', 'index.json.gz'), indexGz);
  writeFileSync(join(out, 'data', 'index.meta.json'), JSON.stringify(indexMeta));
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(buildManifest(browser, { version: pkg.version, hostUrls, e2e, updateUrl: process.env.UPDATE_URL || '' }), null, 2));

  if (process.env.NO_ZIP !== '1') {
    const { default: webExt } = await import('web-ext');
    await webExt.cmd.build(
      { sourceDir: out, artifactsDir: join(root, distDir), filename: `kedzie-${browser}-${pkg.version}.zip`, overwriteDest: true },
      { shouldExitProgram: false },
    );
  }
  console.log(`built ${browser} (index from ${indexPath.includes('pipeline') ? 'pipeline' : 'sample'})`);
}
