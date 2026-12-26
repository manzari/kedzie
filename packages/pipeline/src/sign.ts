import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function signIndex(bytes: Buffer, privateKeyPem: string): string {
  return sign('sha256', bytes, { key: createPrivateKey(privateKeyPem), dsaEncoding: 'ieee-p1363' }).toString('base64');
}

export function signingKeyFromEnv(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.INDEX_SIGNING_KEY?.trim()) return env.INDEX_SIGNING_KEY.replace(/\\n/g, '\n');
  if (env.INDEX_SIGNING_KEY_FILE) return readFileSync(env.INDEX_SIGNING_KEY_FILE, 'utf8');
  return undefined;
}

export function generateSigningKeys(): { privateKeyPem: string; publicKeySpki: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return {
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    publicKeySpki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  };
}
