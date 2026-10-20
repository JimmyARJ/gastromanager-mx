import { IsInt, IsOptional, IsArray, ValidateNested, Min, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class DetalleOrdenItemDto {
  @IsInt()
  productoId: number;

  @IsInt()
  @Min(1)
  cantidad: number;

  @IsOptional()
  @IsString()
  notas?: string;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  modificadorOpcionIds?: number[];
}

export class CreateOrdenDto {
  @IsInt()
  mesaId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  numComensales?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DetalleOrdenItemDto)
  detalles: DetalleOrdenItemDto[];
}

export class AddDetallesOrdenDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DetalleOrdenItemDto)
  detalles: DetalleOrdenItemDto[];
}
