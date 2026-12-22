# Câu hỏi mở

Việc đang chờ người khác quyết định. Khi có câu trả lời, ghi vào [decisions.md](decisions.md) kèm ngày, rồi xóa khỏi đây. Các câu A, D, F, I, K, 4, 5, 6, 11, 12a-12f đã trả lời ngày 14/11/2026 (decisions.md).

## Phát sinh trong quá trình làm

| # | Câu hỏi | Vì sao cần hỏi | Hỏi ai |
|---|---|---|---|
| B | Có bộ nhận diện / design system chính thức của DLVN không (đặc tả mục 21.1, câu 7 bên dưới)? Hiện dùng design system ở `requirement/desigin/desigin.md` | Có bộ chính thức thì chỉ đổi token trong `frontend/src/index.css` | DLVN |
| C | Chọn dịch vụ gửi email giao dịch. Gợi ý: Amazon SES nếu hạ tầng là AWS, nếu không thì Postmark hoặc Resend | Chặn quên mật khẩu, gửi lời mời tự động, email báo tin chat chưa đọc | Product Owner, DevOps |
| E | Ai đăng ký Cloudflare Turnstile và giữ khóa cho form lead công khai (`TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`); chưa có khóa thì production tắt mọi form | Chặn bật form công khai trên production | Product Owner, DevOps |
| G | Nhà cung cấp cloud cụ thể. Đã chốt hướng: dịch vụ có sẵn (PostgreSQL, Redis, S3), region Việt Nam hoặc Singapore | Quyết định sao lưu, PITR, giới hạn kết nối và chi phí | Product Owner, DevOps |
| I2 | File "Danh sách hợp đồng còn hiệu lực cá nhân" không có ngày đến hạn đóng phí: lấy cột này ở đâu? Và 9 cột thêm vào 03_Policies ngày 25/11/2026 có đúng tên cột trong file Success thật không; "Phí bảo hiểm cơ bản" có phải số khác "Phí định kỳ/cơ bản định kỳ" không | Hợp đồng nhập từ file danh sách không có tín hiệu "Đến hạn phí"; sai tên cột thì cột đó không được nhập | Product Owner, DLVN |
| H | Chuỗi hash audit (AUD-1) có được niêm phong chạy nền, chia nhiều chuỗi, hay giữ nguyên một chuỗi mỗi GA | Một chuỗi mỗi GA buộc mọi lệnh ghi có audit trong GA phải chờ nhau (`thiet-ke-he-thong.md` mục 5.6) | Pháp chế DLVN |
| M | Nhập 01_Agents từ 09/12/2026 (chỉ Giám đốc GA đứng đầu cây): một dòng đại lý mới để trống ô Quản lý, một quản lý chỉ có ở cột Quản lý (AGT-4, hệ thống tự tạo) hoặc chưa có trong file nào (AGT-3) hiện vẫn tạm đứng đầu cây. Những người này nên tự vào dưới Giám đốc GA, bị bỏ qua, hay giữ như bây giờ? Trong file Success thật, đại lý đầu nhánh có để trống ô Quản lý không? | Thêm tay đã chặn gốc thứ hai; bỏ qua dòng ở file có thể làm cả nhánh bên dưới thành gốc tạm | Chủ dự án |

### Rà logic nghiệp vụ 22/12/2026

Từ [danh-gia-logic-nghiep-vu.md](danh-gia-logic-nghiep-vu.md); số trong ngoặc là số mục ở file đó, có hiện trạng, đường dẫn code và đề xuất chi tiết.

| # | Câu hỏi | Vì sao cần hỏi | Hỏi ai |
|---|---|---|---|
| N1 | (Mục 1) Danh mục sản phẩm dùng chung mọi GA, nhưng Giám đốc của GA nào cũng thêm, sửa, ẩn được (quyết định 30/11/2026); hàng "Mã sản phẩm chờ duyệt" của một GA cũng thêm hoặc gộp vào danh mục chung. Chỉ Quản trị nền tảng sửa danh mục chung, còn GA gửi đề xuất? Hay mỗi GA có tên gọi riêng đè lên danh mục chung? | Thay đổi của một GA làm sai sản phẩm, quyền lợi và khoảng trống của khách ở GA khác; trái tinh thần tách GA | Product Owner |
| N2 | (Mục 2) Khi chốt lead, FC chọn "Đang hiệu lực" là lead sang "Đã phát hành HĐ", trong khi chọn tay giai đoạn này chỉ người quản lý lead được làm. Chốt lead chỉ tới "Đã nộp HSYCBH", còn "Đã phát hành HĐ" chỉ đến từ file Success hoặc người quản lý xác nhận? Hay giữ như hiện nay nhưng gắn nhãn "FC tự khai"? | Chuyển đổi và doanh số đang dựa vào lời khai, không có số liệu DLVN | Product Owner |
| N3 | (Mục 3) Ghi nhận chăm sóc được ghi lùi 7 ngày, và "Đúng hẹn / Trễ hẹn" tính theo thời điểm FC tự khai. Đổi sang tính theo lúc ghi vào hệ thống, và hiện nhãn "ghi lùi N ngày" cho quản lý? | FC ghi lùi về đúng ngày hẹn là thành "Đúng hẹn" | Product Owner |
| N4 | (Mục 4) Đã giải một phần ngày 22/12/2026: chu kỳ cập nhật lead và nhắc "Quá hạn cập nhật" chỉ tính lần ghi nhận chăm sóc. Còn lại: vòng thu hồi lead về kho vẫn tính cả lần đổi Nhu cầu, Kết quả, giai đoạn hay lịch hẹn (`cared_at` trong `idleLeads`), và đặt Nhu cầu vẫn đưa lead ra khỏi cột "chưa liên hệ sau 12 giờ". Hai chỗ này có đổi sang chỉ tính lần liên hệ thật không? | FC bị nhắc nhưng vẫn giữ được lead mãi mà không gọi khách, chỉ cần đổi trạng thái | Product Owner |
| N5 | (Mục 5) Lead có Kết quả "Không quan tâm" sang Thất bại, không về kho và bị vòng quét quá hạn bỏ qua, nên nằm mãi ở FC; nhóm kho "Không quan tâm" không còn đường vào. Sau N ngày (ví dụ 90) đưa lead về nhóm này để chăm sóc lại? Hay bỏ nhóm và tạo việc "Liên hệ lại sau N tháng" cho FC? | Lead tích lại ở từng FC, không ai chăm sóc lại; màn hình kho có một nhóm luôn trống | Product Owner |
| N6 | (Mục 10) **Phần khách hàng đã chốt 22/12/2026:** khách về mục "Phân công lại khách hàng" (`decisions.md`). Còn hỏi phần lead và việc đang mở. FC nghỉ: lưu trữ tài khoản thì lead vào kho "Của người đã nghỉ"; xóa khỏi cây thì mọi lead, khách, hợp đồng và việc mở thành của Giám đốc. Dùng một quy trình bàn giao chung: lead về kho, khách vào danh sách "Khách chờ giao lại", việc mở đi theo người nhận mới? (gộp với câu 12e) | Cùng một việc mà dữ liệu đi hai ngả; Giám đốc thành chủ sở hữu hàng trăm khách, trái bài học 1.6 của đặc tả | Product Owner |
| N7 | (Mục 14) Mã khách hàng bắt buộc khi thêm tay Bên mua BH và khi chốt lead (07/12/2026). Cho phép khách "chưa có mã" (nhãn "Chờ mã Success") để lần nhập file sau điền mã theo số HĐ hoặc số hồ sơ? | Đặc tả 1.2 điểm 5 cần FC tự nhập khách chưa có trên Success, mà khách chưa có trên Success thì chưa có mã | Product Owner, DLVN |
| N8 | (Mục 15) Hồ sơ "Từ chối" đang tính là "mất hiệu lực" và vào tab "Có HĐ mất hiệu lực"; lead đã chốt "Chờ phát hành" vẫn là "Đã chốt" khi hồ sơ bị từ chối. Hồ sơ bị từ chối hay hoãn thì lead quay về pipeline (giai đoạn nào?) và FC được báo; tab "mất hiệu lực" chỉ gồm hợp đồng từng có hiệu lực? | Báo cáo chuyển đổi đếm hồ sơ bị từ chối là thành công; hai nhóm khách cần chăm sóc khác nhau bị lẫn | Product Owner |

## Từ mục 26 của đặc tả

Nguyên văn đầy đủ tại [requirement/26-cau-hoi-mo.md](../requirement/26-cau-hoi-mo.md).

| # | Chủ đề | Ảnh hưởng tới |
|---|---|---|
| 1 | Vị trí lưu dữ liệu, chuyển dữ liệu qua biên giới, thời gian lưu (gồm lead, người dùng đã lưu trữ, tin nhắn và file chat; hiện giữ tất cả) | Hạ tầng (câu G), AI, go-live |
| 2 | Cột dữ liệu và luồng nạp tự động từ Success / IT DLVN | Lát cắt 4 |
| 3 | Quy trình phê duyệt quy tắc phù hợp sản phẩm (11_Products) | Lát cắt 4, 7 |
| 7 | Bộ Design System hoàn chỉnh của DLVN | Giao diện, cùng câu B |
| 8 | Con số ngân sách AI mặc định mỗi GA (cách trả tiền đã chốt: GA tự nhập khóa) | Lát cắt 7, 8 |
| 9 | Mô hình tính cước và các gói chuẩn (tên gói, mức giới hạn mỗi gói). Hiện Platform Admin đặt tay giới hạn cho từng GA (lát cắt 8a) | Lát cắt 8 |
| 10 | Cột của các sheet 06, 08, 09, 10 | Báo cáo R4, R6 |
