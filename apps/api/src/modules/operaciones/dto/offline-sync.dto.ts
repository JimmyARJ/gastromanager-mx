import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SyncOfflineDetalleDto {
  @IsUUID()
  clientLineUuid: string;

  @IsInt()
  productoId: number;

  @IsInt()
  @Min(1)
  cantidad: number;

  @IsOptional()
  @IsString()
  precioUnitarioCobrado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notas?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  modificadorOpcionIds?: number[];

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class SyncOfflinePagoDto {
  @IsNumber()
  @Min(0.01)
  monto: number;

  @IsString()
  metodoPago: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  propinaMonto?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  referencia?: string;
}

export class SyncOfflineMutationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  idempotencyKey: string;

  @IsUUID()
  clientOrderUuid: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  folioProvisional?: string;

  @IsString()
  @IsIn([
    'CREATE_ORDEN',
    'ADD_ITEMS',
    'UPDATE_ITEM',
    'ENVIAR_COCINA',
    'REGISTRAR_PAGO',
    'CERRAR_ORDEN',
  ])
  type:
    | 'CREATE_ORDEN'
    | 'ADD_ITEMS'
    | 'UPDATE_ITEM'
    | 'ENVIAR_COCINA'
    | 'REGISTRAR_PAGO'
    | 'CERRAR_ORDEN';

  @IsOptional()
  @IsInt()
  catalogoVersion?: number;

  @IsOptional()
  @IsString()
  fechaOrdenOffline?: string;

  @IsOptional()
  @IsInt()
  mesaId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  numComensales?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncOfflineDetalleDto)
  detalles?: SyncOfflineDetalleDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => SyncOfflinePagoDto)
  pago?: SyncOfflinePagoDto;
}

export class ResolverOrdenRevisionDto {
  @IsString()
  @IsIn(['APROBAR_COBRO_OFFLINE', 'AJUSTAR_CATALOGO'])
  accion: 'APROBAR_COBRO_OFFLINE' | 'AJUSTAR_CATALOGO';

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  notasGerente: string;
}
