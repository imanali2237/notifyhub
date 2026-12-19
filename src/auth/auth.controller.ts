import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { MessageResponseDto } from '../common/dto/message-response.dto.js';
import { ApiErrorResponses } from '../common/swagger/api-error-responses.decorator.js';
import { API_TAGS, JWT_SECURITY } from '../common/swagger/swagger.constants.js';
import { RateLimit } from '../rate-limit/rate-limit.decorator.js';
import type { AuthUser } from './auth.interfaces.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ResendOtpDto } from './dto/resend-otp.dto.js';
import {
  AccountResponseDto,
  AuthConfigResponseDto,
  LoginResponseDto,
  SessionResponseDto,
  SignupResponseDto,
} from './dto/responses/account.response.js';
import { SignupDto } from './dto/signup.dto.js';
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

@ApiTags(API_TAGS.auth)
@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('config')
  @ApiOperation({
    summary: 'Signup and verification settings',
    description:
      'Public. Tells a login screen whether it can offer signup and whether new accounts must verify their email. Used by the dashboard.',
  })
  @ApiOkResponse({ type: AuthConfigResponseDto })
  config() {
    return this.auth.config();
  }

  @Post('signup')
  @RateLimit('signup')
  @ApiOperation({
    summary: 'Create an account and its tenant',
    description:
      'Creates a user and their tenant in one transaction. If EMAIL_VERIFICATION_REQUIRED=true, a 6-digit code is emailed and must be verified before login. If SIGNUP_ENABLED=false, only the first account can be created.',
  })
  @ApiCreatedResponse({ type: SignupResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body',
    403: 'Signup is disabled on this server, or the setup code is missing or wrong (first account on a production server)',
    409: 'An account with this email already exists',
    429: 'Too many signups from this IP (RATE_LIMIT_AUTH); see the Retry-After header',
  })
  signup(@Body() dto: SignupDto) {
    return this.auth.signup(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOperation({
    summary: 'Log in and get an access token (JWT)',
    description:
      'Use the returned `accessToken` as `Authorization: Bearer <token>` for dashboard routes.',
  })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body',
    401: 'Invalid email or password',
    403: 'Email not verified (only when EMAIL_VERIFICATION_REQUIRED=true)',
    429: 'Too many login attempts from this IP or for this email (RATE_LIMIT_LOGIN); see the Retry-After header',
  })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('session')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOperation({
    summary: 'Log in the dashboard (session cookie)',
    description:
      'Like /login, but the token is set as an httpOnly, SameSite=Strict cookie (`nh_session`) instead of returned, so page scripts can never read it. Requests that use the cookie must send the `X-NotifyHub-CSRF: 1` header.',
  })
  @ApiOkResponse({ type: SessionResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body',
    401: 'Invalid email or password',
    403: 'Email not verified (only when EMAIL_VERIFICATION_REQUIRED=true)',
    429: 'Too many login attempts from this IP or for this email (RATE_LIMIT_LOGIN); see the Retry-After header',
  })
  async createSession(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, expiresAt, account } = await this.auth.createSession(dto);
    setSessionCookie(req, res, token, expiresAt);
    return { ...account, expiresAt };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(JWT_SECURITY)
  @ApiOperation({
    summary: 'Log out',
    description:
      'Ends the session (cookie or Bearer token) used for this request: that token stops working immediately.',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiErrorResponses({ 401: 'Missing, invalid or expired token' })
  async logout(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(user);
    clearSessionCookie(req, res);
    return { message: 'Logged out' };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(JWT_SECURITY)
  @ApiOperation({
    summary: 'Log out everywhere',
    description:
      'Ends every session of your account, on every device, this one included.',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiErrorResponses({ 401: 'Missing, invalid or expired token' })
  async logoutAll(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logoutEverywhere(user);
    clearSessionCookie(req, res);
    return { message: 'Logged out of every session' };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @RateLimit('changePassword')
  @ApiBearerAuth(JWT_SECURITY)
  @ApiOperation({
    summary: 'Change your password',
    description:
      'Needs the current password. The new one follows the signup rules. Every session ends, this one included: log in again.',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body, wrong current password, or the new password is not allowed',
    401: 'Missing, invalid or expired token',
    429: 'Too many attempts from this IP (RATE_LIMIT_LOGIN); see the Retry-After header',
  })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.changePassword(user, dto);
    clearSessionCookie(req, res);
    return result;
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(JWT_SECURITY)
  @ApiOperation({ summary: 'Get the logged-in user and tenant' })
  @ApiOkResponse({ type: AccountResponseDto })
  @ApiErrorResponses({ 401: 'Missing, invalid or expired token' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.userId);
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @RateLimit('verifyEmail')
  @ApiOperation({
    summary: 'Verify your email with the 6-digit code',
    description:
      'Codes expire after OTP_TTL_SECONDS (default 15 min) and allow OTP_MAX_ATTEMPTS (default 5) wrong guesses.',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiErrorResponses({
    400: 'Invalid or expired code, or verification is turned off',
    429: 'Too many wrong attempts — request a new code; or too many requests from this IP (RATE_LIMIT_AUTH, see the Retry-After header)',
  })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto);
  }

  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  @RateLimit('resendOtp')
  @ApiOperation({
    summary: 'Email a new verification code',
    description:
      'Always returns the same message whether or not the account exists. Limited to one code per OTP_RESEND_COOLDOWN_SECONDS (default 60s).',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body, or verification is turned off',
    429: 'Wait before requesting another code; or too many requests from this IP (RATE_LIMIT_AUTH, see the Retry-After header)',
  })
  resendOtp(@Body() dto: ResendOtpDto) {
    return this.auth.resendVerificationCode(dto.email);
  }
}
