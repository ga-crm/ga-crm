/**
 * Section 20.5. Unlike API errors, these messages are stored with each row and written into the
 * downloadable report, so they live on the server (see docs/decisions.md).
 */
const MESSAGES: Record<string, string> = {
  missing_required_column:
    'Thiếu cột bắt buộc "{col}". Sheet này chưa được nhập.',
  banned_column:
    'Cột "{col}" có thể chứa dữ liệu không được phép lưu (CCCD/CMND, tài khoản ngân hàng, sức khỏe). Cột này đã bị bỏ qua và file gốc không được lưu lại.',
  sheet_not_allowed: 'Bạn không có quyền nhập sheet này.',
  required: 'Thiếu giá trị bắt buộc.',
  // Columns differ (64 for activity_id, 500 by default, 4000 for notes); the template notes say which
  too_long:
    'Nội dung quá dài so với giới hạn của cột (xem ghi chú của cột trong file mẫu).',
  invalid_key_client:
    'Mã khách hàng "{v}" không hợp lệ. Mã phải gồm đúng 10 chữ số.',
  invalid_key_policy:
    'Số HĐBH "{v}" không hợp lệ. Số HĐBH phải gồm đúng 9 chữ số.',
  invalid_key_application:
    'Số HSYCBH "{v}" không hợp lệ. Chỉ gồm chữ và số, từ 4 đến 20 ký tự.',
  invalid_key_product: 'Mã sản phẩm "{v}" không hợp lệ.',
  invalid_datetime:
    'Thời gian "{v}" không hợp lệ. Định dạng đúng: dd/mm/yyyy hh:mm.',
  invalid_day_month: '"{v}" không hợp lệ. Định dạng đúng: dd/mm.',
  invalid_percent: '"{v}" không phải là tỉ lệ hợp lệ (0% đến 100%).',
  owned_by_other:
    'Bản ghi này đang thuộc một đại lý ngoài phạm vi của bạn nên không thể ghi đè.',
  policy_not_found:
    'Không tìm thấy hợp đồng này trong file hoặc trong phạm vi của bạn.',
  client_out_of_scope:
    'Khách hàng này đang thuộc đại lý khác và file không có hợp đồng hay hồ sơ nào của bạn cho khách hàng này.',
  policy_of_other_agent:
    'Hợp đồng này đã thuộc nhân viên khác nên không nhập được vào dữ liệu của bạn. Nếu hợp đồng đã chuyển sang bạn, hãy báo Giám đốc GA hoặc Quản trị viên.',
  client_of_other_agent:
    'Khách hàng này đã thuộc nhân viên khác nên không nhập được vào dữ liệu của bạn. Nếu khách đã chuyển sang bạn, hãy báo Giám đốc GA hoặc Quản trị viên.',
  policy_agent_differs:
    'Trên CRM hợp đồng này đang thuộc tư vấn viên khác với tên trong sheet. Đúng là chuyển thì cần Giám đốc GA xác nhận; gõ nhầm thì sửa lại tên trong sheet.',
  policy_agent_left:
    'Trên CRM hợp đồng này còn tư vấn viên khác không có trong sheet, nên tổng tỉ lệ chia vượt 100%. Người đó đã rời hợp đồng thì cần Giám đốc GA xác nhận; còn thiếu thì thêm dòng của họ vào sheet.',
  split_incomplete:
    'Tỉ lệ chia của các tư vấn viên trên hợp đồng này cộng lại chưa đủ 100%. Hãy kiểm tra các dòng cùng Số HĐBH.',
  client_agent_differs:
    'Trên CRM khách hàng này đang do tư vấn viên khác phụ trách. Nếu tư vấn viên trong sheet cũng phục vụ khách này thì cần Giám đốc GA xác nhận; gõ nhầm thì sửa lại tên trong sheet.',
  client_rows_differ:
    'Khách hàng này có nhiều dòng, và ô này ghi khác dòng {v}. Hãy sửa cho giống nhau, hoặc để trống ô sai.',
  lead_of_other_agent:
    'Số điện thoại này đang là lead của nhân viên khác nên dòng không được nhập. Nếu lead đã chuyển sang bạn, hãy báo Giám đốc GA hoặc Quản trị viên.',
  product_policy_missing:
    'Hợp đồng này chưa có trong dữ liệu khách hàng của bạn trên CRM. Hãy nhập file khách hàng có hợp đồng này trước, rồi nhập lại file sản phẩm.',
  product_holder_differs:
    'Bên mua trong file sản phẩm khác với hợp đồng này trên CRM. Sản phẩm vẫn được nhập; bên mua trên CRM giữ nguyên. Hãy kiểm tra lại file khách hàng.',
  product_insured_differs:
    'Người được BH chính trong file sản phẩm khác với hợp đồng này trên CRM. Sản phẩm vẫn được nhập; hợp đồng trên CRM giữ nguyên.',
  split_total:
    'Tỉ lệ chia của hợp đồng không hợp lệ: dữ liệu GA phải có đủ các đại lý của hợp đồng với tổng tỉ lệ chia 100%, và tổng (cộng cả tỉ lệ của các đại lý đang có trên hợp đồng) không được vượt quá 100%.',
  servicing_changed:
    'Đại lý phục vụ của hợp đồng sẽ thay đổi. Thay đổi được ghi vào lịch sử hợp đồng.',
  invalid_key_agent: 'Mã đại lý "{v}" không hợp lệ. Mã chỉ gồm chữ số.',
  invalid_agent_ref:
    '"{v}" sai định dạng. Định dạng đúng: "RANK: mã-Họ tên", ví dụ "FC: 9000001-Nguyễn Thị A". RANK là SUM, BM, UM, SA hoặc FC.',
  self_manager: 'Đại lý không thể là quản lý của chính mình.',
  invalid_date: 'Ngày "{v}" không hợp lệ. Định dạng đúng: dd/mm/yyyy.',
  invalid_birth_date:
    'Ngày sinh "{v}" không hợp lệ: không được sau hôm nay hoặc trước năm 1900.',
  invalid_age: 'Tuổi "{v}" không hợp lệ. Chỉ nhận số nguyên từ 0 đến 120.',
  end_before_start:
    'Ngày chấm dứt hoạt động "{v}" phải từ ngày bắt đầu hoạt động trở đi.',
  invalid_list: 'Giá trị "{v}" không có trong danh mục (xem sheet 12_Lookups).',
  unlisted_value:
    'Giá trị "{v}" không có trong danh sách của GA nên lead mới ghi là "Chưa xác định", lead đã có giữ giá trị cũ. Giám đốc GA hoặc Quản trị viên thêm giá trị này ở Danh mục nếu cần dùng.',
  unlisted_care:
    'Kết quả "{v}" không có trong danh sách của GA nên lead mới chưa có kết quả chăm sóc, lead đã có giữ kết quả cũ. Giám đốc GA hoặc Quản trị viên thêm giá trị này ở Danh mục nếu cần dùng.',
  unlisted_campaign:
    'GA chưa có chiến dịch "{v}" nên lead mới chưa gắn chiến dịch, lead đã có giữ chiến dịch cũ. Tạo chiến dịch ở mục Chiến dịch rồi gắn cho lead nếu cần.',
  duplicate_key:
    'Trùng khóa với một dòng phía trên trong cùng sheet. Chỉ dòng đầu tiên được nhập.',
  out_of_scope:
    'Đại lý của dòng này không thuộc phạm vi của bạn. Bạn chỉ được nhập dữ liệu của mình và của cấp dưới.',
  invalid_phone: 'Số điện thoại "{v}" không hợp lệ.',
  invalid_activity_type:
    'Loại hoạt động "{v}" không hợp lệ. Nhận 1 đến 7 (1 Check-in, 2 Gọi điện, 3 Đăng mạng xã hội, 4 Gặp mặt, 5 Kèm cặp, 6 Khác, 7 Đề xuất), có thể kèm tên như "2 Calls".',
  invalid_number: '"{v}" không phải là số nguyên không âm.',
  invalid_yes_no: 'Giá trị "{v}" không hợp lệ. Chỉ nhận "Có" hoặc "Chưa".',
  padded_key:
    'Excel đã chuyển mã thành số và làm mất số 0 ở đầu. Hệ thống đã thêm lại thành "{v}". Hãy định dạng cột này là Text.',
  agent_not_found:
    'Không tìm thấy tư vấn viên với mã này trong GA. Hãy ghép đúng tư vấn viên rồi nhập lại.',
  lead_exists:
    'Đã có lead với số điện thoại này. Dòng này mới hơn nên lead được cập nhật theo file.',
  own_lead_locked:
    'Lead tự khai thác của tư vấn viên đang làm việc tại GA, không giao cho người khác được.',
  lead_claimed:
    'Lead này chưa có ai phụ trách nên được giao cho người nhập file. Dòng này không mới hơn dữ liệu trên CRM nên thông tin lead giữ nguyên.',
  lead_not_newer:
    'Ngày cập nhật của dòng này không sau lần cập nhật gần nhất trên CRM (hoặc để trống), nên giữ nguyên dữ liệu CRM. Bản ghi mới hơn được giữ.',
  manager_fixed_kept:
    'Quản lý trong file khác với liên kết đã sửa tay. Hệ thống giữ nguyên liên kết đã sửa.',
  manager_change_ignored:
    'Quản lý trong file khác với cây hiện tại, nhưng bạn không có quyền đổi quản lý. Hệ thống giữ nguyên quản lý hiện tại.',
  batch_failed:
    'Lô ghi chứa dòng này gặp lỗi khi lưu nên dòng này chưa được ghi. Các lô khác vẫn được ghi. Hãy nhập lại các dòng này.',
  import_interrupted:
    'Quá trình ghi bị gián đoạn (máy chủ khởi động lại). Phần đã ghi được giữ; hãy tải file lên lại để ghi nốt phần còn lại.',
  agent_removed:
    'Đại lý này đã bị xóa khỏi cây đại lý nên không được tạo lại. Khách hàng của họ đã chuyển cho Giám đốc GA.',
  manager_missing_kept:
    'Ô quản lý để trống nên đại lý vẫn giữ quản lý hiện tại trên cây.',
  manager_removed:
    'Quản lý trong file đã bị xóa khỏi cây đại lý. Hệ thống giữ nguyên quản lý hiện tại.',
  manager_rank_too_low:
    'Quản lý trong file không có cấp cao hơn đại lý này (SUM > AD > BM > UM > FC; SA ngang FC). Dòng không được ghi.',
  rank_below_reports:
    'Cấp mới của đại lý này không cao hơn người họ đang quản lý trên cây. Hãy chuyển những người đó sang quản lý khác trước. Dòng không được ghi.',
  admin_rank_kept:
    'Đây là Quản trị viên, luôn ở cấp AD trên cây đại lý. Hệ thống giữ cấp AD, các thông tin khác của dòng vẫn được ghi.',
  director_rank_kept:
    'Đây là Giám đốc GA, luôn ở cấp SUM. Hệ thống giữ cấp SUM, các thông tin khác của dòng vẫn được ghi.',
  manager_cycle_split:
    'Đại lý này nằm trong một vòng lặp quản lý nên tạm được coi là cấp cao nhất. Hãy kiểm tra lại cột Quản lý.',
};

export function importMessage(
  code: string,
  values: { v?: string; col?: string } = {},
): string {
  return (MESSAGES[code] ?? code)
    .replace('{v}', values.v ?? '')
    .replace('{col}', values.col ?? '');
}
