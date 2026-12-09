import type { RequestStatus } from '../shared/product-code-request.entities.js';

/** A request as the page lists it, with what the shared catalogue says of its code and base code. */
export interface RequestRow {
  id: string;
  product_code: string;
  request_type: 'NEW' | 'DIFFERENT';
  product_name: string | null;
  product_type: string | null;
  product_role: string | null;
  base_code: string | null;
  policy_count: number;
  first_file_name: string | null;
  first_seen_at: Date;
  last_seen_at: Date;
  status: RequestStatus;
  merged_into: string | null;
  decided_at: Date | null;
  decided_by_name: string | null;
  catalogue_name: string | null;
  catalogue_type: string | null;
  catalogue_role: string | null;
  base_name: string | null;
}
