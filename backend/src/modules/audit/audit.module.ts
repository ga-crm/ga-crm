import { Global, Module } from '@nestjs/common';
import { AuditService } from './log/audit.service.js';
import { AuditPeopleService } from './viewer/audit-people.service.js';
import { AuditController } from './viewer/audit.controller.js';
import { AuditViewerService } from './viewer/audit-viewer.service.js';

@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService, AuditViewerService, AuditPeopleService],
  exports: [AuditService, AuditPeopleService],
})
export class AuditModule {}
