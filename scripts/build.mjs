// Prepara www/ para empaquetar: copia PeerJS y las tipografías desde node_modules.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');

const files = [
  ['peerjs/dist/peerjs.min.js', 'lib/peerjs.min.js'],
  ['@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2', 'fonts/playfair-700.woff2'],
  ['@fontsource/playfair-display/files/playfair-display-latin-900-normal.woff2', 'fonts/playfair-900.woff2'],
  ['@fontsource/inter/files/inter-latin-400-normal.woff2', 'fonts/inter-400.woff2'],
  ['@fontsource/inter/files/inter-latin-600-normal.woff2', 'fonts/inter-600.woff2'],
  ['@fontsource/inter/files/inter-latin-800-normal.woff2', 'fonts/inter-800.woff2'],
];

let missing = 0;
for (const [src, dest] of files) {
  const from = join(nm, src);
  const to = join(root, 'www', dest);
  if (!existsSync(from)) {
    console.error(`No se encuentra node_modules/${src}. Ejecuta "npm install" primero.`);
    missing++;
    continue;
  }
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  console.log(`Copiado www/${dest}`);
}
if (missing) process.exit(1);
