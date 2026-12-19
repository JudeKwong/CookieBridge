import fs from 'node:fs';

export function listZipEntries(file) {
  const buffer = fs.readFileSync(file);
  let eocd = -1;
  const min = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP end-of-central-directory not found');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const names = [];
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid ZIP central directory');
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    names.push(buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

export function hasMozillaSignature(entries) {
  const hasManifest = entries.some((name) => /^META-INF\/manifest\.mf$/i.test(name));
  const hasSignature = entries.some((name) => /^META-INF\/(mozilla\.(rsa|sf)|cose\.sig|cose\.manifest)$/i.test(name));
  return hasManifest && hasSignature;
}
