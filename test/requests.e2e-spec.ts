import { DataSource } from 'typeorm';
import { seedDatabase } from '../src/database/seed-data';
import { resetDatabase, adminConfig } from './database';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

it('replays requests.http from top to bottom with response variables and expected statuses', async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication();
  configureApp(app);
  await app.init();
  try {
    await resetDatabase(app.get(DataSource));
    await seedDatabase(app.get(DataSource), adminConfig);
    const server = app.getHttpServer() as Server;
    const source = readFileSync(resolve(__dirname, '../requests.http'), 'utf8');
    const variables = new Map<string, string>();
    const responses = new Map<string, Record<string, string>>();
    for (const match of source.matchAll(/^@(\w+)\s*=\s*(.+)$/gm)) {
      variables.set(match[1], match[2].trim());
    }
    function interpolate(value: string, depth = 0): string {
      if (depth > 10) throw new Error('Cyclic REST Client variables');
      return value.replace(/{{([^{}]+)}}/g, (_match: string, key: string) => {
        if (key === '$dotenv ADMIN_EMAIL') return adminConfig.ADMIN_EMAIL;
        if (key === '$dotenv ADMIN_PASSWORD') return adminConfig.ADMIN_PASSWORD;
        if (key === '$guid') return randomUUID();
        const response = /^(\w+)\.response\.body\.\$\.(\w+)$/.exec(key);
        if (response) {
          const id = responses.get(response[1])?.[response[2]];
          if (!id) throw new Error(`Missing response field: ${key}`);
          return id;
        }
        const variable = variables.get(key);
        if (variable === undefined) throw new Error(`Unknown variable: ${key}`);
        return interpolate(variable, depth + 1);
      });
    }
    const blocks = source.split(/^### /m).slice(1);
    expect(blocks.length).toBeGreaterThan(60);
    for (const block of blocks) {
      const lines = block.trim().split(/\r?\n/);
      const title = lines.shift() ?? '';
      const expectedStatus = Number(/^\d{3}/.exec(title)?.[0]);
      const name = /^# @name (\w+)$/m.exec(block)?.[1];
      const requestLine = lines.find((line) =>
        /^(GET|POST|PATCH|DELETE) /.test(line),
      );
      if (!requestLine) throw new Error(`Missing HTTP request: ${title}`);
      const [method, rawUrl] = requestLine.split(' ');
      const url = new URL(interpolate(rawUrl));
      const bodyStart = lines.findIndex((line) => line.startsWith('{'));
      const body =
        bodyStart === -1
          ? undefined
          : (JSON.parse(
              interpolate(lines.slice(bodyStart).join('\n')),
            ) as object);
      const client = request(server);
      const path = `${url.pathname}${url.search}`;
      const operation =
        method === 'POST'
          ? client.post(path)
          : method === 'PATCH'
            ? client.patch(path)
            : method === 'DELETE'
              ? client.delete(path)
              : client.get(path);
      const header = lines.find((line) => line.startsWith('Authorization: '));
      if (header)
        operation.set(
          'Authorization',
          interpolate(header.slice('Authorization: '.length)),
        );
      const response = await (body ? operation.send(body) : operation);
      if (response.status !== expectedStatus) {
        throw new Error(
          `${title}: ${method} ${path}: expected ${expectedStatus}, received ${response.status}`,
        );
      }
      if (expectedStatus === 204) expect(response.text).toBe('');
      if (name) responses.set(name, response.body as Record<string, string>);
    }
  } finally {
    await app.close();
  }
});
