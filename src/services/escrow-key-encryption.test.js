import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import {
  Keypair,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  decryptEscrowPrivateKey,
  encryptEscrowPrivateKey,
  loadEscrowKeypair,
} from './escrow-key-encryption.js';

const envVar = 'ESCROW_PRIVATE_KEY_ENCRYPTION_KEY';

async function withEncryptionKey(key, callback) {
  const originalKey = process.env[envVar];
  if (key === undefined) {
    delete process.env[envVar];
  } else {
    process.env[envVar] = key;
  }

  try {
    await callback();
  } finally {
    if (originalKey === undefined) {
      delete process.env[envVar];
    } else {
      process.env[envVar] = originalKey;
    }
  }
}

test('encrypts and decrypts a 64-byte escrow secret key', async () => {
  await withEncryptionKey(randomBytes(32).toString('base64'), () => {
    const secretKey = randomBytes(64);
    const encryptedKey = encryptEscrowPrivateKey(secretKey);

    assert.match(encryptedKey, /^aes-256-gcm:v1:/);
    assert.deepEqual(Buffer.from(decryptEscrowPrivateKey(encryptedKey)), secretKey);
  });
});

test('requires a valid encryption key', async () => {
  const secretKey = randomBytes(64);

  await withEncryptionKey(undefined, () => {
    assert.throws(() => encryptEscrowPrivateKey(secretKey), /is required/);
  });

  await withEncryptionKey(randomBytes(31).toString('base64'), () => {
    assert.throws(() => encryptEscrowPrivateKey(secretKey), /32-byte key/);
  });
});

test('rejects modified ciphertext', async () => {
  await withEncryptionKey(randomBytes(32).toString('base64'), () => {
    const encryptedKey = encryptEscrowPrivateKey(randomBytes(64));
    const parts = encryptedKey.split(':');
    const tag = Buffer.from(parts[3], 'base64');
    tag[0] ^= 1;
    parts[3] = tag.toString('base64');

    assert.throws(() => decryptEscrowPrivateKey(parts.join(':')));
  });
});

test('restored escrow keys sign transactions and must match their address', async () => {
  await withEncryptionKey(randomBytes(32).toString('base64'), async () => {
    const escrowKeypair = await Keypair.generate();
    const encryptedKey = encryptEscrowPrivateKey(escrowKeypair.secretKey);
    const restoredKeypair = await loadEscrowKeypair(
      encryptedKey,
      escrowKeypair.publicKey.toBase58()
    );
    const feePayer = await Keypair.generate();
    const message = new TransactionMessage({
      payerKey: feePayer.publicKey,
      recentBlockhash: feePayer.publicKey.toBase58(),
      instructions: [
        SystemProgram.transfer({
          fromPubkey: restoredKeypair.publicKey,
          toPubkey: feePayer.publicKey,
          lamports: 1,
        }),
      ],
    });
    const transaction = new VersionedTransaction(message.compileToV0Message());

    await transaction.sign([restoredKeypair, feePayer]);

    assert.equal(transaction.signatures.length, 2);
    assert.ok(transaction.signatures.every(signature =>
      signature.some(byte => byte !== 0)
    ));
    await assert.rejects(
      loadEscrowKeypair(encryptedKey, feePayer.publicKey.toBase58()),
      /does not match the escrow address/
    );
  });
});
