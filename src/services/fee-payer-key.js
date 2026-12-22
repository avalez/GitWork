import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import bs58 from 'bs58';

function parseSecretKeyJson(json) {
  const secretKey = JSON.parse(json);
  if (
    !Array.isArray(secretKey) ||
    secretKey.length !== 64 ||
    !secretKey.every(byte =>
      Number.isInteger(byte) && byte >= 0 && byte <= 255
    )
  ) {
    throw new Error('Expected a Solana keypair JSON array containing 64 bytes');
  }
  return Uint8Array.from(secretKey);
}

function isKeypairPath(value) {
  return value.startsWith('~/') ||
    value.startsWith('./') ||
    value.startsWith('../') ||
    isAbsolute(value) ||
    value.endsWith('.json');
}

export function decodeFeePayerSecretKey(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('SOLANA_FEE_PAYER_PRIVATE_KEY is empty');
  }

  const configuredValue = value.trim();
  if (isKeypairPath(configuredValue)) {
    const filePath = configuredValue.startsWith('~/')
      ? join(homedir(), configuredValue.slice(2))
      : configuredValue;
    return parseSecretKeyJson(readFileSync(filePath, 'utf8'));
  }

  if (configuredValue.startsWith('[')) {
    return parseSecretKeyJson(configuredValue);
  }

  const compactBase64 = configuredValue.replace(/\s/g, '');
  const decodedBase64 = Buffer.from(compactBase64, 'base64').toString('utf8');
  if (decodedBase64.trimStart().startsWith('[')) {
    return parseSecretKeyJson(decodedBase64);
  }

  try {
    const secretKey = bs58.decode(configuredValue);
    if (secretKey.length !== 64) {
      throw new Error('Expected a base58-encoded 64-byte key');
    }
    return Uint8Array.from(secretKey);
  } catch (error) {
    throw new Error(
      'Expected a base58-encoded 64-byte key, base64-encoded Solana JSON array, or keypair JSON file path',
      { cause: error }
    );
  }
}
