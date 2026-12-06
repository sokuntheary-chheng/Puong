import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';
import { AuthTokenType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** How long each kind of link works. A reset is the more dangerous one. */
const TTL_MS: Record<AuthTokenType, number> = {
  VERIFY_EMAIL: 24 * 60 * 60 * 1000,
  RESET_PASSWORD: 60 * 60 * 1000,
};

/** One message for every way a link can be bad: wrong, used, expired, other kind. */
const BAD_LINK =
  'This link is invalid or has expired. Please request a new one.';

/**
 * The single-use links behind "verify your email" and "reset your password".
 *
 * - The token is 32 random bytes (`crypto.randomBytes`, not `Math.random`),
 *   shown once — in the email — and stored only as a keyed digest (HMAC).
 * - **Issuing replaces**: a user has at most one live link of each kind, so
 *   "send it again" retires the old one rather than leaving two working.
 * - **Consuming is atomic**: `updateMany … where usedAt is null` flips the
 *   flag and tells us whether *we* flipped it, so two clicks at once — a
 *   mail client pre-fetching the link, and the person — cannot both win.
 */
@Injectable()
export class AccountTokensService {
  /** The key the stored digests are made with — see `digest`. */
  private readonly key: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.key = `puong:link-tokens:${config.get<string>('JWT_SECRET') ?? ''}`;
  }

  /**
   * HMAC-SHA-256 of the token, keyed with a server secret.
   *
   * The token is 256 random bits, so no slow password hash is needed — there
   * is nothing to brute-force. Keying it still means a copy of the table
   * alone cannot be used to test guesses, and it is a keyed digest of a
   * random token, which is what it is, rather than an unkeyed hash that
   * looks like a password store. Rotating `JWT_SECRET` retires any link not
   * yet used (they live an hour or a day at most).
   */
  private digest(token: string): string {
    return createHmac('sha256', this.key).update(token).digest('hex');
  }

  /** Returns the raw token for the email. */
  async issue(userId: string, type: AuthTokenType): Promise<string> {
    const token = randomBytes(32).toString('base64url');

    await this.prisma.$transaction([
      this.prisma.authToken.deleteMany({
        where: { userId, type, usedAt: null },
      }),
      this.prisma.authToken.create({
        data: {
          userId,
          type,
          tokenHash: this.digest(token),
          expiresAt: new Date(Date.now() + TTL_MS[type]),
        },
      }),
    ]);

    return token;
  }

  /** Spends the token and returns whose it was. Throws 400 if it cannot. */
  async consume(token: string, type: AuthTokenType): Promise<string> {
    const row = await this.prisma.authToken.findUnique({
      where: { tokenHash: this.digest(token) },
      select: {
        id: true,
        userId: true,
        type: true,
        expiresAt: true,
        usedAt: true,
      },
    });

    if (
      row === null ||
      row.type !== type ||
      row.usedAt !== null ||
      row.expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(BAD_LINK);
    }

    const spent = await this.prisma.authToken.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (spent.count !== 1) throw new BadRequestException(BAD_LINK);

    return row.userId;
  }

  /** Every unspent link of a kind for one user — after a reset, none may linger. */
  async revokeAll(userId: string, type: AuthTokenType): Promise<void> {
    await this.prisma.authToken.deleteMany({
      where: { userId, type, usedAt: null },
    });
  }
}
