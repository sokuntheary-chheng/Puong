import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGE_BYTES,
  isFormValid,
  validateHappenedAt,
  validateMemory,
  validatePhoto,
} from './memoryValidation';

const file = (type: string, size = 10): File => {
  const f = new File(['x'], 'p', { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('validateHappenedAt', () => {
  it('lets the date be left empty', () => {
    expect(validateHappenedAt('')).toBeNull();
  });

  it('accepts a real calendar date, including 29 February in a leap year', () => {
    expect(validateHappenedAt('1978-06-14')).toBeNull();
    expect(validateHappenedAt('2024-02-29')).toBeNull();
  });

  it.each(['14/06/1978', '1978-6-14', 'yesterday'])(
    'refuses the wrong shape %p',
    (value) => {
      expect(validateHappenedAt(value)).toMatch(/YYYY-MM-DD/);
    },
  );

  it.each(['2023-02-29', '2024-13-01', '2024-04-31'])(
    'refuses the date that does not exist %p',
    (value) => {
      expect(validateHappenedAt(value)).toBe('That date does not exist.');
    },
  );
});

describe('validatePhoto', () => {
  it('treats no photograph as fine', () => {
    expect(validatePhoto(null)).toBeNull();
  });

  it('accepts JPEG, PNG and WebP up to the limit', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(validatePhoto(file(type, MAX_IMAGE_BYTES))).toBeNull();
    }
  });

  it('refuses another type and names it', () => {
    expect(validatePhoto(file('image/gif'))).toMatch(/image\/gif/);
    expect(validatePhoto(file(''))).toMatch(/no type/);
  });

  it('refuses a file over 5 MB and says how big it was', () => {
    expect(validatePhoto(file('image/png', MAX_IMAGE_BYTES + 1))).toMatch(
      /at most 5 MB/,
    );
  });
});

describe('validateMemory', () => {
  const ok = { title: 'The wedding', body: '1978', happenedAt: '', photo: null };

  it('has no errors for a complete memory', () => {
    expect(isFormValid(validateMemory(ok))).toBe(true);
  });

  it('reports every problem at once, not only the first', () => {
    const errors = validateMemory({ ...ok, title: '  ', body: '', happenedAt: 'x' });
    expect(Object.keys(errors).sort()).toEqual(['body', 'happenedAt', 'title']);
    expect(isFormValid(errors)).toBe(false);
  });
});
