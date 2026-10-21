import { IsNumber, IsString, IsOptional, IsEnum, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePagoDto {
  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @Type(() => Number)
  @IsNumber()
  ordenId: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  monto: number;

  @IsString()
  @IsEnum(['efectivo', 'tarjeta', 'transferencia'], {
    message: 'metodoPago debe ser: efectivo, tarjeta o transferencia',
  })
  metodoPago: string;

  @IsOptional()
  @IsString()
  referencia?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  propinaMonto?: number;
}
