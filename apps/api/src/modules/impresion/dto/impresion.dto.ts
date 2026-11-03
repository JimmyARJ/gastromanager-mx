import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsIn,
  IsInt,
  Min,
  Max,
  IsBoolean,
  MaxLength,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateImpresoraDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  nombre!: string;

  @IsString()
  @IsIn(['cocina', 'barra', 'caja'])
  tipo!: 'cocina' | 'barra' | 'caja';

  @IsOptional()
  @IsString()
  @IsIn(['red', 'usb', 'simulador'])
  conexion?: 'red' | 'usb' | 'simulador';

  @IsOptional()
  @IsString()
  @MaxLength(45)
  ipAddress?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  puerto?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  usbDispositivo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsIn([58, 80])
  anchoMm?: 58 | 80;

  @IsOptional()
  @IsBoolean()
  esPredeterminada?: boolean;

  @IsOptional()
  @IsBoolean()
  activa?: boolean;
}

export class UpdateImpresoraDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  nombre?: string;

  @IsOptional()
  @IsString()
  @IsIn(['cocina', 'barra', 'caja'])
  tipo?: 'cocina' | 'barra' | 'caja';

  @IsOptional()
  @IsString()
  @IsIn(['red', 'usb', 'simulador'])
  conexion?: 'red' | 'usb' | 'simulador';

  @IsOptional()
  @IsString()
  @MaxLength(45)
  ipAddress?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  puerto?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  usbDispositivo?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsIn([58, 80])
  anchoMm?: 58 | 80;

  @IsOptional()
  @IsBoolean()
  esPredeterminada?: boolean;

  @IsOptional()
  @IsBoolean()
  activa?: boolean;
}

export class RuteoCategoriaItemDto {
  @Type(() => Number)
  @IsInt()
  categoriaId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  impresoraId?: number | null;
}

export class UpdateRuteoEstacionesDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RuteoCategoriaItemDto)
  asignaciones?: RuteoCategoriaItemDto[];

  @IsOptional()
  @IsBoolean()
  impresionAutoComanda?: boolean;
}

export class ReimprimirJobDto {
  @IsString()
  @IsIn(['COMANDA', 'TICKET', 'CORTE'])
  tipo!: 'COMANDA' | 'TICKET' | 'CORTE';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  ordenId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ronda?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  turnoId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  impresoraId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  motivo?: string;
}

export class CreateAgenteEmparejamientoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  nombre!: string;
}

export class CanjearCodigoAgenteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  codigo!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  hostname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(45)
  ipLocal?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  puertoLan?: number;
}

export class AckPrintJobDto {
  @IsString()
  @IsIn(['OK', 'ERROR'])
  estado!: 'OK' | 'ERROR';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  error?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  intentos?: number;
}

export class ImpresoraEstadoItemDto {
  @Type(() => Number)
  @IsInt()
  impresoraId!: number;

  @IsString()
  @IsIn(['ONLINE', 'OFFLINE', 'ERROR'])
  estadoConexion!: 'ONLINE' | 'OFFLINE' | 'ERROR';
}

export class HeartbeatAgenteDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  hostname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(45)
  ipLocal?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  puertoLan?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImpresoraEstadoItemDto)
  impresoras?: ImpresoraEstadoItemDto[];
}

