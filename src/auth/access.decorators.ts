import {
  applyDecorators,
  createParamDecorator,
  SetMetadata,
  ExecutionContext,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { HttpErrorResponseDto } from '../common/dto/responses.dto';
import { Role } from './role';
import type { Principal } from './role';

export type AuthenticatedRequest = Request & { user: Principal };
export const PUBLIC = Symbol('public');
export const REQUIRED_ROLE = Symbol('role');
export const Public = () => SetMetadata(PUBLIC, true);
export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): Principal =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);

export const Authenticated = () =>
  applyDecorators(
    ApiBearerAuth(),
    ApiUnauthorizedResponse({
      type: HttpErrorResponseDto,
      description: 'Потрібен чинний access-токен',
    }),
  );
export const AdminOnly = () =>
  applyDecorators(
    SetMetadata(REQUIRED_ROLE, Role.Admin),
    Authenticated(),
    ApiForbiddenResponse({
      type: HttpErrorResponseDto,
      description: 'Доступ лише для адміністратора',
    }),
  );
