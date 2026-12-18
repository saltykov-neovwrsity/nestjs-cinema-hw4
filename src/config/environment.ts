import { plainToInstance, Type } from 'class-transformer';
import {
  IsInt,
  IsEmail,
  MinLength,
  IsByteLength,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3003;

  @IsString()
  @IsNotEmpty()
  DB_HOST: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  DB_PORT: number;

  @IsString()
  @IsNotEmpty()
  DB_USER: string;

  @IsString()
  @IsNotEmpty()
  DB_PASSWORD: string;

  @IsString()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/)
  DB_NAME: string;

  @IsString()
  @Matches(/^[a-zA-Z][a-zA-Z0-9_]{0,57}_test$/)
  DB_TEST_NAME = 'cinema_hw4_test';
  @IsString() @Matches(/^[^\s]{32,}$/) JWT_SECRET: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(60) ACCESS_TTL_MINUTES: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(365) REFRESH_TTL_DAYS: number;
  @IsEmail() ADMIN_EMAIL: string;
  @IsString() @MinLength(8) @IsByteLength(1, 72) ADMIN_PASSWORD: string;
}

export function validateEnvironment(
  values: Record<string, unknown>,
): EnvironmentVariables {
  const config = plainToInstance(EnvironmentVariables, values);
  const errors = validateSync(config, { whitelist: true });
  if (errors.length > 0) {
    throw new Error(
      'Invalid environment variables: ' +
        errors.map((error) => error.property).join(', '),
    );
  }
  return config;
}
