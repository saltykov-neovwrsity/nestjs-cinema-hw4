import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateShowingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  filmId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  hallId: string;

  @ApiProperty({
    example: '2030-06-15T18:00Z',
    description:
      'Дата ISO 8601; секунди необов’язкові. Часовий пояс рекомендовано вказувати явно: Z або +03:00.',
  })
  @IsString()
  @IsDateString({ strict: true })
  startsAt: string;

  @ApiProperty({ example: 12500, minimum: 1, description: 'Ціна у копійках' })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  price: number;
}
