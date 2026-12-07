// Kopiuje pliki aplikacji (te same co w wersji przeglądarkowej) do folderu www/ dla Capacitora.
import { rmSync, mkdirSync, cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const out = 'www';
const items = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons', 'fonts'];

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const item of items) {
  if (!existsSync(item)) throw new Error(`Brak ${item} – uruchom skrypt w głównym folderze repozytorium.`);
  cpSync(item, `${out}/${item}`, { recursive: true });
}
// Sprawdzanie nowej wersji: repozytorium i numer budowania (w GitHub Actions ustawiane same)
const repo = process.env.GITHUB_REPOSITORY || '';
const build = process.env.VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '';
const nativeJs = `${out}/js/native.js`;
writeFileSync(nativeJs, readFileSync(nativeJs, 'utf8').replace('__GITHUB_REPO__', repo).replace('__BUILD__', build));

console.log('www/ gotowe:', items.join(', '), repo ? `(aktualizacje z ${repo}, budowanie ${build})` : '(bez sprawdzania aktualizacji)');
