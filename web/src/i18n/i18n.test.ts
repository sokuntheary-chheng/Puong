import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from './en';
import { km } from './km';

/** Every dotted path to a string in a nested messages object. */
function paths(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string') return [prefix];
  if (typeof node !== 'object' || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    paths(value, prefix === '' ? key : `${prefix}.${key}`),
  );
}

function lookup(node: unknown, path: string): string | undefined {
  const found = path
    .split('.')
    .reduce<unknown>((current, part) => (current as Record<string, unknown> | undefined)?.[part], node);
  return typeof found === 'string' ? found : undefined;
}

const placeholders = (text: string): string[] =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] as string))].sort();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'i18n' ? [] : sourceFiles(full);
    return /\.(vue|ts)$/.test(name) && !/\.test\.ts$/.test(name) ? [full] : [];
  });
}

describe('translations', () => {
  const englishKeys = paths(en);

  it('Khmer has every key English has, and no others', () => {
    expect(paths(km).sort()).toEqual([...englishKeys].sort());
  });

  it('no message is empty in either language', () => {
    for (const key of englishKeys) {
      expect(lookup(en, key)?.trim(), `en ${key}`).not.toBe('');
      expect(lookup(km, key)?.trim(), `km ${key}`).not.toBe('');
    }
  });

  it('Khmer keeps exactly the placeholders English uses', () => {
    for (const key of englishKeys) {
      expect(placeholders(lookup(km, key) ?? ''), key).toEqual(
        placeholders(lookup(en, key) ?? ''),
      );
    }
  });

  it('every key the code asks for exists', () => {
    const root = join(__dirname, '..');
    const used = new Set<string>();
    for (const file of sourceFiles(root)) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/\bt\(\s*['"`]([a-zA-Z0-9_.]+)['"`]/g)) used.add(match[1] as string);
      for (const match of text.matchAll(/keypath="([a-zA-Z0-9_.]+)"/g)) used.add(match[1] as string);
    }
    /* `roles.${…}` is built from a role name at run time. */
    for (const role of ['owner', 'contributor', 'viewer']) used.add(`roles.${role}`);

    const missing = [...used].filter((key) => lookup(en, key) === undefined);
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(100);
  });
});
