import { User } from '../auth/entities/user.entity';
import { RefreshToken } from '../auth/entities/refresh-token.entity';
import { AddAuthentication1797600000000 } from './migrations/1797600000000-AddAuthentication';
import type { ConfigService } from '@nestjs/config';
import type { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import { CreateCinemaSchema1790000000000 } from './migrations/1790000000000-CreateCinemaSchema';
import type { EnvironmentVariables } from '../config/environment';
import { Film } from '../films/entities/film.entity';
import { Hall } from '../halls/entities/hall.entity';
import { Showing } from '../showings/entities/showing.entity';
import { Booking } from '../showings/entities/booking.entity';
import { BookingSeat } from '../showings/entities/booking-seat.entity';

export function databaseOptions(
  config: ConfigService<EnvironmentVariables, true>,
): PostgresConnectionOptions {
  return {
    type: 'postgres',
    host: config.get('DB_HOST', { infer: true }),
    port: config.get('DB_PORT', { infer: true }),
    username: config.get('DB_USER', { infer: true }),
    password: config.get('DB_PASSWORD', { infer: true }),
    database: config.get('DB_NAME', { infer: true }),
    entities: [Film, Hall, Showing, Booking, BookingSeat, User, RefreshToken],
    migrations: [
      CreateCinemaSchema1790000000000,
      AddAuthentication1797600000000,
    ],
    synchronize: false,
    migrationsRun: false,
    uuidExtension: 'pgcrypto',
    installExtensions: false,
  };
}
