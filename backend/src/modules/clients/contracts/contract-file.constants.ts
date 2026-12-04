/**
 * Decided 03/12/2026 (owner): the insurer's "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" is the client
 * file of the CRM: the client list shows its 28 columns, one policy per row, and "Tải về" writes it
 * as the insurer does, so it uploads again as it is. The headers as the file writes them; the import
 * screen reads the same ones (frontend/src/lib/contractFile.ts).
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
  'Điện Thoại Nhà',
  'Địa Chỉ',
  'Sử dụng D-Connect',
  'Thời gian đăng nhập D-Connect gần nhất',
  'Đăng ký eKYC',
  'Thời gian đăng ký eKYC',
  'thông tin chăm sóc',
] as const;

export const CONTRACT_FILE_TITLE = 'DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN';
/** The rows above the table: title, report date, FC, product count, then a blank row. */
export const CONTRACT_HEADER_ROW = 6;
export const CONTRACT_FILE_NAME = 'GA_CRM_Danh_sach_hop_dong';
export const CONTRACT_TEMPLATE_NAME = 'GA_CRM_Mau_Danh_sach_hop_dong.xlsx';

/** One download holds this many policies at most; a wider filter is refused, never cut short. */
export const CONTRACT_EXPORT_MAX = 20_000;
