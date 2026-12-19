// Prepara www/ para empaquetar: copia PeerJS desde node_modules.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'peerjs', 'dist', 'peerjs.min.js');
const destDir = join(root, 'www', 'lib');
mkdirSync(destDir, { recursive: true });

if (existsSync(src)) {
  copyFileSync(src, join(destDir, 'peerjs.min.js'));
  console.log('PeerJS copiado a www/lib/peerjs.min.js');
} else {
  console.error('No se encuentra node_modules/peerjs. Ejecuta "npm install" primero.');
  process.exit(1);
}
