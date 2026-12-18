import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import type { EnvironmentVariables } from '../config/environment';
import { isPostgresError } from '../database/postgres-error';
import {
  LoginDto,
  RegisterDto,
  TokenPairDto,
  UserResponseDto,
} from './dto/auth.dto';
import { User } from './entities/user.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { Role } from './role';

function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  // Keep the expensive comparison even when no account matches.
  private readonly dummyHash = bcrypt.hash(randomBytes(32).toString('hex'), 12);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly tokens: Repository<RefreshToken>,
    private readonly db: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async register(dto: RegisterDto) {
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = this.users.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      role: Role.User,
    });
    try {
      return new UserResponseDto(await this.users.save(user));
    } catch (error) {
      if (isPostgresError(error, '23505', 'UQ_users_email'))
        throw new ConflictException('Email already registered');
      throw error;
    }
  }

  async login(dto: LoginDto) {
    if (dto.email.includes('\0'))
      throw new UnauthorizedException('Invalid email or password');
    const user = await this.users.findOne({
      where: { email: dto.email.toLowerCase() },
      select: { id: true, role: true, passwordHash: true },
    });
    const matches = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !matches || Buffer.byteLength(dto.password) > 72)
      throw new UnauthorizedException('Invalid email or password');
    return this.issue(user, this.db.manager);
  }

  private async issue(user: User, manager: EntityManager) {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      jti: randomUUID(),
    });
    const refreshToken = randomBytes(48).toString('base64url');
    const days = this.config.get('REFRESH_TTL_DAYS', { infer: true });
    await manager.insert(RefreshToken, {
      userId: user.id,
      tokenHash: digest(refreshToken),
      expiresAt: new Date(Date.now() + days * 86400000),
    });
    return new TokenPairDto(accessToken, refreshToken);
  }

  async refresh(token: string) {
    return this.db.transaction(async (manager) => {
      const consumed = await manager
        .createQueryBuilder()
        .delete()
        .from(RefreshToken)
        .where('token_hash = :hash AND expires_at > NOW()', {
          hash: digest(token),
        })
        .returning('user_id')
        .execute();
      const [row] = consumed.raw as { user_id: string }[];
      if (!row) throw new UnauthorizedException('Invalid refresh token');
      const user = await manager.findOneBy(User, { id: row.user_id });
      if (!user) throw new UnauthorizedException('Invalid refresh token');
      return this.issue(user, manager);
    });
  }

  async logout(userId: string, token: string) {
    const result = await this.tokens.delete({
      userId,
      tokenHash: digest(token),
    });
    if (!result.affected)
      throw new NotFoundException('Refresh token not found');
  }

  async me(id: string) {
    const user = await this.users.findOneBy({ id });
    if (!user) throw new UnauthorizedException();
    return new UserResponseDto(user);
  }
}
