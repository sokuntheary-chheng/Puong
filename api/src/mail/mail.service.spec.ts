import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const configWith = (values: Record<string, string>): ConfigService =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

const mail = { to: 'a@b.co', subject: 'Hello', text: 'body' };

describe('MailService', () => {
  beforeEach(() => {
    jest.mocked(createTransport).mockReset();
  });

  it('sends through SMTP when SMTP_HOST is set', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    jest.mocked(createTransport).mockReturnValue({ sendMail } as never);
    const service = new MailService(
      configWith({
        SMTP_HOST: 'smtp.example.com',
        MAIL_FROM: 'Puong <p@x.co>',
      }),
    );

    await expect(service.send(mail)).resolves.toBe(true);
    expect(sendMail).toHaveBeenCalledWith({ from: 'Puong <p@x.co>', ...mail });
    expect(service.delivers).toBe(true);
  });

  it('reports false, and does not throw, when SMTP fails', async () => {
    jest.mocked(createTransport).mockReturnValue({
      sendMail: jest.fn().mockRejectedValue(new Error('refused')),
    } as never);
    const service = new MailService(
      configWith({ SMTP_HOST: 'smtp.example.com' }),
    );

    await expect(service.send(mail)).resolves.toBe(false);
  });

  it('prints instead of sending in console mode', async () => {
    const service = new MailService(configWith({ MAIL_MODE: 'console' }));

    await expect(service.send(mail)).resolves.toBe(true);
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('defaults to console mode outside production', () => {
    expect(new MailService(configWith({})).delivers).toBe(true);
  });

  it('in production without SMTP or an explicit opt-in, sends nothing and says so', async () => {
    const service = new MailService(configWith({ NODE_ENV: 'production' }));

    expect(service.delivers).toBe(false);
    await expect(service.send(mail)).resolves.toBe(false);
  });
});
