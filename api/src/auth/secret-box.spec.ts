import { deriveKey, open, seal } from './secret-box';

describe('secret-box', () => {
  const key = deriveKey('signing-secret');

  it('round-trips a secret', () => {
    expect(open(seal('JBSWY3DPEHPK3PXP', key), key)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('never stores the plain text, and differs on every call', () => {
    const a = seal('JBSWY3DPEHPK3PXP', key);
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(seal('JBSWY3DPEHPK3PXP', key)).not.toBe(a);
  });

  it('refuses the wrong key', () => {
    expect(() => open(seal('secret', key), deriveKey('another'))).toThrow();
  });

  it('refuses a value that was altered', () => {
    const sealed = Buffer.from(seal('secret', key), 'base64');
    sealed[sealed.length - 1] ^= 1;
    expect(() => open(sealed.toString('base64'), key)).toThrow();
  });
});
