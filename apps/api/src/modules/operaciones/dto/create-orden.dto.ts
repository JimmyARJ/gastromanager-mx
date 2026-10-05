import { IsInt, IsOptional, IsArray, ValidateNested, Min, IsString } from 'class-validator';
import { Type } from 'class-transformer';

class DetalleOrdenItemDto {
  @IsInt()
  productoId: number;

  @IsInt()
  @Min(1)
  cantidad: number;

  @IsOptional()
  @IsString()
  notas?: string;

  @IsOptional()
  modificadores?: any;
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
