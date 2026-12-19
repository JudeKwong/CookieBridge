import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipDirectory } from './zip.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const STAGE = path.join(ROOT, '.build', 'source');
const OUT = path.join(ROOT, 'releases', pkg.version, 'CookieBridge-' + pkg.version + '-source.zip');

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db') continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(source, target);
    else fs.copyFileSync(source, target);
  }
}

fs.rmSync(STAGE, { recursive: true, force: true });
copyDir(path.join(ROOT, 'src'), path.join(STAGE, 'src'));
copyDir(path.join(ROOT, 'tests'), path.join(STAGE, 'tests'));
copyDir(path.join(ROOT, 'relay'), path.join(STAGE, 'relay'));
fs.rmSync(path.join(STAGE, 'relay', '.env'), { force: true });
fs.rmSync(path.join(STAGE, 'relay', 'data'), { recursive: true, force: true });
fs.mkdirSync(path.join(STAGE, 'scripts'), { recursive: true });
for (const file of ['build.mjs', 'zip.mjs', 'release-sums.mjs']) {
  fs.copyFileSync(path.join(ROOT, 'scripts', file), path.join(STAGE, 'scripts', file));
}
for (const file of ['package.json', 'package-lock.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'SOURCE-BUILD.md', 'README.md']) {
  fs.copyFileSync(path.join(ROOT, file), path.join(STAGE, file));
}
fs.mkdirSync(path.join(STAGE, 'docs'), { recursive: true });
for (const file of ['ARCHITECTURE.md', 'PRIVACY.md', 'AMO-SIGNING.md', 'AMO-REVIEW-NOTES.md']) {
  fs.copyFileSync(path.join(ROOT, 'docs', file), path.join(STAGE, 'docs', file));
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const result = zipDirectory(STAGE, OUT);
console.log('source archive: ' + path.relative(ROOT, OUT));
console.log(result.files + ' files, ' + (result.bytes / 1024).toFixed(1) + ' KB');
