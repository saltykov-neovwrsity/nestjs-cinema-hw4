import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreateFilmDto {
  @ApiProperty({ example: 'Interstellar' })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'title must contain a non-whitespace character' })
  title: string;

  @ApiProperty({ example: 169, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  durationMinutes: number;

  @ApiProperty({ example: 2014, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  releaseYear: number;
}

export class UpdateFilmDto extends PartialType(CreateFilmDto, {
  skipNullProperties: false,
}) {}
