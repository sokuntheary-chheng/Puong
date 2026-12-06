import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { MailService } from '../mail/mail.service';
import { accountDeleted, pickLocale } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { TwoFactorService } from './two-factor.service';

/**
 * Leaving: a member deletes their own account.
 *
 * What goes, what stays, and why — the privacy policy says the same:
 *
 * - **Refused while they own a tree.** A tree is a family's, not one
 *   person's; deleting its owner would either delete everyone's work or
 *   leave a tree nobody can manage. They hand it over (succession) or delete
 *   it first, and the message names the trees.
 * - **Gone:** the account, sign-in details, memberships, one-time codes,
 *   known devices, and every memory they marked *private* — those were only
 *   ever theirs.
 * - **Stays, under the tree's owner:** people they added and the memories
 *   they shared with the tree. That is the family's record; attributing it to
 *   a deleted account would be a dangling name, so it moves to the owner.
 *
 * It needs the password (and a code when two-step login is on), because a
 * stolen session must not be enough to destroy an account.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly twoFactor: TwoFactorService,
    private readonly mail: MailService,
  ) {}

  async deleteAccount(
    userId: string,
    password: string,
    code: string | undefined,
    address: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, displayName: true, locale: true },
    });
    if (user === null) throw new UnauthorizedException();

    await this.twoFactor.confirmIdentity(userId, password, code, address, {
      requireSecondFactor: false,
    });

    const owned = await this.prisma.tree.findMany({
      where: { ownerId: userId },
      select: { name: true },
    });
    if (owned.length > 0) {
      const names = owned.map((tree) => `“${tree.name}”`).join(', ');
      throw new ConflictException(
        `You still own ${owned.length === 1 ? 'a tree' : 'some trees'}: ${names}. Hand ${owned.length === 1 ? 'it' : 'each'} over to someone else, or delete ${owned.length === 1 ? 'it' : 'them'}, and then delete your account.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.memory.deleteMany({
        where: { authorId: userId, visibility: 'PRIVATE' },
      });
      const trees = await tx.tree.findMany({
        where: {
          OR: [
            { people: { some: { createdById: userId } } },
            { memories: { some: { authorId: userId } } },
          ],
        },
        select: { id: true, ownerId: true },
      });
      for (const tree of trees) {
        await tx.person.updateMany({
          where: { treeId: tree.id, createdById: userId },
          data: { createdById: tree.ownerId },
        });
        await tx.memory.updateMany({
          where: { treeId: tree.id, authorId: userId },
          data: { authorId: tree.ownerId },
        });
      }
      await tx.user.delete({ where: { id: userId } });
    });

    void this.mail
      .send({
        to: user.email,
        ...accountDeleted(pickLocale(user.locale), { name: user.displayName }),
      })
      .catch((error: unknown) => {
        this.logger.error(
          `Could not send the deletion notice: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }
}
