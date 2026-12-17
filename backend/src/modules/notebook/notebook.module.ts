import { Module } from '@nestjs/common';
import { NotebookController } from './notes/notebook.controller.js';
import { NotebookService } from './notes/notebook.service.js';

/** Decided 18/12/2026 (owner): "Sổ tay của tôi", quick notes only their writer reads. */
@Module({
  controllers: [NotebookController],
  providers: [NotebookService],
})
export class NotebookModule {}
