#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testVectors, rainstormHash, rainbowHash, rainbow2Hash, streamEncryptBuffer, streamDecryptBuffer } from './lib/api.mjs';

await testVectors();
const { vectors } = JSON.parse(await readFile(new URL('./test-vectors.json', import.meta.url), 'utf8'));
const hashes = { rainbow: rainbowHash, rainbow2: rainbow2Hash, rainstorm: rainstormHash };
for (const vector of vectors) {
  const hash = hashes[vector.algorithm];
  const actual = await hash(vector.bits, BigInt(vector.seed), vector.message);
  assert.equal(actual, vector.hex, `${vector.algorithm}-${vector.bits}: ${JSON.stringify(vector.message)}`);
}
console.log(`PASS: WASM matches ${vectors.length} published native vectors.`);

for (const [name, hash] of Object.entries(hashes)) {
  for (const text of ['', '雨後彩虹 🌈', 'a\0b', 'x'.repeat(64)]) {
    assert.equal(await hash(256, 42n, text), await hash(256, 42n, Buffer.from(text)),
      `${name}: string and UTF-8 bytes differ for ${JSON.stringify(text)}`);
  }
  await assert.rejects(hash(0, 0n, ''), /Unsupported hash size/);
}
console.log('PASS: UTF-8, byte and invalid-size checks.');

// HMAC calculation allocates after encryption: ciphertext must own its bytes,
// rather than retain a view into the result buffer freed by the WASM wrapper.
const plaintext = Buffer.from(Array.from({ length: 286 }, (_, i) => i & 255));
const password = 'public-test-password';
const ciphertext = await streamEncryptBuffer(plaintext, password, 'rainstorm', 512,
  0n, Buffer.from('release-fixture'), 128, false);
const originalCiphertext = Buffer.from(ciphertext);
for (let i = 0; i < 16; i++) await rainstormHash(512, 0n, plaintext);
assert.deepEqual(ciphertext, originalCiphertext);
assert.deepEqual(await streamDecryptBuffer(ciphertext, password, false), plaintext);
console.log('PASS: WASM stream-cipher buffer ownership and round trip.');
