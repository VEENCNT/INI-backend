import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsNumberString, IsOptional, Max, Min } from 'class-validator';

const toNumber = ({ value }: { value: unknown }) =>
  value === undefined || value === null || value === ''
    ? undefined
    : Number(value);

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === undefined || value === null ? undefined : value;

/** Верхняя граница номера страницы, чтобы не шуровать абсурдным OFFSET в БД */
const MAX_PAGE = 1_000_000;

export class BiochemicalIndicatorListQueryDto {
  @ApiPropertyOptional({
    example: '5',
    description: 'Концентрация вещества в крови, ед.',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsNumberString({}, { message: 'indicatorConcentration должен быть числом' })
  indicatorConcentration?: string;

  @ApiPropertyOptional({
    example: 1,
    default: 1,
    minimum: 1,
    maximum: MAX_PAGE,
    description: 'Номер страницы (нумерация начинается с 1)',
  })
  @IsOptional()
  @Transform(toNumber)
  @IsInt({ message: 'page должен быть целым числом' })
  @Min(1, { message: 'page должен быть не меньше 1' })
  @Max(MAX_PAGE, { message: 'page слишком большой' })
  page?: number;

  @ApiPropertyOptional({
    example: 20,
    default: 20,
    minimum: 1,
    maximum: 100,
    description: 'Количество карточек на странице (от 1 до 100)',
  })
  @IsOptional()
  @Transform(toNumber)
  @IsInt({ message: 'limit должен быть целым числом' })
  @Min(1, { message: 'limit должен быть не меньше 1' })
  @Max(100, { message: 'limit не может быть больше 100' })
  limit?: number;
}

export class BiochemicalIndicatorFeedQueryDto {
  @ApiPropertyOptional({
    example: 'true',
    description: 'true — перейти к следующей карточке ленты',
  })
  next?: string;
}
