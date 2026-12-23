# Đồng bộ lead và khách hàng từ Google Sheet

Chủ dự án quyết định 23/12/2026 (lead) và 24/12/2026 (khách hàng, hợp đồng): dữ liệu trên Google Sheet của GA tự vào CRM, **một chiều**. Quy tắc chi tiết ở `decisions.md`, hai mục cùng tên.

## Lấy khóa Google (một lần)

Cần một **tài khoản dịch vụ** (service account), không phải "API key": API key không đọc được sheet riêng tư.

1. Vào [Google Cloud Console](https://console.cloud.google.com), chọn dự án đã bật **Google Sheets API**.
2. **IAM & Admin > Service Accounts > Create service account**, đặt tên `crm-doc-sheet`. Bỏ qua phần chọn vai trò, bấm **Done**.
3. Mở tài khoản vừa tạo, thẻ **Keys > Add key > Create new key > JSON > Create**. File JSON tải về chính là khóa.

File khóa cũng như mật khẩu: không gửi qua chat, không để trong thư mục dự án, không đưa lên git. Lộ khóa thì xóa nó ở thẻ **Keys** và tạo khóa mới.

Nếu Google báo "Service account key creation is disabled": tổ chức Google đang chặn tạo khóa, người quản trị tổ chức phải mở.

## Cài khóa trên máy mình

```bash
mkdir -p ~/.ga-crm && chmod 700 ~/.ga-crm
```

Chuyển file JSON vào đó, đặt tên `google-sheets.json`, rồi thêm vào `.env` (đường dẫn đầy đủ, không dùng `~`):

```
GOOGLE_SHEETS_KEY_FILE=/Users/<tên>/.ga-crm/google-sheets.json
```

Khởi động lại API và worker.

## Cài khóa trên máy chủ

Các tiến trình không đọc được `/home` và `/root` (`ProtectHome=true` trong systemd), nên file nằm ở `/opt/ga-crm/google-sheets.json`, quyền 640, chủ `root`, nhóm `gacrm`. Chép file lên từ máy mình:

```bash
scp ~/.ga-crm/google-sheets.json root@221.132.21.32:/opt/ga-crm/google-sheets.json
```

```bash
ssh root@221.132.21.32 'chown root:gacrm /opt/ga-crm/google-sheets.json && chmod 640 /opt/ga-crm/google-sheets.json'
```

Thêm `GOOGLE_SHEETS_KEY_FILE=/opt/ga-crm/google-sheets.json` vào `/opt/ga-crm/.env`, rồi:

```bash
ssh root@221.132.21.32 'systemctl restart ga-crm-api ga-crm-worker'
```

## Liên kết sheet (Giám đốc GA hoặc Admin)

1. Trong Google Sheet, mở **Tệp > Cài đặt**, chọn khu vực **Việt Nam**. Sheet đang ở khu vực khác thì đổi xong phải kiểm tra lại các ô ngày đã nhập: ngày Google đã hiểu nhầm (05/06 thành 6/5) không tự đổi lại.
2. Mở **Dữ liệu > Nhập dữ liệu > Google Sheet: Lead** hoặc **Google Sheet: Khách hàng**, sao chép email ở bước 1 của trang đó.
3. Trong Google Sheet, bấm **Chia sẻ**, dán email đó, chọn quyền **Người xem**.
4. Dán link sheet, bấm **Đọc sheet**, kiểm tra ghép cột và tư vấn viên, bấm **Lưu và kiểm tra**. Bước này chưa ghi gì vào CRM.
5. Hết lỗi thì bấm **Đồng bộ ngay**, hoặc bật **Tự đồng bộ 15 phút một lần**.

Mỗi sheet chỉ thuộc một GA: GA khác dán link sẽ bị từ chối.

## Khi sheet đổi tư vấn viên

Hợp đồng đổi người, hoặc khách đã có thêm hợp đồng của tư vấn viên khác, thì sheet bị chặn. **Giám đốc GA** mở **Xem ô lỗi**, chọn các dòng đúng, bấm **Xác nhận**. Gõ nhầm tên thì sửa lại trong sheet. Admin thấy danh sách nhưng không xác nhận được.

## Các cột của sheet khách hàng

Sheet khách hàng: mỗi dòng một hợp đồng, cột như file hợp đồng tải từ Success, thêm một cột tư vấn viên (mã hoặc tên). Cột bắt buộc: Tư vấn viên, Số HĐBH, Mã Khách Hàng, Bên mua BH, NĐBH chính, Tình trạng, Ngày hiệu lực, Ngày đáo hạn, Định kỳ đóng phí, Phí định kỳ/cơ bản định kỳ. Từ NĐBH chính trở đi, ô được để trống.

File Excel mở trong Google Sheets phải được đổi sang Google Trang tính (Tệp > Lưu dưới dạng Google Trang tính); API không đọc được file Excel.
