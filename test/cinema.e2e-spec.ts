import { DataSource } from 'typeorm';
import { resetDatabase, adminClient } from './database';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';

import { AppModule } from '../src/app.module';
import type { Booking, Film, Hall, Seat, Showing } from '../src/common/models';
import { configureApp } from '../src/setup';
import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';

describe('Cinema API', () => {
  let app: INestApplication;
  let client: Awaited<ReturnType<typeof adminClient>>;
  let film: Film;
  let hall: Hall;
  let showing: Showing;
  const missingId = randomUUID();
  const future = () => new Date(Date.now() + 7 * 86400000).toISOString();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(async () => {
    await resetDatabase(app.get(DataSource));
    client = await adminClient(app);
    film = (
      await client
        .post('/films')
        .send({
          title: 'Interstellar',
          durationMinutes: 169,
          releaseYear: 2014,
        })
        .expect(201)
    ).body as Film;
    hall = (
      await client
        .post('/halls')
        .send({ name: 'Blue', rows: 3, seatsPerRow: 5 })
        .expect(201)
    ).body as Hall;
    showing = (
      await client
        .post('/showings')
        .send({
          filmId: film.id,
          hallId: hall.id,
          startsAt: future(),
          price: 12500,
        })
        .expect(201)
    ).body as Showing;
  });

  afterAll(async () => {
    await app.close();
  });

  it('covers CRUD, private inputs, seat layout, dependencies and empty 204 bodies', async () => {
    await client.get('/films').expect(200).expect([film]);
    await client.get(`/films/${film.id}`).expect(200).expect(film);
    const patched = await client
      .patch(`/films/${film.id}`)
      .send({ title: 'Updated', id: missingId })
      .expect(200);
    expect(patched.body).toEqual({ ...film, title: 'Updated' });
    const created = await client
      .post('/films')
      .send({
        title: 'Temporary',
        durationMinutes: 90,
        releaseYear: 2026,
        ignored: true,
        id: missingId,
      })
      .expect(201);
    expect(created.body).not.toHaveProperty('ignored');
    expect((created.body as Film).id).not.toBe(missingId);
    expect(
      (await client.delete(`/films/${(created.body as Film).id}`).expect(204))
        .text,
    ).toBe('');
    await client.get(`/films/${(created.body as Film).id}`).expect(404);
    await client.get('/halls').expect(200).expect([hall]);
    const layout = await client.get(`/halls/${hall.id}`).expect(200);
    const seats = (layout.body as Hall & { seats: Seat[] }).seats;
    expect(seats).toHaveLength(15);
    expect(seats[0]).toEqual({ row: 1, seat: 1 });
    expect(seats[14]).toEqual({ row: 3, seat: 5 });
    await client.delete(`/films/${film.id}`).expect(409);
    await client.delete(`/halls/${hall.id}`).expect(409);
    const temporaryHall = (
      await client
        .post('/halls')
        .send({ name: 'Temporary', rows: 1, seatsPerRow: 1 })
        .expect(201)
    ).body as Hall;
    expect(
      (await client.delete(`/halls/${temporaryHall.id}`).expect(204)).text,
    ).toBe('');
    await client.get(`/halls/${temporaryHall.id}`).expect(404);
    await client
      .post('/halls')
      .send({ name: hall.name, rows: 1, seatsPerRow: 1 })
      .expect(409);
  });

  it('books atomically, keeps showings independent, cancels and releases seats', async () => {
    await client.get('/bookings').expect(200).expect([]);
    await client.get(`/showings/${showing.id}/bookings`).expect(200).expect([]);
    const booking = (
      await client
        .post(`/showings/${showing.id}/bookings`)
        .send({
          seats: [
            { row: 1, seat: 1 },
            { row: 1, seat: 2 },
          ],
        })
        .expect(201)
    ).body as Booking;
    expect(booking.totalPrice).toBe(25000);
    expect(booking.showingId).toBe(showing.id);
    await client.get('/bookings').expect(200).expect([booking]);
    await client
      .get(`/showings/${showing.id}/bookings`)
      .expect(200)
      .expect([booking]);
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send({
        seats: [
          { row: 2, seat: 1 },
          { row: 1, seat: 1 },
        ],
      })
      .expect(409);
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send({
        seats: [
          { row: 2, seat: 1 },
          { row: 4, seat: 1 },
        ],
      })
      .expect(400);
    const seats = (
      await client.get(`/showings/${showing.id}/seats`).expect(200)
    ).body as (Seat & { isBooked: boolean })[];
    expect(seats).toHaveLength(15);
    expect(seats.filter((seat) => seat.isBooked)).toHaveLength(2);
    expect(
      seats.find((seat) => seat.row === 2 && seat.seat === 1)?.isBooked,
    ).toBe(false);
    const other = (
      await client
        .post('/showings')
        .send({
          filmId: film.id,
          hallId: hall.id,
          startsAt: future(),
          price: 5000,
        })
        .expect(201)
    ).body as Showing;
    await client
      .post(`/showings/${other.id}/bookings`)
      .send({ seats: [{ row: 1, seat: 1 }] })
      .expect(201);
    expect(
      (await client.delete(`/bookings/${booking.id}`).expect(204)).text,
    ).toBe('');
    const freed = (
      await client.get(`/showings/${showing.id}/seats`).expect(200)
    ).body as (Seat & { isBooked: boolean })[];
    expect(freed.every((seat) => !seat.isBooked)).toBe(true);
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send({ seats: booking.seats })
      .expect(201);
    await client.delete(`/bookings/${booking.id}`).expect(404);
  });

  it('allows exactly one of two competing booking requests', async () => {
    const responses = await Promise.all(
      [1, 2].map(() =>
        client
          .post(`/showings/${showing.id}/bookings`)
          .send({ seats: [{ row: 1, seat: 1 }] }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
  });

  it('filters by both conditions, uses UTC and sorts ties by id', async () => {
    const date = new Date(Date.now() + 10 * 86400000)
      .toISOString()
      .slice(0, 10);
    const otherFilm = (
      await client
        .post('/films')
        .send({ title: 'Other', durationMinutes: 90, releaseYear: 2025 })
        .expect(201)
    ).body as Film;
    const create = async (filmId: string, startsAt: string) =>
      (
        await client
          .post('/showings')
          .send({ filmId, hallId: hall.id, startsAt, price: 100 })
          .expect(201)
      ).body as Showing;
    const late = await create(film.id, `${date}T20:00:00Z`);
    const early1 = await create(film.id, `${date}T03:00:00+03:00`);
    const early2 = await create(film.id, `${date}T00:00:00Z`);
    await create(otherFilm.id, `${date}T10:00:00Z`);
    await create(film.id, `${date}T00:30:00+03:00`); // preceding UTC day
    const result = (
      await client.get('/showings').query({ filmId: film.id, date }).expect(200)
    ).body as { items: { id: string; filmTitle: string; hallName: string }[] };
    expect(result.items.map((item) => item.id)).toEqual([
      ...[early1.id, early2.id].sort(),
      late.id,
    ]);
    for (const item of result.items) {
      expect(item.filmTitle).toBe(film.title);
      expect(item.hallName).toBe(hall.name);
      expect(item).not.toHaveProperty('filmId');
      expect(item).not.toHaveProperty('hallId');
    }
    await client.get(`/showings/${late.id}`).expect(200).expect({
      id: late.id,
      startsAt: late.startsAt,
      price: 100,
      filmTitle: film.title,
      hallName: hall.name,
    });
    expect(
      (await client.get('/showings').query({ date }).expect(200)).body as {
        items: Showing[];
      },
    ).toHaveProperty('items.length', 4);
    expect(
      (
        await client
          .get('/showings')
          .query({ filmId: otherFilm.id })
          .expect(200)
      ).body as { items: Showing[] },
    ).toHaveProperty('items.length', 1);
    await client
      .get('/showings')
      .query({ filmId: missingId })
      .expect(200)
      .expect({ items: [], total: 0, page: 1, limit: 20 });
  });

  it.each([
    {},
    { title: 12, durationMinutes: 90, releaseYear: 2026 },
    { title: 'Film', durationMinutes: 0, releaseYear: 2026 },
    { title: 'Film', durationMinutes: 1.5, releaseYear: 2026 },
    { title: 'Film', durationMinutes: '90', releaseYear: 2026 },
    { title: 'Film', durationMinutes: 90, releaseYear: '2026' },
  ])('rejects malformed films %j', async (body) => {
    await client.post('/films').send(body).expect(400);
  });

  it.each([{ title: null }, { durationMinutes: '90' }, { releaseYear: null }])(
    'rejects invalid partial update %j',
    async (body) => {
      await client.patch(`/films/${film.id}`).send(body).expect(400);
    },
  );

  it.each([
    {},
    { name: 5, rows: 1, seatsPerRow: 1 },
    { name: 'X', rows: 0, seatsPerRow: 1 },
    { name: 'X', rows: 1.5, seatsPerRow: 1 },
    { name: 'X', rows: 1, seatsPerRow: '5' },
  ])('rejects malformed halls %j', async (body) => {
    await client.post('/halls').send(body).expect(400);
  });

  it.each([
    {},
    { seats: [] },
    { seats: [{ row: 1 }] },
    { seats: [null] },
    { seats: [[{ row: 1, seat: 1 }]] },
    { seats: [1] },
    { seats: [{ row: '1', seat: 1 }] },
    { seats: [{ row: 0, seat: 1 }] },
    { seats: [{ row: 1.5, seat: 1 }] },
    { seats: [{ row: 4, seat: 1 }] },
    { seats: [{ row: 1, seat: 6 }] },
    {
      seats: [
        { row: 1, seat: 1 },
        { row: 1, seat: 1 },
      ],
    },
  ])('rejects malformed or out-of-range seats %j', async (body) => {
    await client
      .post(`/showings/${showing.id}/bookings`)
      .send(body)
      .expect(400);
    await client.get('/bookings').expect(200).expect([]);
  });

  it.each([
    '2026-2-01',
    '2026-02-30',
    '2026-13-01',
    'tomorrow',
    '2026-01-01T00:00:00Z',
    '',
  ])('rejects invalid date filter %s', async (date) => {
    await client.get('/showings').query({ date }).expect(400);
  });

  it.each(['T18:00Z', 'T21:00+03:00', 'T18:00:00.123Z', 'T18:00:00'])(
    'accepts ISO 8601 showing dates ending in %s',
    async (time) => {
      const date = new Date(Date.now() + 10 * 86400000)
        .toISOString()
        .slice(0, 10);
      const startsAt = `${date}${time}`;
      const response = await client
        .post('/showings')
        .send({
          filmId: film.id,
          hallId: hall.id,
          startsAt,
          price: 12500,
        })
        .expect(201);
      expect((response.body as Showing).startsAt).toBe(
        new Date(startsAt).toISOString(),
      );
    },
  );

  it('reports showing validation failures with the relevant field or record', async () => {
    const valid = {
      filmId: film.id,
      hallId: hall.id,
      startsAt: future(),
      price: 100,
    };
    const cases = [
      { body: { ...valid, filmId: missingId }, reason: 'Film' },
      { body: { ...valid, hallId: missingId }, reason: 'Hall' },
      {
        body: { ...valid, startsAt: '2020-01-01T00:00:00Z' },
        reason: 'startsAt',
      },
      {
        body: { ...valid, startsAt: '2099-02-30T00:00:00Z' },
        reason: 'startsAt',
      },
      { body: { ...valid, startsAt: 'invalid' }, reason: 'startsAt' },
      {
        body: { ...valid, startsAt: '2099-06-15T25:00Z' },
        reason: 'startsAt',
      },
      { body: { ...valid, startsAt: '2099-06-15T18:60Z' }, reason: 'startsAt' },
      {
        body: { ...valid, startsAt: '2099-06-15T18:00+25:00' },
        reason: 'startsAt',
      },
      { body: { ...valid, startsAt: '2020-01-01T18:00Z' }, reason: 'startsAt' },
      { body: { ...valid, price: 0 }, reason: 'price' },
      { body: { ...valid, price: 1.5 }, reason: 'price' },
      { body: { ...valid, price: '100' }, reason: 'price' },
      {
        body: { hallId: hall.id, startsAt: future(), price: 100 },
        reason: 'filmId',
      },
    ];
    for (const test of cases) {
      const response = await client
        .post('/showings')
        .send(test.body)
        .expect(400);
      expect(JSON.stringify(response.body)).toContain(test.reason);
    }
  });

  it('returns 404 for missing entities on every applicable route', async () => {
    for (const path of [
      `/films/${missingId}`,
      `/halls/${missingId}`,
      `/showings/${missingId}`,
      `/showings/${missingId}/seats`,
      `/showings/${missingId}/bookings`,
    ]) {
      await client.get(path).expect(404);
    }
    for (const path of [
      `/films/${missingId}`,
      `/halls/${missingId}`,
      `/bookings/${missingId}`,
    ]) {
      await client.delete(path).expect(404);
    }
    await client
      .patch(`/films/${missingId}`)
      .send({ title: 'Missing' })
      .expect(404);
    await client
      .post(`/showings/${missingId}/bookings`)
      .send({ seats: [{ row: 1, seat: 1 }] })
      .expect(404);
    await client.get('/films/invalid').expect(400);
  });

  it('documents response shapes, nested seats, errors and empty 204 responses for all 23 operations', async () => {
    await client.get('/docs').expect(200);
    const response = await client.get('/docs-json').expect(200);
    const document = response.body as OpenAPIObject;
    const methods = [
      'get',
      'put',
      'post',
      'delete',
      'options',
      'head',
      'patch',
      'trace',
    ] as const;
    const operationCount = Object.values(document.paths).reduce(
      (count, path) =>
        count + methods.filter((method) => path[method] !== undefined).length,
      0,
    );
    expect(operationCount).toBe(23);
    const contracts = [
      ['/auth/register', 'post', '201', 'UserResponseDto', false],
      ['/auth/login', 'post', '200', 'TokenPairDto', false],
      ['/auth/refresh', 'post', '200', 'TokenPairDto', false],
      ['/auth/logout', 'post', '204', undefined, false],
      ['/auth/me', 'get', '200', 'UserResponseDto', false],
      ['/bookings/my', 'get', '200', 'MyBookingResponseDto', true],
      ['/films', 'post', '201', 'FilmResponseDto', false],
      ['/films', 'get', '200', 'FilmResponseDto', true],
      ['/films/{id}', 'get', '200', 'FilmResponseDto', false],
      ['/films/{id}', 'patch', '200', 'FilmResponseDto', false],
      ['/films/{id}', 'delete', '204', undefined, false],
      ['/halls', 'post', '201', 'HallResponseDto', false],
      ['/halls', 'get', '200', 'HallResponseDto', true],
      ['/halls/{id}', 'get', '200', 'HallWithSeatsResponseDto', false],
      ['/halls/{id}', 'delete', '204', undefined, false],
      ['/showings', 'post', '201', 'ShowingResponseDto', false],
      ['/showings', 'get', '200', 'ShowingsPageResponseDto', false],
      ['/showings/{id}', 'get', '200', 'ShowingDetailsResponseDto', false],
      [
        '/showings/{id}/seats',
        'get',
        '200',
        'SeatAvailabilityResponseDto',
        true,
      ],
      ['/showings/{id}/bookings', 'post', '201', 'BookingResponseDto', false],
      ['/showings/{id}/bookings', 'get', '200', 'BookingResponseDto', true],
      ['/bookings', 'get', '200', 'BookingResponseDto', true],
      ['/bookings/{id}', 'delete', '204', undefined, false],
    ] as const;
    for (const [path, method, status, name, isArray] of contracts) {
      const responses = document.paths[path][method]?.responses;
      expect(responses).toBeDefined();
      const success = responses?.[status];
      expect(success).toBeDefined();
      if (status === '204') {
        expect(success).not.toHaveProperty('content');
      } else {
        expect(success).toHaveProperty(
          'content.application/json.schema',
          isArray
            ? { type: 'array', items: { $ref: `#/components/schemas/${name}` } }
            : { $ref: `#/components/schemas/${name}` },
        );
      }
      for (const [code, error] of Object.entries(responses ?? {})) {
        if (code.startsWith('4')) {
          expect(error).toHaveProperty('content.application/json.schema', {
            $ref: '#/components/schemas/HttpErrorResponseDto',
          });
        }
      }
    }
    function schema(name: string): SchemaObject {
      const result = document.components?.schemas?.[name];
      expect(result).toBeDefined();
      expect(result).not.toHaveProperty('$ref');
      return result as SchemaObject;
    }
    const expectedFields = {
      UserResponseDto: ['id', 'email', 'role'],
      TokenPairDto: ['accessToken', 'refreshToken'],
      MyBookingResponseDto: [
        'id',
        'showingId',
        'seats',
        'totalPrice',
        'showing',
      ],
      FilmResponseDto: ['id', 'title', 'durationMinutes', 'releaseYear'],
      HallResponseDto: ['id', 'name', 'rows', 'seatsPerRow'],
      HallWithSeatsResponseDto: ['id', 'name', 'rows', 'seatsPerRow', 'seats'],
      ShowingResponseDto: ['id', 'filmId', 'hallId', 'startsAt', 'price'],
      ShowingDetailsResponseDto: [
        'id',
        'filmTitle',
        'hallName',
        'startsAt',
        'price',
      ],
      SeatResponseDto: ['row', 'seat'],
      SeatAvailabilityResponseDto: ['row', 'seat', 'isBooked'],
      BookingResponseDto: ['id', 'showingId', 'seats', 'totalPrice'],
      ShowingsPageResponseDto: ['items', 'total', 'page', 'limit'],
      HttpErrorResponseDto: ['statusCode', 'message', 'path'],
    };
    for (const [name, fields] of Object.entries(expectedFields)) {
      expect(Object.keys(schema(name).properties ?? {}).sort()).toEqual(
        [...fields].sort(),
      );
      expect([...(schema(name).required ?? [])].sort()).toEqual(
        [...fields].sort(),
      );
    }
    for (const name of ['HallWithSeatsResponseDto', 'BookingResponseDto']) {
      expect(schema(name).properties?.seats).toMatchObject({
        type: 'array',
        items: { $ref: '#/components/schemas/SeatResponseDto' },
      });
    }
    expect(
      schema('SeatAvailabilityResponseDto').properties?.isBooked,
    ).toMatchObject({ type: 'boolean' });
    expect(schema('ShowingResponseDto').properties?.startsAt).toMatchObject({
      type: 'string',
      format: 'date-time',
    });
    expect(schema('HttpErrorResponseDto').properties?.message).toHaveProperty(
      'oneOf',
      [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    );
  });
});
