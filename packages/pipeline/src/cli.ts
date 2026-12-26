import { parseArgs } from 'node:util';
import { runPipeline } from './index.ts';
import { generateSigningKeys } from './sign.ts';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'out' },
    config: { type: 'string' },
    'allow-shrink': { type: 'boolean', default: false },
    keygen: { type: 'boolean', default: false },
  },
});

if (values.keygen) {
  const k = generateSigningKeys();
  console.log(`# Pipeline secret INDEX_SIGNING_KEY (keep private):\n${k.privateKeyPem}\n# Extension build env INDEX_PUBLIC_KEY:\n${k.publicKeySpki}`);
  process.exit(0);
}

const t0 = Date.now();
runPipeline({ outDir: values.out!, configPath: values.config, allowShrink: values['allow-shrink'] })
  .then(({ meta, indexPath, overrides }) => {
    console.log(JSON.stringify({ indexPath, bytes: meta.bytes, sha256: meta.sha256, sourceCounts: meta.sourceCounts, overrides, seconds: (Date.now() - t0) / 1000 }, null, 2));
    if (overrides?.unmatched.length) console.error(`warning: overrides matched nothing: ${overrides.unmatched.join(', ')}`);
  })
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
