import { Inject, Injectable } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { PLATFORM, type PlatformOptions } from './options.js';

@Injectable()
export class MailService {
  constructor(@Inject(PLATFORM) private readonly options: PlatformOptions) {}
  link(pathname: string) {
    return `${this.options.publicOrigin ?? `http://localhost:${process.env.PORT ?? 3001}`}${pathname}`;
  }
  async send(to: string, subject: string, text: string) {
    await mkdir(this.options.mailRoot, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}.eml`;
    await writeFile(path.join(this.options.mailRoot, name), `To: ${to}\nSubject: ${subject}\nContent-Type: text/plain; charset=utf-8\n\n${text}\n`, { mode: 0o600 });
  }
}
