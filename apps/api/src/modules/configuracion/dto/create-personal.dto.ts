import {
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsEmail,
  IsInt,
  Length,
  ValidateIf,
} from 'class-validator';

export class CreatePersonalDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nombreCompleto: string;

  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @ValidateIf((o: CreatePersonalDto) => typeof o.pin === 'string' && o.pin.trim().length > 0)
  @IsString()
  @Length(4, 6)
  pin?: string;

  @IsInt()
  rolId: number;

  @IsOptional()
  @IsEmail()
  email?: string;
}
