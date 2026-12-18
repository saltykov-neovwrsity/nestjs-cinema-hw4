import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Film } from '../../films/entities/film.entity';
import { Hall } from '../../halls/entities/hall.entity';
import { Booking } from './booking.entity';
import { BookingSeat } from './booking-seat.entity';

@Entity('showings')
@Index('IDX_showings_starts_id', ['startsAt', 'id'])
@Index('IDX_showings_film', ['filmId'])
@Index('IDX_showings_hall', ['hallId'])
@Check('CHK_showings_price', '"price" > 0')
export class Showing {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'film_id', type: 'uuid' })
  filmId: string;

  @ManyToOne(() => Film, (film) => film.showings, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'film_id', foreignKeyConstraintName: 'FK_showings_film' })
  film: Relation<Film>;

  @Column({ name: 'hall_id', type: 'uuid' })
  hallId: string;

  @ManyToOne(() => Hall, (hall) => hall.showings, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'hall_id', foreignKeyConstraintName: 'FK_showings_hall' })
  hall: Relation<Hall>;

  @Column({ name: 'starts_at', type: 'timestamptz' })
  startsAt: Date;

  @Column({ type: 'integer' })
  price: number;

  @OneToMany(() => Booking, (booking) => booking.showing)
  bookings: Relation<Booking[]>;

  @OneToMany(() => BookingSeat, (seat) => seat.showing)
  bookingSeats: Relation<BookingSeat[]>;
}
