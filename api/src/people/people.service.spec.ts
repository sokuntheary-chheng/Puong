import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  asPrisma,
  createPrismaMock,
  missingRecordError,
} from '../testing/prisma-mock';
import { PeopleService } from './people.service';

const aPerson = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  treeId: 't1',
  fullName: 'Sokha Chan',
  createdById: 'u1',
  ...over,
});

describe('PeopleService (FR-4)', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: PeopleService;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.tree.findUnique.mockResolvedValue({ id: 't1' });
    service = new PeopleService(asPrisma(prisma));
  });

  it('list → 404 for a tree that does not exist', async () => {
    prisma.tree.findUnique.mockResolvedValue(null);
    await expect(service.list('nope')).rejects.toThrow(NotFoundException);
    expect(prisma.person.findMany).not.toHaveBeenCalled();
  });

  it('get looks the person up inside the tree from the path, never by id alone', async () => {
    prisma.person.findFirst.mockResolvedValue(null);
    await expect(service.get('t1', 'p9')).rejects.toThrow(NotFoundException);
    expect(prisma.person.findFirst).toHaveBeenCalledWith({
      where: { id: 'p9', treeId: 't1' },
    });
  });

  it('create records the caller as author and trims the name', async () => {
    prisma.person.create.mockImplementation((a: { data: object }) =>
      Promise.resolve(a.data),
    );
    await service.create('t1', { fullName: '  Sokha Chan ' }, 'u7');

    expect(prisma.person.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        treeId: 't1',
        fullName: 'Sokha Chan',
        createdById: 'u7',
        isLiving: true,
      }) as object,
    });
  });

  it('create → 404 when the tree is deleted between the check and the insert', async () => {
    prisma.person.create.mockRejectedValue(missingRecordError());
    await expect(
      service.create('t1', { fullName: 'Sokha' }, 'u1'),
    ).rejects.toThrow(NotFoundException);
  });

  describe('ownership (FR-4.4)', () => {
    it('lets a contributor edit what they added', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson({ createdById: 'u1' }));
      prisma.person.update.mockResolvedValue(aPerson());
      await expect(
        service.update('t1', 'p1', { bio: 'x' }, 'u1', 'CONTRIBUTOR'),
      ).resolves.toBeDefined();
    });

    it("refuses a contributor editing somebody else's person", async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson({ createdById: 'u2' }));
      await expect(
        service.update('t1', 'p1', { bio: 'x' }, 'u1', 'CONTRIBUTOR'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.person.update).not.toHaveBeenCalled();
    });

    it('lets an owner curate anybody’s person', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson({ createdById: 'u2' }));
      prisma.person.update.mockResolvedValue(aPerson());
      await expect(
        service.update('t1', 'p1', { bio: 'x' }, 'u1', 'OWNER'),
      ).resolves.toBeDefined();
    });

    it('applies the same rule to delete', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson({ createdById: 'u2' }));
      await expect(
        service.remove('t1', 'p1', 'u1', 'CONTRIBUTOR'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.person.delete).not.toHaveBeenCalled();
    });
  });

  it('update leaves a field that was not sent undefined, so the column keeps its value', async () => {
    prisma.person.findFirst.mockResolvedValue(aPerson());
    prisma.person.update.mockResolvedValue(aPerson());
    await service.update('t1', 'p1', { fullName: 'New Name' }, 'u1', 'OWNER');

    const data = (
      prisma.person.update.mock.calls[0] as [{ data: Record<string, unknown> }]
    )[0].data;
    expect(data.fullName).toBe('New Name');
    expect(data.bio).toBeUndefined();
    expect(data.nickname).toBeUndefined();
  });

  it('remove → 404 when the row is already gone', async () => {
    prisma.person.findFirst.mockResolvedValue(aPerson());
    prisma.person.delete.mockRejectedValue(missingRecordError());
    await expect(service.remove('t1', 'p1', 'u1', 'OWNER')).rejects.toThrow(
      NotFoundException,
    );
  });

  describe('the happy paths and the lost races', () => {
    it('list returns the whole tree oldest first', async () => {
      const rows = [aPerson(), aPerson({ id: 'p2' })];
      prisma.person.findMany.mockResolvedValue(rows);

      await expect(service.list('t1')).resolves.toBe(rows);
      expect(prisma.person.findMany).toHaveBeenCalledWith({
        where: { treeId: 't1' },
        orderBy: { createdAt: 'asc' },
      });
    });

    it('create lets any error other than a vanished tree through', async () => {
      const outage = new Error('connection lost');
      prisma.person.create.mockRejectedValue(outage);

      await expect(
        service.create('t1', { fullName: 'Sokha' }, 'u1'),
      ).rejects.toBe(outage);
    });

    it('update → 404 when the person is deleted between the check and the write', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson());
      prisma.person.update.mockRejectedValue(missingRecordError());

      await expect(
        service.update('t1', 'p1', { fullName: 'New' }, 'u1', 'OWNER'),
      ).rejects.toThrow(NotFoundException);
    });

    it('update lets any other error through unchanged', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson());
      const outage = new Error('connection lost');
      prisma.person.update.mockRejectedValue(outage);

      await expect(
        service.update('t1', 'p1', { fullName: 'New' }, 'u1', 'OWNER'),
      ).rejects.toBe(outage);
    });

    it('remove deletes by id once the ownership check has passed', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson());
      prisma.person.delete.mockResolvedValue(aPerson());

      await service.remove('t1', 'p1', 'u1', 'OWNER');

      expect(prisma.person.delete).toHaveBeenCalledWith({
        where: { id: 'p1' },
      });
    });

    it('remove lets any other error through unchanged', async () => {
      prisma.person.findFirst.mockResolvedValue(aPerson());
      const outage = new Error('connection lost');
      prisma.person.delete.mockRejectedValue(outage);

      await expect(service.remove('t1', 'p1', 'u1', 'OWNER')).rejects.toBe(
        outage,
      );
    });
  });
});
