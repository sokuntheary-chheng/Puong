import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserDto } from '../../users/dto/users.dto';

/**
 * The sign-in request.
 *
 * `email` is `@IsEmail` rather than "a string containing an @" because the
 * login endpoint is the one place an unauthenticated caller can make the
 * server do work: rejecting the obvious garbage in the pipe keeps bcrypt
 * from running on `*` and `aaaa` for somebody who is not even a user.
 */
export class LoginDto {
  @ApiProperty({ example: 'owner@puong.dev' })
  @IsEmail()
  email: string;

  @ApiProperty({
    writeOnly: true,
    minLength: 8,
    maxLength: 72,
    example: 'Passw0rd!',
    description:
      'Plain text in the request only; compared against a bcrypt digest.',
  })
  @IsString()
  @MinLength(8)
  /** bcrypt truncates at 72 bytes, so a longer "password" would not be one. */
  @MaxLength(72)
  password: string;
}

/** The token from a verification or reset link. Opaque, 43 characters in practice. */
const TOKEN_EXAMPLE = 'k3J0xv9n2m5Qe8bRzT1uYwA4sD7fGhL6pCqVoXiNjMc';

export class ChangePasswordDto {
  @ApiProperty({ writeOnly: true, minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  currentPassword: string;

  @ApiProperty({ writeOnly: true, minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword: string;
}

/** What a correct password answers with when two-step login is on. */
export class TwoFactorRequiredDto {
  @ApiProperty({ example: true })
  twoFactorRequired: true;

  @ApiProperty({
    description:
      'A five-minute token that proves the password was right — and nothing else. It is not a session: send it back with the code to `/auth/2fa/verify`.',
  })
  challenge: string;
}

export class TwoFactorVerifyDto {
  @ApiProperty()
  @IsString()
  @MinLength(20)
  @MaxLength(2000)
  challenge: string;

  @ApiProperty({
    example: '123456',
    description: 'The six-digit code, or one of the one-time recovery codes.',
  })
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code: string;
}

export class TwoFactorEnableDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(10)
  code: string;
}

export class TwoFactorDisableDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code: string;
}

export class TwoFactorSetupDto {
  @ApiProperty({ description: 'The seed, for typing into an app by hand.' })
  secret: string;

  @ApiProperty({ description: 'The `otpauth://` address a QR code encodes.' })
  otpauthUri: string;
}

export class RecoveryCodesDto {
  @ApiProperty({
    type: [String],
    description: 'Shown once. Each works once. Only their hashes are stored.',
  })
  recoveryCodes: string[];
}

export class VerifyEmailDto {
  @ApiProperty({ example: TOKEN_EXAMPLE })
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'owner@puong.dev' })
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: TOKEN_EXAMPLE })
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token: string;

  @ApiProperty({
    writeOnly: true,
    minLength: 8,
    maxLength: 72,
    description: 'The new password. Plain text in the request only.',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

/**
 * What login and registration answer with: the account, and nothing else.
 *
 * Deliberately **no token in the body**. The session is set as an `httpOnly`
 * cookie by the controller, so there is no value in this response that
 * script running on the page can read — which is the whole point of the
 * storage choice MILESTONES.md defends.
 */
export class SessionDto {
  @ApiProperty({ type: UserDto })
  user: UserDto;
}

export class LocaleDto {
  @ApiProperty({ enum: ['en', 'km'] })
  @IsIn(['en', 'km'])
  locale: 'en' | 'km';
}

export class RegenerateCodesDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @ApiProperty({
    example: '123456',
    description: 'A current code from the app.',
  })
  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code: string;
}

export class DeleteAccountDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @ApiProperty({
    required: false,
    example: '123456',
    description: 'Needed only when two-step login is on.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  code?: string;
}
