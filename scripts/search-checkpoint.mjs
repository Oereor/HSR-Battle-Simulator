import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const read = async file => JSON.parse(await readFile(file, 'utf8'));

export async function saveCheckpoint(path, value) {
  const temporary = path + '.tmp';
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n');
  await rename(temporary, path);
}
