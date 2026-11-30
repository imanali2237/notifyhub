import { applyDecorators } from '@nestjs/common';
import { ApiAcceptedResponse, ApiOkResponse } from '@nestjs/swagger';
import { ApiErrorResponses } from '../../common/swagger/api-error-responses.decorator.js';
import { TriggerResponseDto } from '../dto/responses/trigger.response.js';

/**
 * The responses shared by every sending endpoint (trigger, email, in-app).
 * Only the 400 description differs, because each validates different fields.
 */
export const ApiTriggerResponses = (badRequest: string) =>
  applyDecorators(
    ApiAcceptedResponse({
      type: TriggerResponseDto,
      description: 'Queued — will be sent shortly',
    }),
    ApiOkResponse({
      type: TriggerResponseDto,
      description:
        'Duplicate — this idempotencyKey was already used; returns the original notifications, nothing re-sent',
    }),
    ApiErrorResponses({
      400: badRequest,
      401: 'Missing, invalid or revoked API key',
      429: 'Too many requests for this API key (RATE_LIMIT_SEND, shared by all sending endpoints); see the Retry-After header',
      503: 'Queue/Redis temporarily unavailable — safe to retry',
    }),
  );
