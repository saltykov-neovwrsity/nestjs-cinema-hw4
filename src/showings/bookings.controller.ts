import {
  Authenticated,
  AdminOnly,
  CurrentUser,
} from '../auth/access.decorators';
import type { Principal } from '../auth/role';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ShowingsService } from './showings.service';
import {
  BookingResponseDto,
  MyBookingResponseDto,
  HttpErrorResponseDto,
} from '../common/dto/responses.dto';

@ApiTags('Bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly showingsService: ShowingsService) {}

  @AdminOnly()
  @Get()
  @ApiOkResponse({
    type: [BookingResponseDto],
    description: 'Масив усіх бронювань',
  })
  findAll() {
    return this.showingsService.findBookings();
  }

  @Authenticated()
  @Get('my')
  @ApiOkResponse({
    type: [MyBookingResponseDto],
    description: 'Власні бронювання з даними сеансу',
  })
  mine(@CurrentUser() user: Principal) {
    return this.showingsService.findMyBookings(user.id);
  }

  @Authenticated()
  @ApiForbiddenResponse({
    type: HttpErrorResponseDto,
    description: 'Бронювання іншого користувача',
  })
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: 'Бронювання скасовано, місця звільнено',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Бронювання не знайдено',
  })
  async remove(
    @CurrentUser() user: Principal,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    await this.showingsService.removeBooking(id, user);
  }
}
