import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsByteLength, IsEmail, MinLength } from 'class-validator';
import { Role } from '../role';
import type { User } from '../entities/user.entity';

export class LoginDto {
  @ApiProperty({ format: 'email', example: 'visitor@example.com' })
  @IsString()
  email: string;
  @ApiProperty({ format: 'password', writeOnly: true })
  @IsString()
  password: string;
}

export class RegisterDto extends LoginDto {
  @ApiProperty({ format: 'email', example: 'visitor@example.com' })
  @IsEmail()
  declare email: string;
  @ApiProperty({
    format: 'password',
    minLength: 8,
    description: 'До 72 байтів у UTF-8',
    writeOnly: true,
  })
  @MinLength(8)
  @IsByteLength(1, 72)
  declare password: string;
}

export class RefreshDto {
  @ApiProperty({
    writeOnly: true,
    description: 'Refresh-токен, отриманий під час входу або оновлення',
  })
  @IsString()
  refreshToken: string;
}

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'email' }) email: string;
  @ApiProperty({ enum: Role }) role: Role;
  constructor(user: User) {
    this.id = user.id;
    this.email = user.email;
    this.role = user.role;
  }
}

export class TokenPairDto {
  @ApiProperty({ description: 'JWT для заголовка Authorization' })
  accessToken: string;
  @ApiProperty({ description: 'Одноразовий токен оновлення' })
  refreshToken: string;
  constructor(accessToken: string, refreshToken: string) {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }
}
