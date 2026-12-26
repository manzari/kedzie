import { describe, expect, it } from 'vitest';
import { generateSigningKeys, signIndex, signingKeyFromEnv } from '../src/sign.ts';

describe('index signing', () => {
  it('produces signatures that WebCrypto verifies with the SPKI public key', async () => {
    const k = generateSigningKeys();
    const bytes = Buffer.from('{"format":1}');
    const sig = Buffer.from(signIndex(bytes, k.privateKeyPem), 'base64');
    const key = await crypto.subtle.importKey('spki', Buffer.from(k.publicKeySpki, 'base64'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, bytes)).toBe(true);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, Buffer.from('{"format":2}'))).toBe(false);
  });

  it('reads the key from env with escaped newlines', () => {
    expect(signingKeyFromEnv({ INDEX_SIGNING_KEY: '-----BEGIN\\nabc' })).toBe('-----BEGIN\nabc');
    expect(signingKeyFromEnv({})).toBeUndefined();
  });
});
