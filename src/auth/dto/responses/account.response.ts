import { ApiProperty } from '@nestjs/swagger';

export class AccountUserDto {
  @ApiProperty({
    format: 'uuid',
    example: 'de3cc034-5d14-48d5-99df-3affdf1f4c3d',
  })
  id: string;

  @ApiProperty({ example: 'ali@myshop.com' })
  email: string;

  @ApiProperty({ type: String, nullable: true, example: 'Ali' })
  name: string | null;

  @ApiProperty({ example: true })
  emailVerified: boolean;
}

export class AccountTenantDto {
  @ApiProperty({
    format: 'uuid',
    example: 'b3f85292-70e9-472d-91de-23c4876989cb',
  })
  id: string;

  @ApiProperty({ example: 'MyShop' })
  name: string;
}

/** The logged-in user and their tenant. Never includes the password hash. */
export class AccountResponseDto {
  @ApiProperty({ type: AccountUserDto })
  user: AccountUserDto;

  @ApiProperty({ type: AccountTenantDto })
  tenant: AccountTenantDto;
}

export class SignupResponseDto extends AccountResponseDto {
  @ApiProperty({
    example:
      'Account created. Check your email for a 6-digit verification code.',
  })
  message: string;
}

export class LoginResponseDto extends AccountResponseDto {
  @ApiProperty({
    description:
      'Send as `Authorization: Bearer <accessToken>`. Expires after JWT_EXPIRES_IN.',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZTNj…',
  })
  accessToken: string;

  @ApiProperty({ example: 'Bearer', enum: ['Bearer'] })
  tokenType: 'Bearer';

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt: Date;
}

/** POST /v1/auth/session: the token is in the httpOnly cookie, not here. */
export class SessionResponseDto extends AccountResponseDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'When the session cookie stops working (JWT_EXPIRES_IN).',
  })
  expiresAt: Date;
}

/** GET /v1/auth/config: what the dashboard's login and signup pages offer. */
export class AuthConfigResponseDto {
  @ApiProperty({
    description:
      'A new account can be created now: SIGNUP_ENABLED=true, or the server has no account yet.',
    example: true,
  })
  signupOpen: boolean;

  @ApiProperty({
    description: 'No account exists yet: the next signup creates the admin.',
    example: false,
  })
  setupRequired: boolean;

  @ApiProperty({
    description:
      'The next signup must include `setupCode` (a production server with no account yet).',
    example: false,
  })
  setupCodeRequired: boolean;

  @ApiProperty({
    description:
      'EMAIL_VERIFICATION_REQUIRED: new accounts must enter an emailed code before logging in.',
    example: false,
  })
  emailVerificationRequired: boolean;
}
