/**
 * Decided 03/12/2026 (owner): the customer's "Mẫu danh sách lead" is the lead file of the CRM. These
 * are its 11 headers, with its own text (line breaks included) and in its order. The export writes
 * them, the lead list shows them first, and the import template (imports module) must carry the
 * same ones: a test there compares the two.
 */
export const LEAD_FILE_HEADERS = [
  'Tên FC',
  'NGÀY CẬP NHẬT LEAD',
  'TÊN KHÁCH HÀNG',
  'SỐ ĐIỆN THOẠI',
  'NGUỒN SĐT',
  'KHU VỰC\nKHÁCH HÀNG',
  'Nguồn',
  'Tình Trạng\nTVV',
  'Trạng Thái Hiện Tại\nTVV',
  'Chiến Dịch',
  'TIẾN ĐỘ TƯ VẤN\nTVV',
] as const;

/** Column widths of the export, in the same order (characters). */
export const LEAD_FILE_WIDTHS = [24, 16, 28, 16, 18, 18, 18, 22, 22, 22, 60];

/** The phone and the date stay as typed: text cells keep a leading zero (IMP-6). */
export const LEAD_FILE_SHEET = 'Sheet1';
export const LEAD_FILE_NAME = 'GA_CRM_Danh_sach_lead';

/** One download holds this many leads at most; a wider filter is refused, never cut short. */
export const LEAD_EXPORT_MAX = 20_000;
