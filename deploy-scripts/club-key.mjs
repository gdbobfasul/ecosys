#!/usr/bin/env node
// Version: 1.0252
// Ключът, с който клубът подписва уроците и инсталациите (виж private/pupikes-lock/shared/seal.cjs).
// Тайният отива в private/configs/.env (CLUB_SIGN_KEY), публичният в shared/club-key.json. Има ли вече ключ, не го сменя;
// --new = нов ключ: след него трябват нови билдове на админската и на Pupikes-Install-n-Learn.
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), ENV = createRequire(import.meta.url)('../private/pupikes-lock/shared/env-file.cjs');
const env = path.join(ROOT, 'private/configs/.env'), pubFile = path.join(ROOT, 'private/pupikes-lock/shared/club-key.json');
let key = ENV.read(env, ENV.SIGN);
if (!key || process.argv.includes('--new')) { key = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'); ENV.write(env, { [ENV.SIGN]: key }); console.log('✓ нов ключ в private/configs/.env (CLUB_SIGN_KEY). Пусни и ZAKLUCHI-PAROLITE.cmd.'); }
const pub = crypto.createPublicKey(crypto.createPrivateKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'pkcs8' })).export({ format: 'der', type: 'spki' }).toString('base64');
// Ключът за командите до компютрите (shared/run-sign.cjs): --new-run = нов; след него трябват нови билдове на трите програми и пак „Да“ на всеки компютър в залата.
let run = ENV.read(env, ENV.RUN);
if (!run || process.argv.includes('--new-run')) { run = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 }).privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'); ENV.write(env, { [ENV.RUN]: run }); console.log('✓ нов ключ в private/configs/.env (CLUB_RUN_KEY). Пусни и ZAKLUCHI-PAROLITE.cmd.'); }
const { n, e } = crypto.createPublicKey(crypto.createPrivateKey({ key: Buffer.from(run, 'base64'), format: 'der', type: 'pkcs8' })).export({ format: 'jwk' });
fs.writeFileSync(pubFile, JSON.stringify({ pub, run: { n, e } }) + '\n'); console.log('✓ публичният ключ е в private/pupikes-lock/shared/club-key.json');
