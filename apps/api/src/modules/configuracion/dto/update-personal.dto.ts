import {
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsInt,
  Length,
  IsBoolean,
  ValidateIf,
  IsEmail,
} from 'class-validator';

export class UpdatePersonalDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nombreCompleto?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  username?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string;

  @IsOptional()
  @ValidateIf((o: UpdatePersonalDto) => typeof o.pin === 'string' && o.pin.trim().length > 0)
  @IsString()
  @Length(4, 6)
  pin?: string;

  @IsOptional()
  @IsInt()
  rolId?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @IsOptional()
  @IsEmail()
  email?: string;
}
