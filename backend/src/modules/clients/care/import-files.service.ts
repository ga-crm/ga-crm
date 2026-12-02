import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Scope } from '../../../common/rbac.js';

/** CUS-15: the file name of each of these imports of the GA. */
export type ImportFileReader = (
  db: EntityManager,
  scope: Scope,
  importIds: readonly string[],
) => Promise<{ id: string; file_name: string }[]>;

/** Section 16.2: when each agent code's last Success upload was committed, by code. */
export type UploadReader = (
  db: EntityManager,
  tenantId: string,
) => Promise<Map<string, Date>>;

/**
 * What the imported files tell about the clients' data: the file each change of a client came from,
 * and how fresh each agent's Success upload is ("Hôm nay" of the work module asks here). `imports`
 * belongs to the imports module, which depends on this one, so this module declares what it needs
 * and imports registers it at start-up (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class ImportFilesService {
  private files?: ImportFileReader;
  private uploads?: UploadReader;

  register(files: ImportFileReader, uploads: UploadReader): void {
    this.files = files;
    this.uploads = uploads;
  }

  fileNames(db: EntityManager, scope: Scope, importIds: readonly string[]) {
    return required(this.files)(db, scope, importIds);
  }

  lastSuccessUploads(db: EntityManager, tenantId: string) {
    return required(this.uploads)(db, tenantId);
  }
}

function required<T>(reader: T | undefined): T {
  if (!reader)
    throw new Error('Nothing has registered the import files (imports module)');
  return reader;
}
