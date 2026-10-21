import { IsNumber, IsOptional, IsBoolean, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CerrarTurnoDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  efectivoFisico?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  efectivoContado?: number;

  @IsOptional()
  @IsBoolean()
  forzar?: boolean;

  @IsOptional()
  @IsString()
  motivoForzado?: string;

  @IsOptional()
  @IsString()
  notas?: string;
}
