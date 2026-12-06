import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import type { MailService } from '../mail/mail.service';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import { AccountService } from './account.service';
import type { TwoFactorService } from './two-factor.service';

describe('AccountService.deleteAccount', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let twoFactor: { confirmIdentity: jest.Mock };
  let mail: { send: jest.Mock };
  let service: AccountService;

  beforeEach(() => {
    prisma = createPrismaMock();
    twoFactor = { confirmIdentity: jest.fn().mockResolvedValue(undefined) };
    mail = { send: jest.fn().mockResolvedValue(true) };
    prisma.user.findUnique.mockResolvedValue({
      email: 'dara@example.com',
      displayName: 'Dara',
      locale: 'en',
    });
    prisma.tree.findMany.mockResolvedValue([]);
    service = new AccountService(
      asPrisma(prisma),
      twoFactor as unknown as TwoFactorService,
      mail as unknown as MailService,
    );
  });

  it('needs the password (and a code if two-step is on) first', async () => {
    twoFactor.confirmIdentity.mockRejectedValue(
      new BadRequestException('Your password is not right.'),
    );

    await expect(
      service.deleteAccount('u1', 'wrong', undefined, '1.1.1.1'),
    ).rejects.toThrow('Your password is not right.');
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it('is a 409 naming the trees while the member still owns one', async () => {
    prisma.tree.findMany.mockResolvedValue([{ name: 'Mango family' }]);

    const attempt = service.deleteAccount('u1', 'pw', undefined, '1.1.1.1');

    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
    await expect(attempt).rejects.toThrow('“Mango family”');
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it('removes private memories, hands the shared record to the tree owner, then deletes the account', async () => {
    // the first findMany is the "owned trees" check; the second the trees touched
    prisma.tree.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 't1', ownerId: 'owner1' }]);

    await service.deleteAccount('u1', 'pw', undefined, '1.1.1.1');

    expect(prisma.memory.deleteMany).toHaveBeenCalledWith({
      where: { authorId: 'u1', visibility: 'PRIVATE' },
    });
    expect(prisma.person.updateMany).toHaveBeenCalledWith({
      where: { treeId: 't1', createdById: 'u1' },
      data: { createdById: 'owner1' },
    });
    expect(prisma.memory.updateMany).toHaveBeenCalledWith({
      where: { treeId: 't1', authorId: 'u1' },
      data: { authorId: 'owner1' },
    });
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('tells them by email afterwards, in their language', async () => {
    prisma.user.findUnique.mockResolvedValue({
      email: 'dara@example.com',
      displayName: 'Dara',
      locale: 'km',
    });

    await service.deleteAccount('u1', 'pw', undefined, '1.1.1.1');

    const sent = (mail.send.mock.calls as unknown[][])[0]?.[0] as {
      to: string;
      subject: string;
    };
    expect(sent.to).toBe('dara@example.com');
    expect(sent.subject).toBe('គណនី Puong របស់អ្នកត្រូវបានលុប');
  });

  it('an account that is already gone is a 401', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.deleteAccount('u1', 'pw', undefined, '1.1.1.1'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('still deletes the account when the farewell email cannot be sent', async () => {
    mail.send.mockRejectedValue(new Error('smtp down'));

    await expect(
      service.deleteAccount('u1', 'pw', undefined, '1.1.1.1'),
    ).resolves.toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));

    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u1' } });
  });

  it('passes the code on only when there is one, and never demands a second factor itself', async () => {
    await service.deleteAccount('u1', 'pw', '123456', '1.1.1.1');

    expect(twoFactor.confirmIdentity).toHaveBeenCalledWith(
      'u1',
      'pw',
      '123456',
      '1.1.1.1',
      { requireSecondFactor: false },
    );
  });
});
