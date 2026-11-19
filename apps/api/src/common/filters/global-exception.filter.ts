import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'crypto';
import { redactSensitiveData } from '../utils/log-redactor';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly cls: ClsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const errorResponse =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Error interno del servidor' };

    let message: string | string[] = 'Error interno del servidor';
    let extraFields: Record<string, unknown> = {};

    if (typeof errorResponse === 'string') {
      message = errorResponse;
    } else if (errorResponse && typeof errorResponse === 'object') {
      const obj = errorResponse as Record<string, unknown>;
      if ('message' in obj && (typeof obj.message === 'string' || Array.isArray(obj.message))) {
        message = obj.message as string | string[];
      } else if ('mensaje' in obj && typeof obj.mensaje === 'string') {
        message = obj.mensaje;
      }
      if ('code' in obj || 'codigo' in obj) {
        extraFields = {
          ...obj,
          code:
            typeof obj.code === 'string'
              ? obj.code
              : typeof obj.codigo === 'string'
                ? obj.codigo
                : undefined,
        };
      }
    }

    let requestId = this.cls.get<string>('REQUEST_ID');
    if (!requestId) {
      requestId = randomUUID();
      this.cls.set('REQUEST_ID', requestId);
    }

    const tenantId = this.cls.get<string>('TENANT_ID') || 'NoTenant';
    const logData = redactSensitiveData({
      tenantId,
      requestId,
      method: request.method,
      url: request.url,
      status,
      message,
    }) as Record<string, unknown>;

    if (status >= 500) {
      const stack =
        exception instanceof Error
          ? (redactSensitiveData(exception.stack) as string | undefined)
          : undefined;
      console.error(JSON.stringify({ level: 'error', ...logData, stack }));
    } else {
      console.info(JSON.stringify({ level: 'warn', ...logData }));
    }

    response.status(status).json({
      ...extraFields,
      codigo: status,
      mensaje: message,
      requestId,
    });
  }
}
