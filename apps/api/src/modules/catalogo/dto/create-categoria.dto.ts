import { IsString, IsOptional, IsInt, MaxLength, IsHexColor, Min } from 'class-validator';

export class CreateCategoriaDto {
  @IsString()
  @MaxLength(50)
  nombre: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  orden?: number;

  @IsOptional()
  @IsHexColor()
  color?: string;

  @IsOptional()
  @IsInt()
  impresoraId?: number;
}
