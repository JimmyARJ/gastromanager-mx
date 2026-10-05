import { IsString, MinLength, MaxLength, IsOptional, IsEmail, IsInt, Length } from 'class-validator';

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
  @IsString()
  @Length(4, 6)
  pin?: string;

  @IsInt()
  rolId: number;

  @IsOptional()
  @IsEmail()
  email?: string;
}
