import { HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { NOTE_IMAGE_RULES } from './lead-note-images.rules.js';

/** One image in memory, at most 5 MB, until it is checked and re-encoded. */
const receiveImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: NOTE_IMAGE_RULES.maxBytes, files: 1, fields: 0, parts: 1 },
}).single('file');

/** Reads the multipart `file` of a request; multer's limits become the API's error codes. */
export function readImage(req: Request, res: Response): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    receiveImage(req, res, (error: unknown) => {
      const file = (req as Request & { file?: { buffer: Buffer } }).file;
      if (!error && file) return resolve(file.buffer);
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE')
        return reject(new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.ImageTooLarge));
      reject(new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput));
    });
  });
}
