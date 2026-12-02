// MOSSLIGHT — A Little Garden Through the Seasons — entry program
// (Node 22, standard library only).
//
// The game is a single self-contained file, game/index.html: no build step,
// no library, no network request at play time. This program hands it in: it
// copies game/ and screenshots/ from beside this file into /output and writes
// /output/dossier.json — the summary the judge reads — with the vendored
// make.fun library, byte for byte as the scorer rebuilds it. Run it locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// and serve the game itself with any static server, e.g. from the game/
// directory, then open game/index.html in desktop Chrome.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps from the bounty gate (RULES.md): the dossier text cap, the screenshot
// cap, and the game-tree caps. buildDossier enforces them; the checks below
// only explain a refusal in plain words before it exits.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function countTree(dir) {
  let files = 0;
  let dirs = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { dirs += 1; walk(p); }
      else if (e.isFile()) { files += 1; bytes += lstatSync(p).size; }
      else throw new Error(`game/${p} is not a plain file or directory`);
    }
  };
  walk(dir);
  return { files, dirs, bytes };
}

function explainRefusal() {
  const lines = [];
  const gameDir = join(out, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) {
    lines.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  } else {
    const size = lstatSync(join(gameDir, 'index.html')).size;
    if (size > 1048576) lines.push(`dossier cap: game/index.html is ${size.toLocaleString()} bytes (max 1,048,576)`);
  }
  try {
    const t = countTree(gameDir);
    if (t.files + t.dirs > CAPS.game_max_files) lines.push(`dossier cap: game/ has ${t.files + t.dirs} files and directories (max ${CAPS.game_max_files})`);
    if (t.bytes > CAPS.game_max_bytes) lines.push(`dossier cap: game/'s files come to ${t.bytes.toLocaleString()} bytes (max ${CAPS.game_max_bytes.toLocaleString()})`);
  } catch (err) { lines.push(`dossier: game/ cannot be read: ${err.message}`); }
  const shotsDir = join(out, 'screenshots');
  if (!existsSync(shotsDir)) {
    lines.push('dossier: screenshots/ is missing (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length === 0) lines.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > CAPS.screenshots.max) lines.push(`dossier cap: screenshots/ has ${shots.length} files (max ${CAPS.screenshots.max})`);
    for (const name of shots) {
      const p = join(shotsDir, name);
      const size = lstatSync(p).size;
      if (size > CAPS.screenshots.max_bytes) lines.push(`dossier cap: screenshots/${name} is ${size.toLocaleString()} bytes (max ${CAPS.screenshots.max_bytes.toLocaleString()})`);
      const head = readFileSync(p, { start: 0, end: 8 });
      const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) lines.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return lines;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, CAPS));
  console.log(`MOSSLIGHT: wrote ${join(out, 'dossier.json')}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const found = explainRefusal();
  console.error('main.ts: no dossier.json written: buildDossier refuses this entry:');
  for (const line of found) console.error(`  ${line}`);
  if (found.length === 0) console.error(`  ${err.message}`);
  else console.error(`(buildDossier stopped at the first it met: ${err.message})`);
  process.exitCode = 1;
}
