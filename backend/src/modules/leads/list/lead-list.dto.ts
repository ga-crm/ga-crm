import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsUUID,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../../common/pagination.js';
import {
  IsNotFutureDate,
  IsOnOrAfter,
} from '../../../common/validators.js';
import {
  OPTION_CODE,
  PRODUCT_KEY,
  PROVINCE_CODE,
  WARD_CODE,
} from '../shared/lead-input.constants.js';
import {
  LEAD_STAGES,
  type LeadCareStatus,
  type LeadInterest,
  type LeadStage,
} from '../shared/lead.rules.js';
import { CARE_RESULTS, type CareResult } from '../care/care-log.rules.js';
import { LEAD_POOLS, TRACKING_METRICS } from './lead-pool.constants.js';
import type { LeadPool, TrackingMetric } from './lead-pool.constants.js';

export class ListLeadsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Theo tên; theo số điện thoại chỉ với leads.manage (LEAD-35)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    example: 'LIFE',
    description: 'Mã trong Danh mục lead (OPT-1), hoặc NONE = chưa có',
  })
  @IsOptional()
  @IsString()
  @Matches(OPTION_CODE)
  interest?: LeadInterest;

  @ApiPropertyOptional({
    example: 'HIGH_POTENTIAL',
    description: 'Mã trong Danh mục lead (OPT-1), hoặc NONE = chưa có',
  })
  @IsOptional()
  @IsString()
  @Matches(OPTION_CODE)
  care?: LeadCareStatus;

  @ApiPropertyOptional({ enum: LEAD_STAGES })
  @IsOptional()
  @IsIn(LEAD_STAGES)
  stage?: LeadStage;

  /** TENANT-5: leads interested in this catalogue product. */
  @ApiPropertyOptional({ example: 'P001' })
  @IsOptional()
  @Matches(PRODUCT_KEY)
  product?: string;

  /** Decided 26/11/2026: leads in this province, and in this commune of it. */
  @ApiPropertyOptional({ example: '01' })
  @IsOptional()
  @Matches(PROVINCE_CODE)
  province?: string;

  @ApiPropertyOptional({ example: '00004' })
  @IsOptional()
  @Matches(WARD_CODE)
  ward?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  source?: string;

  /** Decided 03/12/2026: "NGUỒN SĐT", as written on the lead. */
  @ApiPropertyOptional({ example: 'Xin số' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  phoneSource?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  campaignId?: string;

  @ApiPropertyOptional({
    description:
      'Mã đại lý; NONE là chưa phân công; DEPARTED là lead của người đã nghỉ (câu 12e)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  assignee?: string;

  // Decided 15/12/2026 (owner, CLAUDE.md rule 11): lead dates from one day to another, real days not
  // later than today, the end not before the start
  @ApiPropertyOptional({ example: '2026-11-01', description: 'Từ ngày nhận lead (YYYY-MM-DD)' })
  @IsOptional()
  @IsNotFutureDate()
  from?: string;

  @ApiPropertyOptional({ example: '2026-11-30', description: 'Đến ngày nhận lead (YYYY-MM-DD), không trước `from`' })
  @IsOptional()
  @IsNotFutureDate()
  @IsOnOrAfter('from')
  to?: string;

  @ApiPropertyOptional({ enum: ['1'] })
  @IsOptional()
  @IsIn(['1'])
  overdue?: '1';

  /** Decided 20/12/2026 (owner): past "Mới" with no contact logged. */
  @ApiPropertyOptional({
    enum: ['1'],
    description: 'Lead đã qua bước Mới nhưng chưa ghi nhận lần liên hệ nào',
  })
  @IsOptional()
  @IsIn(['1'])
  unlogged?: '1';

  /** Decided 22/12/2026 (owner): held leads past the care cadence of their care result. */
  @ApiPropertyOptional({
    enum: ['1'],
    description: 'Lead quá chu kỳ cập nhật của Kết quả chăm sóc (Danh mục lead)',
  })
  @IsOptional()
  @IsIn(['1'])
  careDue?: '1';

  /** Decided 22/12/2026 (owner): held leads past their promised day with no care logged since. */
  @ApiPropertyOptional({
    enum: ['1'],
    description: 'Lead đã qua ngày hẹn liên hệ mà chưa ghi nhận chăm sóc',
  })
  @IsOptional()
  @IsIn(['1'])
  nextMissed?: '1';

  /** Decided 16/12/2026 (owner): the leads one of the reader's own notices is about. */
  @ApiPropertyOptional({
    description:
      'Mã một thông báo của chính người xem: chỉ các lead thông báo đó nói tới (vẫn trong phạm vi được xem)',
  })
  @IsOptional()
  @IsUUID()
  notice?: string;

  /** Decided 17/12/2026 (owner): one group of "Lead chưa phân công"; lead managers only. */
  @ApiPropertyOptional({
    enum: LEAD_POOLS,
    description:
      'Một nhóm lead chưa phân công: ALL tất cả (gồm lead của người đã nghỉ), NEW mới, REREGISTERED khách đăng ký lại, IDLE quá hạn chăm sóc, DROPPED chốt xịt, NOT_INTERESTED không quan tâm, DEPARTED của người đã nghỉ',
  })
  @IsOptional()
  @IsIn(LEAD_POOLS)
  pool?: LeadPool;

  /** Decided 17/12/2026 (owner): the leads behind one count of "Báo cáo lead". */
  @ApiPropertyOptional({
    enum: TRACKING_METRICS,
    description:
      'Các lead của một cột trong Báo cáo lead: mới trong ngày / tuần / tháng (tính lùi từ `to`, mặc định hôm nay), đã liên hệ, chưa liên hệ sau 12 giờ, đang chăm sóc - tiềm năng cao, nguồn khác',
  })
  @IsOptional()
  @IsIn(TRACKING_METRICS)
  metric?: TrackingMetric;

  /** Decided 30/12/2026 (owner): by the latest result the lead's agent logged. */
  @ApiPropertyOptional({
    enum: [...CARE_RESULTS, 'NONE'],
    description:
      'Kết quả của lần ghi nhận chăm sóc gần nhất kể từ khi giao cho người đang giữ; NONE = chưa ghi nhận',
  })
  @IsOptional()
  @IsIn([...CARE_RESULTS, 'NONE'])
  careResult?: CareResult | 'NONE';

  /** Decided 30/12/2026 (owner): without the customers who are on the client side already. */
  @ApiPropertyOptional({
    enum: ['1'],
    description: 'Bỏ lead đã nộp HSYCBH, đã phát hành hợp đồng hoặc đã chốt',
  })
  @IsOptional()
  @IsIn(['1'])
  notClient?: '1';

  /** Decided 17/12/2026 (owner): only the leads someone holds ("Lead hoạt động"). */
  @ApiPropertyOptional({ enum: ['1'] })
  @IsOptional()
  @IsIn(['1'])
  held?: '1';

  /** Decided 27/11/2026: leads back in the pool because their agent dropped them or left them. */
  @ApiPropertyOptional({ enum: ['1'] })
  @IsOptional()
  @IsIn(['1'])
  released?: '1';

  @ApiPropertyOptional({ enum: ['1'] })
  @IsOptional()
  @IsIn(['1'])
  isNew?: '1';

  @ApiPropertyOptional({ enum: ['1'] })
  @IsOptional()
  @IsIn(['1'])
  newComment?: '1';

  @ApiPropertyOptional({ enum: ['1'], description: 'Chỉ lead của tôi' })
  @IsOptional()
  @IsIn(['1'])
  mine?: '1';

  @ApiPropertyOptional({ enum: ['1'], description: 'Chỉ lead tôi đang hỗ trợ' })
  @IsOptional()
  @IsIn(['1'])
  supporting?: '1';

  @ApiPropertyOptional({
    enum: ['asc', 'desc'],
    description: 'Theo ngày nhận lead; mặc định theo LEAD-38',
  })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}

/**
 * Decided 15/12/2026 (owner): the "Báo cáo lead" sheet over the leads received (LEAD-5 lead date)
 * from one day to another, both included; either end may be left open. Days are real, not later
 * than today, and the end is not before the start.
 */
export class LeadTrackingQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01', description: 'Từ ngày nhận lead (YYYY-MM-DD)' })
  @IsOptional()
  @IsNotFutureDate()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-15', description: 'Đến ngày nhận lead (YYYY-MM-DD), không trước `from`' })
  @IsOptional()
  @IsNotFutureDate()
  @IsOnOrAfter('from')
  to?: string;

  /** Decided 22/12/2026 (owner): the report counts only the leads with this care result. */
  @ApiPropertyOptional({
    example: 'HIGH_POTENTIAL',
    description:
      'Kết quả chăm sóc: mã trong Danh mục lead (OPT-1), hoặc NONE = chưa có',
  })
  @IsOptional()
  @IsString()
  @Matches(OPTION_CODE)
  care?: string;
}
