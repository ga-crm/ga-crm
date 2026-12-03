# Việc còn lại

Danh sách việc chưa làm, xếp theo thứ tự nên làm. Lập ngày 14/11/2026, sau khi xong các việc phát sinh từ câu trả lời ngày 14/11/2026.

Làm xong việc nào thì xóa dòng đó ở đây và ghi "Xong" ở [ROADMAP.md](ROADMAP.md). Chi tiết từng lát cắt nằm ở ROADMAP; câu hỏi đang chờ nằm ở [open-questions.md](open-questions.md).

## 1. Làm được ngay, theo thứ tự ưu tiên

| # | Việc | Nội dung | Ghi chú |
|---|---|---|---|
| 1 | Lát 8b: yêu cầu của chủ thể dữ liệu (PDP-6) | Ghi nhận yêu cầu xuất / xóa của một lead hoặc khách; xuất mọi dữ liệu về người đó (JSON, có audit); xóa lead dùng lại `mode: PDP` của lát 3b | Xóa khách nhập từ Success cần hỏi Product Owner trước, vì file Success sau có thể nhập lại khách đó |
| 2 | Lát 8c: danh mục sản phẩm và xuất dữ liệu GA | Nạp danh mục 11_Products (TENANT-5, `GET/POST /platform/products`); gợi ý chương trình bảo hiểm (câu 12c); xuất toàn bộ dữ liệu khi GA rời nền tảng (TENANT-6) | Quy trình duyệt quy tắc phù hợp sản phẩm còn chờ (mục 26, câu 3) |
| 3 | Lát 8d: gia cố | Correlation id trong log, `Idempotency-Key`, kiểm thử tải (k6), CI, Playwright | CI đã có (`.github/workflows/ci.yml`, ghi chú cập nhật 04/12/2026); `Idempotency-Key` đã có bảng (`core/persistence/idempotency-key.entity.ts`), cần rà xem đã phủ những route nào. Còn correlation id, k6, Playwright |
| 4 | Hạ tầng giai đoạn 3: việc chạy nền | BullMQ + worker cho vòng nhắc việc, nhập / xuất file, dọn `form_hits` và `import_rows`; chạy tiếp lần nhập lớn bị ngắt (hiện chỉ đóng lại); thông báo trong chuông khi nhập xong (NTF-2) | BullMQ, worker và worker-heavy cho nhập file đã làm ở G7 (03/12/2026, ROADMAP mục "Tái cấu trúc backend"); cần rà lại dòng này để bỏ phần đã xong |
| 5 | Test bắt buộc số 1 (mục 23.2) | Chứng minh GA-1 nhận 404 với mọi tài nguyên của GA-2, không chỉ người dùng | Nhiều module đã có test TEN-7 riêng; cần một bộ quét đủ mọi đường dẫn |

## 1b. Lỗi tìm thấy khi audit mã nguồn 17/11/2026

Ba lỗi mức cao và 11 lỗi mức trung bình đã sửa ngày 17/11/2026 (decisions.md, mục "Sửa lỗi mức cao sau audit" và "Sửa lỗi mức trung bình sau audit"). Các mục dưới đây là kết quả đọc mã, chưa chạy thử để tái hiện; nên viết test tái hiện trước khi sửa.

| Mức | Chỗ | Lỗi | Hướng sửa |
|---|---|---|---|
| ~~Trung bình~~ | `leads/shared/lead.access.ts` lỗi trùng số | Trả `leadId` khi trùng số, người không phụ trách dò được số đã che | **Đã quyết và sửa 04/12/2026:** `phone_exists` chỉ kèm `leadId` cho FC phụ trách lead đó (nhánh `feature/lead-client-excel`) |
| Trung bình | `auth/login-guard.service.ts` | 5 lần sai mỗi phút chặn cả mật khẩu đúng, nên ai có khoảng 30 địa chỉ IPv4 giữ được một email bị khóa liên tục (đã ghi nhận ngày 05/11 là chấp nhận) | Cân nhắc khi có Redis: giới hạn theo tài khoản chỉ đếm IP chưa từng đăng nhập thành công |
| Thấp | Frontend `lib/spreadsheet.ts` | Đọc file vẫn chạy trên luồng chính; file 20.000 dòng hợp lệ làm tab khựng vài giây | Chuyển sang Web Worker |
| Thấp | Nhiều chỗ | Quyền `crm_platform` trên mọi bảng; file chat 50 MB nạp trước khi kiểm tra thành viên; không giới hạn bắt tay socket; công việc không đi theo lead khi phân công lại; `import_errors` không giới hạn; nhãn audit còn mã nội bộ; URL lịch sai ngày làm vỡ trang; id chưa mã hóa trong đường dẫn API; `uuid` cũ trong `exceljs` | Gom vào lát 8d |

Cần Product Owner quyết: Admin có được đặt lại MFA của Giám đốc GA không (`test/mfa.e2e-spec.ts` hiện khẳng định là được).

## 1c. Phát sinh ngày 04/12/2026 (nhánh `feature/lead-client-excel`)

| Việc | Nội dung | Ghi chú |
|---|---|---|
| Commit nhánh | Mọi thay đổi 03-04/12 chưa commit, lẫn phần của phiên trợ lý AI; commit, `npm run check`, PR, CI | `main` chạy quy tắc liên hệ cũ cho tới khi merge |
| Ẩn danh AI | `scrub()` trong `ai/privacy/pseudonymizer.rules.ts` chưa xóa địa chỉ nhà trong ghi chú tự do | Đầu file nói có xóa địa chỉ |
| Hạn đóng phí | File danh sách hợp đồng không có ngày đến hạn đóng phí, nên hợp đồng từ file này không có tín hiệu "Đến hạn phí" | Hỏi chủ dự án nguồn của cột này |
| Cột 03_Policies | 9 cột thêm ngày 25/11 chưa đối chiếu file Success thật; "Phí bảo hiểm cơ bản" có khác "Phí định kỳ/cơ bản định kỳ" không | Câu hỏi mở I2 |
| Điện thoại | Bảng hợp đồng trên điện thoại vẫn cuộn ngang, chưa có dạng thẻ | |
| Chấp nhận | Lỗi `phone_exists` vẫn cho biết số đã là lead của ai đó (không nói của ai); gợi ý liên kết báo "trùng số" không hiện số; cảnh báo khi nhập file lead | Hệ quả của LEAD-1 (mỗi số một lead) |

## 2. Việc nhỏ còn sót

| Việc | Nội dung | Ghi chú |
|---|---|---|
| Danh mục | Thêm 2 danh sách phụ: "Nhu cầu chi tiết", "Loại chiến dịch" (có "Thêm nhiều") | Câu D; 3 danh sách kia đã xong |
| Cài đặt GA | Logo, lịch làm việc, giờ yên lặng | Mục 5.2, màn hình 16.16 |
| Nhật ký kiểm toán | Xuất file | Màn hình xem đã có |
| Ghi chú | Đính kèm ảnh / PDF tới 10 MB (NOTE-8) | Kho file MinIO đã có từ chat C4 |
| Realtime | Kanban cập nhật realtime | Giai đoạn 4, phần còn lại sau chat |
| Mã lỗi | Bổ sung các mã mới của v2.1 (đặc tả mục 20) | Có test bắt buộc mỗi mã có thông báo tiếng Việt |
| Kiểm toán | Tài khoản DB chỉ được insert / đọc bảng audit (AUD-1) | |
| Ngôn ngữ | `en.json` | Để sau |
| Lead | Tự phân công lead từ form / file (chia vòng, theo khu vực), mặc định tắt (LEAD-27) | Khi có GA cần |
| Hạ tầng giai đoạn 5 | Observability, diễn tập khôi phục; xóa hẳn `backend/` và volume MongoDB | Trước go-live |

## 3. Tạm hoãn theo yêu cầu Product Owner (11/11/2026)

| Việc | Nội dung |
|---|---|
| Lát 7b: trợ lý AI | Đã xong 7b-1 (LangChain, tích hợp nhà cung cấp, đọc số token) 7b-2 (hội thoại, ẩn danh, stream, bong bóng chat) và 7b-3 (router, công cụ đọc CRM theo role, `AI_READ`, ngữ cảnh màn hình, hạn mức, tóm tắt) ngày 30/11/2026. 7b-4 (câu hỏi nhanh, gợi ý câu hỏi, 👍 / 👎) và 7b-5 (role `crm_ai` ở database) cũng xong cùng ngày. 7e (tự học, trang Cài đặt > Trợ lý AI) cũng xong. 7f (tự động hóa) cũng xong. Còn: màn hình quản trị trợ lý (bảng `ai_agents`, câu hỏi nhanh do Giám đốc GA viết), trợ lý OPS / COACH, công cụ đọc báo cáo tuyến cho trợ lý của quản lý, bản nháp việc cần làm (`create_task_draft`) (mục 10 của [thiết kế](research/tro-ly-ai-ca-nhan-langchain.md)). Nhà cung cấp Anthropic Claude thêm ngày 01/12/2026. Cần một khóa API thật để ghi response mẫu thay cho response giả trong test |
| Lát 7c: kho kiến thức | RAG, tìm kiếm vector (ví dụ pgvector), trích nguồn |
| Lát 7d: luyện tập | Luyện xử lý từ chối, chấm điểm, tab Sử dụng, chi phí ước tính |

## 3b. Thu phí AI và thanh toán (làm sau, khi đông nhân viên dùng)

Product Owner quyết ngày 30/11/2026: **giai đoạn đầu trợ lý AI miễn phí** cho nhân viên. Khi có nhiều nhân viên dùng mới làm phần thu phí và thanh toán. Nghiên cứu đã có ở [research/ai-va-goi-thue-bao.md](research/ai-va-goi-thue-bao.md) (mục 4 gói và tính tiền, mục 5 cổng thanh toán Việt Nam, mục 6 pháp lý, mục 8 câu hỏi Q1-Q18 và câu hỏi cho luật sư).

| Việc | Nội dung | Ghi chú |
|---|---|---|
| Đo trước, thu sau | Ngay từ lát 7b vẫn ghi đủ `ai_usage` (token vào / cache / ra, chi phí theo bảng giá `ai_prices`) và hạn mức theo người mỗi ngày (AI-13 NEW), để có số liệu thật khi định giá | Phần này làm cùng lát 7b, không đợi thu phí |
| Ai trả tiền AI | Đổi quyết định câu 8 (GA tự mang khóa) nếu nền tảng bán gói cho nhân viên (Q1) | Product Owner |
| Gói và điểm AI | Danh mục gói, điểm AI quy đổi từ chi phí thật, gói trả trước không tự gia hạn, vòng đời gói, nhân viên nghỉ / chuyển GA | Mục 4 của nghiên cứu |
| Cổng thanh toán | VietQR (payOS / SePay) cho giai đoạn đầu; ví ZaloPay / MoMo nếu cần tự gia hạn; webhook có kiểm tra chữ ký, `Idempotency-Key` (lát 8d) | Stripe không mở cho công ty Việt Nam |
| Hóa đơn và thuế | Hóa đơn điện tử mỗi lần thu tiền cá nhân; thuế GTGT của gói AI | Hỏi kế toán / luật sư |
| Giao diện | "Gói AI của tôi" trong Cài đặt, tab Sử dụng cho Giám đốc GA, trang Gói / Đơn hàng cho Platform Admin | |
| Điều kiện bắt đầu | Số người dùng AI hằng tháng và chi phí thực tế đủ lớn để thu phí; Product Owner trả lời Q1-Q18 | Product Owner |

## 4. Đang chờ quyết định

| Câu | Cần gì | Đang chặn | Ai quyết |
|---|---|---|---|
| C | Chọn dịch vụ gửi email | Quên mật khẩu, gửi lời mời tự động (bắt buộc trước go-live, USER-3, USER-16), email báo tin chat chưa đọc, email tóm tắt hằng ngày | Product Owner, DevOps |
| E | Khóa Cloudflare Turnstile | Bật form lead công khai trên production | Product Owner, DevOps |
| G | Nhà cung cấp cloud | Sao lưu, PITR, chi phí | Product Owner, DevOps |
| H | Cách tổ chức chuỗi băm audit | Hiệu năng ghi khi nhiều người cùng ghi trong một GA | Pháp chế DLVN |
| B, 7 | Design system chính thức của DLVN | Chỉ cần đổi token trong `frontend/src/index.css` | DLVN |
| 1 | Nơi lưu dữ liệu, thời hạn lưu | Job tự xóa lead / người dùng đã lưu trữ / tin chat; hiện giữ tất cả | Pháp chế DLVN |
| 10 | Cột của sheet 06, 08, 09, 10 | Báo cáo R4 (hoạt động so với mục tiêu), R6 (sản lượng) | DLVN |
| 8, 9 | Ngân sách AI mặc định; các gói dịch vụ chuẩn. Giai đoạn đầu AI miễn phí (30/11/2026), thu phí làm sau (mục 3b) | Lát 7, 8 | Product Owner |
| - | Mua giấy phép thương mại Highcharts (biểu đồ trang chủ) | Go-live | Product Owner |
| - | SSO OIDC cho nhân viên DLVN, kiểm tra mật khẩu bị lộ đầy đủ (USER-4, USER-16) | Trước go-live | Product Owner |
