import { IsNumber, IsString, IsOptional, IsEnum, Min } from 'class-validator';

export class CreatePagoDto {
  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsNumber()
  ordenId: number;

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
  @IsNumber()
  @Min(0)
  propinaMonto?: number;
}
