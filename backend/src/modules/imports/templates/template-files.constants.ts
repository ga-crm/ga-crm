import type { ImportKind } from '../shared/import.entities.js';
import { SUCCESS_SCOPES } from './import-sheets.data.js';

/** IMP-11, and since 30/11/2026 one template per "Dữ liệu" screen, holding only its sheets. */
export const TEMPLATE_FILES: Record<
  string,
  { kind: ImportKind; only?: readonly string[]; name: string } | undefined
> = {
  'CLIENTS.xlsx': {
    kind: 'SUCCESS',
    only: SUCCESS_SCOPES.CLIENTS,
    name: 'GA_CRM_Mau_Nhap_Khach_Hang.xlsx',
  },
  'AGENTS.xlsx': {
    kind: 'SUCCESS',
    only: SUCCESS_SCOPES.AGENTS,
    name: 'GA_CRM_Mau_Nhap_Dai_Ly.xlsx',
  },
  'ACTIVITIES.xlsx': {
    kind: 'SUCCESS',
    only: SUCCESS_SCOPES.ACTIVITIES,
    name: 'GA_CRM_Mau_Nhap_Hoat_Dong.xlsx',
  },
  'LEADS.xlsx': { kind: 'LEADS', name: 'GA_CRM_Mau_Nhap_Lead.xlsx' },
};
