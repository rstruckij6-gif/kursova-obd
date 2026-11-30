import net from 'node:net';
import { startDatabase } from './database.ts';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

interface Job { host: string; port: number; path: string; connections: number; milliseconds: number; pipe?: string }
interface Result { times: number[]; errors: number }

interface Application {
  getHttpAdapter: () => { getInstance: () => { ready: () => Promise<unknown>; server: net.Server } };
  close: () => Promise<void>;
}
async function openPipe(connectionString: string, pipe: string) {
  const entry = new URL('../apps/backend/dist/application.js', import.meta.url).href;
  const backend = (await import(entry)) as { createApplication: (options: { connectionString: string }) => Promise<Application> };
  const app = await backend.createApplication({ connectionString });
  const fastify = app.getHttpAdapter().getInstance();
  await fastify.ready();
  await new Promise<void>((resolve) => fastify.server.listen(pipe, resolve));
  return app;
}
function connection(job: Job, end: number, result: Result): Promise<void> {
  return new Promise((resolve) => {
    const message = `GET ${job.path} HTTP/1.1\r\nHost: ${job.host}:${job.port}\r\nAccept-Encoding: br\r\nCookie: kontur_visitor=load\r\n\r\n`;
    const socket = job.pipe ? net.connect(job.pipe) : net.connect(job.port, job.host);
    let start = 0, buffered = Buffer.alloc(0);
    const next = () => {
      if (performance.now() >= end) {
        socket.destroy();
        resolve();
        return;
      }
      start = performance.now();
      socket.write(message);
    };
    socket.setNoDelay(true);
    socket.on('connect', next);
    socket.on('error', () => {
      result.errors += 1;
      resolve();
    });
    socket.on('data', (chunk) => {
      buffered = buffered.length ? Buffer.concat([buffered, chunk]) : chunk;
      const head = buffered.indexOf('\r\n\r\n');
      if (head < 0) return;
      const headers = buffered.toString('latin1', 0, head);
      const length = /content-length: (\d+)/i.exec(headers)?.[1];
      const complete = length === undefined ? buffered.subarray(-5).toString() === '0\r\n\r\n' : buffered.length >= head + 4 + Number(length);
      if (!complete) return;
      buffered = Buffer.alloc(0);
      result.times.push(performance.now() - start);
      if (!headers.startsWith('HTTP/1.1 200')) result.errors += 1;
      next();
    });
  });
}

if (!isMainThread) {
  const job = workerData as Job;
  const result: Result = { times: [], errors: 0 };
  const end = performance.now() + job.milliseconds;
  await Promise.all(Array.from({ length: job.connections }, () => connection(job, end, result)));
  parentPort?.postMessage(result);
} else {
  const direct = process.argv[2] === 'pipe';
  const base = new URL(direct ? 'http://127.0.0.1:3001' : process.argv[2] ?? 'http://127.0.0.1:3001');
  const pipe = direct ? '//./pipe/kontur-load' : undefined;
  const database = direct ? await startDatabase() : undefined;
  const server = database && pipe ? await openPipe(database.url, pipe) : undefined;
  const concurrency = Number(process.argv[3] ?? 300), seconds = Number(process.argv[4] ?? 5), threads = 3;
  const paths = ['/', '/article/tysha-v-servernii', '/api/home', '/api/articles?category=misto', '/api/articles/tysha-v-servernii', '/api/taxonomy'];
  let failed = false;
  for (const path of paths) {
    const results = await Promise.all(Array.from({ length: threads }, () => new Promise<Result>((resolve, reject) => {
      const workerData: Job = { host: base.hostname, port: Number(base.port), path, connections: Math.ceil(concurrency / threads), milliseconds: seconds * 1000, pipe };
      const worker = new Worker(new URL(import.meta.url), { workerData });
      worker.once('message', resolve);
      worker.once('error', reject);
    })));
    const times = results.flatMap((item) => item.times).sort((a, b) => a - b);
    const errors = results.reduce((sum, item) => sum + item.errors, 0);
    const p95 = Math.round(times[Math.floor(times.length * 0.95)] ?? 0), rate = Math.round(times.length / seconds);
    failed ||= errors > 0 || p95 > 250 || rate < 2000;
    console.log(`${path}: ${rate} запитів/с, p95 ${p95} мс, помилок ${errors}`);
  }
  console.log(failed ? 'Ціль не виконано' : 'Ціль виконано: понад 2000 запитів/с, p95 до 250 мс');
  await server?.close();
  database?.stop();
  process.exitCode = failed ? 1 : 0;
}
