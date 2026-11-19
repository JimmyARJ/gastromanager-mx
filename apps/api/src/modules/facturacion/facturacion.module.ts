import { Module } from '@nestjs/common';
import { AutofacturaController } from './autofactura.controller';
import { AutofacturaService } from './autofactura.service';
import { CfdiCancelacionService } from './cfdi-cancelacion.service';
import { CfdiExportController } from './cfdi-export.controller';
import { CfdiExportService } from './cfdi-export.service';
import { CfdiService } from './cfdi.service';
import { EmisorFiscalService } from './emisor-fiscal.service';
import { FacturaGlobalService } from './factura-global.service';
import { FacturacionController } from './facturacion.controller';
import { FakeFiscalProvider } from './providers/fake-fiscal.provider';
import { FISCAL_PROVIDER } from './providers/fiscal-provider.interface';

@Module({
  controllers: [FacturacionController, AutofacturaController, CfdiExportController],
  providers: [
    FakeFiscalProvider,
    {
      provide: FISCAL_PROVIDER,
      useExisting: FakeFiscalProvider,
    },
    EmisorFiscalService,
    CfdiService,
    AutofacturaService,
    FacturaGlobalService,
    CfdiCancelacionService,
    CfdiExportService,
  ],
  exports: [
    EmisorFiscalService,
    CfdiService,
    AutofacturaService,
    FacturaGlobalService,
    CfdiCancelacionService,
    CfdiExportService,
    FISCAL_PROVIDER,
    FakeFiscalProvider,
  ],
})
export class FacturacionModule {}
