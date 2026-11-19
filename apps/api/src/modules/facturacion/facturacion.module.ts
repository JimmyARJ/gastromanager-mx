import { Module } from '@nestjs/common';
import { CfdiService } from './cfdi.service';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FacturacionController } from './facturacion.controller';
import { FakeFiscalProvider } from './providers/fake-fiscal.provider';
import { FISCAL_PROVIDER } from './providers/fiscal-provider.interface';

@Module({
  controllers: [FacturacionController],
  providers: [
    FakeFiscalProvider,
    {
      provide: FISCAL_PROVIDER,
      useExisting: FakeFiscalProvider,
    },
    EmisorFiscalService,
    CfdiService,
  ],
  exports: [EmisorFiscalService, CfdiService, FISCAL_PROVIDER, FakeFiscalProvider],
})
export class FacturacionModule {}
