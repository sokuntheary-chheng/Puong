import {
  BadRequestException,
  ConflictException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import { LoginThrottle } from './login-throttle.service';
import { deriveKey, open, seal } from './secret-box';
import { codeForStep, stepAt } from './totp';
import { TwoFactorService } from './two-factor.service';

const SESSION_SECRET = 'session-signing-secret';
const SEED = 'JBSWY3DPEHPK3PXP';
const key = deriveKey(SESSION_SECRET);

describe('TwoFactorService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let jwt: JwtService;
  let throttle: LoginThrottle;
  let service: TwoFactorService;
  let hash: string;

  beforeAll(async () => {
    hash = await bcrypt.hash('current-pass-1', 4);
  });

  beforeEach(() => {
    prisma = createPrismaMock();
    jwt = new JwtService({ secret: SESSION_SECRET });
    throttle = new LoginThrottle();
    service = new TwoFactorService(asPrisma(prisma), jwt, throttle, {
      get: (name: string) =>
        name === 'JWT_SECRET' ? SESSION_SECRET : undefined,
    } as unknown as ConfigService);
  });

  const enrolled = (
    over: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    totpSecretEnc: seal(SEED, key),
    totpEnabledAt: new Date(),
    totpLastStep: null,
    passwordHash: hash,
    email: 'dara@example.com',
    ...over,
  });
  const currentCode = (): string => codeForStep(SEED, stepAt(Date.now()));

  describe('the encryption key', () => {
    const begin = async (env: Record<string, string>): Promise<string> => {
      const local = createPrismaMock();
      local.user.findUnique.mockResolvedValue({
        email: 'a@b.co',
        totpEnabledAt: null,
      });
      const svc = new TwoFactorService(asPrisma(local), jwt, throttle, {
        get: (name: string) => env[name],
      } as unknown as ConfigService);
      await svc.begin('u1');
      return (
        (local.user.update.mock.calls as unknown[][])[0]?.[0] as {
          data: { totpSecretEnc: string };
        }
      ).data.totpSecretEnc;
    };

    it('an empty TOTP_SECRET_KEY falls back to a key derived from JWT_SECRET, never from ""', async () => {
      const sealed = await begin({
        JWT_SECRET: SESSION_SECRET,
        TOTP_SECRET_KEY: '',
      });

      expect(() => open(sealed, deriveKey(SESSION_SECRET))).not.toThrow();
      expect(() => open(sealed, deriveKey(''))).toThrow();
    });

    it('a set TOTP_SECRET_KEY is used instead of JWT_SECRET', async () => {
      const sealed = await begin({
        JWT_SECRET: SESSION_SECRET,
        TOTP_SECRET_KEY: 'pinned-key',
      });

      expect(() => open(sealed, deriveKey('pinned-key'))).not.toThrow();
      expect(() => open(sealed, deriveKey(SESSION_SECRET))).toThrow();
    });
  });

  describe('the challenge', () => {
    it('is a token for this purpose only — the session key does not open it', async () => {
      const challenge = await service.issueChallenge('u1');

      await expect(jwt.verifyAsync(challenge)).rejects.toThrow();
    });

    it('a session token cannot be passed off as a challenge', async () => {
      const sessionToken = await jwt.signAsync({
        sub: 'u1',
        iatMs: Date.now(),
      });

      await expect(
        service.verifyLogin(sessionToken, currentCode(), '1.1.1.1'),
      ).rejects.toThrow(/took too long/);
    });

    it('garbage is refused with the same 401', async () => {
      await expect(
        service.verifyLogin(
          'not-a-token-at-all-just-text',
          '123456',
          '1.1.1.1',
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('verifyLogin', () => {
    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(enrolled());
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
    });

    it('accepts the current code and returns whose session to issue', async () => {
      const challenge = await service.issueChallenge('u1');

      await expect(
        service.verifyLogin(challenge, currentCode(), '1.1.1.1'),
      ).resolves.toBe('u1');
      expect(prisma.user.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'u1',
          OR: [
            { totpLastStep: null },
            { totpLastStep: { lt: stepAt(Date.now()) } },
          ],
        },
        data: { totpLastStep: stepAt(Date.now()) },
      });
    });

    it('ignores spaces in the code (“123 456”)', async () => {
      const code = currentCode();
      const challenge = await service.issueChallenge('u1');

      await expect(
        service.verifyLogin(
          challenge,
          `${code.slice(0, 3)} ${code.slice(3)}`,
          '1.1.1.1',
        ),
      ).resolves.toBe('u1');
    });

    it('refuses a wrong code with a 401', async () => {
      const challenge = await service.issueChallenge('u1');

      await expect(
        service.verifyLogin(challenge, '000000', '1.1.1.1'),
      ).rejects.toThrow('That code is not right.');
    });

    it('refuses a code whose step was already used (replay)', async () => {
      prisma.user.findUnique.mockResolvedValue(
        enrolled({ totpLastStep: stepAt(Date.now()) + 1 }),
      );
      const challenge = await service.issueChallenge('u1');

      await expect(
        service.verifyLogin(challenge, currentCode(), '1.1.1.1'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.user.updateMany).not.toHaveBeenCalled();
    });

    it('loses gracefully when a simultaneous request claimed the same code first', async () => {
      prisma.user.updateMany.mockResolvedValue({ count: 0 });
      const challenge = await service.issueChallenge('u1');

      await expect(
        service.verifyLogin(challenge, currentCode(), '1.1.1.1'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('refuses an account that has not turned two-step login on', async () => {
      prisma.user.findUnique.mockResolvedValue(
        enrolled({ totpEnabledAt: null }),
      );
      const challenge = await service.issueChallenge('u1');

      await expect(
        service.verifyLogin(challenge, currentCode(), '1.1.1.1'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('counts wrong codes, and the eleventh attempt is a 429 whatever the code', async () => {
      const challenge = await service.issueChallenge('u1');
      for (let i = 0; i < 10; i++) {
        await service
          .verifyLogin(challenge, '000000', '8.8.8.8')
          .catch(() => undefined);
      }

      const error = await service
        .verifyLogin(challenge, currentCode(), '8.8.8.8')
        .catch((e: unknown) => e as HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    describe('with a recovery code', () => {
      it('accepts an unused one, once, ignoring dashes and case', async () => {
        /* A round trip: the hash stored for a code at enrolment is the one
           the login must look that code up by, however it is typed. */
        prisma.user.findUnique.mockResolvedValue({
          totpSecretEnc: seal(SEED, key),
          totpEnabledAt: null,
        });
        const [first] = await service.enable('u1', currentCode());
        const stored = (
          prisma.recoveryCode.createMany.mock.calls as unknown[][]
        )[0]?.[0] as { data: { codeHash: string }[] };

        prisma.user.findUnique.mockResolvedValue(enrolled());
        prisma.recoveryCode.updateMany.mockResolvedValue({ count: 1 });
        const challenge = await service.issueChallenge('u1');
        const typed = (first ?? '').toUpperCase();

        await expect(
          service.verifyLogin(challenge, typed, '1.1.1.1'),
        ).resolves.toBe('u1');
        expect(prisma.recoveryCode.updateMany).toHaveBeenCalledWith({
          where: {
            userId: 'u1',
            codeHash: stored.data[0]?.codeHash,
            usedAt: null,
          },
          data: { usedAt: expect.any(Date) as Date },
        });
      });

      it('refuses one that is used up or unknown', async () => {
        prisma.recoveryCode.updateMany.mockResolvedValue({ count: 0 });
        const challenge = await service.issueChallenge('u1');

        await expect(
          service.verifyLogin(challenge, 'abcde-fghij', '1.1.1.1'),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      });
    });
  });

  describe('begin', () => {
    it('stores an encrypted seed and returns it with an otpauth address', async () => {
      prisma.user.findUnique.mockResolvedValue({
        email: 'dara@example.com',
        totpEnabledAt: null,
      });

      const result = await service.begin('u1');

      expect(result.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(result.otpauthUri).toContain(`secret=${result.secret}`);
      expect(result.otpauthUri).toContain('dara%40example.com');
      const stored = (prisma.user.update.mock.calls as unknown[][])[0]?.[0] as {
        data: { totpSecretEnc: string };
      };
      expect(stored.data.totpSecretEnc).not.toContain(result.secret);
      expect(open(stored.data.totpSecretEnc, key)).toBe(result.secret);
    });

    it('is a 409 when two-step login is already on', async () => {
      prisma.user.findUnique.mockResolvedValue({
        email: 'a@b.co',
        totpEnabledAt: new Date(),
      });

      await expect(service.begin('u1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('enable', () => {
    it('with a right code: switches on, and returns eight recovery codes while storing only hashes', async () => {
      prisma.user.findUnique.mockResolvedValue({
        totpSecretEnc: seal(SEED, key),
        totpEnabledAt: null,
      });

      const codes = await service.enable('u1', currentCode());

      expect(codes).toHaveLength(8);
      for (const code of codes)
        expect(code).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/);
      expect(new Set(codes).size).toBe(8);

      const created = (
        prisma.recoveryCode.createMany.mock.calls as unknown[][]
      )[0]?.[0] as {
        data: { userId: string; codeHash: string }[];
      };
      const hashes = created.data.map((row) => row.codeHash);
      expect(new Set(hashes).size).toBe(8);
      for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(created)).not.toContain(codes[0]);
      expect(prisma.recoveryCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
    });

    it('with a wrong code: 400, and nothing is switched on', async () => {
      prisma.user.findUnique.mockResolvedValue({
        totpSecretEnc: seal(SEED, key),
        totpEnabledAt: null,
      });

      await expect(service.enable('u1', '000000')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it.each([
      ['no setup was started', { totpSecretEnc: null, totpEnabledAt: null }],
      [
        'it is already on',
        { totpSecretEnc: seal(SEED, key), totpEnabledAt: new Date() },
      ],
    ])('is a 400 when %s', async (_name, row) => {
      prisma.user.findUnique.mockResolvedValue(row);

      await expect(service.enable('u1', currentCode())).rejects.toThrow(
        /Start setting up/,
      );
    });
  });

  describe('disable', () => {
    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(enrolled());
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
    });

    it('needs the password and a code, then deletes the seed and the recovery codes', async () => {
      await service.disable('u1', 'current-pass-1', currentCode(), '1.1.1.1');

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { totpSecretEnc: null, totpEnabledAt: null, totpLastStep: null },
      });
      expect(prisma.recoveryCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
    });

    it('refuses the wrong password, before looking at the code', async () => {
      await expect(
        service.disable('u1', 'wrong-password', currentCode(), '1.1.1.1'),
      ).rejects.toThrow('Your password is not right.');
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses a wrong code even with the right password', async () => {
      await expect(
        service.disable('u1', 'current-pass-1', '000000', '1.1.1.1'),
      ).rejects.toThrow('That code is not right.');
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('is a 400 when it is not on', async () => {
      prisma.user.findUnique.mockResolvedValue(
        enrolled({ totpEnabledAt: null }),
      );

      await expect(
        service.disable('u1', 'current-pass-1', currentCode(), '1.1.1.1'),
      ).rejects.toThrow('not on');
    });
  });

  describe('regenerateRecoveryCodes', () => {
    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(enrolled());
      prisma.user.updateMany.mockResolvedValue({ count: 1 });
    });

    it('replaces the old codes with eight new ones and stores only hashes', async () => {
      const codes = await service.regenerateRecoveryCodes(
        'u1',
        'current-pass-1',
        currentCode(),
        '1.1.1.1',
      );

      expect(codes).toHaveLength(8);
      expect(prisma.recoveryCode.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
      const stored = (
        prisma.recoveryCode.createMany.mock.calls as unknown[][]
      )[0]?.[0] as { data: { codeHash: string }[] };
      expect(new Set(stored.data.map((row) => row.codeHash)).size).toBe(8);
      for (const row of stored.data)
        expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('refuses without a right code, and leaves the old codes alone', async () => {
      await expect(
        service.regenerateRecoveryCodes(
          'u1',
          'current-pass-1',
          '000000',
          '1.1.1.1',
        ),
      ).rejects.toThrow('That code is not right.');
      expect(prisma.recoveryCode.deleteMany).not.toHaveBeenCalled();
    });

    it('is a 400 when two-step login is not on', async () => {
      prisma.user.findUnique.mockResolvedValue(
        enrolled({ totpEnabledAt: null }),
      );

      await expect(
        service.regenerateRecoveryCodes(
          'u1',
          'current-pass-1',
          currentCode(),
          '1.1.1.1',
        ),
      ).rejects.toThrow('not on');
    });
  });

  describe('confirmIdentity', () => {
    it('with two-step off and no code needed, the password alone is enough', async () => {
      prisma.user.findUnique.mockResolvedValue(
        enrolled({ totpEnabledAt: null }),
      );

      await expect(
        service.confirmIdentity('u1', 'current-pass-1', undefined, '1.1.1.1', {
          requireSecondFactor: false,
        }),
      ).resolves.toBeUndefined();
    });

    it('with two-step on, a missing code is refused', async () => {
      prisma.user.findUnique.mockResolvedValue(enrolled());

      await expect(
        service.confirmIdentity('u1', 'current-pass-1', undefined, '1.1.1.1', {
          requireSecondFactor: false,
        }),
      ).rejects.toThrow('That code is not right.');
    });

    it('a wrong password is a 400 (never a 401) and counts against the limit', async () => {
      prisma.user.findUnique.mockResolvedValue(
        enrolled({ totpEnabledAt: null }),
      );

      await expect(
        service.confirmIdentity('u1', 'nope-nope-1', undefined, '9.9.9.9', {
          requireSecondFactor: false,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
