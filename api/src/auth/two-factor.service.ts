import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginThrottle } from './login-throttle.service';
import { deriveKey, open, seal } from './secret-box';
import { base32Encode, generateSecret, otpauthUri, verifyTotp } from './totp';

/** How long somebody has to type the code after the password was right. */
const CHALLENGE_TTL_SECONDS = 5 * 60;

const RECOVERY_CODES = 8;

/** Recovery codes are compared without spaces, dashes or case. */
function normalise(code: string): string {
  return code.replace(/[\s-]/g, '').toLowerCase();
}

function hashCode(code: string): string {
  return createHash('sha256').update(normalise(code)).digest('hex');
}

/** `abcde-fghij`: ten characters read aloud easily, shown once. */
function newRecoveryCode(): string {
  const raw = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase();
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/**
 * Optional two-step login: a six-digit code from an authenticator app after
 * the password, with one-time recovery codes for a lost phone.
 *
 * Decisions worth knowing before reading the code:
 *
 * - **The challenge is not a session.** After a correct password the server
 *   hands back a short-lived token that says only "this password was right".
 *   It is signed with a *different* key from the session cookie, so putting
 *   it in the cookie jar yields a signature failure rather than a login —
 *   otherwise the password alone would be enough, which is the whole thing
 *   this feature exists to prevent.
 * - **A code works once.** The step of the last accepted code is stored and
 *   anything at or before it is refused; the update is conditional, so two
 *   simultaneous submissions of the same code cannot both succeed.
 * - **Wrong codes count against the login rate limit**, by address, so six
 *   digits cannot be guessed at leisure.
 * - **The seed is stored encrypted** (AES-256-GCM, `secret-box.ts`).
 */
@Injectable()
export class TwoFactorService {
  private readonly key: Buffer;
  private readonly challengeKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly throttle: LoginThrottle,
    config: ConfigService,
  ) {
    const signing = config.get<string>('JWT_SECRET') ?? '';
    /* An *empty* value counts as unset: docker-compose passes one for a
       variable nobody set, and deriving the key from "" would give every
       installation the same key. */
    const pinned = config.get<string>('TOTP_SECRET_KEY');
    this.key = deriveKey(
      pinned !== undefined && pinned !== '' ? pinned : signing,
    );
    this.challengeKey = `puong:2fa-challenge:${signing}`;
  }

  /* ---- sign-in ---------------------------------------------------------- */

  /** What a correct password earns an account that has two-step login on. */
  issueChallenge(userId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, purpose: '2fa' },
      { secret: this.challengeKey, expiresIn: CHALLENGE_TTL_SECONDS },
    );
  }

  /** Spends the challenge and a code; returns whose session to issue. */
  async verifyLogin(
    challenge: string,
    code: string,
    address: string,
  ): Promise<string> {
    this.throttle.assertAllowed(address);

    let userId: string;
    try {
      const payload = await this.jwt.verifyAsync<{
        sub?: string;
        purpose?: string;
      }>(challenge, { secret: this.challengeKey });
      if (payload.purpose !== '2fa' || payload.sub === undefined) {
        throw new Error('wrong purpose');
      }
      userId = payload.sub;
    } catch {
      throw new UnauthorizedException(
        'Your sign-in took too long. Please log in again.',
      );
    }

    const accepted = await this.checkSecondFactor(userId, code);
    if (!accepted) {
      this.throttle.recordFailure(address);
      throw new UnauthorizedException('That code is not right.');
    }
    return userId;
  }

  /* ---- turning it on and off -------------------------------------------- */

  /** Starts enrolment: a fresh seed, stored but not yet in force. */
  async begin(userId: string): Promise<{ secret: string; otpauthUri: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, totpEnabledAt: true },
    });
    if (user === null) throw new UnauthorizedException();
    if (user.totpEnabledAt !== null) {
      throw new ConflictException(
        'Two-step login is already on. Turn it off first to set it up again.',
      );
    }

    const secret = generateSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecretEnc: seal(secret, this.key) },
    });
    return { secret, otpauthUri: otpauthUri(secret, user.email) };
  }

  /** The first correct code puts it in force and returns the recovery codes. */
  async enable(userId: string, code: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { totpSecretEnc: true, totpEnabledAt: true },
    });
    if (
      user === null ||
      user.totpSecretEnc === null ||
      user.totpEnabledAt !== null
    ) {
      throw new BadRequestException('Start setting up two-step login first.');
    }

    const step = verifyTotp(
      open(user.totpSecretEnc, this.key),
      code.replace(/\s/g, ''),
      Date.now(),
    );
    if (step === null) {
      throw new BadRequestException(
        'That code is not right. Check the time on your phone and try again.',
      );
    }

    const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { totpEnabledAt: new Date(), totpLastStep: step },
      }),
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.recoveryCode.createMany({
        data: codes.map((value) => ({ userId, codeHash: hashCode(value) })),
      }),
    ]);
    return codes;
  }

  /**
   * "Is this really the member?" for the things a stolen session must not be
   * able to do: the password, and — when two-step login is on — a code.
   *
   * Wrong answers count against the login rate limit and are a 400 rather
   * than a 401, because the SPA reads a 401 as "your session is gone".
   * `requireSecondFactor` is for actions that only make sense with it on
   * (turning it off, new recovery codes); deleting an account asks for a code
   * only when there is one to ask for.
   */
  async confirmIdentity(
    userId: string,
    password: string,
    code: string | undefined,
    address: string,
    options: { requireSecondFactor: boolean },
  ): Promise<void> {
    this.throttle.assertAllowed(address);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, totpEnabledAt: true },
    });
    if (user === null) throw new UnauthorizedException();
    const secondFactorOn = user.totpEnabledAt !== null;
    if (options.requireSecondFactor && !secondFactorOn) {
      throw new BadRequestException('Two-step login is not on.');
    }
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      this.throttle.recordFailure(address);
      throw new BadRequestException('Your password is not right.');
    }
    if (secondFactorOn) {
      if (
        code === undefined ||
        code === '' ||
        !(await this.checkSecondFactor(userId, code))
      ) {
        this.throttle.recordFailure(address);
        throw new BadRequestException('That code is not right.');
      }
    }
  }

  /** Turning it off needs the password *and* a code: a stolen session is not enough. */
  async disable(
    userId: string,
    password: string,
    code: string,
    address: string,
  ): Promise<void> {
    await this.confirmIdentity(userId, password, code, address, {
      requireSecondFactor: true,
    });

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null },
      }),
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
    ]);
  }

  /**
   * A fresh set of eight recovery codes, replacing the old ones (which stop
   * working at once). Needs the password and a current code, like turning
   * two-step login off: new codes are as good as the account.
   */
  async regenerateRecoveryCodes(
    userId: string,
    password: string,
    code: string,
    address: string,
  ): Promise<string[]> {
    await this.confirmIdentity(userId, password, code, address, {
      requireSecondFactor: true,
    });
    const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    await this.prisma.$transaction([
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.recoveryCode.createMany({
        data: codes.map((value) => ({ userId, codeHash: hashCode(value) })),
      }),
    ]);
    return codes;
  }

  /* ---- the check itself -------------------------------------------------- */

  /**
   * Accepts a six-digit code or an unused recovery code, once.
   *
   * Both consume with a *conditional* update and look at how many rows it
   * changed, so a code submitted twice at the same instant is accepted by
   * exactly one of the two requests.
   */
  private async checkSecondFactor(
    userId: string,
    code: string,
  ): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        totpSecretEnc: true,
        totpEnabledAt: true,
        totpLastStep: true,
      },
    });
    if (
      user === null ||
      user.totpEnabledAt === null ||
      user.totpSecretEnc === null
    ) {
      return false;
    }

    const digits = code.replace(/\s/g, '');
    if (/^\d{6}$/.test(digits)) {
      const step = verifyTotp(
        open(user.totpSecretEnc, this.key),
        digits,
        Date.now(),
        user.totpLastStep,
      );
      if (step === null) return false;

      const claimed = await this.prisma.user.updateMany({
        where: {
          id: userId,
          OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
        },
        data: { totpLastStep: step },
      });
      return claimed.count === 1;
    }

    const used = await this.prisma.recoveryCode.updateMany({
      where: { userId, codeHash: hashCode(code), usedAt: null },
      data: { usedAt: new Date() },
    });
    return used.count === 1;
  }
}
