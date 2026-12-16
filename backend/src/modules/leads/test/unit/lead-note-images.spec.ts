import { ErrorCode } from '../../../../common/errors.js';
import { NOTE_IMAGE_RULES, retryAfterSeconds, sniffImage, uploadRefusal } from '../../note-images/lead-note-images.rules.js';

const MB = 1024 * 1024;
const calm = { recent: 0, daily: 0, onLead: 0, usedBytes: 0, storageMb: null, adding: MB };

describe('note images (decided 17/12/2026)', () => {
  it('knows JPEG, PNG and WebP by their bytes, nothing else', () => {
    const pad = (head: number[] | string) => Buffer.concat([Buffer.from(head as never), Buffer.alloc(16)]);
    expect(sniffImage(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(pad('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffImage(pad('GIF89a'))).toBeNull();
    expect(sniffImage(Buffer.from([0xff, 0xd8]))).toBeNull();
  });

  it('refuses a burst, a full day, a full lead and a full GA, in that order', () => {
    expect(uploadRefusal(calm)).toBeNull();
    expect(uploadRefusal({ ...calm, recent: 30 })).toBe(ErrorCode.UploadRateLimited);
    expect(uploadRefusal({ ...calm, recent: 29, daily: 200 })).toBe(ErrorCode.UploadRateLimited);
    expect(uploadRefusal({ ...calm, onLead: 100 })).toBe(ErrorCode.LeadImageLimit);
    expect(uploadRefusal({ ...calm, onLead: 99 })).toBeNull();
  });

  it('a GA keeps 5 GB of note images unless its plan says otherwise', () => {
    const limit = NOTE_IMAGE_RULES.defaultStorageMb * MB;
    expect(uploadRefusal({ ...calm, usedBytes: limit - MB })).toBeNull();
    expect(uploadRefusal({ ...calm, usedBytes: limit - MB + 1 })).toBe(ErrorCode.PlanStorageLimit);
    expect(uploadRefusal({ ...calm, storageMb: 10, usedBytes: 9 * MB })).toBeNull();
    expect(uploadRefusal({ ...calm, storageMb: 10, usedBytes: 9 * MB + 1 })).toBe(ErrorCode.PlanStorageLimit);
  });

  it('tells a held-back uploader when the oldest image leaves the window that holds them', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    const ago = (ms: number) => new Date(now - ms);
    // The burst: the oldest of the ten minutes was 4 minutes ago, so 6 minutes remain
    expect(retryAfterSeconds({ daily: 30, recentSince: ago(4 * 60_000), dailySince: ago(3_600_000) }, now)).toBe(360);
    // A full day waits for the oldest of the day, however calm the last ten minutes
    expect(retryAfterSeconds({ daily: 200, recentSince: null, dailySince: ago(23 * 3_600_000) }, now)).toBe(3600);
    expect(retryAfterSeconds({ daily: 0, recentSince: null, dailySince: null }, now)).toBe(60);
  });
});
