import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { BEARER_PREFIX } from '../auth.constants.js';
import type { AuthenticatedRequest } from '../auth.interfaces.js';
import { CSRF_HEADER, readSessionCookie } from '../session-cookie.js';
import { SessionsService } from '../sessions.service.js';

/**
 * Protects dashboard routes: @UseGuards(JwtAuthGuard)
 *
 * Takes the login token from either
 *  - the header `Authorization: Bearer <token>` (scripts, Swagger), or
 *  - the dashboard's httpOnly session cookie, which must come with the
 *    X-NotifyHub-CSRF header (see session-cookie.ts).
 * The token must be valid, unexpired and not logged out (SessionsService).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly sessions: SessionsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    req.user = await this.sessions.verify(this.tokenOf(req));
    return true;
  }

  private tokenOf(req: AuthenticatedRequest): string {
    const authorization = req.headers.authorization;
    if (authorization) {
      const [type, token] = authorization.split(' ');
      if (type !== BEARER_PREFIX || !token) {
        throw new UnauthorizedException(
          'Malformed Authorization header: expected Bearer <token>',
        );
      }
      return token;
    }

    const cookie = readSessionCookie(req);
    if (cookie) {
      if (!req.headers[CSRF_HEADER]) {
        throw new UnauthorizedException(
          `Requests that use the session cookie must send the ${CSRF_HEADER} header`,
        );
      }
      return cookie;
    }

    throw new UnauthorizedException(
      'Missing Authorization: Bearer <token> header',
    );
  }
}
