import dataSource, { environment } from './database/data-source';
import { seedDatabase } from './database/seed-data';

async function seed(): Promise<void> {
  await dataSource.initialize();
  try {
    await seedDatabase(dataSource, environment);
    console.log(
      'Seed complete: one admin, two films, two halls, four showings and one booking are available.',
    );
  } finally {
    await dataSource.destroy();
  }
}

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Seed failed');
  process.exitCode = 1;
});
