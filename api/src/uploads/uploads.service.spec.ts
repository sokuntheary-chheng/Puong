import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UploadsService, uploadDirectory } from './uploads.service';

describe('UploadsService (FR-6.2, FR-6.3)', () => {
  let dir: string;
  let service: UploadsService;
  const NAME = 'a'.repeat(32) + '.png';

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'puong-uploads-'));
    const config = { get: () => dir } as unknown as ConfigService;
    service = new UploadsService(config);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('generates a random name with an extension taken from the type, not the client', () => {
    const a = UploadsService.filenameFor('image/png');
    const b = UploadsService.filenameFor('image/png');
    expect(a).toMatch(UploadsService.namePattern);
    expect(a).not.toBe(b);
    expect(UploadsService.filenameFor('image/webp')).toMatch(/\.webp$/);
  });

  it.each(['image/gif', 'application/pdf', 'text/html', ''])(
    'refuses %p with 400',
    (type) => {
      expect(() => UploadsService.filenameFor(type)).toThrow(
        BadRequestException,
      );
    },
  );

  it('resolves a stored file inside the upload directory', () => {
    writeFileSync(join(dir, NAME), 'x');
    expect(service.pathFor(NAME)).toBe(join(service.directory, NAME));
  });

  it.each([
    '../../etc/passwd',
    '..%2F..%2Fsecret.png',
    'photo.png',
    '/etc/passwd',
    `${'a'.repeat(32)}.svg`,
  ])('pathFor(%p) → 404 and never reaches the filesystem', (name) => {
    expect(() => service.pathFor(name)).toThrow(NotFoundException);
  });

  it('pathFor → 404 for a well-formed name that does not exist', () => {
    expect(() => service.pathFor(NAME)).toThrow(NotFoundException);
  });

  it('assertSize accepts 5 MB and rejects more, deleting the rejected file', async () => {
    const big = 'b'.repeat(32) + '.jpg';
    writeFileSync(join(dir, big), 'x');
    const file = (size: number) =>
      ({ size, filename: big }) as Express.Multer.File;

    await expect(
      service.assertSize(file(UploadsService.maxBytes)),
    ).resolves.toBeUndefined();
    expect(existsSync(join(dir, big))).toBe(true);

    await expect(
      service.assertSize(file(UploadsService.maxBytes + 1)),
    ).rejects.toThrow(/at most 5 MB/);
    expect(existsSync(join(dir, big))).toBe(false);
  });

  it('derives the content type from the extension and builds the public URL', () => {
    expect(UploadsService.contentTypeFor('x.png')).toBe('image/png');
    expect(UploadsService.contentTypeFor('x.webp')).toBe('image/webp');
    expect(UploadsService.contentTypeFor('x.jpg')).toBe('image/jpeg');
    expect(UploadsService.urlFor(NAME)).toBe(`/api/uploads/${NAME}`);
  });

  describe('pathFor refuses anything that is not a name this service made', () => {
    it.each([
      '../../etc/passwd',
      'short.png',
      'A'.repeat(32) + '.png',
      'a'.repeat(32) + '.gif',
      'a'.repeat(32),
      '',
    ])('%p → 404, without touching the disk', (name) => {
      expect(() => service.pathFor(name)).toThrow(NotFoundException);
    });

    it('drops any directory part, so a traversal prefix cannot leave the folder', () => {
      writeFileSync(join(dir, NAME), 'x');

      expect(service.pathFor('../../' + NAME)).toBe(
        join(service.directory, NAME),
      );
    });
  });

  describe('uploadDirectory', () => {
    const before = process.env.UPLOAD_DIR;
    afterEach(() => {
      if (before === undefined) delete process.env.UPLOAD_DIR;
      else process.env.UPLOAD_DIR = before;
    });

    it('is UPLOAD_DIR when it is set, as an absolute path', () => {
      process.env.UPLOAD_DIR = dir;

      expect(uploadDirectory()).toBe(dir);
    });

    it('falls back to ./uploads under the working directory', () => {
      delete process.env.UPLOAD_DIR;

      expect(uploadDirectory()).toBe(join(process.cwd(), 'uploads'));
    });
  });
});
