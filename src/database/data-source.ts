import 'reflect-metadata';
import { config } from 'dotenv';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../config/environment';
import { databaseOptions } from './database-options';

config({ quiet: true });
export const environment = validateEnvironment(process.env);
export default new DataSource(databaseOptions(new ConfigService(environment)));
