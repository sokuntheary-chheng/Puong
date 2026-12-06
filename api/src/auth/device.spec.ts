import { deviceFingerprint, deviceLabel } from './device';

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const EDGE_WIN = `${CHROME_WIN} Edg/126.0`;
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const FIREFOX_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';

describe('deviceLabel', () => {
  it.each([
    [CHROME_WIN, 'Chrome on Windows'],
    [EDGE_WIN, 'Edge on Windows'],
    [SAFARI_IPHONE, 'Safari on iOS'],
    [FIREFOX_LINUX, 'Firefox on Linux'],
    [undefined, 'a browser on an unknown system'],
    ['curl/8.0', 'a browser on an unknown system'],
  ])('%s → %s', (agent, label) => {
    expect(deviceLabel(agent)).toBe(label);
  });

  it('ignores a new minor version — that is not a new device', () => {
    expect(deviceLabel(CHROME_WIN.replace('126.0', '127.0'))).toBe(
      deviceLabel(CHROME_WIN),
    );
  });
});

describe('deviceFingerprint', () => {
  it('is stable for one member and one label, and differs between members', () => {
    expect(deviceFingerprint('u1', 'Chrome on Windows')).toBe(
      deviceFingerprint('u1', 'Chrome on Windows'),
    );
    expect(deviceFingerprint('u1', 'Chrome on Windows')).not.toBe(
      deviceFingerprint('u2', 'Chrome on Windows'),
    );
  });
});
