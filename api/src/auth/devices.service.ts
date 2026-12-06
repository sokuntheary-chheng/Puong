import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { appUrl } from '../mail/app-url';
import { MailService } from '../mail/mail.service';
import { newSignIn, pickLocale } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { deviceFingerprint, deviceLabel } from './device';

/**
 * "New sign-in" alerts.
 *
 * After every successful sign-in the browser-and-system is looked up. A
 * combination this member has used before is just touched; a new one is
 * remembered and, if the member had *any* device on record, announced by
 * email. The very first sign-in has nothing to compare with, so it stays
 * quiet — an alert on the first login would only teach people to ignore them.
 *
 * It never blocks or fails a sign-in: the alert is a safety net, and a net
 * that can drop the person is not one.
 */
@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  async noteSignIn(
    user: { id: string; email: string; displayName: string },
    userAgent: string | undefined,
  ): Promise<void> {
    try {
      const label = deviceLabel(userAgent);
      const fingerprint = deviceFingerprint(user.id, label);

      const seen = await this.prisma.knownDevice.updateMany({
        where: { userId: user.id, fingerprint },
        data: { lastSeenAt: new Date() },
      });
      if (seen.count > 0) return;

      const before = await this.prisma.knownDevice.count({
        where: { userId: user.id },
      });
      await this.prisma.knownDevice.create({
        data: { userId: user.id, fingerprint, label },
      });
      if (before === 0) return;

      const row = await this.prisma.user.findUnique({
        where: { id: user.id },
        select: { locale: true },
      });
      const locale = pickLocale(row?.locale);
      const message = newSignIn(locale, {
        name: user.displayName,
        device: label,
        when: new Date().toUTCString(),
        link: `${appUrl(this.config)}/forgot-password`,
      });
      await this.mail.send({ to: user.email, ...message });
    } catch (error) {
      this.logger.error(
        `Could not record a sign-in: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
