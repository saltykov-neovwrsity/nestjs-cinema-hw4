import * as bcrypt from 'bcrypt';
import { User } from '../auth/entities/user.entity';
import { Role } from '../auth/role';
import type { EnvironmentVariables } from '../config/environment';
import type { DataSource } from 'typeorm';
import { Film } from '../films/entities/film.entity';
import { Hall } from '../halls/entities/hall.entity';
import { Showing } from '../showings/entities/showing.entity';
import { Booking } from '../showings/entities/booking.entity';
import { BookingSeat } from '../showings/entities/booking-seat.entity';

function seedId(value: number): string {
  return '00000000-0000-4000-8000-' + value.toString().padStart(12, '0');
}

export async function seedDatabase(
  dataSource: DataSource,
  config: Pick<EnvironmentVariables, 'ADMIN_EMAIL' | 'ADMIN_PASSWORD'>,
): Promise<void> {
  await dataSource.transaction(async (manager) => {
    // Serialize repeated seed runs; deterministic IDs keep the dataset idempotent.
    await manager.query('SELECT pg_advisory_xact_lock(20261218)');
    const email = config.ADMIN_EMAIL.toLowerCase();
    let admin = await manager.findOneBy(User, { email });
    if (admin && admin.role !== Role.Admin)
      throw new Error('ADMIN_EMAIL belongs to a regular user');
    if (!admin) {
      const passwordHash = await bcrypt.hash(config.ADMIN_PASSWORD, 12);
      admin = await manager.save(
        User,
        manager.create(User, { email, passwordHash, role: Role.Admin }),
      );
    }
    await manager
      .createQueryBuilder()
      .insert()
      .into(Film)
      .values([
        {
          id: seedId(101),
          title: 'Інтерстеллар',
          durationMinutes: 169,
          releaseYear: 2014,
        },
        {
          id: seedId(102),
          title: 'Дюна: Частина друга',
          durationMinutes: 166,
          releaseYear: 2024,
        },
      ])
      .orIgnore()
      .execute();
    await manager
      .createQueryBuilder()
      .insert()
      .into(Hall)
      .values([
        { id: seedId(201), name: 'Демо IMAX', rows: 6, seatsPerRow: 10 },
        { id: seedId(202), name: 'Демо камерний', rows: 3, seatsPerRow: 5 },
      ])
      .orIgnore()
      .execute();
    const firstDay = new Date(Date.now() + 86400000);
    firstDay.setUTCHours(18, 0, 0, 0);
    await manager
      .createQueryBuilder()
      .insert()
      .into(Showing)
      .values([
        {
          id: seedId(301),
          filmId: seedId(101),
          hallId: seedId(201),
          startsAt: firstDay,
          price: 22500,
        },
        {
          id: seedId(302),
          filmId: seedId(102),
          hallId: seedId(201),
          startsAt: new Date(firstDay.getTime() + 86400000),
          price: 25000,
        },
        {
          id: seedId(303),
          filmId: seedId(101),
          hallId: seedId(202),
          startsAt: new Date(firstDay.getTime() + 2 * 86400000),
          price: 15000,
        },
        {
          id: seedId(304),
          filmId: seedId(102),
          hallId: seedId(202),
          startsAt: new Date(firstDay.getTime() + 3 * 86400000),
          price: 17500,
        },
      ])
      .orIgnore()
      .execute();
    await manager
      .createQueryBuilder()
      .insert()
      .into(Booking)
      .values({
        id: seedId(401),
        userId: admin.id,
        showingId: seedId(301),
        totalPrice: 45000,
      })
      .orIgnore()
      .execute();
    await manager
      .createQueryBuilder()
      .insert()
      .into(BookingSeat)
      .values([
        {
          id: seedId(501),
          bookingId: seedId(401),
          showingId: seedId(301),
          row: 1,
          seat: 2,
          position: 0,
        },
        {
          id: seedId(502),
          bookingId: seedId(401),
          showingId: seedId(301),
          row: 1,
          seat: 1,
          position: 1,
        },
      ])
      .orIgnore()
      .execute();
  });
}
