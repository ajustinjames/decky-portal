#!/usr/bin/env node
// Fetch and cache the Steam Deck's Gamepad UI web bundle (steamui) from Valve's public
// client-update CDN, for the test harness in harness/ (see issue #49).
//
// Be polite: by default this never touches the network when a cached copy exists. Pass
// --refresh to check the manifest (a few KB) and download only if the client version changed.
// The bundle is Valve's code: it lives in a local cache, never in git, and is never published.
//
// Usage: node scripts/steamui/fetch.mjs [--channel stable|beta] [--refresh]
// Prints the absolute path of the extracted bundle on stdout (everything else goes to stderr).
// Env: STEAMUI_DIR skips all of this and uses that directory as-is.
//      STEAMUI_CACHE overrides the cache root (default: $XDG_CACHE_HOME or ~/.cache, /decky-portal/steamui).

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const CDN = 'https://client-update.steamstatic.com';
const MANIFESTS = {
  stable: 'steam_client_steamdeck_stable_steamrt64',
  beta: 'steam_client_steamdeck_publicbeta_steamrt64',
};
// Generic on purpose: no user or machine details go to Valve.
const USER_AGENT = 'decky-portal-test-harness';

const log = (...args) => console.error('[steamui]', ...args);

const { values } = parseArgs({
  options: {
    channel: { type: 'string', default: 'stable' },
    refresh: { type: 'boolean', default: false },
  },
});

const channel = values.channel;
if (!(channel in MANIFESTS)) {
  log(`unknown channel "${channel}" (expected: ${Object.keys(MANIFESTS).join(', ')})`);
  process.exit(2);
}

if (process.env.STEAMUI_DIR) {
  console.log(path.resolve(process.env.STEAMUI_DIR));
  process.exit(0);
}

const cacheRoot =
  process.env.STEAMUI_CACHE ??
  path.join(
    process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'),
    'decky-portal',
    'steamui',
  );
const channelDir = path.join(cacheRoot, channel);

/** Cached client versions for this channel, newest first. */
const cachedVersions = () =>
  existsSync(channelDir)
    ? readdirSync(channelDir)
        .filter(
          (name) => /^\d+$/.test(name) && existsSync(path.join(channelDir, name, 'index.html')),
        )
        .sort((a, b) => Number(b) - Number(a))
    : [];

/** Minimal parser for the VDF (KeyValues) text format the manifest uses. */
const parseVdf = (text) => {
  const tokens = [...text.matchAll(/"((?:[^"\\]|\\.)*)"|([{}])/g)].map((m) => m[2] ?? m[1]);
  let i = 0;
  const readObject = () => {
    const obj = {};
    while (i < tokens.length && tokens[i] !== '}') {
      const key = tokens[i++];
      if (tokens[i] === '{') {
        i++;
        obj[key] = readObject();
        i++; // closing brace
      } else {
        obj[key] = tokens[i++];
      }
    }
    return obj;
  };
  return readObject();
};

const get = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`GET ${url} → ${res.status} ${res.statusText}`);
  return res;
};

const main = async () => {
  const cached = cachedVersions();
  if (cached.length > 0 && !values.refresh) {
    log(`using cached ${channel} client ${cached[0]} (pass --refresh to check for a newer one)`);
    console.log(path.join(channelDir, cached[0]));
    return;
  }

  log(`checking ${channel} manifest`);
  const manifestText = await (await get(`${CDN}/${MANIFESTS[channel]}`)).text();
  const [platform] = Object.values(parseVdf(manifestText));
  const version = platform?.version;
  const entry = platform?.steamui_websrc_all;
  if (!/^\d+$/.test(version ?? '') || !entry?.file || !/^[0-9a-f]{64}$/.test(entry.sha2 ?? '')) {
    throw new Error('manifest did not contain a version and a steamui_websrc_all entry');
  }

  const target = path.join(channelDir, version);
  if (existsSync(path.join(target, 'index.html'))) {
    log(`${channel} client ${version} is already cached`);
    console.log(target);
    return;
  }

  log(
    `downloading ${entry.file} (${(Number(entry.size) / 1e6).toFixed(1)} MB) for client ${version}`,
  );
  const zip = Buffer.from(await (await get(`${CDN}/${entry.file}`)).arrayBuffer());
  const sha256 = createHash('sha256').update(zip).digest('hex');
  if (sha256 !== entry.sha2) {
    throw new Error(`SHA-256 mismatch for ${entry.file}: expected ${entry.sha2}, got ${sha256}`);
  }

  // Extract into a fresh staging dir, then move into place so a half-extracted bundle is never used.
  mkdirSync(channelDir, { recursive: true });
  const staging = path.join(channelDir, `.staging-${version}-${process.pid}`);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging);
  const zipPath = path.join(staging, 'steamui.zip');
  writeFileSync(zipPath, zip);
  const out = path.join(staging, 'out');
  // unzip refuses absolute paths and "../" entries by default.
  const result = spawnSync('unzip', ['-q', '-o', zipPath, '-d', out], { stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    rmSync(staging, { recursive: true, force: true });
    throw new Error(
      `unzip failed (${result.error?.message ?? `exit ${result.status}`}); is unzip installed?`,
    );
  }

  // The archive holds a steamui/ folder; keep just its contents.
  const root = existsSync(path.join(out, 'steamui', 'index.html'))
    ? path.join(out, 'steamui')
    : out;
  if (!existsSync(path.join(root, 'index.html'))) {
    rmSync(staging, { recursive: true, force: true });
    throw new Error('extracted bundle has no index.html');
  }
  renameSync(root, target);
  rmSync(staging, { recursive: true, force: true });

  // Keep only the newest two versions per channel.
  for (const old of cachedVersions().slice(2))
    rmSync(path.join(channelDir, old), { recursive: true, force: true });

  log(`cached ${channel} client ${version}`);
  console.log(target);
};

main().catch((error) => {
  log(error.message);
  process.exit(1);
});
