import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Film } from './entities/film.entity';
import { CreateFilmDto, UpdateFilmDto } from './dto/create-film.dto';
import { isPostgresError } from '../database/postgres-error';

@Injectable()
export class FilmsService {
  constructor(
    @InjectRepository(Film) private readonly films: Repository<Film>,
  ) {}

  create(dto: CreateFilmDto): Promise<Film> {
    return this.films.save(this.films.create(dto));
  }

  findAll(): Promise<Film[]> {
    return this.films.find({ order: { id: 'ASC' } });
  }

  async findOne(id: string): Promise<Film> {
    const film = await this.films.findOneBy({ id });
    if (!film) throw new NotFoundException(`Film ${id} not found`);
    return film;
  }

  exists(id: string): Promise<boolean> {
    return this.films.existsBy({ id });
  }

  async update(id: string, dto: UpdateFilmDto): Promise<Film> {
    await this.findOne(id);
    if (Object.keys(dto).length > 0) await this.films.update(id, dto);
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    try {
      const result = await this.films.delete(id);
      if (!result.affected) throw new NotFoundException(`Film ${id} not found`);
    } catch (error) {
      if (isPostgresError(error, '23503') || isPostgresError(error, '23001'))
        throw new ConflictException(`Film ${id} is referenced by a showing`);
      throw error;
    }
  }
}
