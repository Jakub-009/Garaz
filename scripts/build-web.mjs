// Kopiuje pliki aplikacji (te same co w wersji przeglądarkowej) do folderu www/ dla Capacitora.
import { rmSync, mkdirSync, cpSync, existsSync } from 'node:fs';

const out = 'www';
const items = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons', 'fonts'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const item of items) {
  if (!existsSync(item)) throw new Error(`Brak ${item} – uruchom skrypt w głównym folderze repozytorium.`);
  cpSync(item, `${out}/${item}`, { recursive: true });
}
console.log('www/ gotowe:', items.join(', '));
