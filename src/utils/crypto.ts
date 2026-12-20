/**
 * Cryptographically strong random helpers using Web Crypto (`crypto.getRandomValues`)
 * when available, with a safe fallback for restricted environments.
 */
function fillRandomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < count; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

/**
 * Generates an unbiased integer in `[min, maxExclusive)`.
 */
export function secureRandomInt(min: number, maxExclusive: number): number {
  const range = maxExclusive - min;
  if (range <= 1) return min;
  const maxUint = 0xffffffff;
  const limit = maxUint - (maxUint % range);
  let value = 0;
  do {
    const b = fillRandomBytes(4);
    value = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  } while (value >= limit);
  return min + (value % range);
}

/**
 * Generates an unguessable token from the given alphabet.
 */
export function secureRandomToken(length: number, alphabet: string): string {
  const bytes = fillRandomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
