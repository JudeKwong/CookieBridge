import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function writeSums(releaseDir) {
  const files = fs.readdirSync(releaseDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(zip|xpi)$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const lines = files.map((name) => {
    const hash = crypto.createHash('sha256')
      .update(fs.readFileSync(path.join(releaseDir, name)))
      .digest('hex');
    return hash + '  ' + name;
  });
  fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] || path.join(process.cwd(), 'releases', '1.0.0');
  const files = writeSums(dir);
  console.log('wrote SHA256SUMS.txt for ' + files.length + ' file(s) in ' + dir);
}
