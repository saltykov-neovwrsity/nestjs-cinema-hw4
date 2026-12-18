import {
  Public,
  Authenticated,
  AdminOnly,
  CurrentUser,
} from '../auth/access.decorators';
import type { Principal } from '../auth/role';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CreateBookingDto } from './dto/create-booking.dto';
import { CreateShowingDto } from './dto/create-showing.dto';
import { ShowingQueryDto } from './dto/showing-query.dto';
import { ShowingsService } from './showings.service';
import {
  BookingResponseDto,
  HttpErrorResponseDto,
  SeatAvailabilityResponseDto,
  ShowingDetailsResponseDto,
  ShowingResponseDto,
  ShowingsPageResponseDto,
} from '../common/dto/responses.dto';

@ApiTags('Showings')
@Controller('showings')
export class ShowingsController {
  constructor(private readonly showingsService: ShowingsService) {}

  @AdminOnly()
  @Post()
  @ApiCreatedResponse({
    type: ShowingResponseDto,
    description: 'Створений сеанс з UUID, filmId та hallId',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректні поля, дата в минулому, фільм або зал не існує',
  })
  create(@Body() dto: CreateShowingDto) {
    return this.showingsService.create(dto);
  }

  @Public()
  @Get()
  @ApiOkResponse({
    type: ShowingsPageResponseDto,
    description:
      'Сторінка сеансів з items, total, page, limit; назви фільму й залу',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректні filmId, date, page, limit або sort',
  })
  findAll(@Query() query: ShowingQueryDto) {
    return this.showingsService.findAll(query);
  }

  @Public()
  @Get(':id')
  @ApiOkResponse({
    type: ShowingDetailsResponseDto,
    description: 'Сеанс з filmTitle та hallName',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Сеанс не знайдено',
  })
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.showingsService.findOne(id);
  }

  @Public()
  @Get(':id/seats')
  @ApiOkResponse({
    type: [SeatAvailabilityResponseDto],
    description: 'Масив { row, seat, isBooked }',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Сеанс не знайдено',
  })
  getSeats(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.showingsService.getSeats(id);
  }

  @Authenticated()
  @Post(':id/bookings')
  @ApiCreatedResponse({
    type: BookingResponseDto,
    description: 'Бронювання з totalPrice у копійках',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description:
      'Порожні, некоректні, повторені місця, місця поза межами залу або переповнення totalPrice',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Сеанс не знайдено',
  })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description: 'Хоча б одне місце вже зайняте; зміни не виконуються',
  })
  createBooking(
    @CurrentUser() user: Principal,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CreateBookingDto,
  ) {
    return this.showingsService.createBooking(id, dto, user.id);
  }

  @AdminOnly()
  @Get(':id/bookings')
  @ApiOkResponse({
    type: [BookingResponseDto],
    description: 'Бронювання сеансу',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Сеанс не знайдено',
  })
  findBookings(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.showingsService.findBookings(id);
  }
}
