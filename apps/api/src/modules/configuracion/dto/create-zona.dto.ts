import { IsString, MaxLength, IsOptional, IsInt, Min } from 'class-validator';

export class CreateZonaDto {
  @IsString()
  @MaxLength(50)
  nombre: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  orden?: number;
}
