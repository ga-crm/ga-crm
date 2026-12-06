/**
 * Decided 03/12/2026 (owner): the insurer's "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" is the client
 * file of the CRM: one policy per row, and "Tải về" writes it so it uploads again as it is. Decided
 * 07/12/2026 (owner): its 24 columns, in this order. The client code identifies the policy owner,
 * the policy number the policy and its products. Whatever the file leaves blank stays blank until
 * someone fills it in on the client page; the client fields the file no longer carries (gender,
 * email, home phone, address, care note) are entered there. The import screen reads the same
 * headers, and the older 28-column layout (frontend/src/lib/contractFile.ts).
 */
export const CONTRACT_FILE_HEADERS = [
  'STT',
  'Số HĐBH',
  'Mã khách hàng',
  'Bên mua BH',
  'Tỉnh/ Thành Phố',
  'Người được BH chính',
  'Tình Trạng',
  'Ngày hiệu lực',
  'Ngày đáo hạn',
  'Tỉ lệ chia',
  'Định kỳ đóng phí',
  'Phí dự tính định kỳ',
  'Phí định kỳ/cơ bản định kỳ',
  'Phí cơ bản các kỳ trước chưa đóng',
  'Nợ APL(Vay đóng phí + Lãi)',
  'Đã có người thụ hưởng',
  'Nhóm khách hàng',
  'Tuổi',
  'Ngày sinh',
  'SĐT',
  'Tình Trạng Hôn Nhân',
  'Sử dụng D-Connect',
  'Đăng ký eKYC',
  'Thời gian đăng ký eKYC',
] as const;

export const CONTRACT_FILE_TITLE = 'DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN';
/** The rows above the table: title, report date, FC, product count, then a blank row. */
export const CONTRACT_HEADER_ROW = 6;
export const CONTRACT_FILE_NAME = 'GA_CRM_Danh_sach_hop_dong';
export const CONTRACT_TEMPLATE_NAME = 'GA_CRM_Mau_Danh_sach_hop_dong.xlsx';

/** One download holds this many policies at most; a wider filter is refused, never cut short. */
export const CONTRACT_EXPORT_MAX = 20_000;
