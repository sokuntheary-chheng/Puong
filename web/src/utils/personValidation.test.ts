import { describe, expect, it } from 'vitest';
import {
  validateFullName,
  validatePerson,
  validatePersonDates,
} from './personValidation';

describe('validateFullName', () => {
  it('requires a name, ignoring whitespace', () => {
    expect(validateFullName('   ')).toBe('A full name is required.');
  });

  it('allows 120 characters and refuses 121', () => {
    expect(validateFullName('a'.repeat(120))).toBeNull();
    expect(validateFullName('a'.repeat(121))).toMatch(/120/);
  });
});

describe('validatePersonDates', () => {
  it('accepts no dates, one date, or two in order', () => {
    expect(validatePersonDates('', '')).toBeNull();
    expect(validatePersonDates('1950-01-01', '')).toBeNull();
    expect(validatePersonDates('1950-01-01', '2020-05-05')).toBeNull();
  });

  it('names which date is wrong', () => {
    expect(validatePersonDates('nope', '')).toMatch(/^Birth date:/);
    expect(validatePersonDates('', '2020-02-30')).toMatch(/^Death date:/);
  });

  it('refuses a death before the birth', () => {
    expect(validatePersonDates('2000-01-01', '1999-12-31')).toMatch(
      /must not be before/,
    );
  });
});

describe('validatePerson', () => {
  it('collects the name and the dates separately', () => {
    const errors = validatePerson({
      fullName: '',
      birthDate: '2000-01-01',
      deathDate: '1990-01-01',
    });
    expect(errors.fullName).toBeDefined();
    expect(errors.dates).toBeDefined();
  });
});
