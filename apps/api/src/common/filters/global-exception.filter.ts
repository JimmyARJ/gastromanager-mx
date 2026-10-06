import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'crypto';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private cls: ClsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    const status = exception instanceof HttpException 
      ? exception.getStatus() 
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const errorResponse = exception instanceof HttpException 
      ? exception.getResponse() 
      : { message: 'Internal Server Error' };

    let message = typeof errorResponse === 'string' ? errorResponse : (errorResponse as any).message;

    // Obtener requestId del CLS o generarlo
    let requestId = this.cls.get('REQUEST_ID');
    if (!requestId) {
      requestId = randomUUID();
      this.cls.set('REQUEST_ID', requestId);
    }

    // Redactar información confidencial del log
    const tenantId = this.cls.get('TENANT_ID') || 'NoTenant';
    const logData = {
      tenantId,
      requestId,
      method: request.method,
      url: request.url,
      status,
      message,
    };
    
    // Log estructurado nativo (reemplazo ligero de nestjs-pino)
    if (status >= 500) {
      console.error(JSON.stringify({ level: 'error', ...logData, stack: (exception as any).stack }));
    } else {
      console.info(JSON.stringify({ level: 'warn', ...logData }));
    }

    response.status(status).json({
      codigo: status,
      mensaje: message,
      requestId,
    });
  }
}
