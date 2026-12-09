import { Column, Entity, PrimaryColumn } from 'typeorm';

/** TENANT-5 + section 19.9: one DLVN product, shared by every GA. */
@Entity('products')
export class Product {
  @PrimaryColumn({ type: 'text' }) productCode: string;
  @Column({ type: 'text' }) productName: string;
  @Column({ type: 'text' }) productRole: 'Chính' | 'Bổ trợ';
  /** "Loại sản phẩm" as the insurer writes it, e.g. BẢO HIỂM CHÍNH; with the name, what files name a product by. */
  @Column({ type: 'text', nullable: true }) productType: string | null;
  @Column({ type: 'text', nullable: true }) category: string | null;
  /** Decided 10/12/2026: another generation of this code, merged by a GA; stored policies keep their code. */
  @Column({ type: 'text', nullable: true }) aliasOf: string | null;
  @Column({ type: 'integer', nullable: true }) minEntryAge: number | null;
  @Column({ type: 'integer', nullable: true }) maxEntryAge: number | null;
  @Column({ type: 'integer', nullable: true }) maxCoverAge: number | null;
  @Column({ type: 'text', nullable: true }) gender: string | null;
  @Column({ type: 'text', nullable: true }) waitingPeriod: string | null;
  @Column({ type: 'text', nullable: true }) keyBenefits: string | null;
  @Column({ type: 'text', nullable: true }) fitRule: string | null;
  @Column({ type: 'text', nullable: true }) triggerEvent: string | null;
  @Column({ type: 'text' }) ruleStatus: 'DRAFT' | 'APPROVED';
  @Column({ type: 'boolean' }) active: boolean;
  @Column({ type: 'text' }) nameNorm: string;
  @Column({ type: 'timestamptz' }) createdAt: Date;
  @Column({ type: 'timestamptz' }) updatedAt: Date;
  @Column({ type: 'uuid', nullable: true }) updatedBy: string | null;
}
