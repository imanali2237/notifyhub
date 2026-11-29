import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import {
  RATE_LIMIT_POLICY,
  type RateLimitPolicyName,
} from './rate-limit.constants.js';
import { RateLimitGuard } from './rate-limit.guard.js';

/**
 * Limits a route with one of RATE_LIMIT_POLICIES: `@RateLimit('login')`.
 *
 * Put it on the method: method guards run after the controller's guards, so on
 * API-key routes the key is already known when the request is counted.
 * Document the 429 in the route's @ApiErrorResponses.
 */
export const RateLimit = (policy: RateLimitPolicyName) =>
  applyDecorators(
    SetMetadata(RATE_LIMIT_POLICY, policy),
    UseGuards(RateLimitGuard),
  );
