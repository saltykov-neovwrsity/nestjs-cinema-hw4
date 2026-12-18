import { Injectable, ExecutionContext, CanActivate } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRED_ROLE } from '../access.decorators';
import type { AuthenticatedRequest } from '../access.decorators';
import type { Role } from '../role';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const role = this.reflector.getAllAndOverride<Role>(REQUIRED_ROLE, [
      context.getHandler(),
      context.getClass(),
    ]);
    return (
      !role ||
      context.switchToHttp().getRequest<AuthenticatedRequest>().user?.role ===
        role
    );
  }
}
