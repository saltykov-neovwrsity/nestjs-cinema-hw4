import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Booking } from './booking.entity';
import { Showing } from './showing.entity';

@Entity('booking_seats')
@Index('UQ_booking_seats_showing_row_seat', ['showingId', 'row', 'seat'], {
  unique: true,
})
@Index('IDX_booking_seats_booking', ['bookingId'])
@Check('CHK_booking_seats_row', '"row" > 0')
@Check('CHK_booking_seats_seat', '"seat" > 0')
@Check('CHK_booking_seats_position', '"position" >= 0')
export class BookingSeat {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'booking_id', type: 'uuid' })
  bookingId: string;

  @ManyToOne(() => Booking, (booking) => booking.seats, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'booking_id',
    foreignKeyConstraintName: 'FK_booking_seats_booking',
  })
  booking: Relation<Booking>;

  @Column({ name: 'showing_id', type: 'uuid' })
  showingId: string;

  @ManyToOne(() => Showing, (showing) => showing.bookingSeats, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'showing_id',
    foreignKeyConstraintName: 'FK_booking_seats_showing',
  })
  showing: Relation<Showing>;

  @Column({ type: 'integer' })
  row: number;

  @Column({ type: 'integer' })
  seat: number;

  @Column({ type: 'integer' })
  position: number;
}
