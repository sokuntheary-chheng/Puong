import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AccessService } from '../auth/access.service';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import { MembershipsService } from './memberships.service';

const DAY = 24 * 60 * 60 * 1000;

const aMembership = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  treeId: 't1',
  userId: 'u2',
  role: 'VIEWER',
  status: 'ACTIVE',
  invitedAt: null,
  acceptedAt: new Date(),
  ...over,
});

describe('MembershipsService (FR-3)', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let access: { assertRole: jest.Mock };
  let service: MembershipsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.tree.findUnique.mockResolvedValue({ id: 't1' });
    access = { assertRole: jest.fn().mockResolvedValue(undefined) };
    service = new MembershipsService(
      asPrisma(prisma),
      access as unknown as AccessService,
    );
  });

  describe('create / invite (FR-3.1)', () => {
    it('resolves an email to an account and records the invitation time', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
      prisma.membership.create.mockImplementation((a: { data: object }) =>
        Promise.resolve(a.data),
      );

      await service.create('t1', {
        email: ' Aunt@Example.com ',
        role: 'VIEWER',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'aunt@example.com' },
        select: { id: true },
      });
      const data = (
        prisma.membership.create.mock.calls[0] as [
          {
            data: {
              status: string;
              invitedAt: Date | null;
              acceptedAt: Date | null;
            };
          },
        ]
      )[0].data;
      expect(data.status).toBe('INVITED');
      expect(data.invitedAt).toBeInstanceOf(Date);
      expect(data.acceptedAt).toBeNull();
    });

    it('→ 404 with a helpful message for an address that has no account', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.create('t1', { email: 'ghost@example.com', role: 'VIEWER' }),
      ).rejects.toThrow(/register/);
    });

    it('→ 400 when both a user id and an email are sent, or neither', async () => {
      await expect(
        service.create('t1', { userId: 'u2', email: 'a@b.c', role: 'VIEWER' }),
      ).rejects.toThrow(BadRequestException);
      await expect(service.create('t1', { role: 'VIEWER' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('→ 404 for a tree that does not exist', async () => {
      prisma.tree.findUnique.mockResolvedValue(null);
      await expect(
        service.create('nope', { email: 'a@b.c', role: 'VIEWER' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('mine (FR-3.2, FR-3.4)', () => {
    it('lists live invitations and leaves out expired ones', async () => {
      const row = (id: string, ageDays: number) => ({
        id,
        role: 'VIEWER',
        invitedAt: new Date(Date.now() - ageDays * DAY),
        tree: {
          id: 't1',
          name: 'Chan family',
          description: null,
          owner: { displayName: 'Dara' },
        },
      });
      prisma.membership.findMany.mockResolvedValue([
        row('fresh', 1),
        row('stale', 30),
      ]);

      const result = await service.mine('u2');

      expect(result.map((r) => r.membershipId)).toEqual(['fresh']);
      expect(result[0].invitedBy).toBe('Dara');
      expect(result[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('update (FR-3.4, FR-3.5)', () => {
    it('lets a member accept their own invitation and stamps acceptedAt', async () => {
      prisma.membership.findUnique.mockResolvedValue(
        aMembership({
          status: 'INVITED',
          invitedAt: new Date(Date.now() - DAY),
          acceptedAt: null,
        }),
      );
      prisma.membership.update.mockResolvedValue(aMembership());

      await service.update('m1', { status: 'ACTIVE' }, 'u2');

      expect(access.assertRole).not.toHaveBeenCalled();
      const data = (
        prisma.membership.update.mock.calls[0] as [
          { data: { acceptedAt?: Date } },
        ]
      )[0].data;
      expect(data.acceptedAt).toBeInstanceOf(Date);
    });

    it('refuses an expired acceptance with 409', async () => {
      prisma.membership.findUnique.mockResolvedValue(
        aMembership({
          status: 'INVITED',
          invitedAt: new Date(Date.now() - 30 * DAY),
          acceptedAt: null,
        }),
      );
      await expect(
        service.update('m1', { status: 'ACTIVE' }, 'u2'),
      ).rejects.toThrow(ConflictException);
      expect(prisma.membership.update).not.toHaveBeenCalled();
    });

    it('stops a member promoting themselves', async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());
      await expect(
        service.update('m1', { role: 'OWNER' }, 'u2'),
      ).rejects.toThrow(ForbiddenException);
    });

    it("requires OWNER of that tree to change somebody else's row", async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());
      access.assertRole.mockRejectedValue(new ForbiddenException());
      await expect(
        service.update('m1', { role: 'CONTRIBUTOR' }, 'stranger'),
      ).rejects.toThrow(ForbiddenException);
      expect(access.assertRole).toHaveBeenCalledWith('t1', 'stranger', 'OWNER');
    });

    it('refuses to demote the last owner, and allows it when another exists', async () => {
      prisma.membership.findUnique.mockResolvedValue(
        aMembership({ userId: 'u1', role: 'OWNER' }),
      );
      prisma.membership.count.mockResolvedValue(0);
      await expect(
        service.update('m1', { role: 'CONTRIBUTOR' }, 'u9'),
      ).rejects.toThrow(/last owner/);

      prisma.membership.count.mockResolvedValue(1);
      prisma.membership.update.mockResolvedValue(aMembership());
      await expect(
        service.update('m1', { role: 'CONTRIBUTOR' }, 'u9'),
      ).resolves.toBeDefined();
    });

    it('→ 404 for an unknown membership', async () => {
      prisma.membership.findUnique.mockResolvedValue(null);
      await expect(
        service.update('nope', { status: 'ACTIVE' }, 'u1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove (FR-3.5)', () => {
    it('lets a member decline or leave without being an owner', async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());
      prisma.membership.delete.mockResolvedValue(undefined);
      await service.remove('m1', 'u2');
      expect(access.assertRole).not.toHaveBeenCalled();
      expect(prisma.membership.delete).toHaveBeenCalledWith({
        where: { id: 'm1' },
      });
    });

    it('never deletes the last owner', async () => {
      prisma.membership.findUnique.mockResolvedValue(
        aMembership({ userId: 'u1', role: 'OWNER' }),
      );
      prisma.membership.count.mockResolvedValue(0);
      await expect(service.remove('m1', 'u1')).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.membership.delete).not.toHaveBeenCalled();
    });

    it("needs OWNER of the tree to remove somebody else's membership", async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());
      prisma.membership.delete.mockResolvedValue(undefined);
      await service.remove('m1', 'owner');
      expect(access.assertRole).toHaveBeenCalledWith('t1', 'owner', 'OWNER');
    });
  });

  it('forUser → 404 when the account is not a member', async () => {
    prisma.membership.findUnique.mockResolvedValue(null);
    await expect(service.forUser('t1', 'u9')).rejects.toThrow(
      NotFoundException,
    );
  });
});
