import { Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class UpsertEmisorFiscalDto {
  @IsString()
  @MinLength(12)
  @MaxLength(13)
  rfc!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(255)
  razonSocial!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5)
  regimenFiscal!: string;

  @IsString()
  @Matches(/^\d{5}$/, { message: 'El código postal de expedición debe tener 5 dígitos.' })
  codigoPostal!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  serie?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  serieGlobal?: string;

  @IsOptional()
  @IsIn(['01', '02', '03', '04'])
  periodicidadGlobal?: '01' | '02' | '03' | '04';

  @IsOptional()
  @IsIn(['FIN_MES', 'DIAS_NATURALES'])
  plazoAutofacturaModo?: 'FIN_MES' | 'DIAS_NATURALES';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  plazoAutofacturaDias?: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{8}$/)
  claveProdServDefault?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(5)
  claveUnidadDefault?: string;

  @IsOptional()
  @IsIn(['01', '02', '03'])
  objetoImpDefault?: '01' | '02' | '03';
}

export class CargarCsdDto {
  @IsString()
  @MinLength(16)
  cerBase64!: string;

  @IsString()
  @MinLength(16)
  keyBase64!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(128)
  csdPassword!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  noCertificado?: string;

  @IsOptional()
  @IsString()
  vigenteDesde?: string;

  @IsOptional()
  @IsString()
  vigenteHasta?: string;
}

export class ProductoFiscalItemDto {
  @IsInt()
  productoId!: number;

  @IsString()
  @Matches(/^\d{8}$/, { message: 'claveProdServ debe tener 8 dígitos SAT.' })
  claveProdServ!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(5)
  claveUnidad!: string;

  @IsIn(['01', '02', '03'])
  objetoImp!: '01' | '02' | '03';
}

export class ActualizarProductosFiscalesMasivoDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductoFiscalItemDto)
  items!: ProductoFiscalItemDto[];
}

export class UpsertClienteFacturacionDto {
  @IsString()
  @MinLength(12)
  @MaxLength(13)
  rfc!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  razonSocial!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5)
  regimenFiscal!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5)
  usoCfdi!: string;

  @IsString()
  @Matches(/^\d{5}$/)
  codigoPostal!: string;

  @IsOptional()
  @IsEmail()
  correo?: string;
}
