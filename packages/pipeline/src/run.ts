import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IndexMeta } from '@kedzie/core';
import { bealls } from './adapters/bealls.ts';
import { doaj } from './adapters/doaj.ts';
import { hijacked } from './adapters/hijacked.ts';
import { kscien } from './adapters/kscien.ts';
import { localCsv } from './adapters/local.ts';
import { medline } from './adapters/medline.ts';
import { retractionWatch } from './adapters/retraction-watch.ts';
import { spj } from './adapters/spj.ts';
import { compile, entryCount } from './compile.ts';
import { isEnabled, loadConfig } from './config.ts';
import { checkShrink } from './guard.ts';
import { signIndex, signingKeyFromEnv } from './sign.ts';
import { applyOverrides, loadOverrides } from './overrides.ts';
import type { OverrideReport } from './overrides.ts';
import type { FetchContext, PipelineConfig, SourceConfig, SourceData } from './types.ts';

export interface RunOptions {
  outDir: string;
  configPath?: string;
  allowShrink?: boolean;
  cacheDir?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  retryDelayMs?: number;
  paceMs?: number;
}

export interface RunResult {
  meta: IndexMeta;
  indexPath: string;
  metaPath: string;
  overrides: OverrideReport;
}

const PKG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

type Adapter = (ctx: FetchContext, cfg: SourceConfig) => Promise<SourceData>;
const ADAPTERS: [string, Adapter][] = [
  ['doaj', doaj],
  ['medline', medline],
  ['retraction-watch', retractionWatch],
  ['hijacked', hijacked],
  ['bealls', bealls],
  ['kscien', kscien],
  ['spj', spj],
];

async function atomicWrite(path: string, data: string | Buffer): Promise<void> {
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

function resolveFrom(base: string, p: string | undefined): string | undefined {
  return p ? (isAbsolute(p) ? p : resolve(base, p)) : undefined;
}

export const defaultConfigPath = (): string => join(PKG_DIR, 'sources.config.json');

function overridesPathFor(cfg: PipelineConfig, base: string): { path: string; required: boolean } {
  return cfg.overridesPath
    ? { path: resolveFrom(base, cfg.overridesPath)!, required: true }
    : { path: join(base, 'overrides.json'), required: false };
}

export async function configFingerprint(configPath?: string): Promise<string> {
  const path = resolve(configPath ?? defaultConfigPath());
  const cfg = await loadConfig(path);
  const ov = overridesPathFor(cfg, dirname(path));
  const overrides = await readFile(ov.path).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT' && !ov.required) return Buffer.alloc(0);
    throw e;
  });
  return createHash('sha256').update(await readFile(path)).update('\0').update(overrides).digest('hex');
}

export async function run(o: RunOptions): Promise<RunResult> {
  const configPath = resolve(o.configPath ?? defaultConfigPath());
  const base = dirname(configPath);
  const cfg: PipelineConfig = await loadConfig(configPath);
  const outDir = resolve(o.outDir);
  const ctx: FetchContext = {
    cacheDir: resolve(o.cacheDir ?? join(PKG_DIR, 'out', 'cache')),
    fetchImpl: o.fetchImpl ?? fetch,
    now: o.now ?? new Date(),
    retryDelayMs: o.retryDelayMs,
    paceMs: o.paceMs ?? (process.env["PIPELINE_PACE_MS"] ? Number(process.env["PIPELINE_PACE_MS"]) : undefined),
  };

  const all: SourceData[] = [];
  for (const [id, adapter] of ADAPTERS) {
    if (!isEnabled(cfg, id)) continue;
    const sc = { ...cfg.sources[id] };
    sc.csvPath = resolveFrom(base, sc.csvPath);
    all.push(await adapter(ctx, sc));
  }
  for (const l of cfg.local) {
    if (l.enabled === false) continue;
    all.push(await localCsv({ ...l, path: resolveFrom(base, l.path)! }));
  }

  const sourceCounts: Record<string, number> = {};
  for (const d of all) sourceCounts[d.meta.id] = entryCount(d);

  const metaPath = join(outDir, 'index.meta.json');
  const indexPath = join(outDir, 'index.json');
  const prev = await readFile(metaPath, 'utf8').then(
    (t) => (JSON.parse(t) as IndexMeta).sourceCounts,
    () => undefined,
  );
  checkShrink(sourceCounts, prev, o.allowShrink);
  const ov = overridesPathFor(cfg, base);
  const overridesFile = await loadOverrides(ov.path, ov.required);
  const configSha256 = await configFingerprint(configPath);
  const overrides = applyOverrides(all, overridesFile);

  const builtAt = ctx.now.toISOString();
  const bytes = Buffer.from(JSON.stringify(compile(all, builtAt)));
  const meta: IndexMeta = {
    format: 1,
    builtAt,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    sourceCounts,
    configSha256,
  };
  const signingKey = signingKeyFromEnv();
  if (signingKey) meta.signature = signIndex(bytes, signingKey);
  await mkdir(outDir, { recursive: true });
  await atomicWrite(indexPath, bytes);
  await atomicWrite(metaPath, JSON.stringify(meta));
  return { meta, indexPath, metaPath, overrides };
}
