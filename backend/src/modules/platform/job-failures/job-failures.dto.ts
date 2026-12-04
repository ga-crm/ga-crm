import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import { QUEUES } from '../../../core/queue/queues.js';

const QUEUE_NAMES = Object.keys(QUEUES);

export class ListJobFailuresQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: QUEUE_NAMES, description: 'Chỉ job của queue này' })
  @IsOptional()
  @IsIn(QUEUE_NAMES)
  queue?: string;
}

/** The GA a job worked for: its public name and code only. */
export class JobFailureTenantDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Tổng đại lý HCM 012' })
  name: string;

  @ApiProperty({ example: 'GA-HCM-012' })
  gaCode: string;
}

/** The last retry asked for from the console (section 8.2). */
export class JobRetryDto {
  @ApiProperty({
    enum: ['PENDING', 'RETRIED', 'GONE', 'FAILED_AGAIN'],
    description:
      'PENDING: chờ worker. RETRIED: job đã về hàng đợi. GONE: Redis không còn giữ job. FAILED_AGAIN: chạy lại rồi hỏng hẳn lần nữa.',
  })
  status: 'PENDING' | 'RETRIED' | 'GONE' | 'FAILED_AGAIN';

  @ApiProperty({ format: 'date-time' })
  requestedAt: Date;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  doneAt: Date | null;
}

/** One job that failed for good. No personal data: ids, names of code, a redacted message. */
export class JobFailureDto {
  @ApiProperty({ example: '42' })
  id: string;

  @ApiProperty({ example: 'notifications' })
  queue: string;

  @ApiProperty({ example: 'notification.requested' })
  jobName: string;

  @ApiProperty({ example: 'outbox-1234', description: 'Lượt của lịch định kỳ: id của lịch' })
  jobId: string;

  @ApiProperty({ description: 'Lượt của một Job Scheduler (không chạy lại được)' })
  scheduled: boolean;

  @ApiProperty({ type: JobFailureTenantDto, nullable: true })
  tenant: JobFailureTenantDto | null;

  @ApiProperty({ example: 5 })
  attempts: number;

  @ApiProperty({ example: 1, description: 'Số lần job này hỏng hẳn' })
  failures: number;

  @ApiProperty({ example: 'QueryFailedError' })
  errorClass: string;

  @ApiProperty({ example: '23505', nullable: true, type: String })
  errorCode: string | null;

  @ApiProperty({ example: 'duplicate key value violates unique constraint "…"' })
  message: string;

  @ApiProperty({ format: 'date-time' })
  firstFailedAt: Date;

  @ApiProperty({ format: 'date-time' })
  lastFailedAt: Date;

  @ApiProperty()
  canRetry: boolean;

  @ApiProperty({
    enum: ['job_scheduled_round', 'job_gone', 'job_not_retryable', 'job_already_retried'],
    nullable: true,
    type: String,
    description: 'Vì sao không chạy lại được: mã lỗi mà POST .../retry sẽ trả',
  })
  retryRefusal: string | null;

  @ApiProperty({ type: JobRetryDto, nullable: true })
  retry: JobRetryDto | null;
}

export class JobFailuresPageDto {
  @ApiProperty({ type: [JobFailureDto] })
  items: JobFailureDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 25 })
  pageSize: number;

  @ApiProperty({ example: 1 })
  total: number;
}
