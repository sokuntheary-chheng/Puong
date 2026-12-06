import {
  BadRequestException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import type { UsersService } from '../users/users.service';
import type { MailService } from '../mail/mail.service';
import type { AccountTokensService } from './account-tokens.service';
import { AuthService } from './auth.service';
import { LoginThrottle } from './login-throttle.service';

/** Typed matchers: `expect.*` returns `any`, which the lint rules rightly distrust. */
const anyDate = expect.any(Date) as Date;
const containing = (text: string): string =>
  expect.stringContaining(text) as string;

describe('AuthService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let users: { create: jest.Mock; get: jest.Mock };
  let jwt: { signAsync: jest.Mock };
  let config: { get: jest.Mock };
  let throttle: LoginThrottle;
  let tokens: { issue: jest.Mock; consume: jest.Mock; revokeAll: jest.Mock };
  let mail: { send: jest.Mock };
  let service: AuthService;
  let hash: string;

  beforeAll(async () => {
    hash = await bcrypt.hash('student-pass', 4);
  });

  beforeEach(() => {
    prisma = createPrismaMock();
    users = { create: jest.fn(), get: jest.fn() };
    jwt = { signAsync: jest.fn().mockResolvedValue('signed.jwt.token') };
    config = { get: jest.fn() };
    throttle = new LoginThrottle();
    tokens = {
      issue: jest.fn().mockResolvedValue('the-raw-token'),
      consume: jest.fn(),
      revokeAll: jest.fn().mockResolvedValue(undefined),
    };
    mail = { send: jest.fn().mockResolvedValue(true) };
    service = new AuthService(
      asPrisma(prisma),
      users as unknown as UsersService,
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
      throttle,
      tokens as unknown as AccountTokensService,
      mail as unknown as MailService,
    );
  });

  describe('login', () => {
    it('returns the account for a correct email and password', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        passwordHash: hash,
      });
      users.get.mockResolvedValue({ id: 'u1' });

      await expect(
        service.login(
          { email: ' Dara@Example.edu ', password: 'student-pass' },
          '1.1.1.1',
        ),
      ).resolves.toEqual({ id: 'u1' });
      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'dara@example.edu' } }),
      );
    });

    it('gives the same 401 message for a wrong password and an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        passwordHash: hash,
      });
      const wrongPassword = await service
        .login({ email: 'dara@example.edu', password: 'nope' }, '1.1.1.1')
        .catch((e: unknown) => e as UnauthorizedException);

      prisma.user.findUnique.mockResolvedValueOnce(null);
      const unknownEmail = await service
        .login({ email: 'ghost@example.edu', password: 'nope' }, '1.1.1.1')
        .catch((e: unknown) => e as UnauthorizedException);

      expect(wrongPassword).toBeInstanceOf(UnauthorizedException);
      expect(unknownEmail).toBeInstanceOf(UnauthorizedException);
      expect((wrongPassword as UnauthorizedException).message).toBe(
        (unknownEmail as UnauthorizedException).message,
      );
    });

    it('blocks an address after ten failures, before touching the database', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      for (let i = 0; i < 10; i++) {
        await service
          .login({ email: 'x@example.edu', password: 'bad' }, '9.9.9.9')
          .catch(() => undefined);
      }
      prisma.user.findUnique.mockClear();

      await expect(
        service.login({ email: 'x@example.edu', password: 'bad' }, '9.9.9.9'),
      ).rejects.toMatchObject({ status: 429 });
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });
  });

  it('register delegates to UsersService, which owns hashing', async () => {
    users.create.mockResolvedValue({ id: 'u9' });
    const dto = {
      email: 'a@b.c',
      displayName: 'A',
      password: 'long enough pw',
    };
    await expect(service.register(dto)).resolves.toEqual({ id: 'u9' });
    expect(users.create).toHaveBeenCalledWith(dto);
  });

  it('revokeSession uses updateMany so a double logout stays a success', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.revokeSession('gone')).resolves.toBeUndefined();
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'gone' },
      data: { sessionRevokedAt: anyDate },
    });
  });

  it('issueToken puts only identity and a millisecond timestamp in the payload', async () => {
    await service.issueToken({ id: 'u1', email: 'a@b.c', displayName: 'Ana' });
    const [payload] = jwt.signAsync.mock.calls[0] as [Record<string, unknown>];
    expect(Object.keys(payload).sort()).toEqual([
      'email',
      'iatMs',
      'name',
      'sub',
    ]);
    expect(payload.sub).toBe('u1');
  });

  describe('cookieOptions', () => {
    it('is httpOnly and SameSite=Strict, always', () => {
      config.get.mockReturnValue(undefined);
      expect(service.cookieOptions()).toMatchObject({
        httpOnly: true,
        sameSite: 'strict',
        secure: false,
        path: '/',
      });
    });

    it('is Secure when COOKIE_SECURE=true', () => {
      config.get.mockReturnValue('true');
      expect(service.cookieOptions().secure).toBe(true);
    });
  });

  /** Lets a fire-and-forget `void this.send…()` finish before asserting. */
  const flush = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve));

  describe('email verification', () => {
    const user = {
      id: 'u9',
      email: 'new@example.com',
      displayName: 'New Person',
    };

    beforeEach(() => {
      config.get.mockImplementation((key: string) =>
        key === 'APP_URL' ? 'https://puong.example/' : undefined,
      );
    });

    it('registering creates the account and mails a verification link', async () => {
      users.create.mockResolvedValue(user);

      await expect(
        service.register({
          email: user.email,
          displayName: user.displayName,
          password: 'pw-pw-pw-1',
        }),
      ).resolves.toEqual(user);
      await flush();

      expect(tokens.issue).toHaveBeenCalledWith('u9', 'VERIFY_EMAIL');
      expect(mail.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'new@example.com',
          text: containing(
            'https://puong.example/verify-email?token=the-raw-token',
          ),
        }),
      );
    });

    it('registering still succeeds when the mail cannot be sent', async () => {
      users.create.mockResolvedValue(user);
      mail.send.mockRejectedValue(new Error('smtp down'));

      await expect(
        service.register({
          email: user.email,
          displayName: user.displayName,
          password: 'pw-pw-pw-1',
        }),
      ).resolves.toEqual(user);
      await flush();
    });

    it('verifyEmail spends the token and stamps only an unverified account', async () => {
      tokens.consume.mockResolvedValue('u9');

      await service.verifyEmail('t'.repeat(30));

      expect(tokens.consume).toHaveBeenCalledWith(
        't'.repeat(30),
        'VERIFY_EMAIL',
      );
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'u9', emailVerifiedAt: null },
        data: { emailVerifiedAt: anyDate },
      });
    });

    it('verifyEmail stamps nothing when the token is refused', async () => {
      tokens.consume.mockRejectedValue(new Error('bad link'));

      await expect(service.verifyEmail('x'.repeat(30))).rejects.toThrow(
        'bad link',
      );
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('resend does nothing for an account that is already verified', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        emailVerifiedAt: new Date(),
      });

      await service.resendVerification('u9');

      expect(tokens.issue).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('resend mails a fresh link to an unverified account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        emailVerifiedAt: null,
      });

      await service.resendVerification('u9');

      expect(tokens.issue).toHaveBeenCalledWith('u9', 'VERIFY_EMAIL');
      expect(mail.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('password reset', () => {
    beforeEach(() => {
      config.get.mockImplementation((key: string) =>
        key === 'CORS_ORIGIN'
          ? 'http://localhost:8080,http://other'
          : undefined,
      );
    });

    it('an unknown address issues nothing and mails nothing — and does not say so', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.forgotPassword('ghost@example.com'),
      ).resolves.toBeUndefined();
      await flush();

      expect(tokens.issue).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('a known address (any case) gets a one-hour reset link', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        email: 'dara@example.com',
        displayName: 'Dara',
      });

      await service.forgotPassword('  Dara@Example.com ');
      await flush();

      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'dara@example.com' } }),
      );
      expect(tokens.issue).toHaveBeenCalledWith('u1', 'RESET_PASSWORD');
      expect(mail.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'dara@example.com',
          text: containing(
            'http://localhost:8080/reset-password?token=the-raw-token',
          ),
        }),
      );
    });

    it('a mail failure never reaches the caller of forgotPassword', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        email: 'a@b.co',
        displayName: 'A',
      });
      tokens.issue.mockRejectedValue(new Error('db down'));

      await expect(service.forgotPassword('a@b.co')).resolves.toBeUndefined();
      await flush();
    });

    it('reset stores a bcrypt digest, signs the account out everywhere and retires other links', async () => {
      tokens.consume.mockResolvedValue('u1');
      prisma.user.update.mockResolvedValue({
        id: 'u1',
        email: 'dara@example.com',
        displayName: 'Dara',
      });

      await service.resetPassword('r'.repeat(30), 'a-brand-new-pass');

      expect(tokens.consume).toHaveBeenCalledWith(
        'r'.repeat(30),
        'RESET_PASSWORD',
      );
      const call = (prisma.user.update.mock.calls as unknown[][])[0]?.[0] as {
        where: { id: string };
        data: { passwordHash: string; sessionRevokedAt: Date };
      };
      expect(call.where).toEqual({ id: 'u1' });
      expect(call.data.passwordHash).not.toBe('a-brand-new-pass');
      await expect(
        bcrypt.compare('a-brand-new-pass', call.data.passwordHash),
      ).resolves.toBe(true);
      expect(call.data.sessionRevokedAt).toBeInstanceOf(Date);
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'u1', emailVerifiedAt: null },
        data: { emailVerifiedAt: anyDate },
      });
      expect(tokens.revokeAll).toHaveBeenCalledWith('u1', 'RESET_PASSWORD');
    });

    it('reset changes nothing when the link is refused', async () => {
      tokens.consume.mockRejectedValue(new Error('bad link'));

      await expect(
        service.resetPassword('x'.repeat(30), 'whatever-pass'),
      ).rejects.toThrow('bad link');
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('safety alert and changing a password', () => {
    const me = { id: 'u1', email: 'dara@example.com', displayName: 'Dara' };

    it('a reset emails the address on file about it', async () => {
      tokens.consume.mockResolvedValue('u1');
      prisma.user.update.mockResolvedValue(me);

      await service.resetPassword('r'.repeat(30), 'a-brand-new-pass');
      await flush();

      expect(mail.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'dara@example.com',
          subject: 'Your Puong password was changed',
          text: containing('/forgot-password'),
        }),
      );
    });

    it('the alert says what to do if it was not you', async () => {
      await service.sendPasswordChanged(me, 'settings');

      const sent = (mail.send.mock.calls as [{ text: string }][])[0]?.[0];
      expect(sent?.text).toContain(
        'was just changed using your account settings',
      );
      expect(sent?.text).toContain('If it was not you');
    });

    it('a failing mail server never breaks the alert', async () => {
      mail.send.mockRejectedValue(new Error('smtp down'));

      await expect(
        service.sendPasswordChanged(me, 'reset'),
      ).resolves.toBeUndefined();
    });

    describe('changePassword', () => {
      let currentHash: string;

      beforeAll(async () => {
        currentHash = await bcrypt.hash('current-pass-1', 4);
      });

      beforeEach(() => {
        prisma.user.findUnique.mockResolvedValue({
          ...me,
          passwordHash: currentHash,
        });
      });

      it('with the right current password: replaces the hash, signs others out, alerts, and returns the stamp', async () => {
        const stamp = await service.changePassword(
          'u1',
          'current-pass-1',
          'brand-new-pass-2',
          '1.1.1.1',
        );
        await flush();

        const call = (prisma.user.update.mock.calls as unknown[][])[0]?.[0] as {
          data: { passwordHash: string; sessionRevokedAt: Date };
        };
        await expect(
          bcrypt.compare('brand-new-pass-2', call.data.passwordHash),
        ).resolves.toBe(true);
        expect(call.data.sessionRevokedAt).toBe(stamp);
        expect(mail.send).toHaveBeenCalledWith(
          expect.objectContaining({ to: 'dara@example.com' }),
        );
      });

      it('refuses a wrong current password with a 400 (never a 401, which would sign the page out)', async () => {
        const error = await service
          .changePassword(
            'u1',
            'not-the-password',
            'brand-new-pass-2',
            '1.1.1.1',
          )
          .catch((e: unknown) => e as BadRequestException);

        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).message).toMatch(
          /current password is not right/,
        );
        expect(prisma.user.update).not.toHaveBeenCalled();
      });

      it('counts wrong current passwords against the login limit, then answers 429', async () => {
        for (let i = 0; i < 10; i++) {
          await service
            .changePassword(
              'u1',
              'wrong-wrong-1',
              'brand-new-pass-2',
              '9.9.9.9',
            )
            .catch(() => undefined);
        }

        await expect(
          service.changePassword(
            'u1',
            'current-pass-1',
            'brand-new-pass-2',
            '9.9.9.9',
          ),
        ).rejects.toBeInstanceOf(HttpException);
      });

      it('refuses a "new" password that is the same as the current one', async () => {
        await expect(
          service.changePassword(
            'u1',
            'current-pass-1',
            'current-pass-1',
            '1.1.1.1',
          ),
        ).rejects.toThrow(/different/);
        expect(prisma.user.update).not.toHaveBeenCalled();
      });

      it('refuses an account that no longer exists', async () => {
        prisma.user.findUnique.mockResolvedValue(null);

        await expect(
          service.changePassword(
            'gone',
            'current-pass-1',
            'brand-new-pass-2',
            '1.1.1.1',
          ),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      });
    });

    describe('issueToken', () => {
      it('a token issued "later than" a stamp is at least a millisecond past it', async () => {
        const stamp = new Date(Date.now() + 5_000);

        await service.issueToken(me, stamp);

        const payload = (
          jwt.signAsync.mock.calls as [{ iatMs: number }][]
        )[0]?.[0];
        expect(payload?.iatMs).toBeGreaterThan(stamp.getTime());
      });

      it('without a stamp it is simply now', async () => {
        const before = Date.now();
        await service.issueToken(me);

        const payload = (
          jwt.signAsync.mock.calls as [{ iatMs: number }][]
        )[0]?.[0];
        expect(payload?.iatMs).toBeGreaterThanOrEqual(before);
      });
    });
  });
});

describe('LoginThrottle', () => {
  afterEach(() => jest.useRealTimers());

  it('allows a fresh address and counts addresses independently', () => {
    const throttle = new LoginThrottle();
    for (let i = 0; i < 10; i++) throttle.recordFailure('a');
    expect(() => throttle.assertAllowed('a')).toThrow(HttpException);
    expect(() => throttle.assertAllowed('b')).not.toThrow();
  });

  it('forgets failures once the minute has passed', () => {
    jest.useFakeTimers();
    const throttle = new LoginThrottle();
    for (let i = 0; i < 10; i++) throttle.recordFailure('a');
    expect(() => throttle.assertAllowed('a')).toThrow(HttpException);

    jest.advanceTimersByTime(61_000);
    expect(() => throttle.assertAllowed('a')).not.toThrow();
  });

  describe('AuthService.setLocale', () => {
    it('stores Khmer as Khmer and anything else as English', async () => {
      const prisma = createPrismaMock();
      const service = new AuthService(
        asPrisma(prisma),
        {} as unknown as UsersService,
        {} as unknown as JwtService,
        { get: jest.fn() } as unknown as ConfigService,
        new LoginThrottle(),
        {} as unknown as AccountTokensService,
        {} as unknown as MailService,
      );

      await service.setLocale('u1', 'km');
      await service.setLocale('u1', 'fr');

      expect(prisma.user.update).toHaveBeenNthCalledWith(1, {
        where: { id: 'u1' },
        data: { locale: 'km' },
      });
      expect(prisma.user.update).toHaveBeenNthCalledWith(2, {
        where: { id: 'u1' },
        data: { locale: 'en' },
      });
    });
  });
});
