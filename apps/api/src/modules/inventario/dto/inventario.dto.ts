import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  IsArray,
  ArrayMinSize,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

export const UNIDADES_INSUMO = ['kg', 'g', 'lt', 'ml', 'pza'] as const;
export type UnidadInsumo = (typeof UNIDADES_INSUMO)[number];

const DECIMAL_POSITIVE_REGEX = /^\d+(\.\d{1,4})?$/;
const DECIMAL_SIGNED_REGEX = /^-?\d+(\.\d{1,4})?$/;

export class CreateInsumoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre: string;

  @IsString()
  @IsIn(UNIDADES_INSUMO)
  unidadMedida: UnidadInsumo;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, {
    message: 'stockMinimo debe ser un decimal positivo con hasta 4 decimales',
  })
  stockMinimo?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, {
    message: 'costoUnitario debe ser un decimal positivo con hasta 4 decimales',
  })
  costoUnitario?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, {
    message: 'stockInicial debe ser un decimal positivo con hasta 4 decimales',
  })
  stockInicial?: string;
}

export class UpdateInsumoDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre?: string;

  @IsOptional()
  @IsString()
  @IsIn(UNIDADES_INSUMO)
  unidadMedida?: UnidadInsumo;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX)
  stockMinimo?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class ImportInsumosCsvDto {
  @IsString()
  @IsNotEmpty()
  csvContent: string;

  @IsOptional()
  @IsBoolean()
  aplicar?: boolean;
}

export class CreateProveedorDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(13)
  rfc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contacto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  email?: string;
}

export class UpdateProveedorDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(13)
  rfc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  contacto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefono?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  email?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class CreateCompraItemDto {
  @IsInt()
  @Min(1)
  insumoId: number;

  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, {
    message: 'cantidad debe ser decimal positivo con hasta 4 decimales',
  })
  cantidad: string;

  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, {
    message: 'costoUnitario debe ser decimal positivo con hasta 4 decimales',
  })
  costoUnitario: string;
}

export class CreateCompraDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  proveedorId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  folioFactura?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notas?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateCompraItemDto)
  detalles: CreateCompraItemDto[];
}

export class RegistrarMermaDto {
  @IsInt()
  @Min(1)
  insumoId: number;

  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, { message: 'cantidad de merma debe ser decimal positivo' })
  cantidad: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  motivo: string;
}

export class RegistrarAjusteDto {
  @IsInt()
  @Min(1)
  insumoId: number;

  @IsString()
  @Matches(DECIMAL_SIGNED_REGEX, { message: 'cantidad de ajuste debe ser decimal con signo' })
  cantidad: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  motivo: string;
}

export class ConteoFisicoItemDto {
  @IsInt()
  @Min(1)
  insumoId: number;

  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, { message: 'stockContado debe ser decimal positivo o cero' })
  stockContado: string;
}

export class RegistrarConteoFisicoDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  motivo?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConteoFisicoItemDto)
  items: ConteoFisicoItemDto[];
}

export class RecetaIngredienteDto {
  @IsInt()
  @Min(1)
  insumoId: number;

  @IsString()
  @Matches(DECIMAL_POSITIVE_REGEX, { message: 'cantidadRequerida debe ser decimal positivo' })
  cantidadRequerida: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'mermaEsperadaPct debe ser decimal positivo con hasta 2 decimales',
  })
  mermaEsperadaPct?: string;
}

export class UpsertRecetaDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecetaIngredienteDto)
  ingredientes: RecetaIngredienteDto[];
}
