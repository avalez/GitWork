import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Keypair, PublicKey } from '@solana/web3.js';

const KEY_ENV_VAR = 'ESCROW_PRIVATE_KEY_ENCRYPTION_KEY';
const FORMAT_PREFIX = 'aes-256-gcm:v1';
const ASSOCIATED_DATA = Buffer.from('gitwork-escrow-private-key:v1');
const PRIVATE_KEY_LENGTH = 64;

function getEncryptionKey() {
  const encodedKey = process.env[KEY_ENV_VAR]?.trim();
  if (!encodedKey) {
    throw new Error(`${KEY_ENV_VAR} is required to store local escrow private keys`);
  }

  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encodedKey) {
    throw new Error(`${KEY_ENV_VAR} must be a base64-encoded 32-byte key`);
  }

  return key;
}

function decodeBase64(value, field) {
  const decoded = Buffer.from(value, 'base64');
  if (decoded.toString('base64') !== value) {
    throw new Error(`Invalid encrypted escrow private key ${field}`);
  }
  return decoded;
}

export function encryptEscrowPrivateKey(secretKey) {
  const plaintext = Buffer.from(secretKey);
  if (plaintext.length !== PRIVATE_KEY_LENGTH) {
    throw new Error(`Escrow private key must be ${PRIVATE_KEY_LENGTH} bytes`);
  }

  const key = getEncryptionKey();
  const iv = randomBytes(12);

  try {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(ASSOCIATED_DATA);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

    return [
      FORMAT_PREFIX,
      iv.toString('base64'),
      cipher.getAuthTag().toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  } finally {
    key.fill(0);
    plaintext.fill(0);
  }
}

export function decryptEscrowPrivateKey(encryptedKey) {
  const [algorithm, version, encodedIv, encodedTag, encodedCiphertext, ...extra] =
    encryptedKey.split(':');
  if (
    algorithm !== 'aes-256-gcm' ||
    version !== 'v1' ||
    !encodedIv ||
    !encodedTag ||
    !encodedCiphertext ||
    extra.length > 0
  ) {
    throw new Error('Unsupported or invalid encrypted escrow private key format');
  }

  const iv = decodeBase64(encodedIv, 'IV');
  const authTag = decodeBase64(encodedTag, 'authentication tag');
  const ciphertext = decodeBase64(encodedCiphertext, 'ciphertext');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length !== PRIVATE_KEY_LENGTH) {
    throw new Error('Invalid encrypted escrow private key lengths');
  }

  const key = getEncryptionKey();
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(ASSOCIATED_DATA);
    decipher.setAuthTag(authTag);
    return Uint8Array.from(Buffer.concat([decipher.update(ciphertext), decipher.final()]));
  } finally {
    key.fill(0);
  }
}

export async function loadEscrowKeypair(encryptedKey, expectedAddress) {
  const secretKey = decryptEscrowPrivateKey(encryptedKey);
  try {
    const keypair = await Keypair.fromSecretKey(secretKey);
    const address = new PublicKey(expectedAddress).toBase58();
    if (keypair.publicKey.toBase58() !== address) {
      throw new Error('Encrypted escrow private key does not match the escrow address');
    }
    return keypair;
  } finally {
    secretKey.fill(0);
  }
}
