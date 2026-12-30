#!/usr/bin/env node
/**
 * Generates a salted SHA-256 hash for the calibration supervisor PIN.
 *
 * Usage:
 *   node scripts/hash-supervisor-pin.mjs "your-strong-pin"
 *   node scripts/hash-supervisor-pin.mjs            # generates a random 6-digit PIN
 *
 * Copy the printed `VITE_SUPERVISOR_PIN_HASH=...` line to `.env.local`
 * (ignored by git) and to GitHub Actions repository secrets for CI builds.
 * Never commit the plaintext PIN or the local `.env.local` file.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';

const supplied = process.argv[2]?.trim();
const pin = supplied || String(randomInt(0, 1000000)).padStart(6, '0');
if (pin.length < 4) {
  console.error('Use a PIN with at least 4 characters.');
  process.exit(1);
}
const salt = randomBytes(16).toString('hex');
const hash = createHash('sha256').update(`${salt}:${pin}`, 'utf8').digest('hex');
console.log(`VITE_SUPERVISOR_PIN_HASH=sha256:${salt}:${hash}`);
if (!supplied) {
  console.log(`Generated PIN (store securely; not recoverable from the hash): ${pin}`);
}
