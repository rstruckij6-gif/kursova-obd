import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../src');
const layers = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'];
const failures: string[] = [];
const files = (await readdir(root, { recursive: true })).filter((name) => /\.tsx?$/.test(name));

for (const name of files) {
  const source = name.split(path.sep);
  const level = layers.indexOf(source[0] ?? '');
  const content = await readFile(path.join(root, name), 'utf8');
  for (const match of content.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
    const target = path.relative(root, path.resolve(root, path.dirname(name), match[1] ?? '')).split(path.sep);
    const targetLevel = layers.indexOf(target[0] ?? '');
    const sameSlice = source[0] === target[0] && (source[0] === 'shared' || source[0] === 'app' || source[1] === target[1]);
    if (targetLevel < level || (targetLevel === level && !sameSlice)) failures.push(`${name} -> ${match[1]}`);
    if (!sameSlice && target.length > 2) failures.push(`${name}: імпорт повз публічний index ${match[1]}`);
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else console.log(`FSD: перевірено ${files.length} файлів`);
