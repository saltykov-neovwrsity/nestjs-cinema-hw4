import 'reflect-metadata';
import { config } from 'dotenv';
import { validateEnvironment } from '../src/config/environment';

config({ quiet: true });
const environment = validateEnvironment(process.env);
process.env.DB_NAME = environment.DB_TEST_NAME;
