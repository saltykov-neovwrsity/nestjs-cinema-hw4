import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Role } from '../auth/role';
import type { Principal } from '../auth/role';
import {
  BookingResponseDto,
  MyBookingResponseDto,
  ShowingResponseDto,
  ShowingDetailsResponseDto,
  ShowingsPageResponseDto,
  SeatResponseDto,
  SeatAvailabilityResponseDto,
} from '../common/dto/responses.dto';
import { seatKey } from '../common/models';
import type {
  Booking as BookingResponse,
  Showing as ShowingResponse,
} from '../common/models';
import { FilmsService } from '../films/films.service';
import { HallsService } from '../halls/halls.service';
import { isPostgresError } from '../database/postgres-error';
import { CreateBookingDto } from './dto/create-booking.dto';
import { CreateShowingDto } from './dto/create-showing.dto';
import { ShowingQueryDto } from './dto/showing-query.dto';
import { Showing } from './entities/showing.entity';
import { Booking } from './entities/booking.entity';
import { BookingSeat } from './entities/booking-seat.entity';

@Injectable()
export class ShowingsService {
  constructor(
    @InjectRepository(Showing) private readonly showings: Repository<Showing>,
    @InjectRepository(Booking) private readonly bookings: Repository<Booking>,
    @InjectRepository(BookingSeat)
    private readonly bookingSeats: Repository<BookingSeat>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly filmsService: FilmsService,
    private readonly hallsService: HallsService,
  ) {}

  async create(dto: CreateShowingDto): Promise<ShowingResponse> {
    if (!(await this.filmsService.exists(dto.filmId)))
      throw new BadRequestException(`Film ${dto.filmId} not found`);
    if (!(await this.hallsService.exists(dto.hallId)))
      throw new BadRequestException(`Hall ${dto.hallId} not found`);
    const startsAt = new Date(dto.startsAt);
    if (
      !Number.isFinite(startsAt.getTime()) ||
      startsAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(
        'startsAt must be a valid date in the future',
      );
    }
    try {
      const showing = await this.showings.save(
        this.showings.create({ ...dto, startsAt }),
      );
      return Object.assign(new ShowingResponseDto(), {
        id: showing.id,
        filmId: showing.filmId,
        hallId: showing.hallId,
        startsAt: showing.startsAt.toISOString(),
        price: showing.price,
      });
    } catch (error) {
      if (isPostgresError(error, '23503', 'FK_showings_film'))
        throw new BadRequestException(`Film ${dto.filmId} not found`);
      if (isPostgresError(error, '23503', 'FK_showings_hall'))
        throw new BadRequestException(`Hall ${dto.hallId} not found`);
      throw error;
    }
  }

  private present(showing: Showing) {
    return Object.assign(new ShowingDetailsResponseDto(), {
      id: showing.id,
      startsAt: showing.startsAt.toISOString(),
      price: showing.price,
      filmTitle: showing.film.title,
      hallName: showing.hall.name,
    });
  }

  async findAll(query: ShowingQueryDto) {
    const offset = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(offset))
      throw new BadRequestException('Pagination offset is out of range');
    const builder = this.showings
      .createQueryBuilder('showing')
      .innerJoinAndSelect('showing.film', 'film')
      .innerJoinAndSelect('showing.hall', 'hall');
    if (query.filmId)
      builder.andWhere('showing.filmId = :filmId', { filmId: query.filmId });
    if (query.date) {
      const start = new Date(query.date + 'T00:00:00.000Z');
      const end = new Date(start.getTime() + 86400000);
      builder.andWhere(
        'showing.startsAt >= :start AND showing.startsAt < :end',
        { start, end },
      );
    }
    const [items, total] = await builder
      .orderBy('showing.startsAt', query.sort === 'asc' ? 'ASC' : 'DESC')
      .addOrderBy('showing.id', 'ASC')
      .skip(offset)
      .take(query.limit)
      .getManyAndCount();
    return Object.assign(new ShowingsPageResponseDto(), {
      items: items.map((showing) => this.present(showing)),
      total,
      page: query.page,
      limit: query.limit,
    });
  }

  async findOne(id: string) {
    const showing = await this.showings.findOne({
      where: { id },
      relations: { film: true, hall: true },
    });
    if (!showing) throw new NotFoundException(`Showing ${id} not found`);
    return this.present(showing);
  }

  async getSeats(id: string) {
    const showing = await this.showings.findOneBy({ id });
    if (!showing) throw new NotFoundException(`Showing ${id} not found`);
    const [seats, booked] = await Promise.all([
      this.hallsService.getSeats(showing.hallId),
      this.bookingSeats.find({
        where: { showingId: id },
        select: { row: true, seat: true },
      }),
    ]);
    const occupied = new Set(booked.map(seatKey));
    return seats.map((seat) =>
      Object.assign(new SeatAvailabilityResponseDto(), {
        ...seat,
        isBooked: occupied.has(seatKey(seat)),
      }),
    );
  }

  async createBooking(
    id: string,
    dto: CreateBookingDto,
    userId: string,
  ): Promise<BookingResponse> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const showing = await manager.findOne(Showing, {
          where: { id },
          relations: { hall: true },
        });
        if (!showing) throw new NotFoundException(`Showing ${id} not found`);
        for (const seat of dto.seats) {
          if (
            seat.row > showing.hall.rows ||
            seat.seat > showing.hall.seatsPerRow
          ) {
            throw new BadRequestException(
              `Seat row=${seat.row}, seat=${seat.seat} does not exist in hall ${showing.hallId}`,
            );
          }
        }
        const totalPrice = showing.price * dto.seats.length;
        if (!Number.isSafeInteger(totalPrice) || totalPrice > 2_147_483_647)
          throw new BadRequestException(
            'totalPrice exceeds the PostgreSQL integer range',
          );
        const booking = manager.create(Booking, {
          showingId: id,
          totalPrice,
          userId,
        });
        await manager.save(booking);
        const seats = dto.seats.map((seat, position) =>
          manager.create(BookingSeat, {
            ...seat,
            position,
            bookingId: booking.id,
            showingId: id,
          }),
        );
        // Acquire unique-index locks in a consistent order across concurrent requests.
        seats.sort((a, b) => a.row - b.row || a.seat - b.seat);
        await manager.save(seats);
        booking.seats = seats;
        return this.presentBooking(booking);
      });
    } catch (error) {
      if (
        isPostgresError(error, '23505', 'UQ_booking_seats_showing_row_seat')
      ) {
        throw new ConflictException('One or more seats are already booked');
      }
      throw error;
    }
  }

  private presentBooking(booking: Booking): BookingResponse {
    return Object.assign(new BookingResponseDto(), {
      id: booking.id,
      showingId: booking.showingId,
      totalPrice: booking.totalPrice,
      seats: [...booking.seats]
        .sort((a, b) => a.position - b.position)
        .map(({ row, seat }) =>
          Object.assign(new SeatResponseDto(), { row, seat }),
        ),
    });
  }

  async findBookings(showingId?: string): Promise<BookingResponse[]> {
    if (
      showingId !== undefined &&
      !(await this.showings.existsBy({ id: showingId }))
    ) {
      throw new NotFoundException(`Showing ${showingId} not found`);
    }
    const bookings = await this.bookings.find({
      where: showingId === undefined ? {} : { showingId },
      relations: { seats: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return bookings.map((booking) => this.presentBooking(booking));
  }

  async findMyBookings(userId: string) {
    const bookings = await this.bookings.find({
      where: { userId },
      relations: { seats: true, showing: { film: true, hall: true } },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    return bookings.map((booking) =>
      Object.assign(new MyBookingResponseDto(), this.presentBooking(booking), {
        showing: this.present(booking.showing),
      }),
    );
  }

  async removeBooking(id: string, user: Principal): Promise<void> {
    const booking = await this.bookings.findOneBy({ id });
    if (!booking) throw new NotFoundException('Booking not found');
    if (user.role !== Role.Admin && booking.userId !== user.id)
      throw new ForbiddenException('Not your booking');
    const result = await this.bookings.delete({ id, userId: booking.userId });
    if (!result.affected)
      throw new NotFoundException(`Booking ${id} not found`);
  }
}
