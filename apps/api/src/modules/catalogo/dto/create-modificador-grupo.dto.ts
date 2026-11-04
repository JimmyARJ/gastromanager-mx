import {
  IsString,
  IsInt,
  IsArray,
  ValidateNested,
  IsOptional,
  IsNumber,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class OpcionModificadorDto {
  @IsString()
  @MaxLength(50)
  nombre: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  precioExtra?: number;
}

export class CreateModificadorGrupoDto {
  @IsString()
  @MaxLength(50)
  nombre: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  seleccionMin?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  seleccionMax?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpcionModificadorDto)
  opciones: OpcionModificadorDto[];
}
