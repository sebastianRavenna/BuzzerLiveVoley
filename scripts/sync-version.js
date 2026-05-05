#!/usr/bin/env node

/**
 * sync-version.js
 *
 * Lee la versión de package.json y la sincroniza en:
 *   - android/app/build.gradle  (versionName + versionCode auto-incrementa)
 *   - public/sw.js              (CACHE_NAME)
 *   - public/version.json       (health-check / auto-update endpoint)
 *
 * Uso: node scripts/sync-version.js
 * Se ejecuta automáticamente como prebuild via package.json.
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

// 1. Read version from package.json
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8'));
const version = pkg.version; // e.g. "1.0.0"
const [major, minor, patch] = version.split('.').map(Number);

// versionCode: major * 10000 + minor * 100 + patch
// e.g. 1.0.0 = 10000, 1.1.0 = 10100, 1.2.3 = 10203, 2.0.0 = 20000
const versionCode = major * 10000 + minor * 100 + patch;

console.log(`[sync-version] version: ${version} → versionCode: ${versionCode}`);

// 2. Update android/app/build.gradle
const gradlePath = resolve(root, 'android/app/build.gradle');
let gradle = readFileSync(gradlePath, 'utf-8');

gradle = gradle.replace(
  /versionCode\s+\d+/,
  `versionCode ${versionCode}`
);
gradle = gradle.replace(
  /versionName\s+"[^"]+"/,
  `versionName "${version}"`
);

writeFileSync(gradlePath, gradle, 'utf-8');
console.log(`[sync-version] build.gradle → versionCode ${versionCode}, versionName "${version}"`);

// 3. Update public/sw.js cache name
const swPath = resolve(root, 'public/sw.js');
let sw = readFileSync(swPath, 'utf-8');

sw = sw.replace(
  /const CACHE_NAME = '[^']+'/,
  `const CACHE_NAME = 'buzzerlive-v${version}'`
);

writeFileSync(swPath, sw, 'utf-8');
console.log(`[sync-version] sw.js → CACHE_NAME = 'buzzerlive-v${version}'`);

// 4. Generate public/version.json (health-check endpoint)
const versionJson = {
  version,
  versionCode,
  swVersion: `buzzerlive-v${version}`,
  buildDate: new Date().toISOString(),
};

writeFileSync(
  resolve(root, 'public/version.json'),
  JSON.stringify(versionJson, null, 2) + '\n',
  'utf-8'
);
console.log(`[sync-version] version.json generated`);
