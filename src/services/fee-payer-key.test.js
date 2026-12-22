import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { test } from 'node:test';
import { decodeFeePayerSecretKey } from './fee-payer-key.js';

async function makeKeypair() {
  return Keypair.generate();
}

test('decodes base58 fee-payer keys', async () => {
  const keypair = await makeKeypair();
  const decoded = decodeFeePayerSecretKey(bs58.encode(keypair.secretKey));

  assert.deepEqual(decoded, keypair.secretKey);
  assert.equal(
    (await Keypair.fromSecretKey(decoded)).publicKey.toBase58(),
    keypair.publicKey.toBase58()
  );
});

test('decodes wrapped base64 Solana keypair JSON', async () => {
  const keypair = await makeKeypair();
  const base64 = Buffer.from(JSON.stringify(Array.from(keypair.secretKey))).toString('base64');
  const wrappedBase64 = base64.match(/.{1,76}/g).join('\n');
  const decoded = decodeFeePayerSecretKey(wrappedBase64);

  assert.deepEqual(decoded, keypair.secretKey);
  assert.equal(
    (await Keypair.fromSecretKey(decoded)).publicKey.toBase58(),
    keypair.publicKey.toBase58()
  );
});

test('loads a Solana keypair JSON file', async () => {
  const keypair = await makeKeypair();
  const directory = mkdtempSync(join(tmpdir(), 'gitwork-fee-payer-'));
  const filePath = join(directory, 'id.json');

  try {
    writeFileSync(filePath, JSON.stringify(Array.from(keypair.secretKey)));
    const decoded = decodeFeePayerSecretKey(filePath);

    assert.deepEqual(decoded, keypair.secretKey);
    assert.equal(
      (await Keypair.fromSecretKey(decoded)).publicKey.toBase58(),
      keypair.publicKey.toBase58()
    );
  } finally {
    rmSync(filePath, { force: true });
    rmdirSync(directory);
  }
});

test('rejects invalid key formats', () => {
  assert.throws(
    () => decodeFeePayerSecretKey('not-a-valid-key'),
    /Expected a base58-encoded 64-byte key/
  );
  assert.throws(
    () => decodeFeePayerSecretKey(Buffer.from('[1,2]').toString('base64')),
    /Expected a Solana keypair JSON array containing 64 bytes/
  );
});
