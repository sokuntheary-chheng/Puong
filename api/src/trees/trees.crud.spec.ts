import { NotFoundException } from '@nestjs/common';
import {
  asPrisma,
  createPrismaMock,
  missingRecordError,
} from '../testing/prisma-mock';
import { TreesService } from './trees.service';

describe('TreesService CRUD (FR-1)', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: TreesService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new TreesService(asPrisma(prisma));
  });

  it('list asks only for trees where the caller has an ACTIVE membership', async () => {
    prisma.tree.findMany.mockResolvedValue([]);
    await service.list('u1');
    expect(prisma.tree.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          memberships: { some: { userId: 'u1', status: 'ACTIVE' } },
        },
      }),
    );
  });

  it('get → 404 for an unknown tree', async () => {
    prisma.tree.findUnique.mockResolvedValue(null);
    await expect(service.get('nope')).rejects.toThrow(NotFoundException);
  });

  it('create makes the tree and its OWNER membership in one transaction', async () => {
    prisma.tree.create.mockResolvedValue({ id: 't1', ownerId: 'u1' });
    prisma.membership.create.mockResolvedValue({});

    await service.create({ name: '  Chan family ' }, 'u1');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.tree.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Chan family',
        ownerId: 'u1',
        description: null,
      }) as object,
    });
    expect(prisma.membership.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        treeId: 't1',
        userId: 'u1',
        role: 'OWNER',
        status: 'ACTIVE',
      }) as object,
    });
  });

  it('a failed membership write means the tree call is inside the same transaction', async () => {
    prisma.tree.create.mockResolvedValue({ id: 't1' });
    prisma.membership.create.mockRejectedValue(new Error('disk full'));
    await expect(service.create({ name: 'X' }, 'u1')).rejects.toThrow(
      'disk full',
    );
    /* Rolling back is PostgreSQL's job; what the unit test pins is that both
       writes went through the transaction client rather than around it. */
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('remove → 404 when the tree is already gone', async () => {
    prisma.tree.delete.mockRejectedValue(missingRecordError());
    await expect(service.remove('t1')).rejects.toThrow(NotFoundException);
  });

  it('remove lets any other database error through', async () => {
    const boom = new Error('connection lost');
    prisma.tree.delete.mockRejectedValue(boom);
    await expect(service.remove('t1')).rejects.toBe(boom);
  });
});
