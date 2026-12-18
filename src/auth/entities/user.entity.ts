import { Exclude } from 'class-transformer';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Booking } from '../../showings/entities/booking.entity';
import { RefreshToken } from './refresh-token.entity';
import { Role } from '../role';

@Entity('users')
@Index('UQ_users_email', ['email'], { unique: true })
@Check('CHK_users_role', `"role" IN ('user', 'admin')`)
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() email: string;
  @Exclude()
  @Column({ name: 'password_hash', select: false })
  passwordHash: string;
  @Column({ type: 'varchar', default: Role.User }) role: Role;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
  @OneToMany(() => RefreshToken, (token) => token.user) refreshTokens: Relation<
    RefreshToken[]
  >;
  @OneToMany(() => Booking, (booking) => booking.user) bookings: Relation<
    Booking[]
  >;
}
