import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { km } from '../i18n/km';
import { localiseValidation } from './validationText';
import { validatePerson } from './personValidation';
import { validatePhoto } from './memoryValidation';

/* A tiny stand-in for vue-i18n's `t`, over the real message files. */
function translator(messages: typeof en) {
  return (key: string, named: Record<string, unknown> = {}): string => {
    const found = key
      .split('.')
      .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages);
    return Object.entries(named).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      String(found),
    );
  };
}

describe('localiseValidation', () => {
  const inKhmer = (message: string | null): string | null =>
    localiseValidation(message, translator(km), 'km');

  it('leaves English exactly as the validator wrote it', () => {
    expect(localiseValidation('A title is required.', translator(en), 'en')).toBe(
      'A title is required.',
    );
  });

  it('translates every sentence the person form can produce', () => {
    const empty = validatePerson({ fullName: '', birthDate: '', deathDate: '' });
    expect(inKhmer(empty.fullName ?? null)).toBe(km.validation.fullName);

    const order = validatePerson({ fullName: 'A', birthDate: '2000-01-01', deathDate: '1990-01-01' });
    expect(inKhmer(order.dates ?? null)).toBe(km.validation.deathBefore);
  });

  it('translates the date prefix and the sentence inside it', () => {
    const bad = validatePerson({ fullName: 'A', birthDate: 'nope', deathDate: '' });
    expect(inKhmer(bad.dates ?? null)).toBe(
      km.validation.birth.replace('{msg}', km.validation.dateForm),
    );
  });

  it('translates the photograph messages with their numbers', () => {
    const wrongType = validatePhoto(new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(inKhmer(wrongType)).toContain('image/gif');
    expect(inKhmer(wrongType)).toMatch(/[ក-៿]/);

    const big = new File(['x'], 'a.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    expect(inKhmer(validatePhoto(big))).toContain('6.0 MB');
  });

  it('shows an unknown sentence as it came, never a key', () => {
    expect(inKhmer('Something nobody mapped.')).toBe('Something nobody mapped.');
    expect(inKhmer(null)).toBeNull();
  });
});
