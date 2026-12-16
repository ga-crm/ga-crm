import { HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { FEEDBACK_RULES } from './feedback.rules.js';

/** The text fields and the screenshots of one feedback, as the browser sent them. */
export interface FeedbackUpload {
  fields: Record<string, unknown>;
  files: Buffer[];
}

/** Up to three screenshots in memory, 5 MB each, and three short text fields. */
const receive = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: FEEDBACK_RULES.imageBytes,
    files: FEEDBACK_RULES.images,
    fields: 3,
    fieldSize: 16 * 1024,
    parts: FEEDBACK_RULES.images + 3,
  },
}).array('files', FEEDBACK_RULES.images);

/** Reads the multipart form; multer's limits become the API's error codes. */
export function readFeedback(req: Request, res: Response): Promise<FeedbackUpload> {
  return new Promise((resolve, reject) => {
    receive(req, res, (error: unknown) => {
      if (!error) {
        const files = (req.files as { buffer: Buffer }[] | undefined) ?? [];
        return resolve({ fields: { ...(req.body as Record<string, unknown>) }, files: files.map((file) => file.buffer) });
      }
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE')
        return reject(new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.ImageTooLarge));
      reject(new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput));
    });
  });
}
