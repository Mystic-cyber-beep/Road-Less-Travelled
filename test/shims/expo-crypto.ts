import { createHash, randomBytes, randomUUID as uuid } from 'crypto';
export const getRandomBytes = (n: number): Uint8Array => new Uint8Array(randomBytes(n));
export const randomUUID = () => uuid();
export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' };
export const digest = async (_: string, b: Uint8Array) => { const h = createHash('sha256').update(b).digest(); return h.buffer.slice(h.byteOffset, h.byteOffset + h.length); };
