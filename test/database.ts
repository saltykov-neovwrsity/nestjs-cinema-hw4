import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { hash } from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { User } from '../src/auth/entities/user.entity';
import { Role } from '../src/auth/role';
import request from 'supertest';
import type { Server } from 'node:http';

export const adminConfig = {
  ADMIN_EMAIL: 'test-admin@example.com',
  ADMIN_PASSWORD: randomUUID(),
};
const passwordHash = hash(adminConfig.ADMIN_PASSWORD, 4);

export async function adminClient(app: INestApplication) {
  const db = app.get(DataSource);
  const user = await db.manager.save(User, {
    email: adminConfig.ADMIN_EMAIL,
    role: Role.Admin,
    passwordHash: await passwordHash,
  });
  const token = app.get(JwtService).sign({ sub: user.id, role: user.role });
  return request
    .agent(app.getHttpServer() as Server)
    .set('Authorization', 'Bearer ' + token);
}
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  if (!String(dataSource.options.database).endsWith('_test')) {
    throw new Error('Refusing to clear a database without the _test suffix');
  }
  await dataSource.query(
    'TRUNCATE users, refresh_tokens, booking_seats, bookings, showings, halls, films',
  );
}
