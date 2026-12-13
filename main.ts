// Pelita Tide — hand-in program (Node 22, standard library only).
// Copies the static game/ folder and screenshots/ beside this file
// into the output directory, then writes dossier.json with the
// vendored make.fun game library, unchanged, so the gate rebuilds
// the same dossier byte for byte.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'),
    { recursive: true });
}

// Caps the sealed gate scorer enforces: 4 screenshots of 256 KiB,
// 993 files / 48 MiB under game/, 1000-byte paths, 160 KiB of
// source text inside the dossier.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
console.log('dossier written: Pelita Tide, the night ferry fisher');
