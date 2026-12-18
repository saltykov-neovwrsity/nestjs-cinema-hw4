import 'reflect-metadata';
import { config } from 'dotenv';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/database-options';

export default async function globalSetup(): Promise<void> {
  config({ quiet: true });
  const environment = validateEnvironment(process.env);
  if (environment.DB_TEST_NAME === environment.DB_NAME)
    throw new Error('Tests require a separate database');
  const options = databaseOptions(new ConfigService(environment));
  const admin = new DataSource({
    ...options,
    database: 'postgres',
    entities: [],
    migrations: [],
  });
  await admin.initialize();
  try {
    const existing: { exists: boolean }[] = await admin.query(
      'SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1)',
      [environment.DB_TEST_NAME],
    );
    if (!existing[0].exists)
      await admin.query(`CREATE DATABASE "${environment.DB_TEST_NAME}"`);
  } finally {
    await admin.destroy();
  }
  const database = new DataSource({
    ...options,
    database: environment.DB_TEST_NAME,
  });
  await database.initialize();
  try {
    await database.runMigrations();
  } finally {
    await database.destroy();
  }
}
