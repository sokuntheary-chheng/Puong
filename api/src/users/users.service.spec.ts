import { ForbiddenException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  asPrisma,
  createPrismaMock,
  missingRecordError,
} from '../testing/prisma-mock';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: UsersService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new UsersService(asPrisma(prisma));
  });

  it('stores a bcrypt digest, never the password, and lower-cases the email', async () => {
    prisma.user.create.mockImplementation((args: { data: object }) =>
      Promise.resolve({ id: 'u1', ...args.data }),
    );

    await service.create({
      email: '  Ana@Example.COM ',
      displayName: ' Ana ',
      password: 'correct horse battery',
    });

    const data = (
      prisma.user.create.mock.calls[0] as [
        {
          data: { email: string; displayName: string; passwordHash: string };
        },
      ]
    )[0].data;
    expect(data.email).toBe('ana@example.com');
    expect(data.displayName).toBe('Ana');
    expect(data.passwordHash).not.toContain('correct horse');
    await expect(
      bcrypt.compare('correct horse battery', data.passwordHash),
    ).resolves.toBe(true);
  });

  it('never selects the password hash', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    await service.list();
    const select = (
      prisma.user.findMany.mock.calls[0] as [{ select: object }]
    )[0].select;
    expect(select).not.toHaveProperty('passwordHash');
  });

  it('get → 404 for an unknown id', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.get('nope')).rejects.toThrow(NotFoundException);
  });

  it('update → 403 when changing somebody else, and never touches the database', async () => {
    await expect(
      service.update('u2', { displayName: 'Mallory' }, 'u1'),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('update hashes a new password and leaves untouched fields undefined', async () => {
    prisma.user.update.mockResolvedValue({ id: 'u1' });
    await service.update('u1', { password: 'a brand new passphrase' }, 'u1');

    const data = (
      prisma.user.update.mock.calls[0] as [
        { data: Record<string, string | undefined> },
      ]
    )[0].data;
    expect(data.email).toBeUndefined();
    expect(data.displayName).toBeUndefined();
    expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('update → 404 when the row vanished between the check and the write', async () => {
    prisma.user.update.mockRejectedValue(missingRecordError());
    await expect(
      service.update('u1', { displayName: 'Ana' }, 'u1'),
    ).rejects.toThrow(NotFoundException);
  });

  it('update lets any other database error through', async () => {
    const boom = new Error('connection lost');
    prisma.user.update.mockRejectedValue(boom);
    await expect(
      service.update('u1', { displayName: 'Ana' }, 'u1'),
    ).rejects.toBe(boom);
  });
});
