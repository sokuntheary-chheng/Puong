import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';

/** Global: both the account flows and, later, notifications send mail. */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
