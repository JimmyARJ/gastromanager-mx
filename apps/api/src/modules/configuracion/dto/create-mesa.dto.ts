import { IsString, MaxLength, IsInt, IsOptional, Min } from 'class-validator';

export class CreateMesaDto {
  @IsString()
  @MaxLength(10)
  numeroMesa: string;

  @IsInt()
  zonaId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  capacidad?: number;
}
