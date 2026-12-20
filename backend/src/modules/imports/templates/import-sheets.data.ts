import { AGENT_RANKS, AGENT_STATUSES } from '../../agents/agents.api.js';
import {
  APPLICATION_STATUSES,
  CLIENT_TIERS,
  MARITAL_STATUSES,
  PREMIUM_FREQUENCIES,
  SUCCESS_ACTIVITY_STATUSES,
} from '../../clients/clients.api.js';
import { PRODUCT_ROLES } from '../../products/products.api.js';
import type { ImportScope } from '../shared/import.entities.js';
import { ACTIVITIES_SHEET } from './activity-sheet.data.js';
import { AGENTS_SHEET } from './agent-sheet.data.js';
import { LEADS_SHEET } from './lead-sheet.data.js';
import {
  APPLICATIONS_SHEET,
  CLIENTS_SHEET,
  POLICIES_SHEET,
  PRODUCTS_SHEET,
} from './success-sheets.data.js';

/**
 * Decided 30/11/2026 (replacing 27/11/2026): each "Dữ liệu" screen does one job, and no two screens
 * import the same data. "Nhập khách hàng" takes the clients with their policies, policy lines and
 * applications; "Nhập đại lý" the agent tree; "Nhập hoạt động" the agents' activities. The server
 * plans and writes only the sheets of the import's scope; any other sheet is left out.
 */
export const SUCCESS_SCOPES: Record<ImportScope, readonly string[]> = {
  CLIENTS: [
    '02_Clients',
    '03_Policies',
    '04_Policy_Products',
    '05_Applications',
  ],
  AGENTS: ['01_Agents'],
  ACTIVITIES: ['07_Activities'],
};

export const TEMPLATES_BY_KIND = {
  SUCCESS: [
    AGENTS_SHEET,
    CLIENTS_SHEET,
    POLICIES_SHEET,
    PRODUCTS_SHEET,
    APPLICATIONS_SHEET,
    ACTIVITIES_SHEET,
  ],
  LEADS: [LEADS_SHEET],
} as const;

export const LOOKUPS_SHEET = '12_Lookups';
export const README_SHEET = '00_README';
export const LEAD_LOOKUPS = {
  'Tình trạng': [
    'Chưa nghe máy',
    'Chưa xác định',
    'Không quan tâm',
    'Quan tâm nhân thọ',
    'Quan tâm thẻ rời',
  ],
  // Decided 20/12/2026 (owner): the care levels in the catalogue's order; "Đang chăm sóc" is gone
  'Trạng thái hiện tại': [
    'Không quan tâm',
    'Tiềm năng thấp',
    'Tiềm năng cao',
    'Đã chốt',
    'Chốt xịt',
  ],
};
export const LOOKUPS = {
  'Trạng thái đại lý': AGENT_STATUSES,
  'Cấp bậc (RANK)': AGENT_RANKS,
  'Nhóm khách hàng': CLIENT_TIERS,
  'Tình trạng hôn nhân': MARITAL_STATUSES,
  'Định kỳ đóng phí': PREMIUM_FREQUENCIES,
  'Vai trò sản phẩm': PRODUCT_ROLES,
  'Tình trạng hồ sơ YCBH': APPLICATION_STATUSES,
  'Trạng thái hoạt động': SUCCESS_ACTIVITY_STATUSES,
};
