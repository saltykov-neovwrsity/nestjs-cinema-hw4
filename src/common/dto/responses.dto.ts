import { ApiProperty, OmitType } from '@nestjs/swagger';
import type { Booking, Film, Hall, Seat, Showing } from '../models';

export class FilmResponseDto implements Film {
  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000001',
  })
  id: string;

  @ApiProperty({ example: 'Interstellar' })
  title: string;

  @ApiProperty({ type: 'integer', example: 169, minimum: 1 })
  durationMinutes: number;

  @ApiProperty({ type: 'integer', example: 2014, minimum: 1 })
  releaseYear: number;
}

export class SeatResponseDto implements Seat {
  @ApiProperty({ type: 'integer', example: 1, minimum: 1 })
  row: number;

  @ApiProperty({ type: 'integer', example: 2, minimum: 1 })
  seat: number;
}

export class HallResponseDto implements Hall {
  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000002',
  })
  id: string;

  @ApiProperty({ example: 'Blue Hall' })
  name: string;

  @ApiProperty({ type: 'integer', example: 3, minimum: 1 })
  rows: number;

  @ApiProperty({ type: 'integer', example: 5, minimum: 1 })
  seatsPerRow: number;
}

export class HallWithSeatsResponseDto extends HallResponseDto {
  @ApiProperty({ type: [SeatResponseDto], description: 'Усі місця залу' })
  seats: SeatResponseDto[];
}

export class ShowingResponseDto implements Showing {
  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000003',
  })
  id: string;

  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000001',
  })
  filmId: string;

  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000002',
  })
  hallId: string;

  @ApiProperty({
    format: 'date-time',
    example: '2030-06-15T18:00:00.000Z',
    description: 'Момент початку за UTC',
  })
  startsAt: string;

  @ApiProperty({
    type: 'integer',
    example: 12500,
    minimum: 1,
    description: 'Ціна одного квитка у копійках',
  })
  price: number;
}

export class ShowingDetailsResponseDto extends OmitType(ShowingResponseDto, [
  'filmId',
  'hallId',
] as const) {
  @ApiProperty({ example: 'Interstellar' })
  filmTitle: string;

  @ApiProperty({ example: 'Blue Hall' })
  hallName: string;
}

export class SeatAvailabilityResponseDto extends SeatResponseDto {
  @ApiProperty({
    example: false,
    description: 'Чи зайняте місце на цьому сеансі',
  })
  isBooked: boolean;
}

export class BookingResponseDto implements Booking {
  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000004',
  })
  id: string;

  @ApiProperty({
    format: 'uuid',
    example: '00000000-0000-4000-8000-000000000003',
  })
  showingId: string;

  @ApiProperty({ type: [SeatResponseDto], minItems: 1, uniqueItems: true })
  seats: SeatResponseDto[];

  @ApiProperty({
    type: 'integer',
    example: 25000,
    minimum: 1,
    description: 'Загальна ціна у копійках',
  })
  totalPrice: number;
}

export class MyBookingResponseDto extends BookingResponseDto {
  @ApiProperty({ type: ShowingDetailsResponseDto })
  showing: ShowingDetailsResponseDto;
}

export class HttpErrorResponseDto {
  @ApiProperty({
    type: 'integer',
    example: 400,
    description: 'HTTP-код помилки',
  })
  statusCode: number;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: ['price must be an integer number'],
    description: 'Причина помилки або перелік помилок валідації',
  })
  message: string | string[];

  @ApiProperty({ example: '/showings' })
  path: string;
}

export class ShowingsPageResponseDto {
  @ApiProperty({ type: [ShowingDetailsResponseDto] })
  items: ShowingDetailsResponseDto[];

  @ApiProperty({ type: 'integer', example: 42, minimum: 0 })
  total: number;

  @ApiProperty({ type: 'integer', example: 1, minimum: 1 })
  page: number;

  @ApiProperty({ type: 'integer', example: 20, minimum: 1, maximum: 100 })
  limit: number;
}
