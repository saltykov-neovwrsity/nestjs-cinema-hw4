import {
  Check,
  Column,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Showing } from '../../showings/entities/showing.entity';

@Entity('halls')
@Index('UQ_halls_name', ['name'], { unique: true })
@Check('CHK_halls_rows', '"rows" > 0')
@Check('CHK_halls_seats', '"seats_per_row" > 0')
export class Hall {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  name: string;

  @Column({ type: 'integer' })
  rows: number;

  @Column({ name: 'seats_per_row', type: 'integer' })
  seatsPerRow: number;

  @OneToMany(() => Showing, (showing) => showing.hall)
  showings: Relation<Showing[]>;
}
