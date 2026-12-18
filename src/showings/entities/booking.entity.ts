import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { User } from '../../auth/entities/user.entity';
import { Showing } from './showing.entity';
import { BookingSeat } from './booking-seat.entity';

@Entity('bookings')
@Index('IDX_bookings_user', ['userId'])
@Index('IDX_bookings_showing', ['showingId'])
@Check('CHK_bookings_total', '"total_price" > 0')
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @ManyToOne(() => User, (user) => user.bookings, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_bookings_user' })
  user: Relation<User>;

  @Column({ name: 'showing_id', type: 'uuid' })
  showingId: string;

  @ManyToOne(() => Showing, (showing) => showing.bookings, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'showing_id',
    foreignKeyConstraintName: 'FK_bookings_showing',
  })
  showing: Relation<Showing>;

  @Column({ name: 'total_price', type: 'integer' })
  totalPrice: number;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  createdAt: Date;

  @OneToMany(() => BookingSeat, (seat) => seat.booking)
  seats: Relation<BookingSeat[]>;
}
