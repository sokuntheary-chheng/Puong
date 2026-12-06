import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AccessService } from '../auth/access.service';
import type { MailService } from '../mail/mail.service';
import {
  asPrisma,
  createPrismaMock,
  missingRecordError,
  uniqueViolationError,
} from '../testing/prisma-mock';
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
  let mail: { send: jest.Mock };
  let service: MembershipsService;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.tree.findUnique.mockResolvedValue({ id: 't1' });
    access = { assertRole: jest.fn().mockResolvedValue(undefined) };
    mail = { send: jest.fn().mockResolvedValue(true) };
    service = new MembershipsService(
      asPrisma(prisma),
      access as unknown as AccessService,
      mail as unknown as MailService,
      {
        get: (key: string) =>
          key === 'APP_URL' ? 'https://puong.example' : undefined,
      } as unknown as ConfigService,
    );
  });

  /** Lets a fire-and-forget notification finish before asserting. */
  const flush = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve));

  describe('the invitation email', () => {
    const invitee = {
      id: 'u2',
      email: 'aunt@example.com',
      displayName: 'Auntie',
    };
    const tree = { name: 'Mango family', owner: { displayName: 'Dara' } };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(invitee);
      prisma.tree.findUnique.mockResolvedValue({ id: 't1', ...tree });
      prisma.membership.create.mockImplementation((a: { data: object }) =>
        Promise.resolve(a.data),
      );
    });

    it('tells the invitee who invited them, to which tree, as what, and where to answer', async () => {
      await service.create('t1', {
        email: 'aunt@example.com',
        role: 'CONTRIBUTOR',
      });
      await flush();

      expect(mail.send).toHaveBeenCalledTimes(1);
      const sent = (
        mail.send.mock.calls as [
          { to: string; subject: string; text: string },
        ][]
      )[0]?.[0];
      expect(sent?.to).toBe('aunt@example.com');
      expect(sent?.subject).toBe('Dara invited you to “Mango family” on Puong');
      expect(sent?.text).toContain('as a contributor');
      expect(sent?.text).toContain('7 days');
      expect(sent?.text).toContain('https://puong.example/');
    });

    it('sends nothing when the member is added already ACTIVE', async () => {
      await service.create('t1', {
        email: 'aunt@example.com',
        role: 'VIEWER',
        status: 'ACTIVE',
      });
      await flush();

      expect(mail.send).not.toHaveBeenCalled();
    });

    it('a failing mail server never fails the invitation', async () => {
      mail.send.mockRejectedValue(new Error('smtp down'));

      await expect(
        service.create('t1', { email: 'aunt@example.com', role: 'VIEWER' }),
      ).resolves.toBeDefined();
      await flush();
    });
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

  describe('one membership per user per tree', () => {
    it('inviting somebody who is already a member is the unique violation, passed on untouched for a 409', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
      const violation = uniqueViolationError();
      prisma.membership.create.mockRejectedValue(violation);

      await expect(
        service.create('t1', { email: 'aunt@example.com', role: 'VIEWER' }),
      ).rejects.toBe(violation);
      await flush();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('is looked up by the (tree, user) pair, which is what the unique index is on', async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());

      await service.forUser('t1', 'u2');

      expect(prisma.membership.findUnique).toHaveBeenCalledWith({
        where: { treeId_userId: { treeId: 't1', userId: 'u2' } },
      });
    });
  });

  describe('list and lookup', () => {
    it('list returns the tree’s memberships ordered by role then account', async () => {
      const rows = [aMembership({ role: 'OWNER' }), aMembership({ id: 'm2' })];
      prisma.membership.findMany.mockResolvedValue(rows);

      await expect(service.list('t1')).resolves.toBe(rows);
      expect(prisma.membership.findMany).toHaveBeenCalledWith({
        where: { treeId: 't1' },
        orderBy: [{ role: 'asc' }, { userId: 'asc' }],
      });
    });

    it('list → 404 for a tree that does not exist', async () => {
      prisma.tree.findUnique.mockResolvedValue(null);

      await expect(service.list('nope')).rejects.toThrow(NotFoundException);
      expect(prisma.membership.findMany).not.toHaveBeenCalled();
    });

    it('forUser returns the membership when there is one', async () => {
      const row = aMembership();
      prisma.membership.findUnique.mockResolvedValue(row);

      await expect(service.forUser('t1', 'u2')).resolves.toBe(row);
    });
  });

  describe('naming the invitee by id', () => {
    it('accepts a user id that exists', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'u2' });
      prisma.membership.create.mockResolvedValue(aMembership());

      await service.create('t1', { userId: ' u2 ', role: 'VIEWER' });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'u2' },
        select: { id: true },
      });
      const data = (
        prisma.membership.create.mock.calls[0] as [{ data: { userId: string } }]
      )[0].data;
      expect(data.userId).toBe('u2');
    });

    it('→ 404 for a user id that has no account', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.create('t1', { userId: 'ghost', role: 'VIEWER' }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.membership.create).not.toHaveBeenCalled();
    });
  });

  describe('a row that vanishes between the check and the write', () => {
    const selfAccepting = () =>
      prisma.membership.findUnique.mockResolvedValue(
        aMembership({
          status: 'INVITED',
          invitedAt: new Date(Date.now() - DAY),
          acceptedAt: null,
        }),
      );

    it('update → 404, not a 500', async () => {
      selfAccepting();
      prisma.membership.update.mockRejectedValue(missingRecordError());

      await expect(
        service.update('m1', { status: 'ACTIVE' }, 'u2'),
      ).rejects.toThrow(NotFoundException);
    });

    it('update lets any other database error through unchanged', async () => {
      selfAccepting();
      const outage = new Error('connection lost');
      prisma.membership.update.mockRejectedValue(outage);

      await expect(
        service.update('m1', { status: 'ACTIVE' }, 'u2'),
      ).rejects.toBe(outage);
    });

    it('remove → 404, not a 500', async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());
      prisma.membership.delete.mockRejectedValue(missingRecordError());

      await expect(service.remove('m1', 'u2')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('remove lets any other database error through unchanged', async () => {
      prisma.membership.findUnique.mockResolvedValue(aMembership());
      const outage = new Error('connection lost');
      prisma.membership.delete.mockRejectedValue(outage);

      await expect(service.remove('m1', 'u2')).rejects.toBe(outage);
    });

    it('remove → 404 for a membership that never existed', async () => {
      prisma.membership.findUnique.mockResolvedValue(null);

      await expect(service.remove('m9', 'u2')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.membership.delete).not.toHaveBeenCalled();
    });
  });
});
