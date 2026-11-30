import { spawn } from 'node:child_process';
import path from 'node:path';
import { root } from './database.ts';

const modules = path.join(root, 'node_modules');
const backend = path.join(root, 'apps/backend');
const web = path.join(root, 'apps/web');

function runNode(file: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [file, ...args], { cwd, env, windowsHide: true, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Команда завершилася з кодом ${code}`))));
  });
}
export function prisma(args: string[], url?: string) {
  return runNode(path.join(modules, 'prisma/build/index.js'), args, backend, url ? { ...process.env, DATABASE_URL: url } : process.env);
}
export async function build() {
  const compiler = path.join(modules, 'typescript/bin/tsc');
  await prisma(['generate']);
  await runNode(compiler, ['-p', 'tsconfig.json'], backend);
  await runNode(compiler, ['--noEmit'], web);
  await runNode(path.join(modules, 'vite/bin/vite.js'), ['build'], web);
}
export const migrate = (url: string) => prisma(['migrate', 'deploy'], url);
