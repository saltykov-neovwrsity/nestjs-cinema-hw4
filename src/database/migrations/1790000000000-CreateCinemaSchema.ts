import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCinemaSchema1790000000000 implements MigrationInterface {
  name = 'CreateCinemaSchema1790000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE TABLE films (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        title varchar NOT NULL,
        duration_minutes integer NOT NULL,
        release_year integer NOT NULL,
        CONSTRAINT "CHK_films_duration" CHECK (duration_minutes > 0),
        CONSTRAINT "CHK_films_year" CHECK (release_year > 0)
      );
      CREATE TABLE halls (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar NOT NULL,
        rows integer NOT NULL,
        seats_per_row integer NOT NULL,
        CONSTRAINT "CHK_halls_rows" CHECK (rows > 0),
        CONSTRAINT "CHK_halls_seats" CHECK (seats_per_row > 0)
      );
      CREATE UNIQUE INDEX "UQ_halls_name" ON halls (name);
      CREATE TABLE showings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        film_id uuid NOT NULL,
        hall_id uuid NOT NULL,
        starts_at timestamptz NOT NULL,
        price integer NOT NULL,
        CONSTRAINT "CHK_showings_price" CHECK (price > 0),
        CONSTRAINT "FK_showings_film" FOREIGN KEY (film_id) REFERENCES films(id) ON DELETE RESTRICT,
        CONSTRAINT "FK_showings_hall" FOREIGN KEY (hall_id) REFERENCES halls(id) ON DELETE RESTRICT
      );
      CREATE INDEX "IDX_showings_starts_id" ON showings (starts_at, id);
      CREATE INDEX "IDX_showings_film" ON showings (film_id);
      CREATE INDEX "IDX_showings_hall" ON showings (hall_id);
      CREATE TABLE bookings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        showing_id uuid NOT NULL,
        total_price integer NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_bookings_total" CHECK (total_price > 0),
        CONSTRAINT "FK_bookings_showing" FOREIGN KEY (showing_id) REFERENCES showings(id) ON DELETE RESTRICT
      );
      CREATE INDEX "IDX_bookings_showing" ON bookings (showing_id);
      CREATE TABLE booking_seats (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid NOT NULL,
        showing_id uuid NOT NULL,
        row integer NOT NULL,
        seat integer NOT NULL,
        position integer NOT NULL,
        CONSTRAINT "CHK_booking_seats_row" CHECK (row > 0),
        CONSTRAINT "CHK_booking_seats_seat" CHECK (seat > 0),
        CONSTRAINT "CHK_booking_seats_position" CHECK (position >= 0),
        CONSTRAINT "FK_booking_seats_booking" FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
        CONSTRAINT "FK_booking_seats_showing" FOREIGN KEY (showing_id) REFERENCES showings(id) ON DELETE RESTRICT
      );
      CREATE UNIQUE INDEX "UQ_booking_seats_showing_row_seat" ON booking_seats (showing_id, row, seat);
      CREATE INDEX "IDX_booking_seats_booking" ON booking_seats (booking_id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE booking_seats;
      DROP TABLE bookings;
      DROP TABLE showings;
      DROP TABLE halls;
      DROP TABLE films;
      DROP EXTENSION pgcrypto;
    `);
  }
}
