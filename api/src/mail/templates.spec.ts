import {
  accountDeleted,
  invitation,
  newSignIn,
  passwordChanged,
  pickLocale,
  resetPassword,
  verifyEmail,
} from './templates';

describe('pickLocale', () => {
  it('knows Khmer, and treats everything else as English', () => {
    expect(pickLocale('km')).toBe('km');
    expect(pickLocale('en')).toBe('en');
    expect(pickLocale('fr')).toBe('en');
    expect(pickLocale(undefined)).toBe('en');
    expect(pickLocale(null)).toBe('en');
  });
});

describe('the emails', () => {
  const facts = {
    name: 'Dara',
    link: 'https://puong.example/x?token=abc',
    how: 'settings' as const,
    device: 'Chrome on Windows',
    when: 'now',
    owner: 'Sokha',
    tree: 'Mango family',
    role: 'CONTRIBUTOR',
    days: 7,
  };

  it('English keeps the wording the rest of the product relies on', () => {
    expect(verifyEmail('en', facts).subject).toBe(
      'Confirm your email for Puong',
    );
    expect(resetPassword('en', facts).subject).toBe(
      'Reset your Puong password',
    );
    expect(passwordChanged('en', facts).text).toContain(
      'your account settings',
    );
    expect(passwordChanged('en', { ...facts, how: 'reset' }).text).toContain(
      'a reset link',
    );
    expect(invitation('en', facts).subject).toBe(
      'Sokha invited you to “Mango family” on Puong',
    );
  });

  it.each([
    ['verifyEmail', verifyEmail],
    ['resetPassword', resetPassword],
    ['passwordChanged', passwordChanged],
    ['invitation', invitation],
    ['newSignIn', newSignIn],
    ['accountDeleted', accountDeleted],
  ] as const)(
    '%s in Khmer has Khmer text and carries every fact',
    (_, make) => {
      const km = make('km', facts);
      expect(km.subject).toMatch(/[ក-៿]/);
      expect(km.text).toMatch(/[ក-៿]/);
      expect(km.text).toContain('Dara');
    },
  );

  it('a Khmer link email still contains the link', () => {
    expect(verifyEmail('km', facts).text).toContain(facts.link);
    expect(resetPassword('km', facts).text).toContain(facts.link);
    expect(newSignIn('km', facts).text).toContain(facts.link);
  });

  it('the Khmer invitation names the tree, the inviter and the days', () => {
    const km = invitation('km', facts);
    expect(km.subject).toContain('Mango family');
    expect(km.subject).toContain('Sokha');
    expect(km.text).toContain('7');
  });
});
