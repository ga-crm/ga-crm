import { HttpStatus } from '@nestjs/common';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { NOTE_IMAGE_RULES } from './lead-note-images.rules.js';

/** Seconds a refused upload waits before the browser tries again. */
const BUSY_RETRY_SECONDS = 2;

/** Set from the environment when the module starts (NOTE_IMAGE_UPLOADS_AT_ONCE, NOTE_IMAGE_WORK_AT_ONCE). */
let limits = { uploads: 16, work: 4 };
let receiving = 0;
let working = 0;

const busy = () => new ApiException(HttpStatus.SERVICE_UNAVAILABLE, ErrorCode.UploadBusy, undefined, BUSY_RETRY_SECONDS);

/**
 * Bounds what images cost this process. libvips gets 2 threads per image and a small cache, so a
 * few images at once cannot take every core or keep decoded pixels around.
 */
export function configureImageWork(next: { uploads: number; work: number }): void {
  limits = next;
  sharp.concurrency(2);
  sharp.cache({ memory: 64, files: 0, items: 32 });
}

/**
 * Holds one of the process's upload places for a request, before its bytes are read, so a crowd of
 * uploads is turned away at once instead of piling up in memory. Returns the release; calling it
 * twice is harmless.
 */
export function reserveUpload(): () => void {
  if (receiving >= limits.uploads) throw busy();
  receiving += 1;
  let held = true;
  return () => {
    if (held) receiving -= 1;
    held = false;
  };
}

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: string;
}

/**
 * Re-encodes an upload as WebP: turned upright, at most 2048 px on its longest side, and a 320 px
 * copy for the list. Nothing of the original file is kept, its metadata (GPS position included)
 * neither. A file sharp cannot read, or one larger than 40 megapixels, is refused before it is
 * opened in full. While the process re-encodes as many as it may, it answers `upload_busy`.
 */
export async function processImage(bytes: Buffer): Promise<ProcessedImage> {
  if (working >= limits.work) throw busy();
  working += 1;
  try {
    const source = () => sharp(bytes, { limitInputPixels: NOTE_IMAGE_RULES.maxPixels, failOn: 'error' }).rotate();
    const fit = (edge: number) => ({ width: edge, height: edge, fit: 'inside' as const, withoutEnlargement: true });
    const { data: full, info } = await source()
      .resize(fit(NOTE_IMAGE_RULES.longEdge))
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    // From the re-encoded image, not the original: decoding a 2048 px WebP costs far less
    const thumb = await sharp(full).resize(fit(NOTE_IMAGE_RULES.thumbEdge)).webp({ quality: 70 }).toBuffer();
    return { full, thumb, width: info.width, height: info.height, sha256: createHash('sha256').update(bytes).digest('hex') };
  } catch (error) {
    if (error instanceof ApiException) throw error;
    throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, ErrorCode.ImageUnreadable);
  } finally {
    working -= 1;
  }
}
