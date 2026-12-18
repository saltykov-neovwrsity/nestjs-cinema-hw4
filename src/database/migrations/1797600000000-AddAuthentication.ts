import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAuthentication1797600000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
 CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email varchar NOT NULL,
 password_hash varchar NOT NULL,
 role varchar NOT NULL DEFAULT 'user' CONSTRAINT "CHK_users_role" CHECK (role IN ('user','admin')),
 created_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE UNIQUE INDEX "UQ_users_email" ON users(email);

 CREATE TABLE refresh_tokens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL CONSTRAINT "FK_refresh_tokens_user" REFERENCES users(id) ON DELETE CASCADE,
 token_hash varchar NOT NULL,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE UNIQUE INDEX "UQ_refresh_tokens_hash" ON refresh_tokens(token_hash);
 CREATE INDEX "IDX_refresh_tokens_user" ON refresh_tokens(user_id);

 -- Legacy development bookings have no owner. Their seats cascade.
 DELETE FROM bookings;
 ALTER TABLE bookings ADD COLUMN user_id uuid NOT NULL
 CONSTRAINT "FK_bookings_user" REFERENCES users(id) ON DELETE RESTRICT;
 CREATE INDEX "IDX_bookings_user" ON bookings(user_id);
 `);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
 ALTER TABLE bookings DROP COLUMN user_id;
 DROP TABLE refresh_tokens;
 DROP TABLE users;
 `);
  }
}
