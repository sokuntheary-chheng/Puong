import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiAcceptedResponse,
  ApiExtraModels,
  ApiTags,
  getSchemaPath,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  BAD_REQUEST,
  CONFLICT,
  TOO_MANY_REQUESTS,
} from '../common/api-responses';
import { CreateUserDto, UserDto } from '../users/dto/users.dto';
import { AuthService } from './auth.service';
import { SESSION_COOKIE, type Actor } from './auth.guard';
import { CurrentUser } from './current-user.decorator';
import { Public } from './public.decorator';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  ForgotPasswordDto,
  LocaleDto,
  LoginDto,
  RecoveryCodesDto,
  RegenerateCodesDto,
  ResetPasswordDto,
  SessionDto,
  TwoFactorDisableDto,
  TwoFactorEnableDto,
  TwoFactorRequiredDto,
  TwoFactorSetupDto,
  TwoFactorVerifyDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { AccountService } from './account.service';
import { DevicesService } from './devices.service';
import { TwoFactorService } from './two-factor.service';

/**
 * Rate limits on the two endpoints that create a session, and why they are
 * not the same mechanism:
 *
 * - **register** counts every request: ten a minute from one address, via
 *   `@Throttle` on the route. Nobody legitimately creates accounts faster
 *   than that, so there is nothing to spare and the library's counter is the
 *   whole answer.
 * - **login** counts only the attempts that *failed* — see
 *   `LoginThrottle`. A request that signs in successfully is not an attack,
 *   and a limit that charged for it would also charge the member signing in
 *   on their second device, or the verification script signing in as the
 *   whole demo family.
 *
 * Both arrive as `429` in the standard error body, and both key on the
 * caller's address — which is the client's, not nginx's, only while
 * `TRUST_PROXY` is on (see `main.ts`).
 */
const REGISTER_ATTEMPTS_PER_MINUTE = 10;

/**
 * The session: how you get one, and how you lose it.
 *
 * The controller owns the cookie — signing, setting and clearing it — while
 * the service owns the password. That split is deliberate: a service that
 * can write to the response could set an unauthenticated session anywhere,
 * and a controller that compared passwords could forget to hash one.
 *
 * Nothing here returns a token in the body. The browser is handed a value
 * it cannot read (`httpOnly`), and the account is what the SPA keeps.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly twoFactor: TwoFactorService,
    private readonly account: AccountService,
    private readonly devices: DevicesService,
  ) {}

  @Public()
  @Throttle({
    default: { limit: REGISTER_ATTEMPTS_PER_MINUTE, ttl: 60_000 },
  })
  @Post('register')
  @ApiOperation({
    summary: 'Create an account and sign in as it',
    description:
      'Registration plus a session in one step: the account is created with a bcrypt hash (cost 10) and the session is set as an `httpOnly`, `SameSite=Strict` cookie. Nothing in the body is a token.',
  })
  @ApiCreatedResponse({ type: SessionDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiConflictResponse(CONFLICT)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async register(
    @Body() dto: CreateUserDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionDto> {
    const user = await this.auth.register(dto);
    await this.setSession(response, user);
    return { user };
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({
    summary: 'Sign in',
    description:
      'Answers 200 with the account and sets the session cookie. A wrong email and a wrong password are the same 401 with the same message; ten failures in a minute turn the next attempt into a 429.',
  })
  @ApiExtraModels(SessionDto, TwoFactorRequiredDto)
  @ApiOkResponse({
    description:
      'Either the signed-in account, or — when the account has two-step login on — a challenge to answer with a code at `/auth/2fa/verify`. No cookie is set until then.',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(SessionDto) },
        { $ref: getSchemaPath(TwoFactorRequiredDto) },
      ],
    },
  })
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionDto | TwoFactorRequiredDto> {
    // The address the limiter counts by. Express always fills `ip`; the
    // `??` is for the type, and shares one bucket for any request that
    // somehow arrives without one — conservative in the right direction.
    const user = await this.auth.login(dto, request.ip ?? 'unknown');
    if (user.totpEnabledAt !== null) {
      /* The password was right, but that is only half of it: no cookie yet. */
      return {
        twoFactorRequired: true,
        challenge: await this.twoFactor.issueChallenge(user.id),
      };
    }
    await this.setSession(response, user);
    void this.devices.noteSignIn(user, request.headers['user-agent']);
    return { user };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('2fa/verify')
  @ApiOperation({
    summary: 'Finish signing in with a second-step code',
    description:
      'Takes the challenge from `/auth/login` and a six-digit code (or a recovery code). A wrong code is a 401 and counts against the login rate limit. A code works once.',
  })
  @ApiOkResponse({ type: SessionDto })
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async verifyTwoFactor(
    @Body() dto: TwoFactorVerifyDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionDto> {
    const userId = await this.twoFactor.verifyLogin(
      dto.challenge,
      dto.code,
      request.ip ?? 'unknown',
    );
    const user = await this.auth.me(userId);
    await this.setSession(response, user);
    void this.devices.noteSignIn(user, request.headers['user-agent']);
    return { user };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('change-password')
  @ApiOperation({
    summary: 'Change my password',
    description:
      'Needs the current password. Signs every other device out and keeps this one signed in (a fresh cookie is set). A wrong current password is a 400 and counts against the login rate limit. An alert email goes to the address on file.',
  })
  @ApiNoContentResponse({
    description: 'Changed; a new session cookie is set.',
  })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async changePassword(
    @CurrentUser() actor: Actor,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const stamp = await this.auth.changePassword(
      actor.id,
      dto.currentPassword,
      dto.newPassword,
      request.ip ?? 'unknown',
    );
    const user = await this.auth.me(actor.id);
    const token = await this.auth.issueToken(user, stamp);
    response.cookie(SESSION_COOKIE, token, this.auth.cookieOptions());
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('2fa/setup')
  @ApiOperation({
    summary: 'Begin setting up two-step login',
    description:
      'Creates a fresh seed (stored encrypted, not yet in force) and returns it with the `otpauth://` address for a QR code. 409 if it is already on.',
  })
  @ApiOkResponse({ type: TwoFactorSetupDto })
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  setupTwoFactor(@CurrentUser() actor: Actor): Promise<TwoFactorSetupDto> {
    return this.twoFactor.begin(actor.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('2fa/enable')
  @ApiOperation({
    summary: 'Switch two-step login on with a first code',
    description:
      'Returns the eight one-time recovery codes — **this is the only time they are shown**.',
  })
  @ApiOkResponse({ type: RecoveryCodesDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async enableTwoFactor(
    @CurrentUser() actor: Actor,
    @Body() dto: TwoFactorEnableDto,
  ): Promise<RecoveryCodesDto> {
    return { recoveryCodes: await this.twoFactor.enable(actor.id, dto.code) };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('2fa/disable')
  @ApiOperation({
    summary: 'Switch two-step login off',
    description:
      'Needs the password **and** a current code (or a recovery code): a stolen session alone cannot turn the protection off.',
  })
  @ApiNoContentResponse({
    description: 'Off; the seed and recovery codes are deleted.',
  })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async disableTwoFactor(
    @CurrentUser() actor: Actor,
    @Body() dto: TwoFactorDisableDto,
    @Req() request: Request,
  ): Promise<void> {
    await this.twoFactor.disable(
      actor.id,
      dto.password,
      dto.code,
      request.ip ?? 'unknown',
    );
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('2fa/recovery-codes')
  @ApiOperation({
    summary: 'Replace my recovery codes',
    description:
      'Needs the password and a current code. The old codes stop working at once; the eight new ones are shown only in this answer.',
  })
  @ApiOkResponse({ type: RecoveryCodesDto })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async regenerateRecoveryCodes(
    @CurrentUser() actor: Actor,
    @Body() dto: RegenerateCodesDto,
    @Req() request: Request,
  ): Promise<RecoveryCodesDto> {
    return {
      recoveryCodes: await this.twoFactor.regenerateRecoveryCodes(
        actor.id,
        dto.password,
        dto.code,
        request.ip ?? 'unknown',
      ),
    };
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('locale')
  @ApiOperation({
    summary: 'Remember my language',
    description: 'The language of the emails sent to this account.',
  })
  @ApiNoContentResponse({ description: 'Saved.' })
  async setLocale(
    @CurrentUser() actor: Actor,
    @Body() dto: LocaleDto,
  ): Promise<void> {
    await this.auth.setLocale(actor.id, dto.locale);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('delete-account')
  @ApiOperation({
    summary: 'Delete my account',
    description:
      'Needs the password (and a code when two-step login is on). Refused with a 409 while you still own a tree. Removes the account, memberships and **private** memories; what you shared with a tree stays, under its owner. Clears the session cookie. This cannot be undone.',
  })
  @ApiNoContentResponse({ description: 'Deleted; the cookie is cleared.' })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiConflictResponse(CONFLICT)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async deleteAccount(
    @CurrentUser() actor: Actor,
    @Body() dto: DeleteAccountDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.account.deleteAccount(
      actor.id,
      dto.password,
      dto.code,
      request.ip ?? 'unknown',
    );
    response.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Sign out',
    description:
      'Clears the session cookie **and** stamps `User.sessionRevokedAt`, so the token itself stops being honoured — a copy taken before signing out is refused from then on, not merely left un-served by this browser. Public and idempotent: logging out twice, or without a session, is still a 204.',
  })
  @ApiNoContentResponse({
    description: 'The cookie is gone. Nothing in the body.',
  })
  async logout(
    @Req() request: Request & { user?: Actor },
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    if (request.user !== undefined) {
      await this.auth.revokeSession(request.user.id);
    }
  }

  @Get('me')
  @ApiOperation({
    summary: 'Who is signed in',
    description:
      'Read from the cookie, and re-read from the database rather than trusted from the token, so a renamed or removed account is reflected immediately.',
  })
  @ApiOkResponse({ type: UserDto })
  me(@CurrentUser() actor: Actor): Promise<UserDto> {
    return this.auth.me(actor.id);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('verify-email')
  @ApiOperation({
    summary: 'Confirm an email address',
    description:
      'Spends the single-use token from the emailed link. 400 for a token that is wrong, already used, expired, or of the other kind — all with the same message.',
  })
  @ApiNoContentResponse({ description: 'The address is confirmed.' })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async verifyEmail(@Body() dto: VerifyEmailDto): Promise<void> {
    await this.auth.verifyEmail(dto.token);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('verify-email/resend')
  @ApiOperation({
    summary: 'Send the verification email again',
    description:
      'For the signed-in member. Replaces any earlier link; does nothing if the address is already confirmed.',
  })
  @ApiNoContentResponse({
    description: 'A new link was sent (or none was needed).',
  })
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async resendVerification(@CurrentUser() actor: Actor): Promise<void> {
    await this.auth.resendVerification(actor.id);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post('forgot-password')
  @ApiOperation({
    summary: 'Ask for a password-reset email',
    description:
      'Always answers 202 with an empty body — whether or not the address has an account, and whether or not mail could be sent — so the endpoint cannot be used to find out who is registered.',
  })
  @ApiAcceptedResponse({
    description: 'If the address has an account, a link is on its way.',
  })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<void> {
    await this.auth.forgotPassword(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @Post('reset-password')
  @ApiOperation({
    summary: 'Set a new password from an emailed link',
    description:
      'Spends the single-use token, replaces the password, and signs the account out everywhere (`sessionRevokedAt`). Does not sign in: the person logs in with the new password.',
  })
  @ApiNoContentResponse({ description: 'The password was changed.' })
  @ApiBadRequestResponse(BAD_REQUEST)
  @ApiTooManyRequestsResponse(TOO_MANY_REQUESTS)
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.auth.resetPassword(dto.token, dto.password);
  }

  private async setSession(response: Response, user: UserDto): Promise<void> {
    const token = await this.auth.issueToken(user);
    response.cookie(SESSION_COOKIE, token, this.auth.cookieOptions());
  }
}
