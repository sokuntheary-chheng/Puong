import { randomBytes } from 'node:crypto';
import {
  base32Decode,
  base32Encode,
  codeForStep,
  generateSecret,
  hotp,
  otpauthUri,
  stepAt,
  verifyTotp,
} from './totp';

/** RFC 6238 appendix B: the ASCII secret "12345678901234567890", SHA-1. */
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('totp', () => {
  describe('against the RFC 6238 test vectors (last six digits)', () => {
    it.each([
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
      [20000000000, '353130'],
    ])('at T=%i the code is %s', (seconds, expected) => {
      expect(codeForStep(RFC_SECRET, stepAt(seconds * 1000))).toBe(expected);
    });
  });

  it('hotp follows the RFC 4226 vectors', () => {
    const secret = Buffer.from('12345678901234567890');
    expect(hotp(secret, 0)).toBe('755224');
    expect(hotp(secret, 1)).toBe('287082');
    expect(hotp(secret, 9)).toBe('520489');
  });

  describe('base32', () => {
    it('round-trips arbitrary bytes', () => {
      const bytes = randomBytes(20);
      expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    });

    it('ignores spaces, dashes, padding and case when decoding', () => {
      expect(base32Decode('mfrg gzdf-my======').toString()).toBe('abcdef');
    });

    it('rejects characters outside the alphabet', () => {
      expect(() => base32Decode('MFRG1')).toThrow('not base32');
    });
  });

  it('generates a fresh 32-character secret each time', () => {
    const a = generateSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateSecret()).not.toBe(a);
  });

  describe('verifyTotp', () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);

    it('accepts the current code and returns its step', () => {
      expect(verifyTotp(RFC_SECRET, codeForStep(RFC_SECRET, step), now)).toBe(
        step,
      );
    });

    it('allows one step of clock drift either way', () => {
      expect(
        verifyTotp(RFC_SECRET, codeForStep(RFC_SECRET, step - 1), now),
      ).toBe(step - 1);
      expect(
        verifyTotp(RFC_SECRET, codeForStep(RFC_SECRET, step + 1), now),
      ).toBe(step + 1);
    });

    it('refuses a code two steps away', () => {
      expect(
        verifyTotp(RFC_SECRET, codeForStep(RFC_SECRET, step + 2), now),
      ).toBeNull();
      expect(
        verifyTotp(RFC_SECRET, codeForStep(RFC_SECRET, step - 2), now),
      ).toBeNull();
    });

    it('refuses a step that was already used — a code cannot be replayed', () => {
      const code = codeForStep(RFC_SECRET, step);
      expect(verifyTotp(RFC_SECRET, code, now, step)).toBeNull();
      expect(verifyTotp(RFC_SECRET, code, now, step - 1)).toBe(step);
    });

    it.each(['', '12345', '1234567', 'abcdef', '12 345'])(
      'refuses %p without computing anything',
      (bad) => {
        expect(verifyTotp(RFC_SECRET, bad, now)).toBeNull();
      },
    );
  });

  it('builds an otpauth URI an authenticator app understands', () => {
    const uri = otpauthUri('ABCDEF', 'dara@example.com');
    expect(uri).toBe(
      'otpauth://totp/Puong:dara%40example.com?secret=ABCDEF&issuer=Puong&algorithm=SHA1&digits=6&period=30',
    );
  });
});
