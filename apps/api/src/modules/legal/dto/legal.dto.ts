import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class DocumentoAceptadoItemDto {
  @IsString()
  @IsIn(['TERMINOS', 'PRIVACIDAD'])
  tipo!: 'TERMINOS' | 'PRIVACIDAD';

  @IsString()
  @MinLength(2)
  @MaxLength(20)
  version!: string;
}

export class AceptarDocumentosDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DocumentoAceptadoItemDto)
  documentos?: DocumentoAceptadoItemDto[];
}

export class PublicarVersionLegalDto {
  @IsString()
  @IsIn(['TERMINOS', 'PRIVACIDAD'])
  tipo!: 'TERMINOS' | 'PRIVACIDAD';

  @IsString()
  @MinLength(2)
  @MaxLength(20)
  version!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(150)
  titulo!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  resumen!: string;
}
