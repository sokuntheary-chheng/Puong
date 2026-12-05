import { HttpException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import type { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { LoginThrottle } from './login-throttle.service';

describe('AuthService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let users: { create: jest.Mock; get: jest.Mock };
  let jwt: { signAsync: jest.Mock };
  let config: { get: jest.Mock };
  let throttle: LoginThrottle;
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
    service = new AuthService(
      asPrisma(prisma),
      users as unknown as UsersService,
      jwt as unknown as JwtService,
      config as unknown as ConfigService,
      throttle,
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
      data: { sessionRevokedAt: expect.any(Date) as Date },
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
});
