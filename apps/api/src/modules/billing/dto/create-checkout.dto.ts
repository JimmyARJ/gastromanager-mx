import { IsIn, IsString } from 'class-validator';

export class CreateCheckoutDto {
  @IsString()
  @IsIn(['ESENCIAL', 'PRO', 'ENTERPRISE'], {
    message: 'El plan debe ser ESENCIAL, PRO o ENTERPRISE.',
  })
  plan: 'ESENCIAL' | 'PRO' | 'ENTERPRISE';

  @IsString()
  @IsIn(['mensual', 'anual'], {
    message: 'El intervalo debe ser mensual o anual.',
  })
  intervalo: 'mensual' | 'anual';
}
