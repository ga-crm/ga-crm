import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ImportFilesService } from '../../clients/clients.api.js';
import {
  importFileNames,
  lastSuccessUploads,
} from './import-lookups.queries.js';

/**
 * clients reads `imports` (where a change came from, and for work's "Hôm nay" how fresh each
 * agent's Success upload is), which this module owns, but this module calls clients. So clients
 * declares what it needs and this registers it at start-up (docs/kien-truc-backend.md, 6.2).
 */
@Injectable()
export class ImportHooksService implements OnModuleInit {
  constructor(private readonly files: ImportFilesService) {}

  onModuleInit(): void {
    this.files.register(importFileNames, lastSuccessUploads);
  }
}
