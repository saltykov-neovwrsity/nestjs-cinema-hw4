import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ??
            exception.message);
      // The JSON parser may include part of a malformed request body in its error.
      if (
        typeof message === 'string' &&
        statusCode === HttpStatus.BAD_REQUEST &&
        /JSON|Unexpected token/i.test(message)
      ) {
        message = 'Invalid JSON body';
      }
    } else {
      this.logger.error(
        exception instanceof Error ? exception.name : 'Unexpected server error',
      );
    }
    response
      .status(statusCode)
      .json({ statusCode, message, path: request.path });
  }
}
