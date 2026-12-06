import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends the two emails the application has: "confirm your address" and
 * "reset your password".
 *
 * Three ways to run, chosen from the environment so no code changes between
 * a laptop and a server:
 *
 * - **SMTP** — `SMTP_HOST` (and `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
 *   `SMTP_PASS`, `MAIL_FROM`). The real thing.
 * - **Console** — the message is written to the server log instead of being
 *   sent. The default outside production, and available anywhere with
 *   `MAIL_MODE=console`; it is how you click a reset link without owning a
 *   mail server. A reset link in a log is a working credential, so
 *   **production never falls into it by accident** …
 * - **Off** — … it logs that mail is not configured and sends nothing. The
 *   caller carries on: a forgotten-password request must look the same
 *   whether or not a message could be delivered.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: Transporter | null;
  private readonly from: string;
  private readonly consoleMode: boolean;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    this.from =
      config.get<string>('MAIL_FROM') ?? 'Puong <no-reply@puong.local>';

    const explicit = config.get<string>('MAIL_MODE');
    const production = config.get<string>('NODE_ENV') === 'production';
    this.consoleMode =
      explicit === 'console' || (explicit === undefined && !production);

    const smtpUser = config.get<string>('SMTP_USER');
    if (host !== undefined && host !== '') {
      this.transport = createTransport({
        host,
        port: Number(config.get<string>('SMTP_PORT') ?? 587),
        secure: config.get<string>('SMTP_SECURE') === 'true',
        // An empty value (docker-compose passes one for "unset") is no login.
        auth: smtpUser
          ? { user: smtpUser, pass: config.get<string>('SMTP_PASS') }
          : undefined,
      });
    } else {
      this.transport = null;
    }
  }

  /** True when a message can actually reach somebody, or be read in the log. */
  get delivers(): boolean {
    return this.transport !== null || this.consoleMode;
  }

  /** Resolves to whether the message was handed off. Never throws on delivery. */
  async send(mail: Mail): Promise<boolean> {
    if (this.transport !== null) {
      try {
        await this.transport.sendMail({ from: this.from, ...mail });
        return true;
      } catch (error) {
        this.logger.error(
          `Could not send "${mail.subject}": ${error instanceof Error ? error.message : String(error)}`,
        );
        return false;
      }
    }

    if (this.consoleMode) {
      // Deliberate: this is the development mailbox. Reached only with
      // MAIL_MODE=console, or outside production with no SMTP configured.
      this.logger.log(
        `\n--- email (console mode: not sent) ---\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n--------------------------------------`,
      );
      return true;
    }

    this.logger.warn(
      `Email is not configured (set SMTP_HOST): "${mail.subject}" was not sent.`,
    );
    return false;
  }
}
