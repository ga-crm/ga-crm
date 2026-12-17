import { HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { AVATAR_RULES } from './user-avatar.rules.js';

/** One photo in memory, at most 5 MB, until it is checked and re-encoded. */
const receivePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_RULES.maxBytes, files: 1, fields: 0, parts: 1 },
}).single('file');

/** Reads the multipart `file` of a request; multer's limits become the API's error codes. */
export function readPhoto(req: Request, res: Response): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    receivePhoto(req, res, (error: unknown) => {
      const file = (req as Request & { file?: { buffer: Buffer } }).file;
      if (!error && file) return resolve(file.buffer);
      if (
        error instanceof multer.MulterError &&
        error.code === 'LIMIT_FILE_SIZE'
      )
        return reject(
          new ApiException(
            HttpStatus.PAYLOAD_TOO_LARGE,
            ErrorCode.ImageTooLarge,
          ),
        );
      reject(new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput));
    });
  });
}

/**
 * Re-encodes a photo as a 256 px WebP square, turned upright and cut from its centre. Nothing of the
 * original file is kept, its metadata (GPS position included) neither.
 */
export async function squarePhoto(bytes: Buffer): Promise<Buffer> {
  try {
    return await sharp(bytes, {
      limitInputPixels: AVATAR_RULES.maxPixels,
      failOn: 'error',
    })
      .rotate()
      .resize({
        width: AVATAR_RULES.edge,
        height: AVATAR_RULES.edge,
        fit: 'cover',
        position: 'attention',
      })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      ErrorCode.ImageUnreadable,
    );
  }
}
