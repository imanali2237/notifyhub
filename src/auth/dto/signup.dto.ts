import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NormalizeEmail } from '../../common/transformers/normalize-email.transformer.js';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../password/password-policy.js';

export class SignupDto {
  @ApiProperty({
    description: 'Login email. Trimmed and lowercased.',
    example: 'ali@myshop.com',
    maxLength: 254,
  })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    description:
      'At least 10 characters. Refused if it is a commonly breached password or contains the email address. Stored only as an argon2id hash.',
    example: 'correct-horse-battery',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    format: 'password',
  })
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;

  @ApiPropertyOptional({ example: 'Ali', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiProperty({
    description: 'Your organization or app. Becomes your tenant.',
    example: 'MyShop',
    minLength: 2,
    maxLength: 100,
  })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  tenantName: string;

  @ApiPropertyOptional({
    description:
      'Needed only for the first account on a production server (NODE_ENV=production): the code printed in the server logs at startup, or SETUP_CODE.',
    example: '9F3A-41C2-7B0D-E5A8',
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  setupCode?: string;
}
