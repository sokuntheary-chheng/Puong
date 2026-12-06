import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * A fake `PrismaService` for unit tests.
 *
 * Every model method (`prisma.person.findFirst`, `prisma.tree.update`, …) is a
 * `jest.fn()` that returns `undefined` until a test says what it returns, and
 * that records every call. A test therefore reads as three steps:
 *
 *   Arrange — `prisma.person.findFirst.mockResolvedValue(aPerson())`
 *   Act     — call the service method
 *   Assert  — check the result, the error, or what was asked of the database
 *             (`toHaveBeenCalledWith`, `not.toHaveBeenCalled`)
 *
 * `$transaction` runs the callback with this same mock, or resolves an array
 * of already-started operations, so a service's transaction is exercised
 * without a database. What this cannot test — SQL, constraints, real
 * concurrency — is the job of `scripts/check-api.cjs` and the e2e suite.
 */
export type PrismaMock = {
  [model: string]: Record<string, jest.Mock>;
} & {
  $transaction: jest.Mock;
};

export function createPrismaMock(): PrismaMock {
  const models = new Map<string, Record<string, jest.Mock>>();

  const mock: Record<string | symbol, unknown> = {
    $transaction: jest.fn((arg: unknown) =>
      typeof arg === 'function'
        ? (arg as (tx: unknown) => unknown)(proxy)
        : Promise.all(arg as unknown[]),
    ),
  };

  const proxy: unknown = new Proxy(mock, {
    get(target, prop) {
      if (prop in target || typeof prop === 'symbol') return target[prop];
      /* An unknown name is a model; each of its methods is created on first
         use, so a test never has to list the ones it does not touch. */
      if (!models.has(prop)) {
        models.set(
          prop,
          new Proxy({} as Record<string, jest.Mock>, {
            get(methods, method: string) {
              methods[method] ??= jest.fn();
              return methods[method];
            },
          }),
        );
      }
      return models.get(prop);
    },
  });

  return proxy as PrismaMock;
}

/** Hands the fake to a service constructor that expects the real thing. */
export function asPrisma(mock: PrismaMock): PrismaService {
  return mock as unknown as PrismaService;
}

/** A Prisma "record to update/delete does not exist" error (P2025). */
export function missingRecordError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Record not found', {
    code: 'P2025',
    clientVersion: 'test',
  });
}

/** A Prisma unique-constraint error (P2002). */
export function uniqueViolationError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });
}
