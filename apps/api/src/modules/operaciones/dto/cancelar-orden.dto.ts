import { IsString, IsOptional, IsNumber, Min, IsIn } from 'class-validator';

export class CancelarOrdenDto {
  @IsString() motivo: string;
  @IsOptional() @IsString() pinSupervisor?: string;
}

export class AplicarDescuentoDto {
  @IsIn(['porcentaje', 'monto']) tipo: string;
  @IsNumber() @Min(0.01) valor: number;
  @IsString() motivo: string;
  @IsOptional() @IsString() pinSupervisor?: string;
}
