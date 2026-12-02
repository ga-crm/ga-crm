/** A file as multer hands it over. */
export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
  size: number;
}

export interface ChatFileInfo {
  id: string;
  name: string;
  size: number;
  contentType: string;
  kind: 'IMAGE' | 'FILE';
}
