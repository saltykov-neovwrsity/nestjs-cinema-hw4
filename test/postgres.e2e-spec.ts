import { Film as FilmEntity } from '../src/films/entities/film.entity';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';
import { validateEnvironment } from '../src/config/environment';
import { seedDatabase } from '../src/database/seed-data';
import { resetDatabase, adminClient, adminConfig } from './database';
import type { Film, Hall, Showing } from '../src/common/models';

describe('PostgreSQL integration', () => {
  let app: INestApplication;
  let database: DataSource;
  let client: Awaited<ReturnType<typeof adminClient>>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    database = app.get(DataSource);
  });
  beforeEach(async () => {
    await resetDatabase(database);
    client = await adminClient(app);
  });
  afterAll(async () => {
    await app.close();
  });

  async function fixtures() {
    const film = (
      await client
        .post('/films')
        .send({ title: 'Film', durationMinutes: 100, releaseYear: 2026 })
        .expect(201)
    ).body as Film;
    const hall = (
      await client
        .post('/halls')
        .send({ name: 'Hall', rows: 3, seatsPerRow: 5 })
        .expect(201)
    ).body as Hall;
    const showing = (
      await client
        .post('/showings')
        .send({
          filmId: film.id,
          hallId: hall.id,
          startsAt: new Date(Date.now() + 86400000).toISOString(),
          price: 100,
        })
        .expect(201)
    ).body as Showing;
    return { film, hall, showing };
  }

  it('rejects missing or invalid database configuration without disclosing credentials', () => {
    expect(() => validateEnvironment({})).toThrow('DB_HOST');
    expect(() =>
      validateEnvironment({
        DB_HOST: 'localhost',
        DB_PORT: 'bad',
        DB_USER: 'user',
        DB_PASSWORD: 'secret-value',
        DB_NAME: 'db',
      }),
    ).toThrow('DB_PORT');
    try {
      validateEnvironment({ DB_PASSWORD: '' });
    } catch (error) {
      expect((error as Error).message).not.toContain('secret-value');
    }
  });

  it('rolls both migrations back and recreates all seven tables from an empty schema', async () => {
    await database.undoLastMigration();
    expect(
      await database.query(
        "SELECT to_regclass('users') AS users, to_regclass('refresh_tokens') AS tokens",
      ),
    ).toEqual([{ users: null, tokens: null }]);
    expect(
      await database.query(
        "SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='user_id'",
      ),
    ).toEqual([]);
    await database.undoLastMigration();
    const absent: { table: string | null }[] = await database.query(
      "SELECT to_regclass('public.films')::text AS table",
    );
    expect(absent[0].table).toBeNull();
    await database.runMigrations();
    const tables: { table_name: string }[] = await database.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('films','halls','showings','bookings','booking_seats','users','refresh_tokens')",
    );
    expect(tables).toHaveLength(7);
    const differences = await database.driver.createSchemaBuilder().log();
    expect(differences.upQueries).toEqual([]);
    const defaults: { column_default: string }[] = await database.query(
      "SELECT column_default FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'id' AND table_name IN ('films','halls','showings','bookings','booking_seats','users','refresh_tokens')",
    );
    expect(defaults).toHaveLength(7);
    expect(
      defaults.every((column) =>
        column.column_default.includes('gen_random_uuid'),
      ),
    ).toBe(true);
  });

  it('seeds the database idempotently, including concurrent runs', async () => {
    await resetDatabase(database);
    await seedDatabase(database, adminConfig);
    await Promise.all([
      seedDatabase(database, adminConfig),
      seedDatabase(database, adminConfig),
    ]);
    const counts: Record<string, number> = {};
    for (const table of [
      'films',
      'halls',
      'showings',
      'bookings',
      'booking_seats',
      'users',
      'refresh_tokens',
    ]) {
      const result: { count: number }[] = await database.query(
        `SELECT count(*)::int AS count FROM ${table}`,
      );
      counts[table] = result[0].count;
    }
    expect(counts).toEqual({
      films: 2,
      halls: 2,
      showings: 4,
      bookings: 1,
      booking_seats: 2,
      users: 1,
      refresh_tokens: 0,
    });
    const dates: { count: number }[] = await database.query(
      "SELECT count(DISTINCT (starts_at AT TIME ZONE 'UTC')::date)::int AS count FROM showings",
    );
    expect(dates[0].count).toBe(4);
  });

  it('paginates and sorts in SQL, keeps a stable id tie-break, counts filtered records and returns empty pages', async () => {
    const { film, hall } = await fixtures();
    const date = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    const created: Showing[] = [];
    for (const time of ['20:00', '10:00', '10:00', '16:00']) {
      created.push(
        (
          await client
            .post('/showings')
            .send({
              filmId: film.id,
              hallId: hall.id,
              startsAt: `${date}T${time}Z`,
              price: 100,
            })
            .expect(201)
        ).body as Showing,
      );
    }
    const query = { filmId: film.id, date, page: 1, limit: 2, sort: 'desc' };
    const first = await client.get('/showings').query(query).expect(200);
    expect(first.body).toMatchObject({ total: 4, page: 1, limit: 2 });
    expect(
      (first.body as { items: { id: string }[] }).items.map((item) => item.id),
    ).toEqual([created[0].id, created[3].id]);
    const second = await client
      .get('/showings')
      .query({ ...query, page: 2 })
      .expect(200);
    expect(
      (second.body as { items: { id: string }[] }).items.map((item) => item.id),
    ).toEqual([created[1].id, created[2].id].sort());
    await client
      .get('/showings')
      .query({ ...query, page: 3 })
      .expect(200)
      .expect({ items: [], total: 4, page: 3, limit: 2 });
    const statements: string[] = [];
    const logger = jest
      .spyOn(database.logger, 'logQuery')
      .mockImplementation((text: string) => {
        statements.push(text);
      });
    await client
      .get('/showings')
      .query({ ...query, limit: 1 })
      .expect(200);
    logger.mockRestore();
    const selects = statements.filter((text) => /^SELECT/i.test(text));
    expect(selects.length).toBeLessThanOrEqual(3);
    expect(selects.some((text) => /LIMIT 1/i.test(text))).toBe(true);
    expect(
      selects.some(
        (text) => /JOIN "films"/i.test(text) && /JOIN "halls"/i.test(text),
      ),
    ).toBe(true);
  });

  it.each([
    ['page', '0'],
    ['page', '-1'],
    ['page', '1.5'],
    ['page', 'abc'],
    ['limit', '0'],
    ['limit', '101'],
    ['limit', '1.5'],
    ['limit', 'abc'],
    ['sort', 'newest'],
    ['sort', 'ASC'],
  ])(
    'rejects invalid %s=%s with the common error shape',
    async (key, value) => {
      const response = await client
        .get('/showings')
        .query({ [key]: value })
        .expect(400);
      expect(response.body).toMatchObject({
        statusCode: 400,
        path: expect.stringContaining('/showings') as string,
      });
      expect(response.body).toHaveProperty('message');
      expect(response.body).not.toHaveProperty('error');
    },
  );

  it('rolls back a conflicting multi-seat booking, including the parent booking, and the unique index protects direct writes', async () => {
    const { showing } = await fixtures();
    const booking = await client
      .post(`/showings/${showing.id}/bookings`)
      .send({ seats: [{ row: 1, seat: 1 }] })
      .expect(201);
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send({
        seats: [
          { row: 2, seat: 1 },
          { row: 1, seat: 1 },
        ],
      })
      .expect(409);
    const counts: { bookings: number; seats: number }[] = await database.query(
      'SELECT (SELECT count(*)::int FROM bookings) AS bookings, (SELECT count(*)::int FROM booking_seats) AS seats',
    );
    expect(counts[0]).toEqual({ bookings: 1, seats: 1 });
    await expect(
      database.query(
        'INSERT INTO booking_seats (booking_id, showing_id, row, seat, position) VALUES ($1, $2, 1, 1, 1)',
        [(booking.body as { id: string }).id, showing.id],
      ),
    ).rejects.toMatchObject({
      driverError: {
        code: '23505',
        constraint: 'UQ_booking_seats_showing_row_seat',
      },
    });
    expect(
      JSON.stringify(
        (
          await client
            .post(`/showings/${showing.id}/bookings`)
            .send({ seats: [{ row: 1, seat: 1 }] })
            .expect(409)
        ).body,
      ),
    ).not.toMatch(/23505|duplicate key|UQ_booking_seats/);
    await client
      .delete(`/bookings/${(booking.body as { id: string }).id}`)
      .expect(204);
    const remaining: { count: number }[] = await database.query(
      'SELECT count(*)::int AS count FROM booking_seats',
    );
    expect(remaining[0].count).toBe(0);
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send({ seats: [{ row: 1, seat: 1 }] })
      .expect(201);
  });

  it('allows exactly one concurrent multi-seat booking without orphan records', async () => {
    const { showing } = await fixtures();
    const results = await Promise.all([
      client.post(`/showings/${showing.id}/bookings`).send({
        seats: [
          { row: 1, seat: 1 },
          { row: 1, seat: 2 },
        ],
      }),
      client.post(`/showings/${showing.id}/bookings`).send({
        seats: [
          { row: 1, seat: 2 },
          { row: 1, seat: 1 },
        ],
      }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const counts: { bookings: number; seats: number }[] = await database.query(
      'SELECT (SELECT count(*)::int FROM bookings) AS bookings, (SELECT count(*)::int FROM booking_seats) AS seats',
    );
    expect(counts[0]).toEqual({ bookings: 1, seats: 2 });
  });

  it('persists records across independent connections and preserves submitted seat order', async () => {
    const { showing } = await fixtures();
    const seats = [
      { row: 2, seat: 3 },
      { row: 1, seat: 1 },
    ];
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send({ seats })
      .expect(201);
    const independent = new DataSource(database.options);
    await independent.initialize();
    try {
      const saved: { row: number; seat: number }[] = await independent.query(
        'SELECT row, seat FROM booking_seats ORDER BY position',
      );
      expect(saved).toEqual(seats);
    } finally {
      await independent.destroy();
    }
    const restored = (await client.get('/bookings').expect(200)).body as {
      seats: typeof seats;
    }[];
    expect(restored[0].seats).toEqual(seats);
  });

  it('maps unexpected errors to a generic 500 with the request path', async () => {
    const repository = database.getRepository(FilmEntity);
    const find = jest
      .spyOn(repository, 'find')
      .mockRejectedValueOnce(new Error('private database details'));
    const response = await client.get('/films').expect(500);
    find.mockRestore();
    expect(response.body).toEqual({
      statusCode: 500,
      message: 'Internal server error',
      path: '/films',
    });
    await client.get('/films/' + randomUUID()).expect(404);
  });
});
