import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  SeatResponseDto,
  HallWithSeatsResponseDto,
} from '../common/dto/responses.dto';
import type { Seat } from '../common/models';
import { isPostgresError } from '../database/postgres-error';
import { Hall } from './entities/hall.entity';
import { CreateHallDto } from './dto/create-hall.dto';

@Injectable()
export class HallsService {
  constructor(
    @InjectRepository(Hall) private readonly halls: Repository<Hall>,
  ) {}

  async create(dto: CreateHallDto): Promise<Hall> {
    try {
      return await this.halls.save(this.halls.create(dto));
    } catch (error) {
      if (isPostgresError(error, '23505', 'UQ_halls_name'))
        throw new ConflictException(`Hall named "${dto.name}" already exists`);
      throw error;
    }
  }

  findAll(): Promise<Hall[]> {
    return this.halls.find({ order: { id: 'ASC' } });
  }

  async findOne(id: string): Promise<Hall> {
    const hall = await this.halls.findOneBy({ id });
    if (!hall) throw new NotFoundException(`Hall ${id} not found`);
    return hall;
  }

  exists(id: string): Promise<boolean> {
    return this.halls.existsBy({ id });
  }

  private enumerateSeats(hall: Hall): Seat[] {
    const seats: Seat[] = [];
    for (let row = 1; row <= hall.rows; row++) {
      for (let seat = 1; seat <= hall.seatsPerRow; seat++)
        seats.push(Object.assign(new SeatResponseDto(), { row, seat }));
    }
    return seats;
  }

  async getSeats(id: string): Promise<Seat[]> {
    return this.enumerateSeats(await this.findOne(id));
  }

  async findOneWithSeats(id: string) {
    const hall = await this.findOne(id);
    return Object.assign(new HallWithSeatsResponseDto(), hall, {
      seats: this.enumerateSeats(hall),
    });
  }

  async remove(id: string): Promise<void> {
    try {
      const result = await this.halls.delete(id);
      if (!result.affected) throw new NotFoundException(`Hall ${id} not found`);
    } catch (error) {
      if (isPostgresError(error, '23503') || isPostgresError(error, '23001'))
        throw new ConflictException(`Hall ${id} is referenced by a showing`);
      throw error;
    }
  }
}
