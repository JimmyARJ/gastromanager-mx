import { IsNumber, IsOptional, IsBoolean, IsString, Min } from 'class-validator';

export class CerrarTurnoDto {
  @IsNumber()
  @Min(0)
  efectivoFisico: number;

  @IsOptional()
  @IsBoolean()
  forzar?: boolean;

  @IsOptional()
  @IsString()
  motivoForzado?: string;
}
