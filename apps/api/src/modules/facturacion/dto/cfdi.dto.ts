import {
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
} from 'class-validator';

export class ReceptorCfdiDto {
  @IsString()
  @MinLength(12)
  @MaxLength(13)
  rfc!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  nombre!: string;

  @IsString()
  @Matches(/^\d{5}$/, {
    message: 'El código postal fiscal del receptor debe tener exactamente 5 dígitos.',
  })
  codigoPostal!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5)
  regimenFiscal!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(5)
  usoCfdi!: string;

  @IsOptional()
  @IsEmail()
  correo?: string;
}

export class EmitirCfdiOrdenDto extends ReceptorCfdiDto {
  @IsOptional()
  guardarCliente?: boolean;
}

export class EmitirFacturaGlobalDto {
  @IsIn(['01', '02', '03', '04'])
  periodicidad!: '01' | '02' | '03' | '04';

  @IsString()
  @Matches(/^(0[1-9]|1[0-2])$/, { message: 'El mes debe ser 01 a 12.' })
  mes!: string;

  @IsInt()
  @Min(2020)
  @Max(2100)
  anio!: number;

  @IsString()
  fechaInicio!: string;

  @IsString()
  fechaFin!: string;
}

export class CancelarCfdiDto {
  @IsIn(['01', '02', '03', '04'])
  motivo!: '01' | '02' | '03' | '04';

  @IsOptional()
  @IsString()
  @MaxLength(40)
  folioSustitucion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notas?: string;
}
