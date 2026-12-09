import { Column, Entity, PrimaryColumn } from 'typeorm';

export const REQUEST_TYPES = ['NEW', 'DIFFERENT'] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];
export const REQUEST_STATUSES = [
  'PENDING',
  'ADDED',
  'MERGED',
  'SKIPPED',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/**
 * Decided 10/12/2026: a product code a GA's file named that the shared catalogue lacks (NEW), or
 * names under another name or type (DIFFERENT). The GA director or Admin decides; a file never
 * waits on it and never changes the catalogue.
 */
@Entity('product_code_requests')
export class ProductCodeRequest {
  @PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' }) id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @Column({ type: 'text' }) productCode: string;
  @Column({ type: 'text' }) requestType: RequestType;
  @Column({ type: 'text', nullable: true }) productName: string | null;
  @Column({ type: 'text', nullable: true }) productType: string | null;
  @Column({ type: 'text', nullable: true }) productRole: string | null;
  @Column({ type: 'text', nullable: true }) baseCode: string | null;
  @Column({ type: 'integer' }) policyCount: number;
  @Column({ type: 'uuid', nullable: true }) firstImportId: string | null;
  @Column({ type: 'text', nullable: true }) firstFileName: string | null;
  @Column({ type: 'timestamptz' }) firstSeenAt: Date;
  @Column({ type: 'timestamptz' }) lastSeenAt: Date;
  @Column({ type: 'text' }) status: RequestStatus;
  @Column({ type: 'text', nullable: true }) mergedInto: string | null;
  @Column({ type: 'uuid', nullable: true }) decidedBy: string | null;
  @Column({ type: 'timestamptz', nullable: true }) decidedAt: Date | null;
}
