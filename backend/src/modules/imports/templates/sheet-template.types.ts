export type CellType =
  | 'agentRef'
  | 'date'
  | 'list'
  | 'text'
  | 'phone'
  | 'int'
  | 'yesNo'
  | 'interest'
  | 'care'
  // Section 19.3-19.5, IMP-6 to IMP-8
  | 'clientKey'
  | 'policyKey'
  | 'agentKey'
  | 'applicationKey'
  | 'productKey'
  | 'percent'
  | 'datetime'
  | 'dayMonth'
  // IMP-31
  | 'activityType'
  // Decided 07/12/2026: a sum in VND, or the insurer's "Chi tiết theo điều khoản Hợp đồng"
  | 'sumAssured';

export interface TemplateColumn {
  header: string;
  field: string;
  type: CellType;
  /** Section 19.1 "Req": the column must exist in the file. */
  requiredColumn: boolean;
  /** Req columns where a blank cell has a meaning, such as a top-level agent with no manager. */
  allowBlank?: boolean;
  list?: readonly string[];
  aliases?: readonly string[];
  /** Section 19.1: 500 unless a column says otherwise. */
  maxLength?: number;
  note: string;
  /** The name the downloaded template writes under a group, when shorter than `header` (an alias). */
  subHeader?: string;
  /** A list in the lookups sheet the template offers as a dropdown, without refusing other values. */
  suggest?: string;
  /** Read from a file that has the column, but not written in the downloaded template (03/12/2026). */
  uploadOnly?: boolean;
}

export interface SheetTemplate {
  name: string;
  columns: readonly TemplateColumn[];
  /**
   * Groups of adjacent columns the downloaded template heads with one merged cell, the columns'
   * names in the row below (a GA's "Chia Lead" file, decided 25/11/2026).
   */
  groups?: readonly { title: string; fields: readonly string[] }[];
  /** Masked sample rows, in column order. The template must import with no errors (section 19.1). */
  examples: readonly (readonly string[])[];
}
