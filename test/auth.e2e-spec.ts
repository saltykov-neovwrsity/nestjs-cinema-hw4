import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { OpenAPIObject } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { compare } from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';
import { adminConfig, resetDatabase } from './database';
import { seedDatabase } from '../src/database/seed-data';
import { User } from '../src/auth/entities/user.entity';
import { RefreshToken } from '../src/auth/entities/refresh-token.entity';
import type { TokenPairDto, UserResponseDto } from '../src/auth/dto/auth.dto';
import { Booking } from '../src/showings/entities/booking.entity';
import { validateEnvironment } from '../src/config/environment';

describe('Authentication and ownership', () => {
  let app: INestApplication;
  let server: Server;
  let db: DataSource;
  let visitor: UserResponseDto;
  let other: UserResponseDto;
  const credentials = { email: 'first@example.com', password: randomUUID() };
  const second = { email: 'second@example.com', password: randomUUID() };
  const admin = {
    email: adminConfig.ADMIN_EMAIL,
    password: adminConfig.ADMIN_PASSWORD,
  };
  const hash = (token: string) =>
    createHash('sha256').update(token).digest('hex');

  async function register(data: typeof credentials) {
    const result = await request(server)
      .post('/auth/register')
      .send({ ...data, role: 'admin', passwordHash: 'fake' })
      .expect(201);
    expect(result.body).toEqual({
      id: expect.any(String) as string,
      email: data.email,
      role: 'user',
    });
    return result.body as UserResponseDto;
  }
  async function login(data: typeof credentials = credentials) {
    const result = await request(server)
      .post('/auth/login')
      .send(data)
      .expect(200);
    expect(Object.keys(result.body as object).sort()).toEqual([
      'accessToken',
      'refreshToken',
    ]);
    return result.body as TokenPairDto;
  }
  function refresh(refreshToken: string) {
    return request(server).post('/auth/refresh').send({ refreshToken });
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    server = app.getHttpServer() as Server;
    await resetDatabase(db);
    await seedDatabase(db, adminConfig);
    visitor = await register(credentials);
    other = await register(second);
  });
  afterAll(async () => {
    await app.close();
  });

  it('stores bcrypt only, ignores role and omits hashes from profile', async () => {
    const user = await db.manager.findOneOrFail(User, {
      where: { id: visitor.id },
      select: { passwordHash: true },
    });
    expect(await compare(credentials.password, user.passwordHash)).toBe(true);
    expect(
      (await db.manager.findOneByOrFail(User, { id: visitor.id })).passwordHash,
    ).toBeUndefined();
    const tokens = await login();
    await request(server)
      .get('/auth/me')
      .auth(tokens.accessToken, { type: 'bearer' })
      .expect(200, visitor);
    await request(server)
      .post('/auth/register')
      .send({ ...credentials, email: credentials.email.toUpperCase() })
      .expect(409);
  });
  it('does not echo credentials from malformed JSON', async () => {
    const response = await request(server)
      .post('/auth/login')
      .type('json')
      .send('{"password":sensitive-value}')
      .expect(400);
    expect(response.text).not.toContain('sensitive');
  });
  it('rejects multibyte passwords beyond the bcrypt limit', async () => {
    await request(server)
      .post('/auth/register')
      .send({ ...credentials, password: 'ж'.repeat(37) })
      .expect(400);
  });
  it('returns identical errors for unknown email and a bad password', async () => {
    const bad = await request(server)
      .post('/auth/login')
      .send({ ...credentials, password: 'wrong' })
      .expect(401);
    const missing = await request(server)
      .post('/auth/login')
      .send({ ...credentials, email: 'nobody@example.com' })
      .expect(401);
    expect(bad.body).toEqual(missing.body);
  });
  it('rejects expired, invalidly signed and malformed bearer tokens', async () => {
    const jwt = app.get(JwtService);
    const payload = { sub: visitor.id, role: 'user' };
    const expired = jwt.sign(payload, { expiresIn: -1 });
    const invalid = jwt.sign(payload, { secret: randomUUID() });
    const valid = jwt.sign(payload);
    for (const header of [
      'Bearer ' + expired,
      'Bearer ' + invalid,
      'Basic ' + valid,
      'Bearer ' + valid + ' extra',
      'Bearer',
    ]) {
      await request(server)
        .get('/auth/me')
        .set('Authorization', header)
        .expect(401);
    }
  });
  it('issues an expiring JWT and stores only the digest of an opaque random token', async () => {
    const pair = await login();
    const payload = app
      .get(JwtService)
      .verify<{ sub: string; role: string; iat: number; exp: number }>(
        pair.accessToken,
      );
    expect(payload).toMatchObject({ sub: visitor.id, role: 'user' });
    expect(payload.exp - payload.iat).toBe(
      Number(process.env.ACCESS_TTL_MINUTES) * 60,
    );
    expect(pair.refreshToken).toMatch(/^[A-Za-z0-9_-]{64}$/);
    const row = await db.manager.findOneByOrFail(RefreshToken, {
      tokenHash: hash(pair.refreshToken),
    });
    expect(row.userId).toBe(visitor.id);
    expect(
      Math.abs(
        row.expiresAt.getTime() -
          Date.now() -
          Number(process.env.REFRESH_TTL_DAYS) * 86400000,
      ),
    ).toBeLessThan(5000);
  });
  it('consumes one token exactly once with DELETE RETURNING under contention', async () => {
    const pair = await login();
    const log = jest.spyOn(db.logger, 'logQuery');
    const results = await Promise.all([
      refresh(pair.refreshToken),
      refresh(pair.refreshToken),
    ]);
    const sql = log.mock.calls.map(([query]) => query);
    log.mockRestore();
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(
      sql.filter((q) => /DELETE FROM "refresh_tokens".*RETURNING/i.test(q)),
    ).toHaveLength(2);
    expect(sql.some((q) => /SELECT .*FROM "refresh_tokens"/i.test(q))).toBe(
      false,
    );
    const next = results.find((r) => r.status === 200)?.body as TokenPairDto;
    expect(next.accessToken).not.toBe(pair.accessToken);
    expect(next.refreshToken).not.toBe(pair.refreshToken);
    await refresh(pair.refreshToken).expect(401);
    await refresh(next.refreshToken).expect(200);
  });
  it('rejects an expired refresh token', async () => {
    const pair = await login();
    await db.manager.update(
      RefreshToken,
      { tokenHash: hash(pair.refreshToken) },
      { expiresAt: new Date(0) },
    );
    await refresh(pair.refreshToken).expect(401);
  });
  it('keeps sessions independent and restricts logout to the owner', async () => {
    const a = await login(),
      b = await login(),
      c = await login(second);
    const logout = (access: string) =>
      request(server)
        .post('/auth/logout')
        .auth(access, { type: 'bearer' })
        .send({ refreshToken: a.refreshToken });
    await logout(c.accessToken).expect(404);
    await logout(a.accessToken).expect(204, '');
    await refresh(a.refreshToken).expect(401);
    await refresh(b.refreshToken).expect(200);
    await refresh(c.refreshToken).expect(200);
  });
  it('binds the booking to the caller, limits reads and allows admin cancellation', async () => {
    const a = await login(),
      b = await login(second),
      root = await login(admin);
    const { showingId } = await db.manager.findOneOrFail(Booking, {
      where: {},
    });
    const result = await request(server)
      .post('/showings/' + showingId + '/bookings')
      .auth(a.accessToken, { type: 'bearer' })
      .send({ userId: other.id, seats: [{ row: 2, seat: 2 }] })
      .expect(201);
    const booking = result.body as Booking;
    expect(
      (await db.manager.findOneByOrFail(Booking, { id: booking.id })).userId,
    ).toBe(visitor.id);
    const mine = await request(server)
      .get('/bookings/my')
      .auth(a.accessToken, { type: 'bearer' })
      .expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body).toMatchObject([
      {
        id: booking.id,
        showing: {
          id: showingId,
          filmTitle: expect.any(String) as string,
          hallName: expect.any(String) as string,
        },
      },
    ]);
    expect(mine.text).not.toMatch(/password|tokenHash/i);
    await request(server)
      .get('/bookings/my')
      .auth(b.accessToken, { type: 'bearer' })
      .expect(200, []);
    const cancel = (token: string) =>
      request(server)
        .delete('/bookings/' + booking.id)
        .auth(token, { type: 'bearer' });
    await cancel(b.accessToken).expect(403);
    await cancel(root.accessToken).expect(204);
    await cancel(a.accessToken).expect(404);
  });
  it('documents every access rule and error in Swagger', async () => {
    const doc = (await request(server).get('/docs-json').expect(200))
      .body as OpenAPIObject;
    expect(doc.components?.securitySchemes?.bearer).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
    const restricted = [
      'post /films',
      'patch /films/{id}',
      'delete /films/{id}',
      'post /halls',
      'delete /halls/{id}',
      'get /bookings',
      'post /showings',
      'get /showings/{id}/bookings',
    ];
    const personal = [
      'post /auth/logout',
      'get /auth/me',
      'get /bookings/my',
      'post /showings/{id}/bookings',
      'delete /bookings/{id}',
    ];
    const protectedRoutes: string[] = [];
    for (const [path, item] of Object.entries(doc.paths)) {
      for (const method of ['get', 'post', 'patch', 'delete'] as const) {
        const op = item[method];
        if (!op?.security?.length) continue;
        const route = method + ' ' + path;
        protectedRoutes.push(route);
        expect(op.security).toEqual([{ bearer: [] }]);
        expect(op.responses['401']).toBeDefined();
        if (restricted.includes(route) || route === 'delete /bookings/{id}')
          expect(op.responses['403']).toBeDefined();
      }
    }
    expect(protectedRoutes.sort()).toEqual([...restricted, ...personal].sort());
  });
  it('rejects invalid secret and TTL values', () => {
    for (const [key, value] of [
      ['JWT_SECRET', 'short'],
      ['ACCESS_TTL_MINUTES', '0'],
      ['REFRESH_TTL_DAYS', '-1'],
    ]) {
      expect(() =>
        validateEnvironment({ ...process.env, [key]: value }),
      ).toThrow(key);
    }
  });
});
