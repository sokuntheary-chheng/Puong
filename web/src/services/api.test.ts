import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgotPassword, login, resetPassword, verifyTwoFactor } from './api';

/* The network is faked with real `Response` objects, so what is tested is how
   the client reads a body — exactly the part a hand-written mock of `request`
   would skip. */
function answer(response: Response): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
}

describe('reading a response', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('treats a 202 with an empty body as success, not as a parse error', async () => {
    answer(new Response(null, { status: 202 }));

    await expect(forgotPassword('dara@example.com')).resolves.toBeUndefined();
  });

  it('treats a 204 as success', async () => {
    answer(new Response(null, { status: 204 }));

    await expect(resetPassword('token', 'a-brand-new-pass')).resolves.toBeUndefined();
  });

  it('still reads a JSON body', async () => {
    const user = { id: 'u1', email: 'a@b.co', displayName: 'A', createdAt: 'x', emailVerifiedAt: null, totpEnabledAt: null, locale: 'en' };
    answer(
      new Response(JSON.stringify({ user }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(login({ email: 'a@b.co', password: 'password1' })).resolves.toEqual(user);
  });

  it('turns an error body into the server’s own message', async () => {
    answer(
      new Response(JSON.stringify({ statusCode: 400, message: ['Use at least 8 characters.'], error: 'Bad Request' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(resetPassword('token', 'short')).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('at least 8') as string,
    });
  });

  it('hands back the challenge, not a user, when the account has two-step login on', async () => {
    answer(
      new Response(JSON.stringify({ twoFactorRequired: true, challenge: 'tok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(login({ email: 'a@b.co', password: 'password1' })).resolves.toEqual({
      twoFactorRequired: true,
      challenge: 'tok',
    });
  });

  it('verifyTwoFactor resolves to the signed-in user', async () => {
    const user = { id: 'u1', email: 'a@b.co', displayName: 'A', createdAt: 'x', emailVerifiedAt: null, totpEnabledAt: 'y', locale: 'en' };
    answer(
      new Response(JSON.stringify({ user }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(verifyTwoFactor('tok', '123456')).resolves.toEqual(user);
  });
});
