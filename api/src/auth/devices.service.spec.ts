import type { ConfigService } from '@nestjs/config';
import type { MailService } from '../mail/mail.service';
import { asPrisma, createPrismaMock } from '../testing/prisma-mock';
import { DevicesService } from './devices.service';

const ME = { id: 'u1', email: 'dara@example.com', displayName: 'Dara' };
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';

describe('DevicesService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let mail: { send: jest.Mock };
  let service: DevicesService;

  beforeEach(() => {
    prisma = createPrismaMock();
    mail = { send: jest.fn().mockResolvedValue(true) };
    prisma.user.findUnique.mockResolvedValue({ locale: 'en' });
    service = new DevicesService(
      asPrisma(prisma),
      mail as unknown as MailService,
      { get: () => 'https://puong.example' } as unknown as ConfigService,
    );
  });

  it('stays quiet for a device it has seen, and just touches it', async () => {
    prisma.knownDevice.updateMany.mockResolvedValue({ count: 1 });

    await service.noteSignIn(ME, CHROME);

    expect(prisma.knownDevice.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('remembers the very first device without an alert', async () => {
    prisma.knownDevice.updateMany.mockResolvedValue({ count: 0 });
    prisma.knownDevice.count.mockResolvedValue(0);

    await service.noteSignIn(ME, CHROME);

    expect(prisma.knownDevice.create).toHaveBeenCalledTimes(1);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('remembers a new device and emails when there were others', async () => {
    prisma.knownDevice.updateMany.mockResolvedValue({ count: 0 });
    prisma.knownDevice.count.mockResolvedValue(2);

    await service.noteSignIn(ME, CHROME);

    expect(mail.send).toHaveBeenCalledTimes(1);
    const sent = (mail.send.mock.calls as unknown[][])[0]?.[0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(sent.to).toBe('dara@example.com');
    expect(sent.subject).toBe('New sign-in to your Puong account');
    expect(sent.text).toContain('Chrome on Windows');
    expect(sent.text).toContain('https://puong.example/forgot-password');
  });

  it('writes the alert in the member’s language', async () => {
    prisma.knownDevice.updateMany.mockResolvedValue({ count: 0 });
    prisma.knownDevice.count.mockResolvedValue(1);
    prisma.user.findUnique.mockResolvedValue({ locale: 'km' });

    await service.noteSignIn(ME, CHROME);

    const sent = (mail.send.mock.calls as unknown[][])[0]?.[0] as {
      subject: string;
    };
    expect(sent.subject).toBe('ការចូលគណនី Puong ពីឧបករណ៍ថ្មី');
  });

  it('never throws — a sign-in must not fail because of the alert', async () => {
    prisma.knownDevice.updateMany.mockRejectedValue(new Error('db down'));

    await expect(service.noteSignIn(ME, CHROME)).resolves.toBeUndefined();
  });
});
