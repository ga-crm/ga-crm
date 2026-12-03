import { Injectable } from '@nestjs/common';
import { forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { ReportAccess } from '../shared/report-scope.access.js';
import type { ExportReportDto } from './export.dto.js';

/** RPT-6: exporting a report. */
@Injectable()
export class ExportService {
  constructor(
    private readonly reports: ReportAccess,
    private readonly audit: AuditService,
  ) {}

  /** RPT-6: the file is built from what the screen shows; the export itself is audited. */
  async recordExport(actor: Actor, dto: ExportReportDto): Promise<void> {
    if (!actor.permissions.includes(Permission.ExportsData)) throw forbidden();
    const { from, to } = this.reports.period(dto);
    await this.reports.run(actor, (db, scope) =>
      this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Export,
          entity: 'report',
          entityId: dto.report,
          meta: { report: dto.report, from, to },
        },
        db,
      ),
    );
  }
}
