#!/usr/bin/env node
// Checks every listing under plugins/ and writes index.json, the file Otake reads.
//
//   node scripts/build.mjs           write index.json
//   node scripts/build.mjs --check   check only: nothing is written, and any problem fails
//
// The version of a plugin is not written by hand: it is read from the newest release of the
// plugin's repository. GITHUB_TOKEN, when set, is sent to api.github.com: it raises the rate
// limit, and it is what reads the releases of a private repository.

import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const CHECK = process.argv.includes('--check');
const TOKEN = process.env.GITHUB_TOKEN || '';

// The same limits Otake applies when it reads the list. What breaks them is not shown there.
const MAX_PICTURE = 2 * 1024 * 1024;
const MOST_SCREENSHOTS = 8;
const PICTURE = /\.(png|jpe?g|webp)$/i;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]*$/;
const ID = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/;
const REPOSITORY = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/;
const KNOWN = ['name', 'repository', 'description', 'about', 'author', 'categories', 'homepage'];

const problems = [];
const warnings = [];

function kindOf(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** Checks a picture and gives its path in the repository, or null. */
async function picture(id, relative, say) {
  const bytes = await readFile(join(ROOT, relative));
  const kind = kindOf(bytes);
  if (!kind) {
    say(`${relative} is not a PNG, JPEG or WebP picture`);
    return null;
  }
  if (bytes.length > MAX_PICTURE) {
    say(`${relative} is larger than 2 MB`);
    return null;
  }
  if (relative.length > 200) {
    say(`${relative} has a path longer than 200 characters`);
    return null;
  }
  return { path: relative, kind, bytes };
}

async function github(path, accept) {
  const headers = { 'User-Agent': 'otake-marketplace', Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const answer = await fetch(`https://api.github.com${path}`, { headers, redirect: 'follow' });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${path}`);
  return answer;
}

/** A value of the top of a plugin.toml: enough for the few keys read here. */
function tomlValue(text, key) {
  const top = text.split(/^\s*\[/m)[0];
  const found = top.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm'));
  return found ? found[1] : null;
}

/** What the newest release of a repository says about the plugin. */
async function newest(repository) {
  const release = await (await github(`/repos/${repository}/releases/latest`, 'application/vnd.github+json')).json();
  const asset = (release.assets || []).find((one) => one.name === 'plugin.toml');
  if (!asset) throw new Error(`the newest release of ${repository} (${release.tag_name}) has no plugin.toml`);
  const manifest = await (
    await github(`/repos/${repository}/releases/assets/${asset.id}`, 'application/octet-stream')
  ).text();
  return {
    tag: release.tag_name,
    id: tomlValue(manifest, 'id'),
    version: tomlValue(manifest, 'version'),
    repository: tomlValue(manifest, 'repository'),
    otake: tomlValue(manifest, 'otake'),
  };
}

async function listing(id, before) {
  const say = (text) => problems.push(`plugins/${id}: ${text}`);
  const dir = join('plugins', id);
  if (!ID.test(id)) {
    say('the folder name is the id of the plugin: lower-case letters, digits and dashes, at most 40');
    return null;
  }

  let raw;
  try {
    raw = JSON.parse(await readFile(join(ROOT, dir, 'listing.json'), 'utf8'));
  } catch (error) {
    say(`listing.json cannot be read: ${error.message}`);
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!KNOWN.includes(key)) say(`listing.json has a key that is not read: ${key}`);
  }

  const text = (key, most, { required = false, oneLine = true } = {}) => {
    const value = raw[key];
    if (value === undefined || value === '') {
      if (required) say(`listing.json needs "${key}"`);
      return '';
    }
    if (typeof value !== 'string') {
      say(`"${key}" is a text`);
      return '';
    }
    if (value.length > most) say(`"${key}" is longer than ${most} characters`);
    if (oneLine && /[\r\n]/.test(value)) say(`"${key}" is one line`);
    return value.trim();
  };

  const entry = {
    id,
    name: text('name', 60, { required: true }),
    repository: text('repository', 201, { required: true }),
    description: text('description', 200, { required: true }),
    about: text('about', 4000, { oneLine: false }),
    author: text('author', 60),
    categories: [],
    version: null,
    otake: null,
    icon: null,
    screenshots: [],
    homepage: null,
  };
  if (entry.repository && !REPOSITORY.test(entry.repository)) {
    say('"repository" is the repository of the plugin on GitHub, as owner/name');
    return null;
  }

  if (raw.categories !== undefined) {
    const fine =
      Array.isArray(raw.categories) &&
      raw.categories.length <= 5 &&
      raw.categories.every((one) => typeof one === 'string' && /^[a-z0-9][a-z0-9 -]{0,23}$/.test(one));
    if (fine) entry.categories = raw.categories;
    else say('"categories" is a list of at most 5 short lower-case words');
  }
  if (raw.homepage !== undefined && raw.homepage !== '') {
    const fine =
      typeof raw.homepage === 'string' &&
      raw.homepage.startsWith('https://') &&
      raw.homepage.length <= 200 &&
      !/\s/.test(raw.homepage);
    if (fine) entry.homepage = raw.homepage;
    else say('"homepage" is an https address of at most 200 characters');
  }

  // Pictures: one icon, and the screenshots in the order of their names.
  const files = await readdir(join(ROOT, dir));
  const icons = files.filter((name) => /^icon\.(png|jpe?g|webp)$/i.test(name));
  if (icons.length > 1) say('there is more than one icon');
  if (icons.length === 0) warnings.push(`plugins/${id}: no icon (icon.png, square, 256 by 256 or larger)`);
  if (icons.length === 1) {
    const found = await picture(id, `${dir}/${icons[0]}`, say);
    if (found) {
      entry.icon = found.path;
      if (found.kind === 'png') {
        const [width, height] = [found.bytes.readUInt32BE(16), found.bytes.readUInt32BE(20)];
        if (width !== height) say(`the icon is ${width} by ${height}: it has to be square`);
        else if (width < 128) say(`the icon is ${width} pixels wide: 256 or more looks sharp`);
      }
    }
  }
  if (await exists(join(ROOT, dir, 'screenshots'))) {
    const shots = (await readdir(join(ROOT, dir, 'screenshots'))).sort();
    for (const name of shots) {
      if (!PICTURE.test(name) || !FILE_NAME.test(name)) {
        say(`screenshots/${name}: a screenshot is a .png, .jpg or .webp file named with letters, digits, dashes and dots`);
        continue;
      }
      const found = await picture(id, `${dir}/screenshots/${name}`, say);
      if (found) entry.screenshots.push(found.path);
    }
    if (entry.screenshots.length > MOST_SCREENSHOTS) say(`there are more than ${MOST_SCREENSHOTS} screenshots`);
  }

  // The version, from the plugin's own newest release.
  try {
    const release = await newest(entry.repository);
    if (release.id !== id) say(`the plugin calls itself "${release.id}": the folder has to be named that`);
    if ((release.repository || '').toLowerCase() !== entry.repository.toLowerCase()) {
      say(`the plugin's manifest names the repository ${release.repository}, not ${entry.repository}`);
    }
    if (!release.version || release.tag.replace(/^v/, '') !== release.version) {
      say(`the release ${release.tag} holds version ${release.version}`);
    }
    entry.version = release.version;
    entry.otake = release.otake;
  } catch (error) {
    // A check has to see the release. A daily build that cannot reach GitHub keeps what it knew.
    if (CHECK || !before) {
      say(`its newest release cannot be read: ${error.message}`);
    } else {
      warnings.push(`plugins/${id}: its newest release cannot be read now (${error.message}); the version stays`);
      entry.version = before.version ?? null;
      entry.otake = before.otake ?? null;
    }
  }
  return entry;
}

const about = JSON.parse(await readFile(join(ROOT, 'marketplace.json'), 'utf8'));
let old = { plugins: [] };
try {
  old = JSON.parse(await readFile(join(ROOT, 'index.json'), 'utf8'));
} catch {
  // The first build.
}

const folders = (await readdir(join(ROOT, 'plugins'), { withFileTypes: true }))
  .filter((one) => one.isDirectory())
  .map((one) => one.name)
  .sort();
const plugins = [];
const repositories = new Map();
for (const id of folders) {
  const entry = await listing(id, (old.plugins || []).find((one) => one.id === id));
  if (!entry) continue;
  const key = entry.repository.toLowerCase();
  if (repositories.has(key)) problems.push(`plugins/${id}: ${entry.repository} is listed as ${repositories.get(key)} already`);
  repositories.set(key, id);
  plugins.push(entry);
}
plugins.sort((a, b) => a.name.localeCompare(b.name, 'en'));

for (const text of warnings) console.warn(`warning: ${text}`);
if (problems.length > 0) {
  for (const text of problems) console.error(`error: ${text}`);
  process.exit(1);
}

const index = { name: about.name, description: about.description || '', plugins };
if (CHECK) {
  console.log(`${plugins.length} ${plugins.length === 1 ? 'listing is' : 'listings are'} fine.`);
} else {
  await writeFile(join(ROOT, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  console.log(`index.json lists ${plugins.length} ${plugins.length === 1 ? 'plugin' : 'plugins'}.`);
}
