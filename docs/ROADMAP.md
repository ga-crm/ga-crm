# Lộ trình triển khai

Theo thứ tự xây ở mục 1.7 của đặc tả v2.1 ([requirement/01-boi-canh-va-pham-vi.md](../requirement/01-boi-canh-va-pham-vi.md)). Không bắt đầu lát cắt mới khi test của lát cắt trước chưa đạt hết.

Từ 09/11/2026 dự án theo đặc tả v2.1. Bản v2.1 thêm Danh mục vào lát cắt 2, Lịch sử phụ trách vào lát cắt 3, và đổi luồng khóa / lưu trữ người dùng, nên hai lát cắt này mở lại.

Ký hiệu: **Xong** · **Một phần** · **Chưa làm**

Việc chưa làm, xếp theo thứ tự ưu tiên: [viec-con-lai.md](viec-con-lai.md).

| # | Lát cắt | Trạng thái |
|---|---|---|
| 1 | Nền tảng: repo, CI, môi trường, xác thực, tenant, kiểm toán, i18n, design system | Một phần |
| 2 | Tenant, người dùng, lời mời, RBAC, cây đại lý, Danh mục | Xong phần lõi (danh sách phụ có 3/5 từ 14/11; Cài đặt GA còn logo, lịch làm việc) |
| 3 | Lead: tạo, danh sách, chi tiết, trạng thái, phân công, lịch sử phụ trách, góp ý, ghi chú, việc cần làm, nhập file lead | Xong (3b xóa và gộp, 3c kanban, sửa ghi chú, bộ lọc đã lưu, ảnh trong ghi chú, ghi nhận chăm sóc 18/12, thêm lead nhanh 18/12) |
| 4 | Nhập Success 02-05, 07; khách hàng; nhập tay khách hàng / hợp đồng; danh mục chương trình; gia đình; cơ hội chăm sóc; phân công khách hàng | Xong phần lõi (4a-4d); việc trên khách và "Tạo việc" từ tín hiệu xong ở 6c. Báo tín hiệu mới mỗi sáng xong ở 6d; góp ý trên khách hàng và @nhắc tên xong ngày 11/11 |
| 5 | Liên kết lead - khách hàng, tự chuyển giai đoạn từ dữ liệu nhập, chiến dịch, hội thảo, form công khai | Xong (5a-5c). Còn tự phân công lead từ form (LEAD-27) |
| 6 | Báo cáo R1-R7 và xuất, "Hôm nay", lịch, thông báo | Xong phần lõi (6a-6d). R4, R6 chờ cột sheet; web push và email tóm tắt chờ PWA / dịch vụ email |
| 7 | AI: provider, khóa, router, trợ lý, kho kiến thức, luyện tập | Một phần: xong 7a, 7b |
| 8 | Gói dịch vụ / giới hạn, console nền tảng, yêu cầu chủ thể dữ liệu, gia cố, kiểm thử tải, ra mắt | Một phần: xong 8a. Kiểm thử tải lần đầu 22/12/2026 trên dữ liệu giả, việc cần làm ở [toi-uu-truy-van.md](toi-uu-truy-van.md) |

## Duyệt file nhập và xóa dữ liệu lần nhập (11/12/2026)

Đã merge vào `main` qua PR #25. Quyết định ở `docs/decisions.md` mục 2026-12-11.

| Việc | Trạng thái |
|---|---|
| Quyền `imports.review` cho Giám đốc GA và Quản trị viên; file lead, file khách hàng của nhân viên phải gửi duyệt | Xong |
| Duyệt và ghi (ghi theo người nhập), từ chối kèm ghi chú, thông báo cho hai bên | Xong |
| Xóa dữ liệu của một lần nhập lead hoặc khách hàng đã ghi, kèm ghi chú để nhập lại | Xong |
| Lịch sử nhập: lọc trạng thái, loại file, người nhập; banner file chờ duyệt | Xong |
| Hộp xóa hiện trước số lead / khách / hợp đồng sẽ bị xóa | Xong |
| File sản phẩm chỉ Giám đốc GA, Quản trị viên nhập; thêm dòng vào mọi hợp đồng | Xong |
| Sửa ô, bỏ dòng khi file chờ duyệt | Xong |
| Xóa một phần lần nhập đã ghi (chọn lead / khách) | Xong |
| Xóa khách hàng (cùng hợp đồng), có cảnh báo số liệu | Xong |
| Nhập cây đại lý chỉ cho Giám đốc GA, Quản trị viên (đổi AGT-4) | Xong |
| Commit, PR, CI, merge | Xong (PR #25) |

## Đổi mã đại lý của tài khoản (13/12/2026)

Quyết định ở `docs/decisions.md` mục 2026-12-13.

| Việc | Trạng thái |
|---|---|
| Đổi mã đại lý thì lead, khách hàng, hợp đồng, hồ sơ, việc và yêu cầu phân công đang chờ của mã cũ chuyển sang mã mới | Xong |
| Đại lý mã cũ trên cây nhận mã mới, giữ quản lý, vị trí và đội nhóm | Xong |
| Hộp xác nhận khi đổi mã, kèm số lead / khách / hợp đồng / việc sẽ chuyển | Xong |
| Nhập file: nhân viên không ghi đè, không nhận lead / khách của nhân viên khác | Xong |
| Rà data lead / khách theo từng role; việc đi theo lead khi giao lại; trưởng tuyến không ghi hồ sơ của tuyến | Xong, còn 4 câu hỏi cho chủ dự án |
| Quyền mở data toàn GA chỉ cho Giám đốc GA và Quản trị viên | Xong |
| Tab "Theo nhân viên" theo mẫu bảng tính Theo dõi lead của GA | Xong |
| Cột "Tiến độ tư vấn TVV" ngay sau cột điện thoại ở Danh sách lead | Xong |
| Quản lý tuyến (UM, BM) thấy, sửa lead của tuyến (cả liên hệ); xem khách của tuyến (thấy liên hệ, ghi chú chăm sóc che); tab "Theo nhân viên" cho quản lý tuyến; Quản trị viên thấy liên hệ khách; quyết định 15/12/2026 | Xong |
| Tách tab "Theo nhân viên" thành trang "Báo cáo lead" trên thanh bên (`/leads/report`), quyết định 15/12/2026 | Xong |
| Báo cáo lead: cột Mới trong ngày / trong tuần, sắp xếp theo cột; căn cột bảng lead (15/12/2026) | Xong |
| Góp ý của nhân viên báo cho Giám đốc GA, Quản trị viên, quản lý trực tiếp (luôn bật); cột "Góp ý" ở R2; biểu đồ hoạt động theo nhân viên (15/12/2026) | Xong |
| Báo cáo lead lọc "Từ ngày – Đến ngày" theo ngày nhận lead; quy tắc kiểm tra bộ lọc (CLAUDE.md quy tắc 11), 15/12/2026 | Xong |
| Chuyển bộ lọc ngày của Danh sách lead và Báo cáo sang quy tắc kiểm tra bộ lọc (ngày có thật, đến ngày không trước từ ngày), 15/12/2026 | Xong |
| Heatmap tần suất hoạt động theo ngày của từng nhân viên ở R2 (15/12/2026) | Xong |
| Giao diện phương án B: thanh bên navy, số đếm việc gấp, tô nền ô trạng thái, form và hộp thoại theo màu nhóm (16/12/2026) | Xong |
| Phương án A: trang chi tiết lead, chi tiết khách hàng, danh sách khách hàng; chọn kiểu thanh bên A / B trong Cài đặt (16/12/2026) | Xong |
| Đầu trang theo phương án A; popup tổng quan khi rê chuột vào số đếm ở đầu trang và thanh bên (16/12/2026) | Xong |
| Xóa, gộp lead thì yêu cầu phân công đang chờ bỏ lead đó, hết lead thì tự hủy; nhãn "Đã xóa" ở trang Duyệt yêu cầu (16/12/2026) | Xong, chờ PR |
| Thông báo rõ ràng đợt 1: mọi cấp trên nhận hoạt động của tuyến dưới, thông báo ghi tên và mở đúng danh sách lead / khách (16/12/2026) | Xong, chờ PR |
| Ảnh trong ghi chú lead: tải, nén, giới hạn chống spam, xem theo quyền, dọn ảnh bỏ dở (17/12/2026) | Xong (PR #30) |
| Ảnh ghi chú chịu tải: giữ chỗ trước khi đọc, giới hạn `sharp`, đo ổ đĩa, nginx, `MemoryMax`, thử lại và báo lỗi rõ ở trình duyệt (17/12/2026) | Xong (PR #30) |
| Góp ý cải thiện nền tảng: mọi vai trò gửi từ bảng Tài khoản (loại, nội dung, tối đa 3 ảnh), chỉ Chủ GA đọc và nhận thông báo (17/12/2026) | Xong, chờ PR (nhánh `feature/platform-feedback`) |
| Trang lead: thanh tab có biểu tượng, số chỉ khi khác 0, tab đầu là "Tổng quan"; mô tả khách hàng dưới "Lần liên hệ" (17/12/2026) | Xong, chờ PR |
| Báo cáo lead: bấm số mở đúng các lead của số đó, hộp thoại dùng số của dòng (17/12/2026) | Xong, chờ PR |
| Màn hình "Lead chưa phân công" theo 6 nhóm; "Lead hoạt động" chỉ còn lead có người giữ (17/12/2026) | Xong, chờ PR |
| Mô tả khách hàng sửa tại chỗ trên trang lead; bỏ "Tư vấn" khỏi trang (17/12/2026) | Xong, chờ PR |
| "Tư vấn" gộp vào "Mô tả khách hàng": một ô duy nhất ở danh sách, trang lead, form sửa, file nhập / xuất và AI (17/12/2026) | Xong, chờ PR (nhánh `refactor/lead-description-merge`) |
| Danh sách lead thêm cột "Tiến độ" (ghi chú mới nhất); phần "Ghi chú" trên trang lead; thanh giai đoạn tô màu bước đã qua (17/12/2026) | Xong, chờ PR |
| Cập nhật trạng thái lead tính là đã chăm sóc, vòng quét về kho đếm từ mốc này (17/12/2026) | Xong, chờ PR |
| Thông báo đợt 2: khung xem nhanh khi bấm, khung thông báo có biểu tượng, màu nhóm, chia theo ngày, lọc theo nhóm | Xong, chờ PR |
| Commit, PR, CI, merge | Chưa làm |

## Hai file mẫu khách chốt (03/12/2026)

Nhánh `feature/lead-client-excel`. Quyết định ở `docs/decisions.md` mục 2026-12-03.

| Lát | Nội dung | Trạng thái |
|---|---|---|
| 0 | Chỉ FC phụ trách thấy liên hệ của lead / khách (Admin thấy che; từ 09/12/2026 Giám đốc GA thấy hết, nhánh `feature/next`) | Xong |
| 1 | Lead: mẫu 11 cột, bảng theo mẫu, lọc Nguồn SĐT, sửa Nguồn SĐT / Tiến độ tư vấn, tải về | Xong |
| 2 | Khách: email, điện thoại nhà, địa chỉ, thông tin chăm sóc, D-Connect, hiện Mã Khách Hàng; file chỉ điền liên hệ khi trống | Xong |
| 3 | Nhập thẳng file "Danh sách hợp đồng còn hiệu lực cá nhân" | Xong |
| 4 | Bảng hợp đồng 28 cột trên trang Khách hàng, tải về đúng bố cục, file mẫu | Xong |
| 5 (04/12) | Bảng hợp đồng gom theo bên mua: mỗi dòng một bên mua, "Số HĐ sở hữu", mở ra thấy hợp đồng, phân trang theo bên mua | Xong |
| 6 (04/12) | Đóng 5 chỗ hở liên hệ (email / địa chỉ lead và lịch sử, thùng rác lead, tìm khách theo số khi liên kết lead, mã lead khi trùng số); form sửa lead không gửi lại giá trị bị che | Xong |
| 7 (04/12) | Giao diện: form Thêm lead bỏ Xã / phường; bảng lead cố định Tên khách hàng; bảng hợp đồng cố định STT, Bên mua BH; cột số điện thoại hiện số trơn; tooltip cho chữ bị cắt; cột cố định chỉ trên desktop (từ 1024 px); nút "Xem các cột" của file mẫu | Xong |
| Còn lại | Commit, PR và CI cho nhánh; dạng thẻ cho bảng hợp đồng trên điện thoại; hạn đóng phí cho hợp đồng từ file này (file không có cột đó); bộ ẩn danh AI chưa xóa địa chỉ trong ghi chú | Chưa làm |

## File khách hàng dạng bảng tính (06/12/2026)

Nhánh `feature/import-sheet`. Quyết định ở `docs/decisions.md` mục 2026-12-06.

| Việc | Trạng thái |
|---|---|
| Trang bảng tính cho file danh sách hợp đồng: gom theo bên mua, Số HĐ, lọc / sắp xếp từng cột, sao chép | Xong |
| Ô lỗi / cảnh báo của "Kiểm tra file" trên bảng | Xong |
| Bảng tính cho file Success nhiều sheet, file lead, đại lý | Chưa làm |
| Commit, PR, CI, merge | Chưa làm |

## Ai nhập dữ liệu khách hàng thì đó là dữ liệu của người đó (06/12/2026)

Nhánh `feature/import-sheet`. Quyết định ở `docs/decisions.md` mục 2026-12-06.

| Việc | Trạng thái |
|---|---|
| Hợp đồng của file ghi theo mã người nhập; khách trong file thuộc người nhập, trùng khách thì cùng sở hữu | Xong |
| Không nhận được hợp đồng nhân viên khác đang giữ; tỉ lệ chia cộng cả phần đã có không quá 100% | Xong |
| Giám đốc / Quản trị viên: "Data khách hàng của tôi" và "Tổng data của GA" | Xong |
| Đọc file "HDBH_con_hieu_luc_ca_nhan" 17 cột (nợ phí, nợ APL, địa chỉ từ Phường / Tỉnh) | Xong |
| Ghép cột tự động cho định dạng file lạ khác | Chưa làm |
| Commit, PR, CI, merge | Chưa làm |

## Quyền Quản trị viên như Giám đốc (04/12/2026)

Nhánh `fix/table-wheel-scroll`. Quyết định ở `docs/decisions.md` mục 2026-12-04.

| Việc | Trạng thái |
|---|---|
| Quản trị viên: mọi quyền trừ thiết lập riêng của Giám đốc, thấy cả GA, rời ma trận phân quyền | Xong |
| Giám đốc và Quản trị viên phân lead / khách không qua duyệt; cả hai duyệt mọi yêu cầu | Xong |
| Trưởng ban / Trưởng nhóm không phân lead mặc định (bỏ `leads.assign_line`) | Xong |
| Chỉ Giám đốc: Danh mục sản phẩm, Trợ lý AI, Cài đặt GA | Xong |
| Commit, PR, CI, merge | Chưa làm |

## Việc phát sinh từ câu trả lời 14/11/2026

| Việc | Từ câu | Trạng thái |
|---|---|---|
| Trạng thái trực tuyến kèm thời gian: "trực tuyến từ 08:15", "hoạt động 12 phút trước" | K5 | Xong 14/11/2026 |
| Danh mục: "Thêm nhiều giá trị" (dán danh sách mỗi dòng một giá trị, hoặc tải file) cho các danh sách phụ của Cài đặt GA | D | Xong 14/11/2026: Nguồn SĐT, Lý do chốt xịt (Khu vực bỏ 26/11/2026); còn Nhu cầu chi tiết, Loại chiến dịch |
| Nhập file từ 2.000 dòng theo từng lô, lô lỗi không chặn lô khác, báo dòng lỗi; dưới 2.000 dòng giữ tất cả hoặc không có gì | I | Xong 14/11/2026 (ghi nền trong tiến trình API, lô 500 dòng, tiến độ qua WebSocket; chuyển sang hàng đợi BullMQ ở giai đoạn 3) |
| Quản lý tuyến (GAD, BM, UM) phân công lại lead trong tuyến của mình | 4 | Xong 14/11/2026 (quyền `leads.assign_line`) |
| Nhắc Chủ GA "còn N lead / khách của người đã nghỉ" khi lưu trữ người dùng, kèm lối tắt phân công lại | 12e | Xong 14/11/2026 |
| Xóa hợp đồng nhập tay trong 7 ngày sau khi nhập, có audit (POL-7) | 12b | Xong 14/11/2026 |
| Gợi ý chương trình bảo hiểm từ 11_Products | 12c | Cùng lát 8c |

## Chuyển kiến trúc sang `backend` (PostgreSQL)

Thiết kế ở [thiet-ke-he-thong.md](thiet-ke-he-thong.md), cách chuyển ở decisions.md mục 2026-11-12. Từ 12/11/2026 dự án chạy trên API mới (PostgreSQL); bản cũ trên MongoDB đã dừng, rồi xóa ngày 16/11/2026. Từ 16/11/2026 API mới nằm ở `backend/` (trước đó là `backend`).

| Giai đoạn | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| 1 | PostgreSQL 18 trong Docker, role `crm_app` / `crm_platform`, TypeORM, migration, RLS, `TenantDb` / `PlatformDb`, outbox, test cô lập tenant | Xong | 10 test tích hợp |
| 1 | Chuyển tenants, users, auth (session, MFA, lời mời), agents, audit, platform; seed demo; test e2e chép từ bản cũ (MongoDB) | Xong | 95 test tích hợp và e2e; frontend hiện tại đăng nhập được với `backend` |
| 1 | Nhập cây đại lý từ Excel (thuộc module imports) | Xong | Cùng lúc với imports |
| 2 | Chuyển leads, ghi chú / liên hệ, góp ý, việc của lead, danh mục lead, xóa và gộp lead, thông báo, module `access`; tìm kiếm trigram | Xong | 165 case tích hợp / e2e; giao diện Lead chạy được với `backend` |
| 2 | Chuyển clients (danh sách, 360°, nhập tay, phân công, gia đình, chăm sóc, chương trình, liên kết lead) | Xong | 194 case tích hợp / e2e; màn hình Khách hàng chạy được với `backend` |
| 2 | Chuyển imports (Success, lead, cây đại lý, hoạt động Success) và bật lại mọi test đang chờ | Xong | 277 case tích hợp / e2e; nhập và lịch sử nhập chạy được với `backend` |
| 2 | Chuyển campaigns (chiến dịch, hội thảo, form công khai) | Xong | 288 case tích hợp / e2e; màn hình Chiến dịch và form `/f/:slug` chạy được với `backend` |
| 2 | Chuyển work (việc cần làm, Hôm nay, lịch, link ICS, nhắc việc) và bật test `notifications` | Xong | 305 case tích hợp / e2e; Hôm nay, Việc cần làm, Lịch chạy được với `backend` |
| 2 | Chuyển seed showcase (dữ liệu demo đầy đủ) và bật test `seed` | Xong | 316 case tích hợp / e2e; `npm --prefix backend run seed` cho mọi màn hình đã chuyển có dữ liệu |
| 2 | Chuyển reports (R1, R2, R3, R5, R7, R8, ghi nhận xuất) và bật test `reports` | Xong | 326 case tích hợp / e2e; màn hình `/reports` chạy được với `backend` |
| 2 | Chuyển ai (cài đặt, khóa nhà cung cấp, model) và bật test `ai-settings`, case giới hạn token AI | Xong | 335 case tích hợp / e2e, không còn `todo`; màn hình Trợ lý AI chạy được với `backend`. Hết giai đoạn 2 |
| 2 | Đổi mặc định sang API mới: frontend gọi cổng 4200, `npm run dev:api` / `seed` / `seed:reset` ở thư mục gốc chạy API mới; dừng bản cũ (MongoDB) | Xong | 12/11/2026. Bản cũ chỉ còn để tra cứu |
| 3 | Redis, BullMQ, worker; nhập, xuất, nhắc việc, thông báo, báo cáo chạy nền; S3 | Chưa làm | |
| 4 | WebSocket (thông báo, kanban, presence) | Đang làm | Trang chủ có thẻ số liệu và biểu đồ Highcharts tự cập nhật (`dashboard.changed`) xong 14/11/2026. Lát C0 xong 14/11/2026: Socket.IO, Valkey, chuông cập nhật ngay, ngắt socket khi thu hồi phiên. Lát C1 xong cùng ngày: trạng thái trực tuyến và DAU / WAU / MAU bằng Redis bitmap. C2, C3 xong cùng ngày: chat 1:1, chat nhóm, Chủ GA tra cứu có audit. C4 xong cùng ngày: file và ảnh (S3 / MinIO), tìm kiếm, thông báo tin chưa đọc. Còn kanban realtime; xem [thiet-ke-chat-realtime.md](thiet-ke-chat-realtime.md) |
| 5 | Load test k6, observability, diễn tập khôi phục; xóa hẳn `backend/` và volume MongoDB | Một phần | Đã xóa `backend/`, dịch vụ, container và volume MongoDB ngày 16/11/2026. Còn load test, observability, diễn tập khôi phục |

## Lát cắt 1: chi tiết

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Repo, môi trường, MongoDB Docker (replica set) | Xong | |
| Đăng nhập, session cookie, đăng xuất, `/me` | Xong | USER-16 phần cơ bản, USER-17 trừ idle timeout |
| Plugin chặn truy vấn thiếu tenant, schema guard | Xong | TEN-2 |
| Kiểm toán chỉ ghi thêm, chuỗi băm, cùng transaction | Một phần | Chưa có tài khoản DB chỉ insert/find (AUD-1) |
| Mã lỗi và thông báo tiếng Việt | Một phần | Có các mã của phần đã làm; có test bắt buộc đủ thông báo. Thiếu các mã mới của v2.1 (mục 20) |
| i18n | Một phần | Có `vi.json`, chưa có `en.json` |
| Design system | Xong | Theo `requirement/desigin/desigin.md` |
| Rate limit, khóa tạm, chống quá tải đăng nhập | Xong, trừ Redis | Bộ đếm đăng nhập trong MongoDB; giới hạn theo IP và người dùng còn trong bộ nhớ |
| Đổi mật khẩu, cá nhân hóa giao diện | Xong | Bổ sung ngoài đặc tả, xem `decisions.md` |
| Quản trị viên đổi mật khẩu hộ, link đặt lại mật khẩu | Xong | Link sao chép tay, chưa gửi email |
| MFA TOTP | Xong | USER-16: bắt buộc với GA_HEAD, ADMIN, PLATFORM_ADMIN; GA bật được cho mọi người. Từ 20/11/2026 Platform Admin bỏ ép buộc được cho mọi GA (`/platform/settings`, xem decisions) |
| Quên mật khẩu tự phục vụ, gửi email mời | Chưa làm | Bắt buộc trước go-live (USER-3, USER-16). Cần dịch vụ email (câu C) |
| SSO OIDC, kiểm tra mật khẩu bị lộ | Chưa làm | USER-4, USER-16, mục 22.4 |
| CI, Playwright, Idempotency-Key, correlation id trong log | Chưa làm | |

## Lát cắt 2: chi tiết

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Tạo GA, tạm đình chỉ, kích hoạt lại | Xong | TENANT-1 đến 4. TENANT-2 v2.1 còn yêu cầu khởi tạo Danh mục lead và 3 chương trình mặc định |
| Người dùng, lời mời, mời lại, thu hồi | Xong | USER-1 đến 5, ROLE-2 đến 5 |
| Danh sách người dùng có cảnh báo mã đại lý chưa có trên cây, bộ lọc "Đã lưu trữ" | Xong | USER-7 |
| Đổi email người dùng | Xong | USER-6 |
| Khóa, lưu trữ (`ARCHIVED`), xóa thông tin đăng nhập, kích hoạt lại về `INVITED`, giải phóng mã đại lý | Xong | USER-8 đến 13, USER-15. Chưa có MFA / SSO nên chỉ xóa mật khẩu, phiên và link |
| Không xóa cứng người đã có dữ liệu (`user_has_history`) | Xong | USER-14, DATA-8 |
| Ma trận phân quyền theo GA | Xong | Mục 4.2. Chưa có quyền mới `clients.assign`, `catalog.manage` |
| Nhật ký kiểm toán: màn hình xem | Một phần | Chưa có xuất file |
| Cây đại lý: nhập tay, nhập 01_Agents, phạm vi tuyến dưới, sơ đồ tổ chức kéo thả, xóa đại lý (dữ liệu chuyển cho Giám đốc GA) | Xong | File 07 AGT, SCOPE-2. Sơ đồ kéo thả và xóa đại lý xong 09/12/2026 (nhánh `feature/next`), thay "xuất sơ đồ tổ chức" của AGT-8 (`decisions.md`). Chưa có worker cho file 20.000 dòng, lưu file gốc. AGT-9 (ô chọn đại lý theo cây) đi cùng lát cắt 4 |
| Danh mục lead: Nhu cầu, Trạng thái hiện tại, Nguồn | Xong | OPT-1 đến 10, OPT-12, OPT-13 (24/11/2026: ai tạo lead cũng gõ được nguồn gốc mới; trên giao diện gọi là "Nguồn gốc", xem decisions), LEAD-14, LEAD-15, DATA-9, màn hình 16.8, API 17.5. OPT-11 (cột báo cáo) chờ R1 |
| Cài đặt GA | Một phần | Mục 5.2, màn hình 16.16: hồ sơ, hạn liên hệ, ngưỡng liên hệ kịp thời, gói (chỉ xem), `409 stale_settings`. Còn danh sách phụ (chờ câu hỏi D), logo, lịch làm việc, giờ yên lặng |

## Lát cắt 3: chi tiết

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Tạo lead, nguồn gốc, một số điện thoại một lead | Xong | LEAD-1 đến 5 |
| Phạm vi xem, che số, quyền xử lý, khóa lead tự khai thác | Xong | LEAD-6 đến 9, PDP-3 |
| Nhu cầu, trạng thái, giai đoạn, khóa nhu cầu | Xong | LEAD-10 đến 20, theo Danh mục lead của GA. Đổi giai đoạn bằng menu, chưa có kanban |
| Phân công đơn lẻ và hàng loạt, ô chọn có số lead đang mở | Xong | LEAD-21 đến 23, LEAD-25 |
| Chọn tất cả trong trang, xóa bộ lọc | Xong | LEAD-24, LEAD-35 |
| Chọn tất cả theo bộ lọc, thanh phân công cố định ở chân màn hình | Xong | LEAD-24, route thêm `GET /leads/ids` |
| Lịch sử phụ trách | Xong | LEAD-28, mục 8.6; báo cáo R8 thuộc lát cắt 6 |
| Quá hạn 48 giờ, hẹn liên hệ tiếp | Xong | LEAD-29, LEAD-31 |
| Danh sách, tab, bộ lọc, sắp xếp | Xong | LEAD-35 đến 38, chưa lưu bộ lọc |
| Ghi chú, lượt liên hệ, góp ý, việc cần làm | Xong | NOTE, CMT, TASK-1 đến 4 |
| Nhập file 13_Leads, ánh xạ cột và đại lý, file mẫu | Xong | Mục 12.4, 19.7, 19.8, nhận nhãn GA tự đặt (OPT-10, IMP-25) |
| Xóa mềm, khôi phục 30 ngày, xóa theo yêu cầu (PDP-6), gộp lead | Xong (3b) | LEAD-40, LEAD-41. Trang `/leads/deleted` |
| Kanban, sửa ghi chú trong 24 giờ, lưu bộ lọc | Xong (3c) | LEAD-19, NOTE-8, LEAD-38 |
| Đính kèm ghi chú | Chưa làm | NOTE-8, cần chỗ lưu file (IMP-14) |
| Liên kết khách hàng | Xong | Lát cắt 5a |

## Lát cắt 4: chi tiết

| Phần | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| 4a | Nhập 02_Clients, 03_Policies, 04_Policy_Products, 05_Applications | Xong | Mục 12.1-12.3, 19.3-19.5, IMP-5 đến IMP-21, CUS-1, CUS-4, CUS-10 đến CUS-13 |
| 4a | Liên kết khách hàng - đại lý, thấy / sở hữu | Xong | CUS-4 đến CUS-8 |
| 4a | Danh sách khách hàng, chi tiết (hồ sơ, hợp đồng, chương trình, hồ sơ YCBH), `VIEW_CLIENT` | Xong. 25/11/2026: thẻ "Hợp đồng" riêng, chi tiết hợp đồng trong thẻ với 9 trường hợp đồng / phí mới, địa chỉ liên hệ che và xem có audit (decisions.md) | CUS-9, CUS-14, một phần CUS-15. "Khách hàng của" chọn một, chưa chọn nhiều |
| 4b | Thêm / sửa khách hàng, hợp đồng bằng tay; danh mục chương trình bảo hiểm | Xong. 25/11/2026: thêm khách theo **Mã hợp đồng** + vai trò, khách định danh bằng id, mã khách Success thành cột ẩn (decisions.md) | MAN-1 đến 8, POL-1 đến 6, PRD-1 đến 5, PRG-1 đến 8, quyền `catalog.manage` / `clients.assign`. POL-7, PRG-9 còn OPEN |
| 4c | Gia đình, quyền lợi bảo hiểm, cơ hội chăm sóc và tab đếm, ghi chú khách hàng | Xong | FAM-1 đến 8, COV-1 đến 5, mục 10.11, SIG-1, NOTE-5. Chưa có SIG-2 (tạo việc từ tín hiệu), việc / góp ý trên khách hàng |
| 4d | Phân công khách hàng, nhập 07_Activities, tab Lịch sử | Xong | ASG-1 đến 7, IMP-31, IMP-32, CUS-15 tab Lịch sử. Báo cáo hoạt động R2 dùng `successActivities` ở lát cắt 6 |

## Lát cắt 5: chi tiết

| Phần | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| 5a | Liên kết lead - khách hàng: gợi ý có điểm, tìm, liên kết, hủy có lý do; tab "Khách hàng liên kết" trên lead, "Lead nguồn" trên khách | Xong | LEAD-32, LEAD-34, CUS-4 (`LEAD_LINK`) |
| 5a | Tự chuyển giai đoạn sau nhập Success | Xong | LEAD-33 |
| 5b | Chiến dịch: tạo / sửa, kết thúc, trang chiến dịch có số liệu; hội thảo và thành viên | Xong | CMP-1, 2, 3, 5. Màn hình `/campaigns`, `/campaigns/:id` |
| 5c | Form lead công khai: link, QR, đồng ý, chống bot, rate limit | Xong | CMP-4. Trang `/f/:slug`. Cần khóa Turnstile thật trước khi chạy production (câu E) |
| - | Tự phân công lead từ form / file (chia vòng, theo tỉnh) | Chưa làm | LEAD-27, mặc định tắt; khu vực của lead đã bỏ 26/11/2026 |

## Lát cắt 6: chi tiết

| Phần | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| 6a | Khung báo cáo dạng cây, chọn kỳ, thu gọn nhóm, bấm số xem danh sách, xuất Excel | Xong | RPT-1 đến 6, RPT-8. Chưa có snapshot ban đêm (RPT-7) |
| 6a | R1 chuyển đổi, R2 hoạt động đại lý, R8 bàn giao lead | Xong | Màn hình `/reports` |
| 6b | R3 phễu theo nguồn / chiến dịch, R5 pipeline theo đội, R7 khối lượng chăm sóc | Xong | Ba tab mới trên `/reports` |
| 6c | "Hôm nay", việc cần làm ngoài lead, lịch, feed ICS, việc từ tín hiệu (SIG-2) | Xong | TASK-5, 6. Nhắc việc (TASK-7) chuyển sang 6d |
| 6d | Thông báo trong app (chuông, trang, tùy chọn), nhắc việc (TASK-7), báo tín hiệu mới (SIG-2), giờ yên lặng | Xong | NTF-1 đến 5 phần trong app. Chưa có web push, email tóm tắt, ngân sách AI. @nhắc tên và góp ý trên khách làm xong sau đó. Hoạt động báo quản lý trực tiếp theo cây đại lý, Giám đốc GA và Quản trị viên nhận tất cả, xong 09/12/2026 |
| - | R4 hoạt động so với mục tiêu, R6 sản lượng | Chờ | Cần cột sheet 06, 08-10 (IMP-33 OPEN) |

## Lát cắt 7: chi tiết

| Phần | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| 7a | Cài đặt AI: khóa API mã hóa theo GA, khóa nền tảng, kiểm tra khóa, danh sách mô hình trực tiếp, mô hình theo tầng, router, hạn mức tháng, bật / tắt | Xong | AI-11, AI-13 (phần cài đặt), AI-14 đến AI-17. Màn hình `/ai` |
| 7b-1 | LangChain JS (ghim phiên bản), mô hình chat theo từng nhà cung cấp (`ai-chat-models.ts`), đọc số token chuẩn hóa (`ai-usage.ts`), registry cập nhật tên mô hình, "Kiểm tra" khóa đi qua LangChain | Xong 30/11/2026 | AI-14, AI-16, AI-17, AI-38 (phần đo). Thiết kế: `docs/research/tro-ly-ai-ca-nhan-langchain.md` |
| 7b-2 | Hội thoại (`ai_conversations`, `ai_messages`, `ai_usage`, RLS theo GA và người), bộ ẩn danh, route chat stream SSE, ngăn kéo Trợ lý AI, xóa hội thoại / toàn bộ lịch sử | Xong 30/11/2026 | AI-3, AI-7, AI-8, AI-19, AI-20, AI-35, AI-36 |
| 7b-3 | Router, công cụ đọc CRM theo role, `AI_READ`, ngữ cảnh lead / khách theo màn hình, chặn hạn mức tháng, tóm tắt hội thoại dài | Xong 30/11/2026 | AI-4, AI-5, AI-6, AI-9, AI-10, AI-13, AI-23, AI-24 |
| 7b-4 | Câu hỏi nhanh theo role và màn hình, gợi ý 3 câu hỏi tiếp theo (tắt được), 👍 / 👎 có lý do | Xong 30/11/2026 | AI-1 (phần câu hỏi nhanh), AI-8 |
| 7b-5 | Role `crm_ai`: database tự giữ AI trong phạm vi người hỏi (chỉ cột quyết định phạm vi, chính sách RLS theo người, giao dịch chỉ đọc) | Xong 30/11/2026 | AI-5, quy tắc 1, 3 |
| 7b | Trợ lý, ngăn kéo trò chuyện, router, ẩn danh, stream, mức dùng và hạn mức, `AI_READ`; chia bước 7b-2 đến 7b-5 theo mục 10 của tài liệu thiết kế | Xong 30/11/2026 (7b-1 đến 7b-5); còn trợ lý OPS / COACH và màn hình quản trị trợ lý | AI-1 đến AI-13, AI-19 đến AI-25, AI-35, AI-36 |
| 7e | Bộ nhớ dài hạn của người dùng (tự học), trang Cài đặt > Trợ lý AI | Xong 30/11/2026 | Quyết định 30/11/2026 (Q-M1 đến Q-M3) |
| 7f | Tự động hóa: bản tin sáng, lead mới được giao, sinh nhật / kỷ niệm hợp đồng, tổng kết tuần (mặc định tắt) | Xong 30/11/2026 | Quyết định 30/11/2026 (Q-M5, Q-M6) |
| 7g | Nhà cung cấp thứ tư Anthropic Claude (`@langchain/anthropic`) | Xong 01/12/2026, chưa thử với khóa thật | AI-14, AI-16, AI-17 |
| 7c | Kho kiến thức: kho, tài liệu, chia đoạn, embedding, tìm kiếm lai, trích nguồn | Chưa làm | AI-18, AI-26 đến AI-30. Cần chọn cách tìm vector khi không có Atlas |
| 7d | Luyện xử lý từ chối, chấm điểm, tab Sử dụng, chi phí ước tính | Chưa làm | AI-31 đến AI-34, AI-37, AI-38 |

## Lát cắt 8: chi tiết

| Phần | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| 8a | Gói dịch vụ và giới hạn (người dùng, token AI, dung lượng), chặn khi vượt, GA xem gói; Platform Admin đặt lại MFA người dùng GA | Xong | Mục 5.2, 16.17, M13. Cách tính cước vẫn chờ câu 9 |
| 8b | Yêu cầu của chủ thể dữ liệu: ghi nhận, xuất, xóa | Chưa làm | PDP-6, `dsrRequests` |
| 8c | Danh mục sản phẩm 11_Products; xuất dữ liệu GA khi rời nền tảng | Một phần: danh mục sản phẩm xong 25/11/2026 (form, file 11_Products, nối hợp đồng và lead), file mã và loại sản phẩm của khách 09/12/2026; còn xuất dữ liệu GA | TENANT-5, TENANT-6 |
| 8d | Gia cố: correlation id, Idempotency-Key, kiểm thử tải, CI | Chưa làm | Mục 22. Audit mã nguồn 17/11/2026: 3 lỗi mức cao và 11 lỗi mức trung bình đã sửa; các lỗi còn lại ở [viec-con-lai.md](viec-con-lai.md), mục 1b CI xong 18/11/2026 (`ci.yml` trên PR và push vào `main`, Promote chờ CI xanh, hook pre-push); còn correlation id, `Idempotency-Key`, kiểm thử tải, Playwright |
| - | Kho kiến thức toàn DLVN, bảng giá AI trên console | Chờ AI | Theo lát cắt 7 |

## Test bắt buộc ở mục 23.2 (phần liên quan)

| # | Kịch bản | Trạng thái |
|---|---|---|
| 1 | GA-1 nhận 404 với mọi tài nguyên của GA-2 | Một phần, mới có với người dùng |
| 2 | Schema guard | Xong |
| 3 | Tìm kiếm OR không thoát bộ lọc tenant | Xong với người dùng |
| 4 | UM, FC, Chủ GA, Marketing nhìn đúng phạm vi | Xong với cây đại lý, chờ dữ liệu nghiệp vụ |
| 5 | Ghi `CROSS_TENANT_READ` | Xong |
| 6, 7 | Quy tắc Chủ GA, mã đại lý duy nhất giữa người chưa lưu trữ | Xong |
| 8, 9, 10 | Đổi email; khóa / lưu trữ xóa thông tin đăng nhập; không xóa cứng người có dữ liệu | Xong |
| 11 | Ma trận có hiệu lực ngay, tách theo GA | Xong, phần migration quyền mới chưa cần |
| 12 | Cây đại lý: ancestors, vòng lặp, quản lý chưa có, giữ liên kết sửa tay | Xong |
| 13 đến 17 | Danh mục lead | Xong, trừ phần cột trong Báo cáo chuyển đổi (chờ R1) |
| 18 | Danh mục chương trình bảo hiểm | Chưa làm (lát cắt 4) |
| 19 đến 26, 32 | Quy tắc lead, phạm vi, góp ý, số đếm, nhập file lead | Xong (21: phần số lead đang mở cũng xong) |
| 27 | Lịch sử phụ trách | Xong |
| 28, 29, 31 | File mẫu 0 lỗi, giữ số 0, ngoài phạm vi, thiếu cột, cột cấm, `recordChanges` | Xong với 01-05 |
| 30 | Hợp đồng chia: file FC chỉ cập nhật phần của mình, dữ liệu GA đủ 100%, kết thúc đại lý vắng | Xong |
| 34 | 02_Clients: FC tải thì khách là của FC; quản lý / Chủ GA tải chỉ thấy | Xong |
| 36 | Khách thấy được qua hợp đồng / hồ sơ / tải file / nhập tay / phân công; `VIEW_CLIENT` | Xong |
| 33 | 07_Activities: `phoneKey`; gộp trùng trong báo cáo hoạt động | Xong |
| 46 | Bố cục cây với dòng riêng của quản lý và tổng nhóm; FC thấy dòng mình; dòng chưa phân công; liên hệ 24 giờ chỉ với liên hệ có giờ | Xong (`test/reports.e2e-spec.ts`) |
| 47 | Khoảng tháng nửa mở theo giờ Việt Nam | Xong (unit backend và frontend) |
| 42 | Phân công khách hàng: quyền, thay liên kết tay, bỏ phân công giữ đại lý hợp đồng, GA khác 404, cột tư vấn viên | Xong (`test/client-assign.e2e-spec.ts`) |
| 18, 35, 37-41, 43 | Danh mục chương trình; file không ghi đè trường GA giữ; thêm / sửa khách và hợp đồng tay; số điện thoại khách; Chủ GA sửa mọi khách | Xong |
| 44 | Gia đình: quan hệ ngược, gắn nhãn người chỉ có trên hợp đồng, ngày sinh một phần, tạo lead, `already_client`, `same_client`, sở hữu | Xong (`test/client-care.e2e-spec.ts`) |
| 45 | Nhóm quyền lợi và lỗ hổng chỉ khi có chi tiết sản phẩm; tín hiệu và đếm tab (0 khi trống) | Xong |

## Kết nối Hub marketing (từ 22/12/2026)

Hub là project riêng; ở đây chỉ có phần CRM mở ra: [ket-noi-hub.md](ket-noi-hub.md).

| Hạng mục | Trạng thái |
|---|---|
| Đăng nhập Hub bằng tài khoản CRM | Xong 22/12/2026, tắt đến khi cấu hình |
| Nhận lead từ Hub, danh sách nhân viên và tuyến, thông báo từ Hub | Chưa mở, chờ chủ dự án chọn |

## Tái cấu trúc backend (G0-G7)

Định nghĩa ở [kien-truc-backend.md](kien-truc-backend.md) (mục 12); tiến trình nền ở [thiet-ke-he-thong.md](thiet-ke-he-thong.md) mục 13.1.

| Bước | Hạng mục | Trạng thái |
|---|---|---|
| G0-G2 | Test kiến trúc, `<module>.api.ts` cho 21 module, quy tắc phân quyền về `access`, module mẫu `ai` | Xong 02/12/2026 |
| G3-G4 | Cả 21 module chia thư mục theo nghiệp vụ, bộ test vào từng module, hết vòng phụ thuộc | Xong 02/12/2026 |
| G5 | Không hàm nào trên 100 dòng, không file nào vượt trần | Xong 02/12/2026 |
| G6 | Chỉ module sở hữu được ghi bảng; đọc chéo qua `api.ts`, cột công khai hoặc ba file đọc chéo có tên; bỏ danh sách nợ | Xong 03/12/2026 |
| G7 | Tách tiến trình: worker và BullMQ (bước 1), outbox và relay cho thông báo (bước 2) | Xong 03/12/2026 |
| G7 | worker-heavy cho nhập file (bước 3), tiến trình realtime riêng (bước 4) | Xong 03/12/2026 |
| G7 | Bước 5: bảng `job_failures` (job hỏng ở lần thử cuối, lần nhập lớn có job hỏng được đóng ngay); `maintenance` dọn thông báo quá 180 ngày, khóa chống trùng quá 60 ngày, thùng rác lead quá 30 ngày, ảnh chụp DAU mỗi giờ. Tín hiệu chăm sóc giữ ở vòng buổi sáng (không có queue `signals`) | Xong 03/12/2026 |
| G7 | Màn hình Platform Admin xem / chạy lại job hỏng (`/platform/job-failures`, chạy lại qua outbox và worker; thiet-ke-he-thong.md mục 13.1, bổ sung bước 5) | Xong 03/12/2026 (chưa có "đánh dấu đã xử lý") |
| G7 | Thời gian giữ `job_failures` (đề xuất 90 ngày) | Chờ chủ dự án |
| G7 | Niêm phong audit bằng worker (`audit-seal`) | Chờ Product Owner và pháp chế (thiet-ke-he-thong.md mục 5.6) |
