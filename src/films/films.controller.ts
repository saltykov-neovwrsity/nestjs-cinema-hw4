import { Public, AdminOnly } from '../auth/access.decorators';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { CreateFilmDto, UpdateFilmDto } from './dto/create-film.dto';
import {
  FilmResponseDto,
  HttpErrorResponseDto,
} from '../common/dto/responses.dto';
import { FilmsService } from './films.service';

@ApiTags('Films')
@Controller('films')
export class FilmsController {
  constructor(private readonly filmsService: FilmsService) {}

  @AdminOnly()
  @Post()
  @ApiCreatedResponse({
    type: FilmResponseDto,
    description: 'Створений фільм з UUID',
  })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Відсутнє поле або неправильний тип/значення',
  })
  create(@Body() dto: CreateFilmDto) {
    return this.filmsService.create(dto);
  }

  @Public()
  @Get()
  @ApiOkResponse({ type: [FilmResponseDto], description: 'Масив усіх фільмів' })
  findAll() {
    return this.filmsService.findAll();
  }

  @Public()
  @Get(':id')
  @ApiOkResponse({ type: FilmResponseDto, description: 'Фільм' })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Фільм не знайдено',
  })
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.filmsService.findOne(id);
  }

  @AdminOnly()
  @Patch(':id')
  @ApiOkResponse({ type: FilmResponseDto, description: 'Оновлений фільм' })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректні поля або UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Фільм не знайдено',
  })
  update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateFilmDto,
  ) {
    return this.filmsService.update(id, dto);
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Фільм видалено' })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'Некоректний UUID',
  })
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'Фільм не знайдено',
  })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description: 'Існують сеанси цього фільму',
  })
  async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    await this.filmsService.remove(id);
  }
}
