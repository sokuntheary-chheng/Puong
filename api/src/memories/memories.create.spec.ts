import { NotFoundException } from '@nestjs/common';
import { MemoryVisibility } from '@prisma/client';
import {
  asPrisma,
  createPrismaMock,
  missingRecordError,
} from '../testing/prisma-mock';
import { MemoriesService } from './memories.service';

describe('MemoriesService create, update and missing rows (story 6)', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: MemoriesService;
  const row = {
    id: 'm1',
    treeId: 't1',
    personId: 'p1',
    authorId: 'author',
    visibility: MemoryVisibility.TREE,
  };

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.tree.findUnique.mockResolvedValue({ id: 't1' });
    prisma.person.findFirst.mockResolvedValue({ id: 'p1' });
    service = new MemoriesService(asPrisma(prisma));
  });

  it('create sets the author from the session and stores an empty date as null', async () => {
    prisma.memory.create.mockImplementation((a: { data: object }) =>
      Promise.resolve(a.data),
    );
    await service.create(
      't1',
      {
        personId: 'p1',
        title: ' The wedding ',
        body: ' 1978 ',
        visibility: MemoryVisibility.TREE,
      },
      'author',
    );
    expect(prisma.memory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        authorId: 'author',
        title: 'The wedding',
        body: '1978',
        happenedAt: null,
        photoUrl: null,
      }) as object,
    });
  });

  it('create → 404 when the person belongs to a different tree', async () => {
    prisma.person.findFirst.mockResolvedValue(null);
    await expect(
      service.create(
        't1',
        {
          personId: 'stranger',
          title: 'x',
          body: 'y',
          visibility: MemoryVisibility.TREE,
        },
        'author',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.memory.create).not.toHaveBeenCalled();
  });

  it('create → 404 when the tree disappears mid-request', async () => {
    prisma.memory.create.mockRejectedValue(missingRecordError());
    await expect(
      service.create(
        't1',
        {
          personId: 'p1',
          title: 'x',
          body: 'y',
          visibility: MemoryVisibility.TREE,
        },
        'author',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('create → 404 for an unknown tree before looking at the person', async () => {
    prisma.tree.findUnique.mockResolvedValue(null);
    await expect(
      service.create(
        'nope',
        {
          personId: 'p1',
          title: 'x',
          body: 'y',
          visibility: MemoryVisibility.TREE,
        },
        'author',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.person.findFirst).not.toHaveBeenCalled();
  });

  it('update and remove → 404 when the row vanishes between the read and the write', async () => {
    prisma.memory.findFirst.mockResolvedValue(row);
    prisma.memory.update.mockRejectedValue(missingRecordError());
    prisma.memory.delete.mockRejectedValue(missingRecordError());

    await expect(
      service.update('t1', 'm1', { title: 'New' }, 'author'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.remove('t1', 'm1', 'author', 'VIEWER'),
    ).rejects.toThrow(NotFoundException);
  });

  it('update lets any other database error through', async () => {
    const boom = new Error('connection lost');
    prisma.memory.findFirst.mockResolvedValue(row);
    prisma.memory.update.mockRejectedValue(boom);
    await expect(
      service.update('t1', 'm1', { title: 'New' }, 'author'),
    ).rejects.toBe(boom);
  });
});
