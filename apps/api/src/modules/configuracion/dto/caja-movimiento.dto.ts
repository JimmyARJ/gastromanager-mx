import { IsNumber, IsString, Min, IsIn } from 'class-validator';

export class CajaMovimientoDto {
  @IsIn(['INGRESO', 'RETIRO'])
  tipo: string;

  @IsNumber()
  @Min(0.01)
  monto: number;

  @IsString()
  motivo: string;
}
