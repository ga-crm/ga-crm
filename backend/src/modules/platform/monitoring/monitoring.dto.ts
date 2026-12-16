import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  MONITORING_RANGES,
  SERVICE_KEYS,
  type ChartUnit,
  type MonitoringRange,
  type ServiceKey,
} from './monitoring.rules.js';

export class MonitoringQueryDto {
  @ApiProperty({ enum: MONITORING_RANGES, required: false, default: '1h' })
  @IsOptional()
  @IsIn(MONITORING_RANGES)
  range: MonitoringRange = '1h';
}

export class ServiceStatusDto {
  @ApiProperty({ enum: SERVICE_KEYS })
  key: ServiceKey;

  @ApiProperty()
  up: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Tiến trình của app: lúc khởi động (giây unix)',
  })
  startedAt: number | null;
}

export class MonitoringSummaryDto {
  @ApiProperty({ type: Number, nullable: true }) cpuPercent: number | null;
  @ApiProperty({ type: Number, nullable: true }) cpuCount: number | null;
  @ApiProperty({ type: Number, nullable: true }) load1: number | null;
  @ApiProperty({ type: Number, nullable: true }) memoryPercent: number | null;
  @ApiProperty({ type: Number, nullable: true }) memoryTotalBytes:
    number | null;
  @ApiProperty({ type: Number, nullable: true }) diskPercent: number | null;
  @ApiProperty({ type: Number, nullable: true }) diskFreeBytes: number | null;
  @ApiProperty({ type: Number, nullable: true }) diskTotalBytes: number | null;
  @ApiProperty({ type: Number, nullable: true }) uptimeSeconds: number | null;
  @ApiProperty({ type: Number, nullable: true }) databaseBytes: number | null;
  @ApiProperty({ type: Number, nullable: true }) failedJobs: number | null;
}

export class ChartSeriesDto {
  @ApiProperty({ example: 'api' })
  name: string;

  @ApiProperty({
    description: '[giây unix, giá trị]; giá trị null là không có số liệu',
    example: [[1765900800, 12.5]],
  })
  points: [number, number | null][];
}

export class ChartDto {
  @ApiProperty({ example: 'cpu' })
  key: string;

  @ApiProperty({
    enum: [
      'percent',
      'bytes',
      'bytesPerSecond',
      'perSecond',
      'seconds',
      'count',
    ],
  })
  unit: ChartUnit;

  @ApiProperty({ type: [ChartSeriesDto] })
  series: ChartSeriesDto[];
}

export class MonitoringDto {
  @ApiProperty({
    enum: ['off', 'unreachable', 'ok'],
    description:
      'off: máy chủ chưa bật giám sát (không có METRICS_URL). unreachable: không đọc được VictoriaMetrics.',
  })
  state: 'off' | 'unreachable' | 'ok';

  @ApiProperty({ enum: MONITORING_RANGES })
  range: MonitoringRange;

  @ApiProperty({ description: 'Khoảng cách giữa hai điểm của biểu đồ (giây)' })
  step: number;

  @ApiProperty({ type: [ServiceStatusDto] })
  services: ServiceStatusDto[];

  @ApiProperty({ type: MonitoringSummaryDto, nullable: true })
  summary: MonitoringSummaryDto | null;

  @ApiProperty({ type: [ChartDto] })
  charts: ChartDto[];
}
