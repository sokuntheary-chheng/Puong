import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import { AccountTokensService } from './account-tokens.service';

const SECRET = 'a-signing-secret';

const anyDate = expect.any(Date) as Date;

describe('AccountTokensService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: AccountTokensService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new AccountTokensService(asPrisma(prisma), {
      get: (name: string) => (name === 'JWT_SECRET' ? SECRET : undefined),
    } as unknown as ConfigService);
  });

  describe('issue', () => {
    it('returns a long random token and stores only its hash', async () => {
      const token = await service.issue('u1', 'RESET_PASSWORD');

      expect(token.length).toBeGreaterThanOrEqual(40);
      const stored = (
        prisma.authToken.create.mock.calls as unknown[][]
      )[0]?.[0] as {
        data: { tokenHash: string; userId: string; type: string };
      };
      expect(stored.data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(stored.data.tokenHash).not.toContain(token);
      expect(stored.data.userId).toBe('u1');
      expect(stored.data.type).toBe('RESET_PASSWORD');
    });

    it('two calls never return the same token', async () => {
      const first = await service.issue('u1', 'VERIFY_EMAIL');
      const second = await service.issue('u1', 'VERIFY_EMAIL');
      expect(first).not.toBe(second);
    });

    it('retires the unspent links of that kind first', async () => {
      await service.issue('u1', 'VERIFY_EMAIL');

      expect(prisma.authToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1', type: 'VERIFY_EMAIL', usedAt: null },
      });
    });

    it('a reset lasts an hour and a verification a day', async () => {
      const before = Date.now();
      await service.issue('u1', 'RESET_PASSWORD');
      await service.issue('u1', 'VERIFY_EMAIL');

      const [reset, verify] = (
        prisma.authToken.create.mock.calls as unknown[][]
      ).map(
        (call) =>
          (call[0] as { data: { expiresAt: Date } }).data.expiresAt.getTime() -
          before,
      ) as [number, number];
      expect(reset).toBeGreaterThan(59 * 60 * 1000);
      expect(reset).toBeLessThan(61 * 60 * 1000);
      expect(verify).toBeGreaterThan(23 * 60 * 60 * 1000);
      expect(verify).toBeLessThan(25 * 60 * 60 * 1000);
    });
  });

  describe('consume', () => {
    const live = (
      over: Record<string, unknown> = {},
    ): Record<string, unknown> => ({
      id: 't1',
      userId: 'u1',
      type: 'RESET_PASSWORD',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      ...over,
    });

    it('looks the token up by its hash and returns whose it is', async () => {
      prisma.authToken.findUnique.mockResolvedValue(live());
      prisma.authToken.updateMany.mockResolvedValue({ count: 1 });

      /* Whatever hash `issue` stored for a token is the one `consume` must
         look that same token up by — checked as a round trip, so the test
         needs no hashing of its own. */
      const token = await service.issue('u1', 'RESET_PASSWORD');
      const stored = (
        prisma.authToken.create.mock.calls as unknown[][]
      )[0]?.[0] as { data: { tokenHash: string } };

      await expect(service.consume(token, 'RESET_PASSWORD')).resolves.toBe(
        'u1',
      );
      expect(prisma.authToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tokenHash: stored.data.tokenHash },
        }),
      );
      expect(prisma.authToken.updateMany).toHaveBeenCalledWith({
        where: { id: 't1', usedAt: null },
        data: { usedAt: anyDate },
      });
    });

    it.each([
      ['unknown', null],
      ['the other kind', live({ type: 'VERIFY_EMAIL' })],
      ['already used', live({ usedAt: new Date() })],
      ['expired', live({ expiresAt: new Date(Date.now() - 1) })],
    ])(
      'refuses a token that is %s, with the one message',
      async (_name, row) => {
        prisma.authToken.findUnique.mockResolvedValue(row);

        const error = await service
          .consume('raw-token', 'RESET_PASSWORD')
          .catch((e: unknown) => e as BadRequestException);

        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).message).toMatch(
          /invalid or has expired/,
        );
        expect(prisma.authToken.updateMany).not.toHaveBeenCalled();
      },
    );

    it('loses gracefully when another request spent it first', async () => {
      prisma.authToken.findUnique.mockResolvedValue(live());
      prisma.authToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.consume('raw-token', 'RESET_PASSWORD'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('revokeAll deletes the unspent links of one kind for one user', async () => {
    await service.revokeAll('u1', 'RESET_PASSWORD');

    expect(prisma.authToken.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', type: 'RESET_PASSWORD', usedAt: null },
    });
  });

  describe('the stored digest is keyed', () => {
    const withSecret = (secret: string, db = createPrismaMock()) => ({
      db,
      service: new AccountTokensService(asPrisma(db), {
        get: () => secret,
      } as unknown as ConfigService),
    });

    it('under the same secret a token finds its own stored digest', async () => {
      const issuer = withSecret('secret-one');
      const token = await issuer.service.issue('u1', 'RESET_PASSWORD');
      const stored = (
        issuer.db.authToken.create.mock.calls as unknown[][]
      )[0]?.[0] as { data: { tokenHash: string } };

      const reader = withSecret('secret-one');
      await reader.service
        .consume(token, 'RESET_PASSWORD')
        .catch(() => undefined);

      expect(reader.db.authToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tokenHash: stored.data.tokenHash },
        }),
      );
    });

    it('under another secret the same token looks for a different digest, so a copied table proves nothing', async () => {
      const issuer = withSecret('secret-one');
      const token = await issuer.service.issue('u1', 'RESET_PASSWORD');
      const stored = (
        issuer.db.authToken.create.mock.calls as unknown[][]
      )[0]?.[0] as { data: { tokenHash: string } };

      const other = withSecret('secret-two');
      await other.service
        .consume(token, 'RESET_PASSWORD')
        .catch(() => undefined);

      const asked = (
        other.db.authToken.findUnique.mock.calls as unknown[][]
      )[0]?.[0] as { where: { tokenHash: string } };
      expect(asked.where.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(asked.where.tokenHash).not.toBe(stored.data.tokenHash);
    });
  });
});
