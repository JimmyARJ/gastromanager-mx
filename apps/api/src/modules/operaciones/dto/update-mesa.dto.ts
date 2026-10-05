import { IsString, IsEnum } from 'class-validator';

export class UpdateMesaDto {
  @IsString()
  @IsEnum(['disponible', 'ocupada', 'reservada', 'sucia'], {
    message: 'Estado debe ser: disponible, ocupada, reservada o sucia',
  })
  estado: string;
}
