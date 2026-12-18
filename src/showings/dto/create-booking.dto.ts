import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class SeatDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  row: number;

  @ApiProperty({ example: 2, minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  seat: number;
}

export class CreateBookingDto {
  @ApiProperty({ type: [SeatDto], minItems: 1, uniqueItems: true })
  @IsArray()
  @ArrayNotEmpty()
  @IsObject({ each: true })
  @ArrayUnique(
    (item: SeatDto | null | undefined) => `${item?.row}:${item?.seat}`,
    {
      message: 'seats must not contain duplicate row/seat pairs',
    },
  )
  @ValidateNested({ each: true })
  @Type(() => SeatDto)
  seats: SeatDto[];
}
