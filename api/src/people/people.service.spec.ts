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
});
