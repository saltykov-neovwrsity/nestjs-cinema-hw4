import { Public, AdminOnly } from '../auth/access.decorators';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CreateHallDto } from './dto/create-hall.dto';
import {
  HallResponseDto,
  HallWithSeatsResponseDto,
  HttpErrorResponseDto,
} from '../common/dto/responses.dto';
import { HallsService } from './halls.service';

@ApiTags('Halls')
@Controller('halls')
export class HallsController {
  constructor(private readonly hallsService: HallsService) {}

  @AdminOnly()
  @Post()
  @ApiCreatedResponse({
    type: HallResponseDto,
    description: 'Створений зал з UUID',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Відсутні або некоректні поля',
  })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description: 'Назва залу вже зайнята',
  })
  create(@Body() dto: CreateHallDto) {
    return this.hallsService.create(dto);
  }

  @Public()
  @Get()
  @ApiOkResponse({ type: [HallResponseDto], description: 'Масив залів' })
  findAll() {
    return this.hallsService.findAll();
  }

  @Public()
  @Get(':id')
  @ApiOkResponse({
    type: HallWithSeatsResponseDto,
    description: 'Зал з масивом усіх місць seats',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Зал не знайдено',
  })
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.hallsService.findOneWithSeats(id);
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Зал видалено' })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Зал не знайдено',
  })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description: 'На зал посилається сеанс',
  })
  async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    await this.hallsService.remove(id);
  }
}
