import { HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { MAX_FILE_BYTES, MAX_FILES } from './chat-files.rules.js';
import type { UploadedFile } from './chat-files.types.js';

/** K8: files stay in memory (10 MB at most each) until checked and sent to object storage. */
const receiveFiles = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: MAX_FILES,
    fields: 0,
    parts: MAX_FILES,
  },
}).array('files', MAX_FILES);

const UPLOAD_ERRORS: Record<string, [number, ErrorCode]> = {
  LIMIT_FILE_SIZE: [HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.ChatFileTooLarge],
  LIMIT_FILE_COUNT: [HttpStatus.BAD_REQUEST, ErrorCode.ChatTooManyFiles],
  LIMIT_PART_COUNT: [HttpStatus.BAD_REQUEST, ErrorCode.ChatTooManyFiles],
};

/** Reads the multipart `files` of a request; multer's limits become the API's error codes. */
export function readUpload(
  req: Request,
  res: Response,
): Promise<UploadedFile[]> {
  return new Promise((resolve, reject) => {
    receiveFiles(req, res, (error: unknown) => {
      if (!error)
        return resolve((req.files as UploadedFile[] | undefined) ?? []);
      const [status, code] = (error instanceof multer.MulterError &&
        UPLOAD_ERRORS[error.code]) || [
        HttpStatus.BAD_REQUEST,
        ErrorCode.InvalidInput,
      ];
      reject(new ApiException(status, code));
    });
  });
}
