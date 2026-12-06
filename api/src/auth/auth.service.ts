import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import type { CookieOptions } from 'express';
import { appUrl } from '../mail/app-url';
import { MailService } from '../mail/mail.service';
import {
  passwordChanged,
  pickLocale,
  resetPassword as resetMessage,
  verifyEmail as verifyMessage,
} from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import type { CreateUserDto, UserDto } from '../users/dto/users.dto';
import type { SessionPayload } from './auth.guard';
import { AccountTokensService } from './account-tokens.service';
import type { LoginDto } from './dto/auth.dto';
import { LoginThrottle } from './login-throttle.service';

/** How long the browser keeps the cookie, and how long the signature verifies. */
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A bcrypt digest of the literal word `password` at cost 10.
 *
 * Used as the comparison target when the email does not exist, so that
 * "unknown account" and "wrong password" cost the same amount of CPU and
 * the same number of milliseconds — timing is not a second oracle sitting
 * next to the error message. The comparison can never succeed: no account
 * is allowed to hold this value.
 */
/** Same cost as `UsersService`, so a reset hash compares like any other. */
const BCRYPT_ROUNDS = 10;

const DUMMY_DIGEST =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

/**
 * Registration, login, and the session they produce.
 *
 * Passwords never enter this file as anything but a comparison: creating an
 * account is `UsersService.create`, which hashes, and signing in is one
 * `bcrypt.compare` against the stored digest.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly throttle: LoginThrottle,
    private readonly tokens: AccountTokensService,
    private readonly mail: MailService,
  ) {}

  /**
   * Creates the account (hashed, by `UsersService`) for the register flow,
   * and starts address verification.
   *
   * The email is sent *after* the account exists and is never awaited:
   * registering must not fail, or wait, because a mail server is slow.
   */
  async register(dto: CreateUserDto): Promise<UserDto> {
    const user = await this.users.create(dto);
    void this.sendVerification(user);
    return user;
  }

  /* ---- email verification -------------------------------------------- */

  /** The origin the emailed links point at: the browser app, not the API. */
  private appUrl(): string {
    return appUrl(this.config);
  }

  /** Issues a verification link and mails it. Never rejects. */
  async sendVerification(user: {
    id: string;
    email: string;
    displayName: string;
    locale?: string | null;
  }): Promise<void> {
    try {
      const token = await this.tokens.issue(user.id, 'VERIFY_EMAIL');
      await this.mail.send({
        to: user.email,
        ...verifyMessage(pickLocale(user.locale), {
          name: user.displayName,
          link: `${this.appUrl()}/verify-email?token=${token}`,
        }),
      });
    } catch (error) {
      this.logger.error(
        `Could not start email verification: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** "Send it again" for a signed-in member whose address is still unconfirmed. */
  async resendVerification(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        emailVerifiedAt: true,
        locale: true,
      },
    });
    if (user === null || user.emailVerifiedAt !== null) return;
    await this.sendVerification(user);
  }

  /** Spends a verification link and stamps the address as confirmed. */
  async verifyEmail(token: string): Promise<void> {
    const userId = await this.tokens.consume(token, 'VERIFY_EMAIL');
    await this.prisma.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
  }

  /* ---- forgotten password -------------------------------------------- */

  /**
   * Starts a reset for an address — and says nothing about whether it exists.
   *
   * The caller always gets the same empty answer, and the work (a database
   * write and an email) is **not awaited**: otherwise the time taken would
   * tell a stranger which addresses have accounts, which is the thing the
   * identical wording is there to hide.
   */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, email: true, displayName: true, locale: true },
    });
    if (user !== null) void this.sendReset(user);
  }

  /** Issues a reset link and mails it. Never rejects. */
  async sendReset(user: {
    id: string;
    email: string;
    displayName: string;
    locale?: string | null;
  }): Promise<void> {
    try {
      const token = await this.tokens.issue(user.id, 'RESET_PASSWORD');
      await this.mail.send({
        to: user.email,
        ...resetMessage(pickLocale(user.locale), {
          name: user.displayName,
          link: `${this.appUrl()}/reset-password?token=${token}`,
        }),
      });
    } catch (error) {
      this.logger.error(
        `Could not start a password reset: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Spends a reset link and sets the new password.
   *
   * Three things happen together because each is a hole without the others:
   * the hash is replaced; `sessionRevokedAt` is stamped, so every session
   * somebody might already hold with the *old* password stops working (a
   * reset is what you do when you think someone else has your password);
   * and any other unspent reset link is deleted. Following the link also
   * proves the inbox, so the address counts as verified.
   */
  async resetPassword(token: string, password: string): Promise<void> {
    const userId = await this.tokens.consume(token, 'RESET_PASSWORD');
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now = new Date();

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, sessionRevokedAt: now },
      select: { id: true, email: true, displayName: true, locale: true },
    });
    await this.prisma.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: now },
    });
    await this.tokens.revokeAll(userId, 'RESET_PASSWORD');
    void this.sendPasswordChanged(user, 'reset');
  }

  /**
   * A signed-in member changes their own password.
   *
   * The current password is required (a stolen session alone must not be
   * enough to take the account), and a wrong one counts against the same
   * per-address limit as a wrong login — otherwise this endpoint would be a
   * second place to guess it. Every *other* session is signed out
   * (`sessionRevokedAt`); the caller gets a fresh one from the controller,
   * so they are not signed out of the browser they are using.
   *
   * Returns the revocation instant, which the new token must be later than.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    address: string,
  ): Promise<Date> {
    this.throttle.assertAllowed(address);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        locale: true,
        passwordHash: true,
      },
    });
    if (user === null) throw new UnauthorizedException();

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      this.throttle.recordFailure(address);
      throw new BadRequestException('Your current password is not right.');
    }
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw new BadRequestException(
        'Choose a new password that is different from the current one.',
      );
    }

    const stamp = new Date();
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS),
        sessionRevokedAt: stamp,
      },
    });
    void this.sendPasswordChanged(user, 'settings');
    return stamp;
  }

  /**
   * The safety alert: "your password was just changed — if that was not you,
   * act now". It goes to the address on file, which is the one thing an
   * attacker who has just changed the password cannot have changed along
   * with it.
   */
  async sendPasswordChanged(
    user: { email: string; displayName: string; locale?: string | null },
    how: 'settings' | 'reset',
  ): Promise<void> {
    try {
      await this.mail.send({
        to: user.email,
        ...passwordChanged(pickLocale(user.locale), {
          name: user.displayName,
          how,
          link: `${this.appUrl()}/forgot-password`,
        }),
      });
    } catch (error) {
      this.logger.error(
        `Could not send the password-changed alert: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * Verifies an email and password and returns the account to sign in.
   *
   * One message covers both failure cases — "Email or password is
   * incorrect" — because a form that distinguishes "no such account" from
   * "wrong password" is a free account-existence oracle, and this API holds
   * family names and addresses that are worth not enumerating.
   *
   * `address` is the caller's, for `LoginThrottle`: the limit is checked
   * before the password is compared and recorded after a miss, so the count
   * is of guesses rather than of requests.
   */
  async login(dto: LoginDto, address: string): Promise<UserDto> {
    this.throttle.assertAllowed(address);

    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });

    const ok = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_DIGEST,
    );
    if (user === null || !ok) {
      this.throttle.recordFailure(address);
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    return this.users.get(user.id);
  }

  /** Remembers the language the member chose, for the emails. */
  async setLocale(userId: string, locale: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { locale: pickLocale(locale) },
    });
  }

  /** The account behind the cookie, read fresh rather than trusted from the token. */
  me(userId: string): Promise<UserDto> {
    return this.users.get(userId);
  }

  /**
   * The server half of signing out: stamp the moment, and every token issued
   * at or before it stops being honoured by `AuthGuard`.
   *
   * `updateMany` rather than `update` because this runs from a `@Public()`
   * route — logging out twice, or with a cookie for an account that has since
   * gone, must stay a 204 rather than becoming a 404 in somebody's face on
   * their way out.
   */
  async revokeSession(userId: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id: userId },
      data: { sessionRevokedAt: new Date() },
    });
  }

  /**
   * Signs the session. `sub` is the one field every guard reads.
   *
   * `iatMs` is added here rather than left to the library: the library writes
   * `iat` in whole seconds, and `AuthGuard` has to tell a token issued *after*
   * a sign-out apart from one issued *before* it inside the same second.
   */
  issueToken(
    user: { id: string; email: string; displayName: string },
    laterThan?: Date,
  ): Promise<string> {
    const payload: SessionPayload = {
      sub: user.id,
      email: user.email,
      name: user.displayName,
      /* `laterThan`: after a password change the account is stamped as
         revoked "now", and a token is only honoured if it was issued
         *after* that stamp — so the caller's new session must be at least
         a millisecond past it. */
      iatMs: Math.max(Date.now(), (laterThan?.getTime() ?? 0) + 1),
    };
    return this.jwt.signAsync(payload, { expiresIn: SESSION_TTL_MS / 1000 });
  }

  /**
   * The cookie the browser is given.
   *
   * - `httpOnly` — script cannot read it, so script injected into the page
   *   cannot take the session with it. This is the answer to M3's explain
   *   question, and the reason login answers with the account rather than a
   *   token.
   * - `sameSite: 'strict'` — the browser will not attach this cookie to a
   *   request that another site caused, which is most of CSRF refused before
   *   the server sees anything. The `Origin` check in `AuthGuard` is the
   *   second lock on the same door.
   * - `secure` — from the environment, because a `Secure` cookie is dropped
   *   by the browser over plain `http`, and this stack is served over http
   *   on `localhost` in development. It must be `true` behind TLS.
   * - `maxAge` — seven days, and the JWT expires with it: a cookie that
   *   outlives its signature would just fail verification on every request.
   */
  cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.get<string>('COOKIE_SECURE') === 'true',
      path: '/',
      maxAge: SESSION_TTL_MS,
    };
  }
}
