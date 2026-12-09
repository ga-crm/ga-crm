/**
 * Decided 03/12/2026 (owner): the insurer's "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" is the client
 * file of the CRM: one policy per row, and "Tải về" writes it so it uploads again as it is. Decided
 * 10/12/2026 (owner): the 30 columns of their real file, in this order (it replaces the 24 columns
 * of 07/12/2026). The client code identifies the policy owner, the policy number the policy and its
 * products. Whatever the file leaves blank stays blank until someone fills it in on the client page.
 * "Tuổi" is no longer a column: the age follows the birth date. The import screen reads the same
 * headers, and the older 24- and 28-column layouts (frontend/src/lib/contractFile.ts).
 */
export const CONTRACT_FILE_HEADERS = [
  'STT',
  'Số HĐBH',
  'Bên mua BH',
  'NĐBH chính',
  'Tình trạng',
  'Ngày hiệu lực',
  'Ngày đáo hạn',
  'Tỉ lệ chia',
  'Định kỳ đóng phí',
  'Phí dự tính định kỳ',
  'Phí định kỳ/cơ bản định kỳ',
  'Đã có người thụ hưởng',
  'Mã Khách Hàng',
  'Điện thoại di động',
  'Nhóm Khách Hàng',
  'Tổng HĐ còn hiệu lực',
  'Tổng HĐ mất hiệu lực',
  'Ngày Sinh',
  'Giới Tính',
  'Tình Trạng Hôn Nhân',
  'Email',
  'Địa Chỉ',
  'Sử dụng D-Connect',
  'Thời gian đăng nhập D-Connect gần nhất',
  'Đăng ký eKYC',
  'Thời gian đăng ký eKYC',
  'Lịch sử chăm sóc',
  'Tỉnh/ Thành phố',
  'Phí cơ bản các kỳ trước chưa đóng',
  'Nợ APL(Vay đóng phí + Lãi)',
] as const;

export const CONTRACT_FILE_TITLE = 'DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN';
/** The rows above the table: title, report date, FC, product count, then a blank row. */
export const CONTRACT_HEADER_ROW = 6;
export const CONTRACT_FILE_NAME = 'GA_CRM_Danh_sach_hop_dong';
export const CONTRACT_TEMPLATE_NAME = 'GA_CRM_Mau_Danh_sach_hop_dong.xlsx';

/** One download holds this many policies at most; a wider filter is refused, never cut short. */
export const CONTRACT_EXPORT_MAX = 20_000;
