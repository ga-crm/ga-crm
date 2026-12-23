# Kiến trúc backend GA CRM

Lập ngày 01/12/2026 theo yêu cầu của chủ dự án: làm lại thiết kế, bỏ thiết kế cũ, tách các file service lớn, định nghĩa rõ từng loại file, mỗi module có thư mục nghiệp vụ và thư mục test riêng.

**Tài liệu này là định nghĩa duy nhất về cấu trúc code của `backend/`.** Nó thay cho:

- bản `docs/kien-truc-backend.md` cũ (đánh giá thời MongoDB, còn trong lịch sử git);
- sơ đồ thư mục backend ở mục 10 của `docs/thiet-ke-he-thong.md` (mục đó nay chỉ trỏ về đây);
- dòng "Cấu trúc thư mục: giữ phẳng" trong `docs/decisions.md` ngày 12/11/2026;
- bản nghiên cứu `docs/research/danh-gia-kien-truc-backend.md` (đã xóa, kết luận nằm ở mục 1).

**Trạng thái (03/12/2026):** bước G0 đến G6 ở mục 12 đã xong; **cả 21 module đúng khuôn** (`ai` ở mục 8 là module mẫu; các module khác ở mục 9.1 đến 9.3 và 9.5 đến 9.21). Không còn vòng phụ thuộc nào giữa các module, mọi import giữa các module đi qua `<module>.api.ts`, mọi câu SQL nằm trong `.queries.ts`, không file nào vượt trần, không hàm nào dài quá 100 dòng, chỉ module sở hữu mới ghi bảng của mình, module khác đọc qua `api.ts` của chủ bảng hoặc cột công bố (mục 6.3). Không còn danh sách nợ: **test kiến trúc hỏng ở bất kỳ vi phạm nào** (mục 10). Nơi đọc chéo có tên, chỉ đọc: `reports/`, `ai/crm-context/` và ba file một câu `auth/sign-in/actor.queries.ts`, `campaigns/members/seminar-leads.queries.ts`, `clients/lead-link/link-suggestions.queries.ts` (mục 6.3 quy tắc 3). Code mới phải theo khuôn. Bước kế là G7 (tách tiến trình worker / realtime): bước 1 đến 4 (worker và BullMQ, outbox, worker-heavy, tiến trình realtime) xong 03/12/2026, tiến độ ở mục 13.1 của `docs/thiet-ke-he-thong.md`. Phần hạ tầng (PostgreSQL, RLS, Redis, hàng đợi, realtime) vẫn theo `docs/thiet-ke-he-thong.md`; các quy tắc bắt buộc trong `CLAUDE.md` không đổi.

Số dòng và tên hàm trong tài liệu đếm ngày 01/12/2026 trên nhánh `refactor/ui` (commit `2c40c23`), không tính file `*.spec.ts`. Số dòng của từng hàm là ước lượng (khoảng cách tới hàm kế tiếp). Chỗ nào ghi **[Giả định]** là ước lượng của người viết.

## 1. Kiến trúc chọn và lý do

**Một ứng dụng NestJS chia module theo vùng nghiệp vụ (modular monolith); trong mỗi module, code chia theo từng nghiệp vụ; trong mỗi nghiệp vụ, mỗi loại việc nằm ở một loại file riêng.**

Ba cấp, từ ngoài vào trong:

| Cấp | Là gì | Ví dụ |
|---|---|---|
| Module | Một vùng nghiệp vụ, sở hữu các bảng dữ liệu của nó | `leads`, `clients`, `ai` |
| Nghiệp vụ (thư mục trong module) | Một việc người dùng làm được, đọc tên là hiểu | `leads/assignment` (phân công lead), `ai/memory` (trợ lý ghi nhớ) |
| Loại file | Một trách nhiệm kỹ thuật | `.controller.ts` (HTTP), `.service.ts` (kịch bản), `.rules.ts` (quy tắc), `.queries.ts` (SQL) |

Vì sao không làm Hexagonal hay DDD đầy đủ:

- Bảo mật của GA CRM nằm **trong SQL và transaction**: RLS theo GA, phạm vi theo cây đại lý, che số điện thoại, audit cùng transaction (CLAUDE.md quy tắc 1-4). Đặt một lớp "cổng" trừu tượng trước database (Hexagonal) buộc phải gói cả những thứ này, tốn nhiều file mà không an toàn hơn, trong khi không có kế hoạch đổi PostgreSQL.
- Phần lớn nghiệp vụ là ghi nhận và theo dõi có nhiều quy tắc nhỏ, cộng báo cáo nặng SQL. Mô hình đối tượng kiểu DDD (aggregate, repository cho mọi bảng) là chi phí lớn cho ít lợi ích.

Lấy có chọn lọc từ các kiểu đó:

| Lấy gì | Từ đâu | Thể hiện trong thiết kế này |
|---|---|---|
| Mỗi vùng nghiệp vụ có ranh giới và sở hữu dữ liệu riêng | DDD (bounded context) | Module sở hữu bảng (mục 6.3), mặt tiền `<module>.api.ts` (mục 6.1) |
| Từ ngữ thống nhất | DDD (ngôn ngữ chung) | Tên thư mục nghiệp vụ theo `requirement/00-thuat-ngu.md`; danh mục ở mục 9 |
| Quy tắc nghiệp vụ không dính framework | Hexagonal / Clean | File `.rules.ts` thuần (mục 4) |
| Thay được hệ thống ngoài | Hexagonal (ports & adapters) | Thư mục `adapters/` **chỉ** cho hệ thống ngoài: nhà cung cấp AI, lưu file, email, cổng thanh toán, Turnstile |
| Tách đọc và ghi | CQRS (bản nhẹ, cùng database) | Mỗi kịch bản một file service; danh sách / báo cáo tách khỏi lệnh ghi |

## 2. Cấu trúc tổng thể

```text
backend/
  src/
    main.ts                 # tiến trình API (cùng một bản build với worker.ts, realtime.ts)
    worker.ts               # tiến trình worker: BullMQ, không có HTTP (G7, thiet-ke-he-thong.md mục 13.1)
    realtime.ts             # tiến trình realtime: chỉ Socket.IO và GET /health, không REST (G7 bước 4)
    app.module.ts           # ghép các module cho API; worker.module.ts cho worker; realtime-app.module.ts cho realtime
    app.features.ts         # các module mà API, worker và realtime cùng nạp
    configure-realtime.ts   # socket ở API hay ở realtime (REALTIME_IN_API); cấu hình tiến trình realtime
    app.entities.ts         # danh sách entity của mọi module (chuyển từ core/db/entities.ts)
    configure-app.ts
    config/                 # đọc và kiểm tra biến môi trường
    core/                   # hạ tầng, KHÔNG có nghiệp vụ, KHÔNG import modules/
      tenancy/  persistence/  db/  redis/  queue/  storage/  health/
    common/                 # tiện ích dùng chung, KHÔNG có nghiệp vụ
      errors.ts  pagination.ts  normalize.ts  crypto.ts  validators.ts  ...
    migrations/             # SQL viết tay, một dòng thời gian cho cả hệ thống
    modules/                # nghiệp vụ, mỗi thư mục một module (mục 3)
  test/
    support/                # dựng app test, dữ liệu demo (dùng chung cho mọi module)
    architecture/           # test kiểm tra chính các quy tắc trong tài liệu này (mục 10)
    *.e2e-spec.ts           # chỉ còn các bộ test xuyên module (tenancy, quyền riêng tư)
```

`migrations/` vẫn ở một chỗ vì thứ tự chạy là của cả hệ thống và là thứ quyết định triển khai. Mỗi migration ghi module sở hữu ở dòng chú thích đầu file và trong tên (`<thời-gian>-<module>-<việc>.ts`).

## 3. Khuôn chuẩn của một module

Mọi module, lớn hay nhỏ, có cùng một hình dạng:

```text
modules/<module>/
  <module>.module.ts        # chỉ khai báo NestJS
  <module>.api.ts           # MẶT TIỀN: thứ duy nhất module khác được import
  <nghiệp-vụ-1>/            # mỗi thư mục = một nghiệp vụ (ít nhất một)
    <tên>.controller.ts
    <tên>.dto.ts
    <kịch-bản>.service.ts   # một hoặc vài file, mỗi file một nhóm kịch bản
    <tên>.queries.ts
    <tên>.rules.ts
    <tên>.view.ts
    <tên>.job.ts
  <nghiệp-vụ-2>/
  shared/                   # dùng chung giữa các nghiệp vụ CỦA module này
    <module>.entities.ts    # entity TypeORM
    <module>.access.ts      # ai thấy, ai được sửa
    <module>.constants.ts  <module>.types.ts
  adapters/                 # chỉ khi module gọi hệ thống ngoài
    <tên>.port.ts  <tên>.adapter.ts  <tên>.fake.ts
  test/
    unit/                   # *.spec.ts: không cần database
    e2e/                    # *.e2e-spec.ts: chạy qua HTTP trên PostgreSQL thật
    fixtures/               # dữ liệu mẫu của riêng module
```

Quy tắc về hình dạng:

1. Ở gốc module chỉ có đúng hai file: `<module>.module.ts` và `<module>.api.ts`. Mọi file khác nằm trong một thư mục.
2. Tên thư mục dành riêng: `shared`, `adapters`, `test`. Mọi thư mục khác là một nghiệp vụ.
3. Tên thư mục nghiệp vụ là danh từ tiếng Anh, chữ thường, gạch nối (`lead-link`, `public-form`), và phải có trong danh mục ở mục 9 kèm định nghĩa tiếng Việt. Thêm nghiệp vụ mới thì thêm vào danh mục trong cùng PR.
4. Tên file: `<tên-gạch-nối>.<loại>.ts`. `<loại>` chỉ lấy từ bảng ở mục 4.
5. Không có thư mục lồng sâu hơn: `modules/<module>/<nghiệp-vụ>/<file>`. Nghiệp vụ nào quá 12 file thì là hai nghiệp vụ, tách ra.
6. Module nhỏ vẫn theo đúng khuôn (một thư mục nghiệp vụ), để ai mở module nào cũng thấy cùng một bố cục.

## 4. Định nghĩa từng loại file

"Trần" là số dòng tối đa, công cụ ở mục 10 sẽ chặn. "Đích" là mức nên đạt.

| Loại file | Chứa gì | Không được chứa | Được import | Đích / trần |
|---|---|---|---|---|
| `.module.ts` | Khai báo NestJS: imports, controllers, providers, exports | Class khác (controller, bootstrap...) | Mọi thứ trong module | 60 / 100 |
| `.api.ts` | Mặt tiền: re-export những service, kiểu, hằng số, hàm thuần mà module khác được dùng; khai báo hook (mục 6.2) | Logic | File của chính module | 60 / 100 |
| `.controller.ts` | Một nhóm route: đường dẫn, quyền (`@RequirePermissions`), DTO, Swagger, gọi **một** hàm service | SQL, `TenantDb`, quy tắc nghiệp vụ, `if` theo vai trò | `.service.ts`, `.dto.ts` của cùng nghiệp vụ; `common/` | 150 / 200 |
| `.dto.ts` | Lớp đầu vào (class-validator) và kiểu đầu ra của API | Logic, truy vấn | `.constants.ts`, `.types.ts`, `common/validators` | 200 / 300 |
| `.service.ts` | **Kịch bản** của một nhóm thao tác: mở một transaction (`TenantDb.run`), kiểm quyền qua `.access.ts`, gọi `.rules.ts`, gọi `.queries.ts`, ghi audit, gọi module khác qua `.api.ts`, báo realtime sau commit | Câu SQL dài (đưa sang `.queries.ts`); công thức nghiệp vụ (đưa sang `.rules.ts`); dựng response (đưa sang `.view.ts`) | Mọi loại file của chính module; `<khác>.api.ts`; `core/`; `common/` | 250 / 400 |
| `.queries.ts` | Câu SQL trên **bảng module sở hữu**: hàm nhận `db` + tham số, trả dòng dữ liệu. Điều kiện phạm vi và che dữ liệu viết ở đây | Quyết định nghiệp vụ, audit, gọi service | `core/persistence`, `.entities.ts`, `.constants.ts`, `.types.ts` | 300 / 400 |
| `.rules.ts` | Quy tắc nghiệp vụ là **hàm thuần**: vào dữ liệu, ra kết quả. Ghi mã quy tắc (`// LEAD-14: ...`) cạnh chỗ kiểm tra | `@nestjs/*`, `typeorm`, database, thời gian hệ thống (nhận `now` qua tham số), gọi mạng | `.rules.ts`, `.constants.ts`, `.types.ts` khác; phần thuần của `common/` | 250 / 400 |
| `.access.ts` | Ai thấy và ai được làm gì trên bản ghi của module: hàm quyết định, điều kiện SQL về phạm vi, hàm "phải thấy được / phải sửa được" (trả 404 / 403) | Thao tác ghi | `access.api.ts`, `core/`, `.queries.ts` | 250 / 400 |
| `.view.ts` | Đổi dòng dữ liệu thành response: che số, gắn nhãn, tính cờ `canEdit`. Hàm thuần | Truy vấn | `.rules.ts`, `.types.ts`, `access.api.ts` | 200 / 300 |
| `.entities.ts` | Entity TypeORM của bảng module sở hữu | Logic | `typeorm`, `core/db` | 350 / 400 |
| `.job.ts` | Việc chạy nền hoặc theo lịch (nhắc việc, dọn dữ liệu, việc AI tự làm). Khai báo lịch hoặc processor với `QueueService` (`core/queue`) trong `onModuleInit`; chỉ tiến trình worker chạy (từ G7). Mỗi vòng chạy gọi service; giữ khóa (`job_locks`) khi hai vòng không được chồng nhau | Logic nghiệp vụ viết lại | `.service.ts`, `core/` | 200 / 300 |
| `.port.ts` | Giao diện (interface) tới một hệ thống ngoài | Chi tiết của nhà cung cấp | `.types.ts` | 80 / 150 |
| `.adapter.ts` | Cài đặt `.port.ts` cho một nhà cung cấp thật (HTTP, SDK) | Nghiệp vụ | SDK ngoài, `.port.ts`, `config/` | 200 / 300 |
| `.fake.ts` | Bản giả của `.port.ts` cho test | | `.port.ts` | 150 / 300 |
| `.constants.ts` | Hằng số, danh sách mã, cấu hình tĩnh | Hàm có logic | | 200 / 300 |
| `.types.ts` | Kiểu TypeScript dùng chung trong module | | | 200 / 300 |
| `.util.ts` | Hàm kỹ thuật thuần không phải quy tắc nghiệp vụ (mã hóa, đọc file Excel, dựng ICS) | Quy tắc nghiệp vụ | | 200 / 300 |
| `.data.ts` | Dữ liệu tĩnh lớn (đơn vị hành chính, cột file mẫu) | Logic | | không giới hạn |
| `.guard.ts`, `.gateway.ts`, `.tool.ts` | Riêng cho `auth` (guard), `realtime` (cổng socket), `ai` (công cụ trợ lý gọi) | | | 200 / 300 |
| `.spec.ts`, `.e2e-spec.ts` | Test, chỉ nằm trong `test/` | | | không giới hạn |

Giới hạn cho hàm: đích 60 dòng, trần 100 dòng. Hàm dài hơn là dấu hiệu nó làm hơn một việc.

Hỏi nhanh "viết cái này vào đâu?":

| Tôi cần viết | Vào file |
|---|---|
| Một route mới | `.controller.ts` + `.dto.ts` của nghiệp vụ đó |
| Thứ tự các bước của một thao tác (kiểm quyền, đọc, tính, ghi, audit) | `.service.ts` |
| Một câu `SELECT` / `UPDATE` | `.queries.ts` của module sở hữu bảng |
| "Lead ở giai đoạn này có được chuyển sang giai đoạn kia không?" | `.rules.ts` |
| "Người này có thấy bản ghi này không?" | `.access.ts` |
| Che số điện thoại trong response | `.view.ts` (quyết định ai thấy lấy từ `access.api.ts`) |
| Gọi API của bên thứ ba | `adapters/` (`.port.ts` + `.adapter.ts` + `.fake.ts`) |
| Việc chạy mỗi phút / mỗi sáng | `.job.ts` |

## 5. Nguyên tắc viết code

| # | Nguyên tắc | Vì sao |
|---|---|---|
| N1 | **Một file, một trách nhiệm**, theo bảng ở mục 4. Không có file "tổng hợp" | Biết ngay mở file nào khi cần sửa |
| N2 | **Một hàm công khai của service = một kịch bản = một transaction.** Không gọi mạng trong transaction | Audit cùng transaction (CLAUDE.md quy tắc 4); dễ đọc luồng |
| N3 | **Quy tắc nghiệp vụ là hàm thuần trong `.rules.ts`**, có unit test, có mã quy tắc trong chú thích và tên test | Đổi quy tắc chỉ sửa một chỗ, kiểm bằng test chạy trong vài giây |
| N4 | **SQL chỉ nằm trong `.queries.ts`** của module sở hữu bảng. Service không dựng chuỗi SQL | Đổi cột chỉ sửa một module; điều kiện phạm vi không bị viết lại sai ở nơi khác |
| N5 | **Kiểm quyền trước, ở một chỗ**: service gọi `.access.ts` ở đầu kịch bản. Bản ghi của GA khác hoặc ngoài phạm vi trả 404 | CLAUDE.md quy tắc 1-3; không rải `if` vai trò khắp code |
| N6 | **Controller mỏng**: không có `if` nghiệp vụ, không chạm database | API là hợp đồng; đổi nghiệp vụ không đổi controller |
| N7 | **Module khác chỉ đi qua `<module>.api.ts`** (mục 6). Không import file bên trong module khác | Sửa bên trong một module không làm vỡ module khác |
| N8 | **Không phụ thuộc vòng** giữa module, giữa nghiệp vụ trong một module, giữa file | Tách được worker / realtime; test được từng phần |
| N9 | **`core/` và `common/` không có nghiệp vụ** và không import `modules/` | Hạ tầng dùng lại được, không kéo nghiệp vụ theo |
| N10 | **Giới hạn kích thước** theo mục 4. Vượt đích thì tách ở lần sửa kế tiếp; vượt trần thì CI chặn | Không còn file 900 hay 2.700 dòng |
| N11 | **Mỗi thay đổi nghiệp vụ đi kèm test trong `test/` của module đó**: unit cho `.rules.ts` / `.view.ts`, e2e cho kịch bản, gồm ca GA-1 không đọc được GA-2 | Bảo hành lâu dài dựa vào test |
| N12 | **Tên theo nghiệp vụ, không theo kỹ thuật**: `lead-assignment.service.ts`, không phải `leads2.service.ts` hay `helpers.ts`. Không có file tên `utils`, `helpers`, `misc`, `common` trong module | Tìm theo tên nghiệp vụ là ra |
| N13 | **Tái cấu trúc tách khỏi tính năng**: PR dời / tách file không đổi hành vi; PR tính năng không dời file | Dễ review, dễ hoàn tác |
| N14 | **Chú thích nói "vì sao"** và mã quy tắc; code, chú thích, tên file bằng tiếng Anh; mọi chữ trên giao diện ở `vi.json` | CLAUDE.md quy tắc 7 |

## 6. Quan hệ giữa các module

### 6.1 Mặt tiền `<module>.api.ts`

Module khác chỉ được `import ... from '../<module>/<module>.api.js'`. File này re-export đúng những gì module cho phép dùng: vài service, kiểu, hằng số, hàm thuần. Những thứ không có trong `api.ts` là nội bộ, đổi tự do.

### 6.2 Ba cách module nói chuyện với nhau

| Cách | Khi nào | Ví dụ |
|---|---|---|
| **Gọi trực tiếp qua `api.ts`**, truyền `db` để ở cùng transaction | Module ở tầng trên cần dữ liệu hoặc thao tác của module tầng dưới | `clients` gọi `leads` để đọc lead khi liên kết lead - khách |
| **Hook cùng transaction**: module tầng dưới khai báo điểm móc trong `api.ts`, module tầng trên đăng ký lúc khởi động | Module tầng dưới phải báo cho tầng trên **trong cùng transaction** mà không được import ngược lên | Lead đổi người phụ trách → `clients` tính lại ai thấy khách (hiện đã có dạng `LeadsService.onReassign`) |
| **Sự kiện sau commit**: outbox + worker cho việc nền (`enqueue` của `core/persistence/outbox.ts` trong transaction, `OutboxTopics.consume` trong `.job.ts` của module xử lý; từ G7 bước 2), `afterCommit` cho sự kiện realtime | Tác dụng phụ không cần cùng transaction: thông báo, email, realtime | Giao lead xong → `notifyAgentLater` ghi một dòng outbox; worker tạo thông báo và đẩy `notification.new` tới trình duyệt |

### 6.3 Tầng của module và quyền sở hữu bảng

Module chỉ được import `api.ts` của module **cùng tầng hoặc tầng dưới**, và không tạo vòng.

| Tầng | Module | Vai trò |
|---|---|---|
| 3. Tổng hợp | `imports`, `reports`, `ai`, `platform` | Điều phối nhiều vùng nghiệp vụ |
| 2. Nghiệp vụ | `leads`, `clients`, `campaigns`, `work`, `assignments`, `chat`, `feedback`, `notebook` | Việc kinh doanh hằng ngày. Thứ tự trong tầng: `leads` trước `clients`, `campaigns`, `work`, `assignments` |
| 1. Nền | `audit`, `tenants`, `users`, `auth`, `access`, `agents`, `products`, `geo`, `notifications`, `realtime`, `presence` | Danh tính, phân quyền, cây đại lý, danh mục, thông báo |
| 0. Hạ tầng | `core/`, `common/`, `config/` | Không có nghiệp vụ |

Quyền sở hữu bảng:

1. Mỗi bảng có đúng một module sở hữu (mục 11). Chỉ module đó được `INSERT`, `UPDATE`, `DELETE`.
2. Module khác đọc bảng theo cách chủ dự án chốt ngày 02/12/2026 ("Kết hợp"):
   - **Đọc đơn giản** (tìm theo id, mã, GA; đếm; kiểm có hay không; "tên của các id này") là hàm trong `.queries.ts` hoặc service của module sở hữu, xuất qua `<module>.api.ts`, nhận `db` làm tham số đầu để chạy trong cùng transaction và cùng phạm vi RLS của nơi gọi. Gọi một lần cho cả danh sách id, không gọi từng dòng.
   - **Cột công bố.** Vài bảng tham chiếu của tầng nền công bố một nhóm cột nhỏ mà module nào cũng được đọc **trong câu SQL của chính mình** (JOIN, câu con, WHERE, ORDER BY) để lọc, sắp xếp, phân trang và hiện tên. Chỉ đọc, chỉ các cột này, luôn qua bí danh bảng (`JOIN users u ON ...`, `u.name`). Danh sách ở `PUBLISHED_COLUMNS` trong `backend/test/architecture/ownership.ts`, test kiến trúc kiểm; cột của từng bảng ở mục 11. Hiện có: `users` (`id`, `tenant_id`, `name`, `status`, `agent_code`, `archived_at`), `tenants` (`id`, `status`, `name`, `ga_code`), `agents` (`tenant_id`, `agent_code`, `name`, `status`, `end_date`). Không công bố bí mật hay liên hệ cá nhân (mật khẩu, MFA, email, số điện thoại), không công bố bảng nghiệp vụ hay bảng cài đặt. Một câu `SELECT ... FROM users WHERE ...` không bí danh ở module khác là đọc đơn giản, phải qua `api.ts` của chủ bảng.
   - **Ghi** (`INSERT`, `UPDATE`, `DELETE`, kể cả qua repository) chỉ ở module sở hữu (quy tắc 1); module khác gọi hàm trong `api.ts` của chủ bảng, truyền `db`.
   - **Khi module đọc nằm dưới chủ bảng** (ví dụ `tenants` đếm ghế trên `users`, `realtime` kiểm phiên của `auth`): dùng điểm móc của mục 6.2. Module tầng dưới khai báo thứ nó cần trong `api.ts`, chủ bảng đăng ký lúc khởi động (`onModuleInit`), như `AccountLinksService`, `AssignmentAppliersService`, `SocketHooksService`.
3. Ngoại lệ có tên, chỉ đọc: `reports` (báo cáo gộp nhiều bảng), `ai/crm-context` (đọc qua role `crm_ai` theo phạm vi người hỏi; riêng `ai-candidates.queries.ts` dùng kết nối của GA để chọn việc tự động, chỉ lấy id và ngày, vì `crm_ai` không được đọc các cột đó) và ba file, mỗi file chỉ chứa đúng một câu, không được thêm gì:
   - `auth/sign-in/actor.queries.ts` (từ 02/12/2026): việc dựng Actor từ phiên chạy ở mỗi request và mỗi socket, nên đọc `users`, `tenants`, `tenant_settings`, `platform_settings` trong một câu để giữ tốc độ.
   - `campaigns/members/seminar-leads.queries.ts` (từ G6): danh sách người tham dự hội thảo nối `leads`. Tách thành hai câu (người tham dự, rồi lead qua `leads.api.ts`) chậm hơn: 4,3 → 7,1 ms với 3.000 người, 2,0 → 5,8 ms khi chỉ thấy lead của 200 mã.
   - `clients/lead-link/link-suggestions.queries.ts` (từ G6): gợi ý khách cho một lead (LEAD-32), câu `NOT EXISTS` trên `leads` để bỏ khách đã liên kết với lead khác. Hỏi `leads.api.ts` trước thì chậm hơn: tốt nhất 0,9 → 2,3 ms, trong phạm vi một đại lý 3,8 → 8,3 ms.

   Danh sách này là `CROSS_READERS` trong `backend/test/architecture/ownership.ts`, mỗi mục có chú thích lý do. Thêm một mục là việc của chủ dự án quyết, không thêm để một tính năng qua được test. Các số đo ở mục 12.5.

## 7. Test: mỗi module một thư mục test

| Loại | Ở đâu | Kiểm cái gì | Chạy bằng |
|---|---|---|---|
| Unit | `modules/<module>/test/unit/<tên>.spec.ts` | `.rules.ts`, `.view.ts`, `.util.ts`, phần thuần của `.access.ts`. Không database, không mạng | `npm --prefix backend test` |
| E2E của module | `modules/<module>/test/e2e/<nghiệp-vụ>.e2e-spec.ts` | Kịch bản qua HTTP trên PostgreSQL thật: quyền, phạm vi, audit, ca GA-1 không đọc được GA-2 (TEN-7). Mỗi nghiệp vụ ít nhất một file | `npm --prefix backend run test:int` |
| Xuyên module | `backend/test/*.e2e-spec.ts` | Cô lập GA ở mức database (`tenancy.int-spec.ts`), quyền riêng tư bán hàng (`sales-privacy.e2e-spec.ts`), mọi bảng có RLS | như trên |
| Kiến trúc | `backend/test/architecture/*.spec.ts` | Các quy tắc của tài liệu này (mục 10) | `npm --prefix backend test` |

- Dựng app test, dữ liệu demo, client giả vẫn dùng chung ở `backend/test/support/`.
- Tên test bắt đầu bằng mã quy tắc (`LEAD-9: ...`).
- Cấu hình đã sửa ở bước G0: `vitest.config.int.ts` nhận `src/modules/*/test/e2e/**/*.e2e-spec.ts`; `tsconfig.build.json` loại `src/modules/*/test`. **Còn một việc để lại cho G2:** thêm dòng `!backend/src/modules/*/test/**` vào `deploy/staging-paths.txt` trong cùng PR tạo thư mục `test/` đầu tiên của một module (để nhánh staging không mang test). Không thêm trước được, vì `deploy/sync-staging.sh` dừng khi một dòng loại trừ không khớp file nào. Từ một bộ e2e trong module, phần dùng chung được import bằng `../../../../../test/support/app.js`.

Phân 47 bộ e2e hiện có về module:

| Module | Bộ e2e hiện ở `backend/test/` |
|---|---|
| `ai` | ai-assistant-tools, ai-automation, ai-chat, ai-memory, ai-reader-role, ai-settings |
| `leads` | leads, lead-board, lead-import, lead-line-assign, lead-options, lead-release, lead-removal, lead-supporters, ga-lists, departed-work |
| `clients` | clients, manual-clients, client-assign, client-care, client-records, policy-delete, policy-details, lead-link |
| `imports` | imports, import-batches |
| `auth` | auth, mfa, dev-switch |
| `campaigns` | campaigns, public-form |
| `chat` | chat, chat-files |
| `reports` | reports, dashboard |
| `tenants` | settings, plan-limits |
| `users` | user-agent-tree |
| Mỗi module một bộ | assignments (assignment-requests), geo, notifications, presence, products, realtime, work |
| Ở lại `backend/test/` | tenancy.int-spec, sales-privacy, comments (góp ý trên cả lead và khách) |

## 8. Module mẫu: `ai` (đã chuyển, G2 ngày 02/12/2026)

Trước G2: 20 file nằm ngang hàng trong `modules/ai/` (4.489 dòng), file lớn nhất `ai-chat.service.ts` 1.051 dòng làm năm việc, hàm `stream` dài 231 dòng, SQL nằm rải trong 5 service. Sau G2: 8 thư mục nghiệp vụ, 2 thư mục dùng chung, 49 file code; file lớn nhất 349 dòng; không hàm nào trên 100 dòng; mọi câu SQL nằm trong `.queries.ts`; không còn mục nào của `ai` trong danh sách nợ. Đây là module để các module khác chép theo.

| Thư mục | Nghiệp vụ | Quy tắc đặc tả |
|---|---|---|
| `settings/` | Cài đặt AI của GA: bật / tắt, mô hình theo tầng, khóa nhà cung cấp | AI-11, AI-13 đến AI-17 |
| `chat/` | Hội thoại với trợ lý: danh sách, một lượt hỏi đáp, đánh giá, tóm tắt, tùy chọn của người dùng | AI-3, AI-8 đến AI-12, AI-35, AI-36 |
| `suggestions/` | Gợi ý tối đa 3 câu hỏi tiếp sau câu trả lời | Quyết định 30/11/2026 |
| `crm-context/` | Dữ liệu CRM trợ lý được đọc, đúng phạm vi của người hỏi | AI-4 đến AI-6, AI-23, AI-24 |
| `privacy/` | Ẩn danh trước khi gửi ra ngoài | AI-19 đến AI-21, PDP-7 |
| `memory/` | Trợ lý ghi nhớ về người dùng | Quyết định 30/11/2026 (lát 7e) |
| `automation/` | Việc trợ lý tự làm (bản tin sáng, lead mới, chăm sóc, tổng kết tuần) | Quyết định 30/11/2026 (lát 7f) |
| `usage/` | Đo token và hạn mức tháng | AI-13, AI-35, AI-38 |
| `shared/` | Giao dịch gắn với người dùng (AI-7), quy tắc vai trò nào được đọc dữ liệu CRM | |
| `adapters/` | Kết nối nhà cung cấp mô hình (Gemini, DeepSeek, Qwen, OpenAI, Anthropic) | AI-14 |

Từng file và việc của nó (số dòng ngày 02/12/2026):

```text
modules/ai/
  ai.module.ts                         khai báo 4 controller, 17 provider
  ai.api.ts                            mặt tiền (hiện không module nào dùng ai)

  settings/                            CÀI ĐẶT AI CỦA GA
    ai-settings.controller.ts    115   route /ai/admin/* (quyền ai.manage)
    ai-settings.dto.ts            90   lưu khóa, mô hình theo tầng, cài đặt
    ai-settings.service.ts       118   xem, lưu cài đặt (có audit); chatSettings cho nơi khác
    ai-keys.service.ts           236   khóa nhà cung cấp: lưu, xóa, kiểm tra, đọc mô hình, resolveKey
    ai-settings.queries.ts       110   SQL trên ai_settings, ai_provider_keys
    ai-settings.rules.ts          20   mô hình mặc định, kiểu ModelRef
    ai-key-crypto.util.ts         15   mã hóa khóa (AES-256-GCM)

  chat/                                HỘI THOẠI
    ai-chat.controller.ts        190   route /ai/agents, /ai/conversations/*, /ai/preferences
    ai-chat.dto.ts               125   tạo hội thoại, gửi câu hỏi, đánh giá, tùy chọn
    ai-chat.types.ts              72   dòng hội thoại / tin nhắn, một lượt đã chuẩn bị, sự kiện stream
    ai-conversations.service.ts  224   tạo, liệt kê, mở, xóa hội thoại; đánh giá; kiểm tra thấy lead / khách (AI-5)
    ai-preferences.service.ts     41   tùy chọn của người dùng (gợi ý, cho học)
    ai-turn.service.ts           349   MỘT LƯỢT: kiểm tra và lưu câu hỏi, điều phối stream, lưu câu trả lời,
                                       mức dùng và AI_READ trong một transaction, việc sau câu trả lời
    ai-answer.service.ts         303   phần nói chuyện với mô hình: xếp loại câu hỏi (router), dựng prompt,
                                       vòng gọi công cụ tối đa 4 lần
    ai-summary.service.ts        106   tóm tắt phần hội thoại cũ
    ai-chat.queries.ts           312   SQL trên ai_conversations, ai_messages, ai_preferences
    ai-prompts.rules.ts           96   quy tắc cố định (mục 14.5), đoạn theo vai trò, theo màn hình
    ai-router.rules.ts            81   loại việc và tầng mô hình (AI-9, AI-10)

  suggestions/                         GỢI Ý CÂU HỎI TIẾP
    ai-suggestions.service.ts     79   gọi mô hình nhanh, ghi mức dùng
    ai-suggestions.rules.ts       73   prompt và cách đọc câu trả lời

  crm-context/                         DỮ LIỆU CRM TRỢ LÝ ĐỌC
    ai-db.service.ts              77   transaction chỉ đọc dưới role crm_ai, phạm vi của người hỏi
    ai-context.queries.ts         60   chuyển sang crm_ai; bản ghi nào crm_ai được đọc
    ai-candidates.queries.ts      46   lead mới giao, ngày kỷ niệm hợp đồng (cho việc tự động; xem mục 6.3)
    crm-tools.tool.ts            124   bộ công cụ của một câu trả lời (my_day, list_leads, get_lead...)
    lead.tool.ts                 149   lead dưới dạng token: một lead, danh sách lead
    client.tool.ts               157   khách dưới dạng token: một khách, danh sách khách
    my-day.tool.ts                41   ngày làm việc như bảng "Hôm nay"
    crm-format.rules.ts           81   tuổi thay ngày sinh, giờ Việt Nam, bỏ trường trống, token người

  privacy/
    pseudonymizer.rules.ts       132   tên → token, bỏ số, bỏ câu về sức khỏe (AI-19)

  memory/                              TRỢ LÝ GHI NHỚ
    ai-memory.controller.ts       87   route /ai/memories
    ai-memory.dto.ts              26
    ai-memory.service.ts         138   xem, thêm, sửa, xóa điều trợ lý nhớ (có audit)
    ai-memory-learning.service.ts 221  học từ hội thoại đã yên 30 phút: đọc, hỏi mô hình, ghi thay đổi
    ai-memory.queries.ts         224   SQL trên ai_memories, đánh dấu đã học, mức dùng của việc học
    ai-memory.rules.ts           130   loại ghi nhớ, điều không được nhớ, prompt

  automation/                          VIỆC TRỢ LÝ TỰ LÀM
    ai-automation.controller.ts   57   route /ai/automations
    ai-automation.dto.ts          37
    ai-automation.service.ts      65   đọc, lưu công tắc (có audit)
    ai-automation.job.ts         286   vòng chạy mỗi phút, giữ khóa, chọn việc, chạy như người dùng, báo
    ai-automation.queries.ts      56   SQL trên ai_automations
    ai-automation.rules.ts        81   việc nào tới giờ, câu hỏi của từng việc

  usage/                               MỨC DÙNG
    ai-budget.service.ts          31   còn hạn mức tháng không (AI-13)
    ai-usage.queries.ts           68   ghi một dòng mức dùng; tổng token trong tháng
    ai-usage.rules.ts            113   quy đổi token của mọi nhà cung cấp về một dạng; ước lượng

  shared/
    ai-user-db.service.ts         32   transaction gắn GA và người dùng (AI-7)
    ai-user.queries.ts             9
    ai.access.ts                  11   chỉ vai trò bán hàng được trợ lý đọc dữ liệu CRM (Q-M9)

  adapters/                            NHÀ CUNG CẤP MÔ HÌNH
    ai-provider.adapter.ts       118   đọc danh sách mô hình, gửi thử 5 token, đọc lỗi nhà cung cấp
    ai-chat-model.adapter.ts     114   dựng chat model qua LangChain
    ai-providers.constants.ts    142   danh mục nhà cung cấp (AI-14)

  test/
    unit/  ai-router, ai-suggestions, pseudonymizer, ai-memory, ai-automation, ai-chat-model, ai-providers
    e2e/   settings, chat, crm-context, crm-context-reader-role, memory, automation
```

Khác với bản thiết kế trước của mục này:

- **Không có file `.port.ts`, `.fake.ts`.** Lớp adapter (`AiProviderClient`, `AiModelFactory`) chính là token để NestJS tiêm, và test thay nó bằng bản giả qua `overrideProvider`; bản giả nằm ở `backend/test/support/scripted-chat-model.ts`. Tách thêm một interface không làm test dễ hơn nên chưa làm. Module khác cần cổng ra hệ thống ngoài thì theo cùng cách, và chỉ viết `.port.ts` khi có từ hai bản cài đặt thật trở lên.
- **`suggestions/` là thư mục riêng** (thiết kế trước để trong `chat/`), để `chat/` không quá 12 file.
- **Tùy chọn của người dùng nằm trong `chat/`**, không thành thư mục riêng, vì route đi chung controller với hội thoại và đã có e2e trong `chat.e2e-spec.ts`.
- **Hai truy vấn chọn việc tự động nằm ở `crm-context/`.** `crm_ai` không được đọc `leads.assigned_at` hay bảng `policies`, nên hai truy vấn này dùng kết nối của GA; chúng chỉ trả id và ngày, còn nội dung trợ lý đọc sau đó vẫn đi qua `crm_ai` (mục 6.3).
- **Giữ khóa chạy nền** (`job_locks`) là hàm chung `core/persistence/job-lock.ts`, vì bảng thuộc `core`. `ai`, `chat` và `work` (vòng nhắc việc, từ G4) đều dùng hàm chung này; không module nào còn tự viết câu SQL trên `job_locks`.
- Tên lớp đổi: `AiChatService` tách thành `AiConversationsService`, `AiTurnService`, `AiAnswerService`, `AiSummaryService`, `AiPreferencesService`, `AiSuggestionsService`; `AiAutomationService` chỉ còn công tắc, vòng chạy là `AiAutomationJob`; khóa nhà cung cấp tách khỏi `AiSettingsService` thành `AiKeysService`; hạn mức thành `AiBudgetService`. Route và dữ liệu trả về không đổi.

## 9. Danh mục module và sơ đồ tách

Mỗi bảng dưới đây là định nghĩa của module: nghiệp vụ nào, làm gì, lấy từ file nào hiện có. Tên hàm là tên trong code ngày 01/12/2026.

### 9.1 `leads` (đã chuyển, G3 ngày 02/12/2026)

Trước G3: 12 file nằm ngang hàng (6.199 dòng), `leads.service.ts` 2.789 dòng làm hầu hết mọi việc, SQL rải trong 4 service, kế hoạch nhập lead nằm ở `imports/lead-plan.ts` (gây vòng leads ↔ imports). Sau G3: 8 thư mục nghiệp vụ, `shared/`, 58 file code (8.463 dòng, nhiều hơn vì mỗi câu SQL thành một hàm có tên và mỗi service khai báo phần phụ thuộc riêng); file lớn nhất 369 dòng; mọi câu SQL và lời gọi repository nằm trong `.queries.ts`; 4 hàm trên 100 dòng còn lại đã tách ở G5 (xem cuối mục). Route, dữ liệu gửi và nhận, câu SQL và bảng không đổi.

| Thư mục | Nghiệp vụ | Quy tắc đặc tả |
|---|---|---|
| `shared/` | Entity; ai thấy, ai làm, ai thấy số điện thoại; mã giai đoạn, nhu cầu, trạng thái; SQL trên bảng của module khác; mặt tiền dạng service cho module khác | LEAD-6, LEAD-7, LEAD-29, PDP-3, CUS-4 |
| `pipeline/` | Hồ sơ lead: thêm (tay, form công khai), xem chi tiết, sửa, chuyển giai đoạn | LEAD-1 đến LEAD-3, LEAD-8, LEAD-11, LEAD-13 đến LEAD-15, LEAD-17, LEAD-19, LEAD-20, LEAD-25, LEAD-28, LEAD-31, LEAD-32, CMP-4, TENANT-5 |
| `list/` | Danh sách, kanban, chọn tất cả theo bộ lọc, số trên tab, giá trị bộ lọc | LEAD-19, LEAD-24, LEAD-29, LEAD-35 đến LEAD-38 |
| `assignment/` | Phân công, trả lead về kho, lead của người đã nghỉ | LEAD-9, LEAD-21 đến LEAD-23, AGT-7, câu 12e |
| `activity/` | Ghi chú, liên hệ, góp ý (@nhắc tên), việc cần làm trên lead | NOTE-2, NOTE-4, NOTE-8, CMT-1, CMT-2, CMT-5, LEAD-18, TASK-2 |
| `care/` | Ghi nhận chăm sóc: loại, kết quả, ngày hẹn lại, đúng hẹn / trễ; lead quá hẹn chưa cập nhật (22/12/2026); cập nhật lead và việc hẹn trong cùng giao dịch (quyết định 17/12/2026) | NOTE-2, LEAD-18, TASK-2 |
| `supporters/` | Người hỗ trợ và yêu cầu hỗ trợ / xin rời | Quyết định 26/11 và 29/11/2026 |
| `removal/` | Thùng rác, xóa theo PDP-6, khôi phục, gộp lead, dọn sau 30 ngày | LEAD-40, LEAD-41, PDP-6 |
| `options/` | Danh mục lead (nhu cầu, trạng thái, nguồn...) | OPT-2 đến OPT-5, OPT-8 đến OPT-10, OPT-12, OPT-13 |
| `import/` | Kế hoạch và ghi lead từ file | IMP-24 đến IMP-29, NOTE-7, mục 12.4 |
| `export/` | Tải danh sách lead theo bộ lọc thành file 11 cột của mẫu (03/12/2026) | PDP-3, PDP-8, quyết định 03/12/2026 |

Từng file và việc của nó (số dòng ngày 02/12/2026):

```text
modules/leads/
  leads.module.ts               95   7 controller (thứ tự có chủ ý, xem dưới), 24 provider; 14
                                       provider module khác tiêm nằm trong hằng `EXPORTED`
  leads.api.ts                  88   mặt tiền: các service module khác tiêm (LeadAccess,
                                       LeadDetailService, LeadListService, LeadCreateService...),
                                       entity, quy tắc, DTO, kế hoạch nhập lead

  shared/
    lead.entities.ts             220   entity (lead, lịch sử, người hỗ trợ, ghi chú, góp ý, danh mục);
                                       `Campaign`, `CampaignMember`, `Task` về chủ bảng ở G6
    lead.access.ts               261   LeadAccess: scopeOf, manages, assignLine, visible, inReach,
                                       canWork, seesPhone, phoneFor, requireVisible / Workable /
                                       Assignee / Contributor, seesNotes, seesLead, phoneConflict
    lead.rules.ts                238   mã giai đoạn / nhu cầu / trạng thái, stageFor, che số, khóa so
                                       số với Success, quá hạn, đọc nhãn trong file, canLinkLead
    lead.queries.ts              113   lead còn sống, giới hạn theo phạm vi (LEAD-6), ghi lead, lịch sử
    lead-tasks.queries.ts              G6: thành `work/shared/task-store.queries.ts` (mục 12.5)
    lead-campaigns.queries.ts          G6: thành `campaigns/shared/campaign-store.queries.ts`
    lead-people.queries.ts        74   việc của người đã nghỉ (cột công bố của `users`, `agents`), số
                                       lead mở theo mã đại lý cho `users`
    lead-reassign.service.ts      36   hook onReassign: `clients` đăng ký, assignment / import /
                                       removal báo (mục 6.2)
    lead-deadline.service.ts      25   hạn liên hệ của GA (LEAD-29)
    lead-input.constants.ts        6   định dạng mã sản phẩm, tỉnh, xã cho DTO
    leads.service.ts                   G6: đã xóa (mặt tiền chuyển tiếp; nơi gọi tiêm thẳng service
                                       của nghiệp vụ, mục 12.5)

  pipeline/                            HỒ SƠ LEAD
    leads.controller.ts           73   POST /leads, GET /leads/:id, PATCH /leads/:id
    lead.dto.ts                  275   thêm lead, sửa lead
    lead-create.service.ts       287   thêm bằng tay (LEAD-2, LEAD-3), từ form công khai (CMP-4)
    lead-detail.service.ts       391   trang chi tiết; assertVisible cho module khác
    lead-update.service.ts       369   sửa lead, giai đoạn, nhu cầu, trạng thái
    lead-update.rules.ts         125   phần thuần của việc sửa: ghi thay đổi kèm lịch sử, giai đoạn
                                       sau khi sửa, lý do trả lead về kho
    lead-pipeline.queries.ts      97   ghi lead, đánh dấu đã xem, đọc ghi chú / góp ý / lịch sử
    lead-handover.rules.ts        75   lịch sử phụ trách (LEAD-28)

  list/                                DANH SÁCH
    lead-list.controller.ts       71   GET /leads, /leads/ids, /leads/board, /leads/counts, /leads/facets
    lead-list.dto.ts             142   bộ lọc
    lead-list.service.ts         217   danh sách, kanban, chọn tất cả, dòng của danh sách
    lead-counts.service.ts        97   số trên tab, giá trị bộ lọc, số lead quá hạn
    lead-list.queries.ts         250   bộ lọc và thứ tự (LEAD-35, LEAD-38), đếm, phân trang

  assignment/                          PHÂN CÔNG
    lead-assignment.controller.ts 63   POST /leads/assign, GET /leads/assignees, GET /leads/departed
    lead-assignment.dto.ts        40
    lead-assignment.service.ts   256   assign, assignMany, assignees
    lead-release.service.ts      138   trả lead về kho, vòng chạy hằng ngày, lead tự khai thác bị khóa
    departed-leads.service.ts     66   lead và khách của người đã nghỉ
    lead-assignment.queries.ts    73
    lead-assignment.rules.ts      16   thông báo "được giao lead"

  activity/                            GHI CHÚ, GÓP Ý, VIỆC
    lead-activity.controller.ts  159   /leads/:id/notes, /activities, /comments, /mentionable, /tasks
    lead-activity.dto.ts         134
    lead-notes.service.ts        217   ghi chú, liên hệ, sửa / xóa trong 24 giờ
    lead-comments.service.ts     130   góp ý, người được nhắc tên
    lead-tasks.service.ts         92   việc cần làm trên lead
    lead-activity.queries.ts      47

  supporters/                          NGƯỜI HỖ TRỢ
    lead-supporters.controller.ts 100  /leads/:id/supporters..., /leads/:id/support-requests
    lead-supporters.dto.ts        22
    lead-supporters.service.ts   271   xem, thêm, bỏ người hỗ trợ; duyệt xin rời
    support-requests.service.ts  182   yêu cầu người hỗ trợ, xin rời, trả lời yêu cầu khi thêm
    lead-supporters.queries.ts    91   `lead_supporters`

  removal/                             XÓA, GỘP
    lead-removal.controller.ts    99   GET /leads/deleted, POST /leads/merge, DELETE /leads/:id,
                                       POST /leads/:id/restore
    lead-removal.dto.ts           33
    lead-removal.service.ts      194   xóa mềm, xóa PDP-6, khôi phục, thùng rác, dọn sau 30 ngày
    lead-merge.service.ts        104   gộp hai lead
    lead-merge.rules.ts           57   lead giữ lại lấy gì từ lead bị gộp
    lead-removal.queries.ts      201
    lead-purge.job.ts             41   (G7 bước 5) LeadPurgeJob: 03:15 mỗi đêm, queue `maintenance`, dọn thùng
                                       rác của mọi GA đang hoạt động (LEAD-40, gọi `purge`)

  options/                             DANH MỤC LEAD
    lead-options.controller.ts   127   /lead-options
    lead-options.dto.ts          185
    lead-options.service.ts      280   đọc danh mục, giá trị dùng được không, nguồn từ form và file
    lead-options-editor.service.ts 240 Chủ GA thêm, thêm nhiều, sửa, xóa
    lead-options.queries.ts      175
    lead-options.constants.ts     43   giá trị mặc định (OPT-2), giới hạn

  import/                              NHẬP LEAD TỪ FILE
    lead-import-plan.rules.ts    371   kế hoạch một sheet lead (từ `imports/lead-plan.ts`)
    lead-import-values.rules.ts   82   giá trị một dòng file đưa vào lead: cột chép thẳng, nhu cầu,
                                       trạng thái, giai đoạn và lịch sử của chúng
    lead-import.service.ts       250   ghi kế hoạch trong transaction của lần nhập
    lead-import-rows.rules.ts    181   các dòng một lần ghi tạo ra: lead, lịch sử, ghi chú, việc
    lead-import.queries.ts        71

  test/
    unit/  lead-rules, lead-import-plan
    e2e/   pipeline, list-board, activity-notes, assignment-line, assignment-release,
           assignment-departed, supporters, removal, options, options-bulk, import
```

Khác với bản thiết kế trước của mục này:

- **`LeadsService` vẫn còn sau G3, ở `shared/leads.service.ts`, nhưng chỉ là mặt tiền.** Sáu module khác (`ai`, `assignments`, `campaigns`, `clients`, `imports`, `work`) tiêm `LeadsService` (gọi `create`, `detail`, `list`, `assign`, `workable`, `onReassign`, `applyImportPlan`...). Mỗi hàm của nó chỉ chuyển sang service của nghiệp vụ, nên G3 không phải sửa module nào khác ngoài dòng import. **Đã xóa ở G6** (mục 12.5): nơi gọi tiêm thẳng `LeadAccess`, `LeadDetailService`, `LeadListService`, `LeadCreateService`, `LeadCountsService`, `LeadDeadlineService`, `LeadReleaseService`, `LeadImportService`, `LeadReassignService`.
- **Quy tắc dùng chung nằm ở `shared/lead.rules.ts`**, không tách thành `pipeline/lead-stage.rules.ts` và `lead.constants.ts`. `clients` và `imports` import thẳng file này (hai module trên vòng phụ thuộc, mục 12.1); tách ra thì mỗi file của họ phải import thêm một file, nợ `cross-module` tăng. Chỉ lịch sử phụ trách (LEAD-28) tách ra `pipeline/lead-handover.rules.ts`.
- **`lead.access.ts` là một class tiêm được (`LeadAccess`)**, vì nó cần `AccessService` và `AgentsService`. Câu SQL về phạm vi (`withinView`, `SUPPORTED_BY_VIEWER`) nằm ở `shared/lead.queries.ts`, vì test kiến trúc chỉ cho SQL trong `.queries.ts`.
- **SQL trên bảng của module khác gom vào ba file của `shared/`** theo module sở hữu (`lead-tasks`, `lead-campaigns`, `lead-people`), cộng phần `assignment_requests` trong `supporters/lead-supporters.queries.ts`. G6 thay mỗi file bằng hàm của module sở hữu. Nợ `foreign-read` của leads 8 → 7, `foreign-write` 5 → 3.
- **Hook `onReassign` và hạn liên hệ là hai service nhỏ trong `shared/`** (`LeadReassignService`, `LeadDeadlineService`), vì phân công, nhập file, xóa và gộp đều cần.
- **`options/` chia theo người dùng**: `LeadOptionsService` cho phần cả CRM đọc (danh sách, kiểm tra giá trị, nguồn), `LeadOptionsEditorService` cho phần Chủ GA sửa. Thiết kế trước tách `lead-sources.service.ts`; chia theo người đọc / người sửa thì module khác (imports, reports, dữ liệu test) không phải đổi.
- **Không có `lead.view.ts`, `lead-purge.job.ts`, `lead-board.service.ts`.** Phần dựng trang chi tiết vẫn ở `LeadDetailService` (G5 tách `detail` thành các hàm riêng trong cùng file, xem dưới). Vòng dọn thùng rác do `work/reminders.service.ts` chạy, gọi `LeadRemovalService.purge`; file `.job.ts` làm khi chuyển `work` (G4). Kanban ở chung `lead-list.service.ts` với danh sách vì cùng bộ lọc; số trên tab sang `lead-counts.service.ts`.
- **`PlanIssue` khai báo lại trong `import/lead-import-plan.rules.ts`** (cùng hình dạng với `imports/agent-plan.ts`), để kế hoạch nhập lead không import ngược `imports`. Nhờ đó hết cạnh leads → imports (hết một mục `layer`, một mục `module-cycle`). `imports.api.ts` thôi xuất `rowInstant`, `LeadPlan`, `ExistingLead`; `leads.api.ts` xuất thay.
- **`ProductsService` và `ProductsModule` import qua `products.api.ts`** (trước là import thẳng file bên trong). Đã kiểm: app khởi động bình thường (test tích hợp, máy chủ dev).
- **Thứ tự controller trong `leads.module.ts` có chủ ý**: `LeadListController`, `LeadRemovalController`, `LeadAssignmentController` đứng trước `LeadsController`, để Express khớp `leads/board`, `leads/deleted`, `leads/departed`... trước `leads/:id`.
- **Tài liệu OpenAPI**: đường dẫn, tham số, schema, mô tả giống hệt trước; chỉ `operationId` đổi theo tên controller mới (ví dụ `LeadsController_list_v1` thành `LeadListController_list_v1`), như ở G2.
- **Bộ e2e `lead-board` tách làm hai**: `list-board` (kanban) và `activity-notes` (sửa, xóa ghi chú), để mỗi thư mục có controller có bộ e2e mang tên nó. Không đổi một kỳ vọng nào.
- **G5 (02/12/2026): bốn hàm dài đã tách thành từng bước có tên**, không đổi hành vi (cùng câu lệnh, cùng thứ tự, cùng SQL, cùng transaction và audit):
  - `update` 310 → 49 dòng: `applyContact` (tên, số điện thoại, tỉnh / xã), `applyOrigin` (sản phẩm, đồng ý, nguồn, chiến dịch), `checkStageTarget`, `applyClassification` (nhu cầu, trạng thái), `applyNumbers` (số hồ sơ, số hợp đồng, LEAD-11), `applyStage`, `applyNextAction`, `saveChanges`; phần thuần (`editLead`, `stageAfter`, `releaseReasonOf`) ở `lead-update.rules.ts` mới.
  - `detail` 232 → 57 dòng: `loadActivity`, `loadPeople`, `leadFields`, `activityView`, `handovers`, `permissions`, cùng file.
  - `applyImportPlan` 249 → 64 dòng: `matchSources` (trước 22/12/2026 là `registerSources`), `linkProducts`, `linkProvinces`, `writeRows` cùng file; dựng dòng lead và dòng đi kèm (`addLeadRow`, `addFollowUpRows`) ở `lead-import-rows.rules.ts` mới.
  - `planLeads` 181 → 58 dòng: `resolveAssignee`, `planUpdate`, `planInsert` cùng file; `copied` và `classificationChange` ở `lead-import-values.rules.ts` mới (để file kế hoạch dưới 400 dòng).
- Còn lại cho bước sau: cạnh leads → assignments (`assignment-requests.ts`), leads → clients (`PRODUCT_KEY`) và leads → products vẫn nằm trên vòng (2) của mục 12.1.
- **Bổ sung 22/12/2026 (tag khách trong tin nhắn):** thư mục `tag/` (`lead-tag.service.ts`, `lead-tag.queries.ts`): tìm lead để tag và đọc thẻ lead theo quyền người xem, `chat` gọi qua `leads.api.ts`. Phần tìm theo tên, số điện thoại của danh sách tách sang `shared/lead-search.queries.ts` để hai nơi dùng chung một điều kiện PDP-3.

### 9.2 `clients` (đã chuyển, G3 ngày 02/12/2026)

Trước bước này: 22 file nằm ngang hàng và một thư mục `infrastructure/` (6.770 dòng); ba service trên 900 dòng (`client-editor.service.ts` 1.053, `clients.service.ts` 1.020, `client-care.service.ts` 904), SQL rải trong 6 service, kế hoạch nhập file Success nằm ở `imports/success-plan.ts` (gây vòng clients ↔ imports). Sau bước này: 10 thư mục nghiệp vụ, `shared/`, 70 file code (9.441 dòng, gồm cả 806 dòng kế hoạch Success chuyển từ `imports` sang; nhiều hơn vì mỗi câu SQL thành một hàm có tên); file lớn nhất ngoài kế hoạch Success là 348 dòng; mọi câu SQL và lời gọi repository nằm trong `.queries.ts`; 3 hàm trên 100 dòng còn lại và file kế hoạch Success quá dài đã tách ở G5 (xem cuối mục). Route, dữ liệu gửi và nhận, câu SQL và bảng không đổi.

| Thư mục | Nghiệp vụ | Quy tắc đặc tả |
|---|---|---|
| `shared/` | Entity; ai thấy khách, ai thấy số điện thoại, ai sửa được, khách thành của ai khi nhập tay; tính lại liên kết đại lý; mã và danh sách; mặt tiền dạng service cho module khác | CUS-4 đến CUS-6, CUS-8, MAN-3, POL-2, DATA-2 |
| `list/` | Danh sách khách, tab tín hiệu và số trên tab | CUS-7, CUS-14, SIG-1 |
| `contracts/` | Bảng hợp đồng (mỗi dòng một hợp đồng, 28 cột của file mẫu), tải về và file mẫu (03/12/2026) | CUS-8, PDP-3, PDP-8, quyết định 03/12/2026 |
| `profile/` | Thêm khách bằng tay trên một hợp đồng, sửa khách, trang chi tiết khách | MAN-1 đến MAN-8, CUS-9, CUS-15 |
| `policies/` | Hợp đồng nhập tay: thêm, sửa, xóa; xem địa chỉ liên hệ (có audit); hợp đồng trên trang sản phẩm | POL-1 đến POL-7, PRD-1 đến PRD-4, TENANT-5 |
| `assignment/` | Phân công khách hàng, yêu cầu Chủ GA duyệt | ASG-1 đến ASG-7, NTF-2 |
| `care/` | Quyền lợi, cơ hội chăm sóc, lịch sử thay đổi, ghi chú và liên hệ, góp ý | COV-1 đến COV-5, mục 10.11, NOTE-1, NOTE-2, NOTE-5, CMT-5 |
| `family/` | Gia đình và người thân, tạo lead từ người thân | FAM-1 đến FAM-8 |
| `records/` | Sổ chăm sóc và giới thiệu | Quyết định 26/11/2026 |
| `lead-link/` | Liên kết lead - khách, gợi ý khách, tự chuyển giai đoạn lead sau nhập | LEAD-32 đến LEAD-34 |
| `sheet-sync/` | Google Sheet giao hợp đồng, khách cho tư vấn viên khác: chờ Giám đốc GA xác nhận (24/12/2026) | IMP-16, CUS-4 |
| `success-import/` | Kế hoạch các sheet 02-05 của file Success và việc ghi kế hoạch đó | IMP-3, IMP-21, MAN-8, CUS-1, CUS-3, CUS-4 |
| `programs/` | Danh mục chương trình bảo hiểm của GA | PRG-2 đến PRG-5, PRG-8 |

Từng file và việc của nó (số dòng ngày 02/12/2026):

```text
modules/clients/
  clients.module.ts             99   9 controller (thứ tự có chủ ý, xem dưới), 23 provider
  clients.api.ts                72   mặt tiền: ClientAccess, ClientListService, ClientDetailService,
                                       ClientLinksService, SuccessImportService, LeadLinkService,
                                       entity, mã và danh sách, tín hiệu, kế hoạch Success

  shared/
    client.entities.ts           278   entity (khách, hợp đồng, hồ sơ, gia đình, chương trình, sổ
                                       chăm sóc, giới thiệu, lịch sử thay đổi)
    client.access.ts             146   ClientAccess: scopeOf, reach (CUS-5), phoneOf, visibleTo,
                                       seenClient, ownedClient (CUS-6), resolveAgent (MAN-3, POL-2)
    client.queries.ts            168   điều kiện phạm vi (clientsSeen, policiesSeen), truy vấn gốc trên
                                       clients / policies / applications, hợp đồng thấy được, người
                                       trên hợp đồng, ghi lịch sử thay đổi
    client.rules.ts              190   ngày sinh, dòng sản phẩm nhập tay, xóa được không (POL-7), dấu
                                       "Nhập tay", người trên hợp đồng, số tiền bảo hiểm chính, hôm nay
                                       ở Việt Nam, dòng lịch sử
    client-links.rules.ts         84   liên kết đại lý suy ra (CUS-4), hợp đồng đang hiệu lực
    client-links.service.ts       52   tính lại liên kết đại lý của khách (recomputeLinks)
    client-links.queries.ts       57   SQL của việc tính lại (người phụ trách lead đã liên kết lấy qua
                                       `leads.api.ts`)
    client.constants.ts           82   danh sách Success, vai trò trên hợp đồng, nguồn liên kết, mã
    clients.service.ts                 G6: đã xóa (mặt tiền chuyển tiếp, mục 12.5)
    client-editor.service.ts           G6: đã xóa (mặt tiền chuyển tiếp, mục 12.5)

  list/                                DANH SÁCH
    client-list.controller.ts     45   GET /clients, GET /clients/counts
    client-list.dto.ts            53   bộ lọc
    client-list.service.ts       154   danh sách, số trên tab, signalClause (reports dùng cho R7)
    client-list.queries.ts       149   "Khách hàng của" (CUS-7), tìm kiếm (CUS-14), tab tín hiệu, trang
    client-list.view.ts           69   một dòng của danh sách

  profile/                             HỒ SƠ KHÁCH
    client-profile.controller.ts 104   POST /clients, GET /clients/:clientId, PATCH /clients/:clientId
    client.dto.ts                122   trường của khách, thêm khách trên hợp đồng
    client-profile.service.ts    306   thêm khách (MAN-1 đến MAN-3, MAN-7), sửa khách (MAN-6)
    client-detail.service.ts     116   trang chi tiết, audit VIEW_CLIENT (CUS-9)
    client.view.ts               212   dựng trang chi tiết: khách, hợp đồng, dòng sản phẩm, hồ sơ
    client-profile.rules.ts       57   khách mới vào hợp đồng với vai trò nào (CUS-11, PRD-3)
    client-profile.queries.ts     80

  policies/                            HỢP ĐỒNG NHẬP TAY
    client-policies.controller.ts 118  /clients/:clientId/policies, .../:policyNo, .../contact-address
    policy.dto.ts                235   trường hợp đồng, dòng sản phẩm
    policy-create.service.ts     142   thêm hợp đồng; insertPolicy (hồ sơ khách dùng khi số HĐ mới)
    policy-update.service.ts     141   sửa (POL-4), xóa (POL-7)
    policy-builder.service.ts    157   từ form ra giá trị lưu: sản phẩm trong danh mục, người được BH
    policy-contact.service.ts     61   xem địa chỉ liên hệ, có audit
    product-policies.service.ts   83   hợp đồng có một sản phẩm, đăng ký vào trang sản phẩm (mục 6.2)
    policy.rules.ts              105   viết lại liên kết PO / LI, lịch sử thay đổi của hợp đồng
    policy.queries.ts            100

  assignment/                          PHÂN CÔNG
    client-assignment.controller.ts 38 POST /clients/assign
    client-assignment.dto.ts      33
    client-assignment.service.ts 200   giao ngay (Chủ GA) hoặc tạo yêu cầu duyệt; báo cho đại lý
    client-assignment.queries.ts  35

  care/                                CHĂM SÓC
    client-care.controller.ts     97   /clients/:clientId/notes, /activities, /comments, /mentionable
    client-insights.service.ts   192   gia đình, quyền lợi, tín hiệu, ghi chú, góp ý, lịch sử trên trang
                                       khách
    client-insights.view.ts       41   ghi chú, góp ý, lịch sử trong response của trang khách
    family-tab.rules.ts          138   tab gia đình: người trên hợp đồng, quan hệ đã ghi, hợp đồng chung
                                       (FAM-1, FAM-3, FAM-5, FAM-7)
    client-notes.service.ts       69   ghi chú, liên hệ (NOTE-2: không ghi trước giờ)
    client-comments.service.ts   130   góp ý, người được nhắc tên
    coverage.rules.ts            181   nhóm quyền lợi (COV-3), ai được bảo hiểm, bảng quyền lợi
    care-signals.rules.ts        186   cơ hội chăm sóc (mục 10.11), tab của danh sách (SIG-1)
    care.queries.ts              119   ghi chú, góp ý, lịch sử (tên file nhập qua ImportFilesService,
                                       tên người qua `users.api.ts`)

  family/                              GIA ĐÌNH
    client-family.controller.ts  110   /clients/:clientId/family...
    family.dto.ts                157
    client-family.service.ts     319   thêm, sửa, xóa quan hệ; tạo hoặc gắn lead cho người thân
    family.rules.ts               47   quan hệ ngược (FAM-2), viết hoa tên (FAM-5), một dòng gia đình
    family.queries.ts            138

  records/                             SỔ CHĂM SÓC, GIỚI THIỆU
    client-records.controller.ts 129   /clients/:clientId/care-records..., /referrals...
    client-records.dto.ts        135
    client-records.service.ts    348   đọc, thêm, sửa, xóa mục chăm sóc và lượt giới thiệu
    client-records.rules.ts       74
    client-records.queries.ts    101

  lead-link/                           LIÊN KẾT LEAD - KHÁCH
    lead-links.controller.ts      92   /leads/:id/link-suggestions, /leads/:id/link
    lead-link.dto.ts              46
    lead-link.service.ts         332   liên kết, hủy liên kết, hook onReassign, chuyển giai đoạn sau nhập
                                       (LEAD-33), lead của khách (LEAD-34)
    lead-link-suggestions.service.ts 78 gợi ý khách cho một lead
    lead-link.rules.ts           144   điểm gợi ý, giai đoạn theo dữ liệu Success
    lead-link.queries.ts         162   phạm vi và điều kiện gợi ý; hồ sơ, hợp đồng
    link-suggestions.queries.ts   43   chỉ một câu: khách được gợi ý, `NOT EXISTS` trên `leads` (ngoại
                                       lệ có tên, mục 6.3 quy tắc 3)

  success-import/                      NHẬP FILE SUCCESS
    success-plan.rules.ts        258   kế hoạch sheet 02-05 (từ `imports/success-plan.ts`): thứ tự các sheet,
                                       05_Applications, 02_Clients, khách tự tạo (CUS-1)
    success-plan-context.rules.ts 102  trạng thái chung của kế hoạch, báo lỗi theo dòng, lịch sử thay
                                       đổi (IMP-21)
    policy-plan.rules.ts         299   03_Policies: tỉ lệ chia, đại lý, đại lý phục vụ, PO / LI
                                       (IMP-15 đến IMP-19, CUS-11, CUS-12)
    product-plan.rules.ts        155   04_Policy_Products (PRD-5, PRD-6)
    success-plan.types.ts        213   kiểu dòng của file, kiểu kế hoạch, PlanIssue
    success-import.service.ts    188   ghi kế hoạch trong transaction của lần nhập; idsOfCodes
    success-import.rules.ts       95   ai được nhắc tên trên hợp đồng, dòng hợp đồng / hồ sơ theo id
    success-import.queries.ts    100

  programs/                            CHƯƠNG TRÌNH BẢO HIỂM
    programs.controller.ts        93   /programs
    programs.dto.ts               80
    programs.service.ts          221
    program.view.ts               12
    programs.queries.ts           92

  test/
    unit/  client-insights, client-records, client-rules, lead-link, success-plan
    e2e/   list-visibility, profile, programs, policies-delete, policies-details, assignment, family,
           care-notes, records, lead-link
```

Khác với bản thiết kế trước của mục này:

- **Hai mặt tiền dạng service ở `shared/`** sau G3: `ClientsService` (ai, reports, imports gọi `detail`, `list`, `visibleTo`, `signalClause`, `applyImport`, `idsOfCodes`, `recomputeLinks`) và `ClientEditorService` (work gọi `ownedClient`, assignments gọi `assign`). Mỗi hàm chỉ chuyển sang service của nghiệp vụ, nên module khác chỉ đổi dòng import. **Đã xóa ở G6** (mục 12.5): nơi gọi tiêm thẳng `ClientAccess`, `ClientListService`, `ClientDetailService`, `ClientLinksService`, `SuccessImportService`.
- **Tính lại liên kết đại lý ở `shared/client-links.service.ts`**, không ở `success-import/` như thiết kế trước, vì thêm khách, thêm / sửa / xóa hợp đồng, phân công, liên kết lead và nhập file đều gọi nó.
- **`client.access.ts` là class tiêm được (`ClientAccess`)**, vì cần `TenantDb` và `AgentsService`. Điều kiện SQL về phạm vi (`clientsSeen`, `policiesSeen`) nằm ở `shared/client.queries.ts`, vì test kiến trúc chỉ cho SQL trong `.queries.ts`. `resolveAgent` (khách / hợp đồng nhập tay thành của đại lý nào) cũng nằm ở đây vì là quyết định "ai được làm gì".
- **Quy tắc dùng chung giữ trong một file `shared/client.rules.ts`** (gồm cả dòng sản phẩm nhập tay và POL-7), không tách `policy.rules.ts` theo thiết kế trước: trang khách, danh sách và hợp đồng đều dùng, và bộ test `client-rules.spec.ts` đi nguyên. `policies/policy.rules.ts` chỉ giữ phần riêng của việc sửa hợp đồng.
- **Xem địa chỉ liên hệ nằm ở `policies/`**, không ở `profile/`: route là `/clients/:clientId/policies/:policyNo/contact-address` và bộ e2e của nó là `policies-details`.
- **`client-insights.ts` (368 dòng) tách ba**: `care/coverage.rules.ts`, `care/care-signals.rules.ts`, `family/family.rules.ts` (quan hệ, viết hoa tên, kiểu một dòng gia đình). `POLICY_ROLES` chuyển từ DTO sang `shared/client.constants.ts` để `.rules.ts` dùng được.
- **Sổ chăm sóc và giới thiệu vẫn là một service** (`client-records.service.ts`, 348 dòng sau khi SQL ra `.queries.ts`), không tách `care-records` / `referrals`: dưới trần, hai phần dùng chung kiểm tra quyền và audit.
- **`imports/activity-plan.ts` ở lại `imports`.** Bảng `success_activities` thuộc `clients` nhưng entity và phần ghi vẫn ở `imports/infrastructure/import.entities.ts` và `imports.service.ts`; chuyển riêng kế hoạch sang thì `clients` phải import kiểu của `imports`, vòng clients → imports quay lại. Chuyển cùng entity khi tái cấu trúc `imports`. `imports/success-cells.ts` cũng ở lại: nó đọc ô bằng `imports/cells.ts` và mẫu cột của `templates.ts` (mục 9.3, `parsing/`).
- **`PlanIssue` khai báo lại trong `success-import/success-plan.types.ts`** (cùng hình dạng với `imports/agent-plan.ts`), như `leads` đã làm. Nhờ đó `clients` không còn import `imports`: hết cạnh clients → imports (một mục `layer`), và `imports` ra khỏi vòng (2) (ba mục `module-cycle`). `imports.api.ts` thôi xuất `refId`, `SuccessPlan`; `clients.api.ts` xuất kế hoạch Success thay.
- **`imports` gọi `clients` qua `clients.api.ts`** (trước là import thẳng `clients.service.ts`, entity, `lead-link.service.ts`, `client.constants.ts`), vì `imports` không còn trên vòng. **`clients` gọi `products` qua `products.api.ts`** (`ProductsService`, `ProductsModule`, `toProductView`), như `leads`. Đã kiểm: app khởi động bình thường (máy chủ dev, test tích hợp).
- **Trang sản phẩm `/products` chuyển về `products/catalog/products.controller.ts`.** Phần hợp đồng có sản phẩm đọc bảng của `clients`, nên `products` khai báo điểm móc `ProductCatalogService.onProductPage` và `clients/policies/product-policies.service.ts` đăng ký lúc khởi động (mục 6.2); `products` không import `clients`. Danh sách sản phẩm ra khỏi controller vào `ProductCatalogService.shown` (hết một mục `kind-import`).
- **Thứ tự controller trong `clients.module.ts` có chủ ý**: `ClientListController` đứng trước `ClientProfileController`, để Express khớp `GET /clients/counts` trước `GET /clients/:clientId`.
- **Tài liệu OpenAPI**: 171 đường dẫn, 216 thao tác, tham số, schema, mô tả giống hệt trước; chỉ `operationId` của 18 route đổi theo tên controller mới (ví dụ `ClientsController_list_v1` thành `ClientListController_list_v1`). Route sản phẩm, liên kết lead, sổ chăm sóc, chương trình giữ tên controller cũ.
- **Hai bộ e2e tách theo khối `describe`**, không đổi kỳ vọng nào: `manual-clients` thành `profile` và `programs` (khối danh mục chương trình), `client-care` thành `family` (gia đình, quyền lợi, tín hiệu, vì các test sau dùng quan hệ gia đình test trước tạo) và `care-notes`. Bộ `clients` thành `list-visibility` vì phần lớn kiểm tra ai thấy khách nào trong danh sách sau khi nhập file. `success-plan.spec.ts` chuyển sang `clients/test/unit` cùng kế hoạch, vẫn kiểm cả phần đọc ô của `imports/success-cells.ts`.
- Hàm tách cơ học, không đổi logic: `list` (dòng danh sách ra `client-list.view.ts`), `detail` (phần dựng trang ra `client.view.ts`), `create` (kiểm tra hợp đồng, kiểm tra trùng người, vào hợp đồng), `updatePolicy` (viết lại liên kết, lịch sử), `assign` (yêu cầu duyệt, báo đại lý), `applyImport` (ghi khách, dòng hợp đồng / hồ sơ), `link` (SQL ra `.queries.ts`). Bỏ một hàm `todayInVietnam` không ai gọi trong `client-editor.service.ts` cũ.
- **G5 (02/12/2026): ba hàm dài đã tách thành từng bước có tên**, không đổi hành vi (cùng câu lệnh, cùng thứ tự, cùng truy vấn; lỗi và cảnh báo của file nhập ra theo đúng thứ tự cũ):
  - `planSuccess` 485 → 54 dòng: chỉ còn thứ tự các sheet (03, 04, 05, 02) và khách tự tạo. Mỗi sheet một hàm: `planPolicies` (`policy-plan.rules.ts` mới: `acceptedPolicyRows`, `checkSplits`, `planPolicy`, `policyStateOf`, `applyPolicyFields`, `joinAgents`, `chooseServicing`, `setRole`), `planProducts` (`product-plan.rules.ts` mới: `planProduct`, `policyOfProduct`, `applyProduct`), `planApplications`, `planClients` (`clientsSheetLink`), `planImplicitClients` cùng file. Trạng thái chung (`PlanContext`), `reporter` và `recordChange` ở `success-plan-context.rules.ts` mới. `success-plan.rules.ts` từ 595 xuống 258 dòng, vẫn xuất `agentsText` như trước.
  - `insights` 233 → 64 dòng: `familyOf` (tab gia đình) và `coverageOf` (bảng quyền lợi) cùng file; phần thuần của tab gia đình (`peopleOnPolicies`, `familyEntries`, `completeEntries`) ở `family-tab.rules.ts` mới; ghi chú, góp ý, lịch sử trong response ở `client-insights.view.ts` mới.
  - `signals` 101 → 52 dòng: tín hiệu của một hợp đồng ra `policySignals`, cùng file.
- Còn lại cho bước sau: cạnh clients ↔ leads, clients ↔ assignments, clients ↔ products vẫn trên vòng (2) của mục 12.1 nên import giữa chúng vẫn đi thẳng vào file. SQL trên bảng của module khác (`leads`, `lead_history`, `campaigns`, `imports`, `users`) gom trong `lead-link.queries.ts`, `care.queries.ts`, `client-links.queries.ts`, chờ G6. Nợ của bước này: tổng 462 → 394 mục; `cross-module` 97 → 83, `data-access-outside-queries` 32 → 26, `max-function-lines` 25 → 18, `max-lines` 23 → 17, `root-file` 106 → 85, `module-cycle` 40 → 37, `layer` 3 → 2, `kind-import` 3 → 1.
- **Bổ sung khi chuyển `imports` (mục 9.3, 02/12/2026):** bảng `success_activities` về hẳn `clients`. Entity `SuccessActivity` vào `shared/client.entities.ts` (313 dòng), `SUCCESS_ACTIVITY_TYPES` / `SUCCESS_ACTIVITY_STATUSES` vào `shared/client.constants.ts`; `success-import/` thêm `activity-plan.rules.ts` (146 dòng, từ `imports/activity-plan.ts`), `activity-import.service.ts` (56: đọc hoạt động đang lưu, ghi hoạt động trong transaction của lần nhập) và `activity-import.queries.ts` (37). `ActivityImportService` được `ClientsModule` xuất và có trong `clients.api.ts` cùng `planActivities`; `activity-plan.spec.ts` sang `clients/test/unit`. `activity-plan.rules.ts` import thẳng `leads/shared/lead.rules.ts` (`phoneMatchKey`) vì clients và leads cùng trên vòng (2).
- **Bổ sung 22/12/2026 (tag khách trong tin nhắn):** thư mục `tag/` (`client-tag.service.ts`, `client-tag.queries.ts`): tìm khách hàng để tag và đọc thẻ theo quyền người xem, `chat` gọi qua `clients.api.ts`.

### 9.3 `imports` (đã chuyển, G3 ngày 02/12/2026)

Trước bước này: 13 file nằm ngang hàng và một thư mục `infrastructure/` (5.320 dòng code, chưa kể 4 file test); `imports.service.ts` 1.991 dòng làm mọi việc (tạo phiên, tải dòng, kế hoạch từng sheet, ghi, ghi theo lô, đóng lần nhập bị treo, lịch sử, báo cáo lỗi, file mẫu), `templates.ts` 1.326 dòng, SQL và lời gọi repository nằm trong service, controller 226 dòng. Sau bước này: 5 thư mục nghiệp vụ, `shared/`, 52 file code (6.157 dòng, gồm cả 1.276 dòng cột file mẫu ở `.data.ts`; nhiều hơn trước vì mỗi câu SQL thành một hàm có tên và mỗi service khai báo phần phụ thuộc riêng); file lớn nhất ngoài `.data.ts` là 330 dòng; mọi câu SQL và lời gọi repository nằm trong `.queries.ts`; còn 1 hàm trên 100 dòng (`planAgents`) chờ G4/G5. Route, dữ liệu gửi và nhận, câu SQL và bảng không đổi. Module này chỉ còn **điều phối một lần nhập**; kế hoạch và việc ghi lead, khách, hoạt động nằm ở module sở hữu dữ liệu (`leads/import`, `clients/success-import`), gọi qua `api.ts`.

| Thư mục | Nghiệp vụ | Quy tắc đặc tả |
|---|---|---|
| `shared/` | Entity của `imports`, `import_rows`, `import_errors` (`import_checkpoints` không có entity, SQL ở `commit/`); ai đọc / ai ghi được một lần nhập; câu SQL dùng chung; hằng số; tạo file Excel | IMP-12, IMP-13, mục 17.10, mục 18.6 |
| `sessions/` | Phiên nhập: bắt đầu (hủy lần chưa xác nhận trước đó), tải dòng lên, hủy, lịch sử, chi tiết, danh sách lỗi, báo cáo lỗi | IMP-2 đến IMP-4, IMP-10, IMP-12, IMP-13, IMP-23, AGT-4, quyết định 27/11 và 30/11/2026 |
| `planning/` | Kiểm tra chéo và xem trước: nạp dữ liệu đang lưu, chạy kế hoạch của từng sheet, lỗi chéo dòng, số lượng | IMP-3 bước 4, IMP-9, IMP-18, MAN-8, AGT-3 đến AGT-5, mục 12.2, 12.3, 12.5 |
| `commit/` | Xác nhận ghi: một transaction, hoặc theo lô 500 dòng do job `imports` chạy trong worker-heavy, có điểm dừng; tiến độ; lỗi của lô; kết thúc và audit; đóng lần nhập bị treo; ghi cây đại lý | IMP-3 bước 5, IMP-10, IMP-21, CUS-4, LEAD-33, AUD-3, câu hỏi mở I |
| `templates/` | File mẫu tải về, cột của từng sheet, xếp loại sheet, màn hình ánh xạ cột của file lead | IMP-6, IMP-11, IMP-23, IMP-24, IMP-33, mục 19 |
| `parsing/` | Đọc từng ô: ngày, số, có / không, mã có số 0 ở đầu, cột bị cấm; thông báo lỗi lưu cùng dòng | IMP-5 đến IMP-8, IMP-31, IMP-32, DATA-2, PDP-2, mục 19.1, 19.10, 20.5 |

Từng file và việc của nó (số dòng ngày 02/12/2026):

```text
modules/imports/
  imports.module.ts                    4 controller (thứ tự có chủ ý, xem dưới), 14 provider
  imports.api.ts                       mặt tiền (hiện không module nào dùng imports)

  shared/
    import.entities.ts           108   entity (lần nhập, dòng chờ, lỗi), trạng thái, loại, phạm vi,
                                       kiểu một sheet và tiến độ
    import.access.ts              59   scopeOf, permissionFor, canRead, readable (IMP-12: của mình hoặc
                                       có imports.view_all), owned (chỉ người tạo được ghi, khóa dòng)
    import.queries.ts             75   tìm lần nhập, sửa lần nhập, ghi lỗi, xóa dòng chờ
    import.constants.ts            7   20.000 dòng (IMP-13), dòng dữ liệu đầu tiên, ngưỡng và cỡ lô
    import.types.ts               11   NewError (một lỗi trước khi lưu)
    import-workbook.util.ts      232   dựng file mẫu (IMP-11) và báo cáo lỗi (IMP-10), gửi file Excel

  sessions/                            PHIÊN NHẬP
    import-sessions.controller.ts 130  GET /imports, POST /imports, POST /imports/:id/rows,
                                       POST /imports/:id/cancel, GET /imports/:id, .../errors, .../report.xlsx
    import-session.dto.ts        216   bắt đầu lần nhập, một đợt dòng, bộ lọc lỗi, trang lịch sử
    import-session.service.ts    102   bắt đầu (hủy lần chưa xác nhận, IMP-2), hủy
    import-rows.service.ts       140   tải tối đa 500 dòng: đọc ô, đưa dòng tốt vào chỗ chờ, ghi lỗi
    import-history.service.ts    135   lịch sử, chi tiết, danh sách lỗi, báo cáo lỗi
    import-session.rules.ts      133   kế hoạch từng sheet lúc bắt đầu: khớp cột, cột bị cấm, sheet bị chặn
                                       (AGT-4, IMP-4), sheet của màn hình khác
    import-session.view.ts        51   một dòng lịch sử; che số điện thoại trong lỗi (CLAUDE.md quy tắc 3)
    import-session.queries.ts    123   SQL trên imports, import_rows, import_errors; tên người tạo (`users`)

  planning/                            KIỂM TRA VÀ XEM TRƯỚC
    import-validation.controller.ts 36 POST /imports/:id/validate
    import-validation.service.ts  38   validate: lập kế hoạch, ghi số lượng và lỗi chéo dòng
    import-planning.service.ts   259   plan (gọi kế hoạch của từng sheet theo thứ tự 01 → 02-05 → 07),
                                       counts; nạp dữ liệu cho sheet đại lý, lead, hoạt động
    success-planning.service.ts  255   sheet 02-05: nạp hợp đồng, hồ sơ, khách đang lưu, chạy planSuccess,
                                       chạy lại khi khách nhập tay nhận mã (MAN-8); phạm vi người tải
    success-adoption.rules.ts    107   ai được nhận mã (MAN-8), dòng nào được nói thay hợp đồng (IMP-18)
    agent-import-plan.rules.ts   209   kế hoạch sheet 01 (từ `agent-plan.ts`; planAgents: G4/G5)
    client-rows.rules.ts          48   các dòng của một khách trong Google Sheet gộp thành một (24/12/2026)
    cross-row.rules.ts            23   lỗi của kế hoạch thành lỗi của dòng
    import-plan.types.ts          19   Planned (kế hoạch của cả lần nhập), StagedRows
    import-planning.queries.ts    82   dòng chờ của một sheet, số dòng bị loại ở bước đọc ô; đọc `agents`
    success-planning.queries.ts        G6: thành `clients/success-import/success-stored.queries.ts`

  commit/                              XÁC NHẬN GHI
    import-commit.controller.ts   36   POST /imports/:id/commit
    import-commit.service.ts      83   commit: dưới 2.000 dòng ghi một lần, từ 2.000 dòng nhận việc và
                                       ghi một dòng outbox `import.commit-requested` (G7 bước 3)
    import-commit.job.ts          82   job `import-<id>` trên queue `imports` (worker-heavy): đọc lại người
                                       nhập, kiểm lại quyền, ghi theo lô; tắt máy thì trả job về hàng đợi
    import-batches.service.ts    245   ghi theo lô, mỗi lô một transaction kèm điểm dừng; chạy lại thì ghi
                                       tiếp từ lô kế với kế hoạch của lần đầu; tiến độ qua realtime
    plan-snapshot.util.ts         36   kế hoạch thành JSON và ngược lại, giữ Date, Map, Set
    write-steps.service.ts       301   các bước ghi theo thứ tự: lead, cây đại lý, khách / hợp đồng /
                                       hồ sơ, lịch sử thay đổi và liên kết (IMP-21, CUS-4, LEAD-33), hoạt động
    import-finish.service.ts      82   kết thúc: số lượng, lỗi, xóa dòng chờ, trạng thái, audit IMPORT
    agent-import.service.ts       75   ghi cây đại lý và lịch sử thay đổi (từ applyAgentPlan)
    stalled-imports.job.ts       123   mỗi 5 phút đóng lần ghi theo lô đã dừng quá 10 phút mà job không còn
                                       (không còn dòng outbox chờ, job không chờ / không chạy) (closeStalled)
    import-commit.rules.ts       120   bước ghi, chia lô, lỗi của lô, trừ số lượng của lô hỏng
    import-commit.queries.ts     144   khóa dòng chờ, lỗi chéo dòng, lần nhập bị treo, điểm dừng của lần
                                       ghi theo lô (`import_checkpoints`)
    agent-import.queries.ts       39   ghi `agents`

  templates/                           FILE MẪU
    import-templates.controller.ts 83  GET /imports/templates/:file, GET /imports/lead-setup,
                                       POST /imports/lead-agents/match
    import-templates.dto.ts       11
    import-templates.service.ts   50   file mẫu, cột và đại lý cho màn hình ánh xạ, tự ghép đại lý
    template-files.constants.ts   25   tên file mẫu của từng màn hình "Dữ liệu"
    sheet-template.types.ts       52   kiểu cột và kiểu sheet
    agent-sheet.data.ts          114   01_Agents
    lead-sheet.data.ts           338   13_Leads
    success-sheets.data.ts       556   02_Clients, 03_Policies, 04_Policy_Products, 05_Applications
    activity-sheet.data.ts       192   07_Activities
    import-sheets.data.ts         76   sheet của từng phạm vi, sheet theo loại, danh mục 12_Lookups
    sheet-classifier.rules.ts     19   sheet nào nhập được, để sau hay bỏ qua

  google-sheet/                        ĐỒNG BỘ GOOGLE SHEET (lead 23/12/2026, khách hàng 24/12/2026)
    google-sheet.controller.ts         /imports/google-sheet/{leads,clients}: xem, đọc, lưu, bật tắt, chạy, ô lỗi, xác nhận, bỏ
    google-sheet.access.ts             quyền cần có cho từng loại sheet
    google-sheet-link.service.ts       liên kết và ghép cột, danh sách ô lỗi
    google-sheet-sync.service.ts       một lượt: đọc, kiểm tra như file, còn lỗi thì không ghi
    google-sheet-handover.service.ts   Giám đốc GA xác nhận đổi tư vấn viên
    google-sheet-import.service.ts     các dòng của lượt thành một lần nhập
    google-sheet.job.ts                15 phút một lần (queue maintenance)
    google-sheet.{queries,view,dto,types}.ts
  google-sheet-reading/                ĐỌC SHEET
    google-sheet-reader.service.ts     đọc tiêu đề rồi chỉ các cột đã ghép
    google-sheet-columns.data.ts       cột của từng loại sheet
    google-sheet-layout.rules.ts       link, dòng tiêu đề, vị trí cột, giá trị ô
    google-sheet-rows.rules.ts         dòng nào cần kiểm tra, cảnh báo nào không chặn, địa chỉ ô
    google-sheet-parts.rules.ts        một dòng khách hàng thành 02_Clients và 03_Policies

  adapters/                            google-sheets.{port,adapter,fake}.ts: Google Sheets API, chỉ đọc

  parsing/                             ĐỌC Ô
    cells.rules.ts               192   khớp cột, cột bị cấm, ngày, ngày sinh, số, có / không
    agent-cells.rules.ts         156   một dòng 01_Agents ("RANK: mã-Họ tên")
    lead-cells.rules.ts          122   một dòng file lead
    success-cells.rules.ts       330   một dòng 02-07: mã có số 0 ở đầu, tỉ lệ, ngày giờ, loại hoạt động
    import-messages.constants.ts  85   thông báo lỗi lưu cùng dòng (mục 20.5)

  test/
    unit/  cells, agent-import-plan, templates
    e2e/   sessions, planning, templates, commit-batches
```

Khác với bản thiết kế trước của mục này:

- **Kế hoạch và việc ghi sheet 07_Activities chuyển sang `clients/success-import/`** (bảng `success_activities` thuộc `clients`): entity `SuccessActivity` vào `clients/shared/client.entities.ts`, danh sách loại / trạng thái vào `client.constants.ts`, `activity-plan.ts` thành `activity-plan.rules.ts`, phần đọc và ghi thành `ActivityImportService` (mục 9.2). `imports` gọi qua `clients.api.ts`; `clients` không import `imports`, nên không có cạnh mới.
- **Kế hoạch sheet 01 ở lại `imports/planning/agent-import-plan.rules.ts`**, phần ghi ở `commit/agent-import.service.ts`, vì `agents` còn nằm ngang hàng và trên vòng (1); hai file này chuyển sang `agents/import/` ở G4. `PlanIssue` vẫn khai báo ở đây.
- **Cập nhật G4 (02/12/2026)**: kế hoạch sheet 01, phần ghi và các câu đọc `agents` của lần nhập đã chuyển sang `agents/import/` (mục 9.13); `PlanIssue`, `ParsedAgentRow` nay khai báo ở đó, `imports` gọi qua `agents.api.ts`.
- **Đọc ô và cột của file mẫu là hai thư mục**: `parsing/` (đọc ô) và `templates/` (cột, file mẫu). `cells.ts` (438 dòng) tách ba theo loại dòng: chung, đại lý, lead. `workbook.ts` thành `shared/import-workbook.util.ts`, vì cả file mẫu (`templates/`) và báo cáo lỗi (`sessions/`) dùng.
- **Chi tiết, danh sách lỗi và báo cáo lỗi nằm ở `sessions/`** (`import-history.service.ts`), không tách `import-report.service.ts`: chung cách kiểm quyền đọc và cách che số.
- **Kiểm tra quyền trên lần nhập là các hàm thuần trong `shared/import.access.ts`**, không phải class tiêm được như `LeadAccess`, vì không cần service nào khác.
- **Bốn controller cùng đường dẫn `imports`**; thứ tự trong `imports.module.ts` có chủ ý: `ImportTemplatesController` đứng trước `ImportSessionsController`, để Express khớp `GET /imports/lead-setup` trước `GET /imports/:id`.
- **`ImportsService` tách thành 12 service và một job**; test gọi `ImportCommitService.waitForCommit(id)` và `StalledImportsJob.closeStalled(now)`. Vòng quét 5 phút chuyển từ `onModuleInit` của service sang `stalled-imports.job.ts`; khi tắt máy, `ImportCommitService` vẫn chờ các lô đang ghi xong bước hiện tại. (G7 bước 3: `waitForCommit` và `isRunning` đã bỏ; việc ghi theo lô là job `import-commit.job.ts` trong worker-heavy, test chạy nó bằng `drainOutbox(app)`.)
- **`imports` gọi `leads` qua `leads.api.ts`** (trước là import thẳng `lead.rules.ts`, `lead-import-plan.rules.ts`, `lead-options.service.ts`, `leads.service.ts`, `leads.module.ts`), và `ClientsModule` qua `clients.api.ts`, vì `imports` không còn trên vòng phụ thuộc. Đã kiểm: app khởi động bình thường (máy chủ dev, test tích hợp).
- **SQL trên bảng của module khác gom theo chỗ dùng**: đọc `agents` ở `planning/import-planning.queries.ts`, đọc `clients` ở `planning/success-planning.queries.ts`, ghi `agents` ở `commit/agent-import.queries.ts`, tên người (`users`) ở `sessions/import-session.queries.ts`. Ghi `record_changes` (của `clients`) qua entity ở `commit/import-commit.queries.ts`. G6 thay bằng hàm của module sở hữu.
- **Tài liệu OpenAPI**: 171 đường dẫn, 216 thao tác, tham số, schema, mô tả giống hệt trước; chỉ `operationId` của 12 route đổi theo tên controller mới (ví dụ `ImportsController_commit_v1` thành `ImportCommitController_commit_v1`).
- **Bộ e2e `imports` tách theo khối `describe`**, không đổi kỳ vọng nào: khối `template` thành `templates`, khối `sheet plan` thành `planning`, phần còn lại (cây đại lý, luồng nhập, giới hạn, một màn hình một việc, ai làm được gì) thành `sessions`. `import-batches` thành `commit-batches`.
- Hàm tách cơ học, không đổi logic: `create` (kế hoạch từng sheet ra `import-session.rules.ts`), `writeSteps` (một hàm cho mỗi loại dữ liệu, bước cuối của 02-05 riêng), `planSuccessSheets` (nạp dữ liệu, `planWith`, quy tắc nhận mã ra `success-adoption.rules.ts`), `buildTemplate` (hướng dẫn, một sheet dữ liệu, danh mục), `parseAgentRow` (dựng bản ghi), `parseSuccessRow` (đọc một ô, đọc một mã).
- Còn lại cho bước sau: `planAgents` (129 dòng) chờ G4/G5 cùng lúc chuyển sang `agents`; `write-steps.service.ts` (298 dòng) trên mức đích 250. Nợ của bước này: tổng 394 → 357 mục; `cross-module` 83 → 75, `root-file` 85 → 75, `max-function-lines` 18 → 12, `max-lines` 17 → 13, `test-place` 16 → 12, `module-shape` 29 → 27, `legacy-folder` 8 → 7, `data-access-outside-queries` 26 → 25, `kind-import` 1 → 0. `foreign-read` (60) và `foreign-write` (11) giữ số mục, chỉ đổi tên file.

### 9.4 Các module còn lại

Mọi module đã chuyển theo khuôn: ba module lớn ở mục 9.1 đến 9.3, các module còn lại ở mục 9.5 đến 9.21.

### 9.5 `realtime` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 5 file nằm ngang hàng (532 dòng); cổng socket `realtime.gateway.ts` import thẳng `auth` (xác thực phiên, kiểm origin, đọc cookie), `chat` (ai nghe "đang gõ") và `presence`, và `realtime.module.ts` khai hai module, module thứ hai import `AuthModule`, `ChatModule`. Vì gần như mọi module gọi `realtime` để đẩy sự kiện, chín module nằm trên vòng (1) của mục 12.1. Sau G4: `realtime` không import module nào (chỉ `core/`, `common/`, `config/`); cổng socket hỏi những gì nó cần qua điểm móc (mục 6.2).

```text
modules/realtime/
  realtime.module.ts            16   một module @Global: RealtimeService, SocketHooksService, RealtimeGateway
  realtime.api.ts               20   RealtimeService, RealtimeEvent, DASHBOARD_THROTTLE_MS, SocketHooksService,
                                     HandshakeError, kiểu của các điểm móc

  gateway/                           KẾT NỐI SOCKET
    realtime.gateway.ts        147   bắt tay, vào phòng user / GA, nhịp tim, "đang gõ", ngắt kết nối
    socket-hooks.service.ts    112   điểm móc: onHandshake (auth), onPresence (presence), onTyping (chat)
    redis-io.adapter.ts         53   Socket.IO qua Redis khi có nhiều bản API

  publisher/                         ĐẨY SỰ KIỆN
    realtime.service.ts        166   gửi tới người / GA, gộp `dashboard.changed`, ngắt socket hết phiên
    realtime-sessions.queries.ts 26  phiên nào còn hiệu lực (đọc `sessions`, `users`, `tenants`)

  shared/
    realtime-events.constants.ts 41  tên sự kiện, tên phòng, HEARTBEAT, TYPING
    realtime.types.ts           53   SocketData, payload, kiểu server / socket

  test/
    e2e/   gateway (từ `backend/test/realtime.e2e-spec.ts`)
```

Ba module đăng ký lúc khởi động (`onModuleInit`), trước khi app nhận kết nối:

| Module | File mới | Đăng ký |
|---|---|---|
| `auth` | `auth/sign-in/socket-session.service.ts` (60) | `onHandshake`: kiểm origin, đọc cookie phiên, `AuthService.authenticate`, từ chối phiên chờ MFA (USER-16, USER-18); trả `userId`, `tenantId`, `tokenHash`, `memberNo` |
| `chat` | `chat/messages/chat-typing.service.ts` (46) | `onTyping`: `ChatTypingService` trả danh sách người nghe (C2) |
| `presence` | thêm 2 dòng vào `PresenceService.onModuleInit` | `onPresence(this)`: nhịp tim, công bố, ngắt kết nối |

Khác với bản thiết kế trước của mục này:

- **Không chỉ dời file**: muốn `realtime` thành lá thì phải cắt cạnh tới `auth`, `chat`, `presence`, nên thêm `socket-hooks.service.ts` và hai file đăng ký ở `auth`, `chat`. Hai file đó đặt sẵn vào thư mục nghiệp vụ theo mục 9.4 (`sign-in/`, `messages/`), vì `auth.service.ts` và `chat.service.ts` đã vượt trần không được dài thêm. Hành vi giữ nguyên: thứ tự kiểm (origin, rồi phiên), mã từ chối (`forbidden_origin`, `unauthenticated`), phòng được vào, lời gọi presence, giới hạn nhịp tim và "đang gõ". Origin được phép tính một lần khi khởi động như trước. Khi chưa có ai đăng ký, socket bị từ chối, presence và "đang gõ" bỏ qua.
- **`realtime.events.ts` tách hai**: hằng số vào `shared/realtime-events.constants.ts`, kiểu vào `shared/realtime.types.ts`, để ở `shared/` vì cả `gateway/` và `publisher/` dùng.
- **`RealtimeGatewayModule` bỏ**: cổng socket là provider của `RealtimeModule` (hết một mục `module-file-class`); `app.module.ts` chỉ còn khai `RealtimeModule`.
- **Câu SQL kiểm phiên còn lại** ở `publisher/realtime-sessions.queries.ts`, vẫn đọc bảng của `auth`, `users`, `tenants` (nợ `foreign-read`, G6: hỏi `auth` qua một điểm móc như lúc bắt tay).
- Bộ e2e `realtime` chuyển thành `realtime/test/e2e/gateway.e2e-spec.ts`, không đổi kỳ vọng. Không có `.rules.ts` nên không có test unit.

### 9.6 `products` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: entity, service, dto nằm ở gốc module; lời gọi repository nằm trong service; `products.dto.ts` lấy `PRODUCT_KEY`, `PRODUCT_ROLES` từ `clients` (cạnh products → clients, sai tầng và nằm trên vòng (2)).

```text
modules/products/
  products.module.ts            13   2 controller, 2 provider
  products.api.ts               10   ProductsService, ProductCatalogService, ProductsModule, toProductView,
                                     PRODUCT_KEY, PRODUCT_ROLES

  catalog/                           DANH MỤC SẢN PHẨM DLVN
    platform-products.controller.ts 68  /platform/products (Platform Admin, Giám đốc GA)
    products.controller.ts      42   /products, /products/:code
    products.dto.ts            145   một dòng 11_Products, lưu nhiều dòng, ẩn / hiện
    products.service.ts        195   ProductsService: lưu theo mã (có audit), ẩn / hiện, đọc trong
                                     transaction của GA (shown, byCode, usable, matchText)
    product-catalog.service.ts  47   danh mục cho người trong GA; điểm móc onProductPage (clients đăng ký)
    products.queries.ts         42   mọi lời gọi repository trên `products`
    product.view.ts             31   ProductView, toProductView (bỏ quy tắc phù hợp)

  shared/
    product.entities.ts         24   entity Product
    product.constants.ts         4   PRODUCT_KEY (IMP-6), PRODUCT_ROLES (PRD-6)

  test/
    e2e/   catalog
```

Khác với bản thiết kế trước của mục này:

- **`PRODUCT_KEY`, `PRODUCT_ROLES` chuyển từ `clients/shared/client.constants.ts` về `products/shared/product.constants.ts`** (module tầng dưới giữ thứ cả hai dùng). `clients` (entity, `policy.dto.ts`, `programs.dto.ts`), `leads` (`lead-input.constants.ts`) và `imports` (`success-cells.rules.ts`, hai file `.data.ts`) import qua `products.api.ts`; `clients.api.ts` thôi xuất hai hằng này. Hết cạnh products → clients (một mục `layer`).
- **`toProductView` ra khỏi file entity** thành `catalog/product.view.ts` (file `.entities.ts` không chứa logic).
- Không có `.rules.ts` nên không có test unit; bộ e2e `catalog` đã ở trong module từ G1.

### 9.7 `assignments` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 3 file ở gốc (489 dòng); DTO viết trong controller; SQL nằm trong service và trong `assignment-requests.ts`; `AssignmentsService` import thẳng `LeadsService`, `LeadSupportersService`, `ClientEditorService` và `AssignmentsModule` import `LeadsModule`, `ClientsModule`, trong khi `leads`, `clients` gọi `assignment-requests.ts` (vòng (2)).

```text
modules/assignments/
  assignments.module.ts         18   1 controller, 2 provider; chỉ import AgentsModule, NotificationsModule
  assignments.api.ts            13   AssignmentAppliersService, assignsOutright, requestAssignment,
                                     AssignmentsModule

  requests/                          YÊU CẦU PHÂN CÔNG VÀ DUYỆT
    assignment-requests.controller.ts 98  /assignment-requests, /:id/approve, /:id/reject, /:id/cancel
    assignment-requests.dto.ts  34   bộ lọc trạng thái, người hỗ trợ được chọn, lý do từ chối
    assignment-requests.service.ts 227  AssignmentsService: danh sách, duyệt, từ chối, rút (có audit, thông báo)
    request-assignment.service.ts 44  requestAssignment: ghi yêu cầu, báo người duyệt, trong transaction
                                     của người gọi (leads, clients gọi)
    assignment-appliers.service.ts 85  điểm móc: leads đăng ký LEAD, SUPPORT, LEAVE_SUPPORT; clients
                                     đăng ký CLIENT
    assignment-requests.queries.ts 151  SQL trên `assignment_requests`, cả yêu cầu người hỗ trợ cho leads
    assignment-requests.rules.ts 80  ai giao thẳng, ai duyệt loại nào, gửi cho ai, nội dung hai thông báo
    assignment-request.view.ts  66   dòng của trang yêu cầu (tên, đại lý; không có số điện thoại)
    assignment-requests.types.ts 30  AssignmentKind, AssignmentStatus, dòng yêu cầu

  test/
    unit/  assignment-requests (quy tắc, thông báo, dòng của trang)
    e2e/   requests (từ `backend/test/assignment-requests.e2e-spec.ts`)
```

Khác với bản thiết kế trước của mục này:

- **Duyệt yêu cầu đi qua điểm móc** (`AssignmentAppliersService`, mục 6.2) thay cho import `leads`, `clients`: `LeadAssignmentService` đăng ký `LEAD`, `LeadSupportersService` đăng ký `SUPPORT` (thêm người hỗ trợ) và `LEAVE_SUPPORT` (trong transaction duyệt), `ClientAssignmentService` đăng ký `CLIENT`. `LeadsModule`, `ClientsModule` import `AssignmentsModule`. Thứ tự các bước, transaction, audit, thông báo giữ nguyên. Hàm chuyển tiếp không còn ai gọi được bỏ: `LeadsService.assign`, `ClientEditorService.assign`; `LeadsModule` và `leads.api.ts` thôi xuất `LeadSupportersService`.
- **`requestAssignment` vẫn là một hàm** nhận `NotificationsService` của người gọi (giữ nguyên cách gọi ở `leads`, `clients`), đặt trong `request-assignment.service.ts` vì có ghi dữ liệu; câu SQL vào `.queries.ts`, quy tắc vào `.rules.ts`.
- **Tên class giữ nguyên** (`AssignmentsController`, `AssignmentsService`), nên `operationId` trong OpenAPI không đổi.
- Còn lại: đọc tên trên `leads`, `clients`, `users` (nợ `foreign-read`, G6).

### 9.8 `auth` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 14 file (khoảng 2.180 dòng), ngoài `auth.module.ts` và `auth.api.ts` còn 10 file nằm ở gốc module; `auth.service.ts` 639 dòng làm năm việc (đăng nhập, kiểm phiên, đổi và đặt lại mật khẩu, nhận lời mời, chuyển tài khoản thử); `auth.controller.ts` 242 dòng khai ba controller; SQL nằm trong 4 service; các DTO của auth (`SignInDto`, `MeDto`, `AcceptInviteDto`...) nằm ở `users/users.dto.ts`; `users` ghi thẳng ba bảng của auth qua entity của auth, còn auth import `users` (vòng auth ↔ users). Sau G4: 6 thư mục nghiệp vụ và `shared/`, 35 file code (3.032 dòng), lớn nhất `mfa.service.ts` 284 dòng; không hàm nào trên 100 dòng; mọi câu SQL và lời gọi repository nằm trong `.queries.ts`. Route, dữ liệu gửi và nhận, câu SQL và bảng không đổi.

```text
modules/auth/
  auth.module.ts                49   7 controller, 10 provider; export SessionsService (guard toàn cục), MfaService
  auth.api.ts                    8   AuthModule, MfaService (platform dùng)

  sign-in/                           ĐĂNG NHẬP, PHIÊN, GIỚI HẠN SAI
    sign-in.controller.ts      116   AuthController: /auth/sign-in/email, /auth/sign-out, /auth/sign-out-others
    sign-in.dto.ts              19   SignInDto
    sign-in.service.ts         141   đăng nhập bằng mật khẩu (USER-16), đăng xuất, đăng xuất nơi khác
    sessions.service.ts        204   SessionsService: kiểm phiên mỗi request (USER-17), dựng Actor, mở phiên, cắt phiên cũ
    sessions.queries.ts        109   SQL trên `sessions`
    login-guard.service.ts     122   giới hạn sai theo tài khoản, IP, khóa dần (USER-16, mục 22.4)
    login-attempts.queries.ts   69   SQL trên `login_attempts`
    socket-session.service.ts   61   đăng ký điểm móc bắt tay socket của realtime (từ đợt 1)

  hub-sign-in/                       ĐĂNG NHẬP HUB MARKETING BẰNG TÀI KHOẢN CRM (22/12/2026, ket-noi-hub.md)
  passwords/                         ĐỔI VÀ ĐẶT LẠI MẬT KHẨU
    passwords.controller.ts     96   PasswordsController: /auth/password/change, /auth/password/reset(/:token)
    passwords.dto.ts            34   ChangePasswordDto, ResetPasswordDto, PasswordResetInfoDto
    passwords.service.ts       137   đổi mật khẩu của mình, xem và dùng link đặt lại (USER-16)
    passwords.queries.ts        63   SQL trên `password_resets`

  invitations/                       NHẬN LỜI MỜI
    invitations.controller.ts   57   InvitesController: /invites/:token, /invites/accept
    invitations.dto.ts          27   AcceptInviteDto, InviteInfoDto
    invitations.service.ts      95   xem lời mời, kích hoạt tài khoản và đăng nhập (USER-3, USER-4, NTF-2)
    invitations.queries.ts      57   SQL trên `invitations`

  me/                                NGƯỜI ĐANG ĐĂNG NHẬP
    me.controller.ts            55   MeController: GET /me, PATCH /me
    me.dto.ts                   97   MeDto, UpdateMeDto, AppearanceDto
    me.service.ts               84   /me (GA, vai trò, quyền, cài đặt), sửa họ tên và giao diện
    me.queries.ts               11   ghi họ tên, giao diện (hàng của `users`, G6)

  mfa/                               XÁC THỰC HAI LỚP (USER-16)
    mfa.controller.ts          141   MfaController (/auth/mfa/*), MfaAdminController (POST /users/:id/mfa/reset)
    mfa.dto.ts                  17   MfaCodeDto
    mfa.service.ts             284   cài, bật, nhập mã, mã dự phòng, tắt, đặt lại hộ
    mfa.queries.ts              15   SQL trên các cột MFA của `users` (G6) và mở phiên chờ mã

  dev-switch/                        CHUYỂN TÀI KHOẢN KHI THỬ (DEV_ACCOUNT_SWITCHER)
    dev-switch.controller.ts    95   /dev/accounts, /dev/switch
    dev-switch.dto.ts            8
    dev-switch.service.ts       69   danh sách mọi tài khoản, mở phiên không cần mật khẩu (có audit)
    loopback.util.ts             6   isLoopback: chỉ nhận người gọi từ chính máy chạy API

  shared/
    auth.guard.ts              205   các guard toàn cục: giới hạn theo IP, CSRF theo origin, phiên, theo người, quyền
    auth.entities.ts           101   Session, Invitation, PasswordReset, LoginAttempt
    session-cookie.util.ts      62   đọc, đặt, xóa cookie phiên
    account.queries.ts         247   mọi câu SQL của auth trên bảng module khác: `users`, `tenants`,
                                     `tenant_settings`, `platform_settings` (dựng Actor, mật khẩu, lời mời, dev)
    account-links.service.ts    64   đăng ký điểm móc AccountLinks của `users` (lời mời, link đặt lại, phiên)

  test/
    unit/  dev-switch (isLoopback)
    e2e/   sign-in, me, passwords, invitations, mfa, dev-switch
```

Khác với bản thiết kế trước của mục này:

- **Phiên nằm ở `sign-in/`** như mục 9.4, nhưng `SessionsService` được mọi nghiệp vụ khác dùng (mật khẩu, lời mời, chuyển tài khoản, guard ở `shared/`), vì việc nào cũng mở phiên hoặc kiểm phiên.
- **Câu SQL trên bảng của module khác gom vào `shared/account.queries.ts`** (cột MFA ở `mfa/mfa.queries.ts`), theo cách của G3: số mục nợ `foreign-read`, `foreign-write` của auth giữ nguyên (5 và 2), chỉ đổi đường dẫn, và G6 có một chỗ để sửa.
- **Thêm `shared/account-links.service.ts`** để cắt vòng auth ↔ users (mục 9.9).
- **`isLoopback` ra khỏi controller** thành `dev-switch/loopback.util.ts`; DTO viết trong controller (`MfaCodeDto`, `DevSwitchDto`) sang `.dto.ts`. `MfaAdminController` vẫn ở `mfa/` cạnh `MfaController` (route dưới `/users` nhưng là việc của MFA).
- Tên lớp: `AuthService` tách thành `SessionsService`, `SignInService`, `PasswordsService`, `InvitationsService`, `DevSwitchService`. `AuthController` giữ tên cho đăng nhập, đăng xuất; ba route mật khẩu sang `PasswordsController`, nên `operationId` của ba route đó đổi. Các DTO của auth chuyển từ `users` về `auth` (tên lớp giữ nguyên, schema OpenAPI không đổi).
- **E2e**: `backend/test/auth.e2e-spec.ts` (1.786 dòng, 69 ca) phủ nhiều module, nên được tách theo khối `describe` (vài ca tách riêng theo route, không đổi kỳ vọng nào): `sign-in` (khối "authentication" trừ ca /me, ca "account switcher is off", khối "abuse protection"), `me`, `passwords` (hai ca đổi mật khẩu của khối "personal settings"), `invitations`; phần của `users` ở mục 9.9. `mfa.e2e-spec.ts`, `dev-switch.e2e-spec.ts` chuyển nguyên. Ở lại `backend/test/auth.e2e-spec.ts` 14 ca: TEN-2 (mọi bảng có RLS, skill `ga-crm-feature` trỏ tới đây) và các khối "permission matrix", "platform", "AUD: audit trail" của `tenants`, `platform`, `audit`, chuyển khi làm các module đó.
- Còn lại cho G6: đọc, ghi bảng `users`, `tenants`, `tenant_settings`, `platform_settings` (hai file nêu trên). Không có hàm nào cho G5.

### 9.9 `users` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 6 file (1.603 dòng); `users.service.ts` 784 dòng làm mọi việc, `UsersService.update` 108 dòng; `users.controller.ts` 278 dòng; `users.dto.ts` 409 dòng chứa cả DTO của auth; SQL và lời gọi repository trong service, kể cả ghi `invitations`, `password_resets`, `sessions` của auth. Sau G4: 5 thư mục nghiệp vụ và `shared/`, 26 file code (1.978 dòng), lớn nhất `user-lifecycle.service.ts` 271 dòng; không hàm nào trên 100 dòng; mọi câu SQL trong `.queries.ts`; `users` không import `auth`.

```text
modules/users/
  users.module.ts               47   5 controller, 8 provider; export UserDirectoryService, UserInvitationsService,
                                     UserLifecycleService, AccountLinksService, UserDepartureService
  users.api.ts                  67   UsersModule, UserDirectoryService, UserInvitationsService, UserLifecycleService,
                                     toUserDto, ListUsersQueryDto, UsersPageDto,
                                     InviteUrlDto, User, UserStatus, MFA_CLEARED, AccountLinksService

  directory/                         DANH SÁCH VÀ CHI TIẾT (USER-7)
    users.controller.ts         77   UsersController: GET /users, GET /users/:id
    user-directory.dto.ts       91   ListUsersQueryDto, UserDto, UsersPageDto
    user-directory.service.ts   39   tìm, lọc, sắp xếp; tên trên cây của mã đại lý
    user-directory.queries.ts   48   QueryBuilder danh sách; tên đại lý (đọc `agents`, G6)
    user.view.ts                20   toUserDto

  invitations/                       MỜI, MỜI LẠI, THU HỒI
    user-invitations.controller.ts 101  POST /users/invite, POST /users/:id/invite, DELETE /users/:id
    user-invitations.dto.ts     79   InviteUserDto, InvitedUserDto, InviteUrlDto
    user-invitations.service.ts 159  mời (USER-1, ghế của gói, vào cây), createInvited (cả TENANT-2), mời lại
                                     (USER-5), thu hồi (USER-14)

  profile/                           VAI TRÒ, MÃ ĐẠI LÝ, EMAIL
    user-profile.controller.ts  59   PATCH /users/:id
    user-profile.dto.ts         65   UpdateUserDto, UpdatedUserDto
    user-profile.service.ts    170   sửa (USER-6, ROLE-2 đến ROLE-5); `update` tách planChange, save

  lifecycle/                         KHÓA, LƯU TRỮ, KÍCH HOẠT LẠI
    user-lifecycle.controller.ts 96  POST /users/:id/disable, /archive, /reactivate
    user-lifecycle.dto.ts       16   ArchiveUserDto
    user-lifecycle.service.ts  295   khóa, lưu trữ (USER-9 đến USER-15), báo việc dở (câu 12e), kích hoạt lại
                                     (USER-11), tạo tài khoản đã kích hoạt (dữ liệu demo, Platform Admin đầu tiên)
    user-lifecycle.queries.ts   35   mã đại lý còn người giữ không, Chủ GA khác

  passwords/                         ĐẶT MẬT KHẨU HỘ, LINK ĐẶT LẠI
    user-passwords.controller.ts 81  POST /users/:id/password, /password-reset
    user-passwords.dto.ts       15   AdminSetPasswordDto, ResetUrlDto
    user-passwords.service.ts  103   đặt mật khẩu hộ (đăng xuất mọi nơi), tạo link 1 giờ (USER-16)

  shared/
    user.entities.ts            97   User, UserStatus
    user.access.ts              78   ROLE-2 (cần mã đại lý), ROLE-4, không tạo Chủ GA, 404 GA khác (TEN-3),
                                     ROLE-5 (còn Chủ GA khác), USER-14 (có lịch sử)
    user.queries.ts             54   tìm, tạo, sửa, xóa user; đếm Chủ GA; đã có audit chưa (đọc `audit_events`)
    user.constants.ts            9   MFA_CLEARED
    account-links.service.ts    52   điểm móc AccountLinks (auth đăng ký)
    users.service.ts                 G6: đã xóa (mặt tiền chuyển tiếp, mục 12.5)

  test/
    e2e/   directory, invitations, profile, lifecycle, passwords
```

Khác với bản thiết kế trước của mục này:

- **Cắt vòng auth ↔ users bằng điểm móc** (mục 6.2). Trước: `users` ghi `invitations`, `password_resets`, `sessions` qua entity của auth; `auth` đọc entity, hằng số, DTO của `users`. Bảng thuộc auth (mục 11), mà auth cần đọc `users`, nên `users` khai báo `AccountLinks` trong `shared/account-links.service.ts` (cấp lời mời, cấp link đặt lại, xóa lời mời, xóa link, đăng xuất mọi nơi) và `auth` đăng ký lúc khởi động (`auth/shared/account-links.service.ts`). Câu lệnh, thứ tự các bước, transaction và audit giữ nguyên; token và link được tạo bên auth với cùng thời hạn (7 ngày, 1 giờ). Từ nay chỉ auth ghi `invitations`, `password_resets` (câu còn để ngỏ ở mục 11).
- **`toUserDto` chỉ còn 14 dòng** (con số 147 ở bản trước là của một phiên bản cũ): chuyển nguyên vào `directory/user.view.ts`.
- **Kiểm quyền gom vào `shared/user.access.ts`** (thay các hàm riêng trong service): `assertAgentCode`, `assertNoNewDirector`, `assertCanManageHead`, `userOr404`, `assertAnotherActiveHead`, `hasHistory`. Không dùng `.rules.ts` vì các hàm này ném `ApiException` (cần `@nestjs/common`).
- **`createActive` ở `lifecycle/`** (tạo tài khoản đã kích hoạt cho dữ liệu demo và Platform Admin đầu tiên): không phải lời mời, là điểm đầu của vòng đời tài khoản.
- **Giữ mặt tiền `UsersService`** để `platform` và `test/support/demo-data.ts` không phải đổi hàm khởi tạo (cách của G3). **Đã xóa ở G6** (mục 12.5): `platform` tiêm `UserDirectoryService`, `UserInvitationsService`, `UserLifecycleService`; dữ liệu demo lấy `UserLifecycleService`.
- Tên lớp: `UsersController` giữ tên cho danh sách và chi tiết; các route khác sang `UserInvitationsController`, `UserProfileController`, `UserLifecycleController`, `UserPasswordsController` (đường dẫn giữ nguyên, `operationId` đổi). Controller mời đứng trước trong module vì có đường dẫn tĩnh `POST /users/invite`.
- **E2e** tách từ `backend/test/auth.e2e-spec.ts`: `directory` (TEN-7, TEN-5, ca lọc và sắp xếp danh sách), `invitations` (USER-1, USER-12/USER-14 thu hồi), `profile` (khối "RBAC and users" trừ ca thu hồi), `lifecycle` (khối "user lifecycle"), `passwords` (khối "administrator password actions"). `user-agent-tree.e2e-spec.ts` ở lại `backend/test/`: nó kiểm việc tài khoản vào cây đại lý (`AgentsService.addForUser`) và gọi cả route `/agents`, nên chuyển cùng `agents`.
- Còn lại cho G6: đọc `agents`, `audit_events`, `leads`, `clients`, ghi `ai_memories` (bốn file `.queries.ts` nêu trên).

### 9.10 `chat` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 11 file (khoảng 1.940 dòng), ngoài `chat.module.ts`, `chat.api.ts` và `messages/chat-typing.service.ts` (đợt 1) mọi file nằm ở gốc module; `chat.service.ts` 999 dòng làm mọi việc (danh sách, chat 1:1, nhóm, thành viên, tin nhắn, tìm, tra cứu của Chủ GA, danh sách người nghe "đang gõ"); `chat.controller.ts` 296 dòng giữ cả 21 route; SQL nằm trong 3 service; vòng thông báo tự viết câu SQL giữ khóa trên `job_locks` của `core`. Sau G4: 6 thư mục nghiệp vụ và `shared/`, 36 file code (3.081 dòng, phần lớn tăng do định dạng và kiểu tách riêng), lớn nhất `messages.service.ts` 240 dòng; không hàm nào trên 100 dòng; mọi câu SQL nằm trong `.queries.ts`. Route, dữ liệu gửi và nhận, câu SQL và bảng không đổi.

```text
modules/chat/
  chat.module.ts                41   5 controller, 9 provider; import NotificationsModule, TenantsModule
  chat.api.ts                    6   ChatModule (không module nào dùng chat)

  conversations/                     DANH SÁCH, CHAT 1:1, NHÓM, ĐỔI TÊN
    conversations.controller.ts 97   ChatController: /chat/people, /chat/conversations, /chat/unread,
                                     /chat/direct, /chat/groups, /chat/conversations/:id (GET, PATCH), .../prefs
    conversations.dto.ts        72   OpenDirectDto, CreateGroupDto, RenameGroupDto, ChatPrefsDto, PeopleQueryDto
    conversations.service.ts   195   người để nhắn (K1), danh sách, số chưa đọc, một cuộc trò chuyện (TEN-3),
                                     mở chat 1:1, tạo nhóm (C3), đổi tên, tắt thông báo / ghim (có audit)
    conversations.queries.ts   121   SQL trên `conversations`, `conversation_members`: tạo, đổi tên, tùy chọn, đếm chưa đọc
    conversation.view.ts        57   dòng của danh sách (tên người kia cho chat 1:1, tin cuối), người để nhắn

  members/                           THÀNH VIÊN NHÓM
    members.controller.ts       61   ChatMembersController: POST .../members, DELETE .../members/:userId, PUT .../role
    members.dto.ts              24   AddMembersDto, SetRoleDto
    members.service.ts         144   thêm (vào lại thì chỉ thấy tin từ lúc vào), xóa hoặc rời (chủ nhóm rời thì
                                     trao nhóm), đặt phó nhóm; tin SYSTEM và audit
    members.queries.ts          57   SQL trên `conversation_members`

  messages/                          TIN NHẮN
    messages.controller.ts     101   ChatMessagesController: /chat/search, .../messages (GET, POST),
                                     .../messages/:seq (PATCH, DELETE), .../read
    messages.dto.ts            114   SendMessageDto, EditMessageDto, MarkReadDto, MessagesQueryDto, SearchQueryDto
    messages.service.ts        240   đọc trang tin, gửi (đánh số không hở, gửi lại cùng clientMsgId, file K8,
                                     @nhắc K6), sửa trong 15 phút, thu hồi (xóa file, PDP), đã đọc, tìm
    messages.queries.ts        129   SQL trên `messages`, `chat_files`, mốc đã đọc
    chat-typing.service.ts      46   đăng ký điểm móc "đang gõ" của realtime (đợt 1) và tự tính người nghe (C2)

  files/                             ẢNH VÀ FILE (K8)
    chat-files.controller.ts    83   ChatFilesController: POST .../files, GET /chat/files/:fileId
    chat-files.service.ts      176   tải lên (giới hạn dung lượng của gói), mở cho người được xem, xóa file
                                     không gửi sau 1 ngày
    chat-files.queries.ts      106   SQL trên `chat_files`
    chat-files.rules.ts         70   nhận loại file theo byte đầu, tên file, Content-Disposition
    chat-files.types.ts         14   UploadedFile, ChatFileInfo
    chat-upload.util.ts         42   đọc multipart bằng multer, đổi lỗi giới hạn thành mã lỗi của API

  review/                            TRA CỨU CỦA CHỦ GA (K3)
    review.controller.ts        45   ChatReviewController: /chat/review, /chat/review/:id/messages (vai trò GAD)
    review.dto.ts               16   ReviewQueryDto
    review.service.ts           84   danh sách cuộc trò chuyện của GA; đọc một cuộc, ghi audit CHAT_READ
                                     cùng transaction
    review.queries.ts           20   một cuộc trò chuyện bất kỳ của GA

  notices/                           THÔNG BÁO TIN CHƯA ĐỌC (K6)
    chat-notices.job.ts        124   ChatNoticesJob: vòng mỗi phút, giữ khóa bằng `claimLease`, báo tin chưa đọc
                                     5 phút, gọi dọn file chưa gửi
    chat-notices.queries.ts     54   GA đang hoạt động, ai cần được báo (đọc `tenants`, `users`, G6), ghi mốc đã báo

  shared/
    chat.rules.ts               50   K1, K3: GROUP_MAX, khung sửa 15 phút, khóa chat 1:1, ai quản lý / xóa được ai,
                                     ai làm chủ nhóm kế tiếp, số chưa đọc
    chat.types.ts              116   loại cuộc trò chuyện, tin SYSTEM, các dòng dữ liệu
    chat.access.ts              45   chatScope, membershipOf (404 khi không phải thành viên, TEN-3), assertActive (K1)
    chat.queries.ts             87   thành viên của mình, đánh số tin, ghi tin, đánh dấu cuộc trò chuyện đổi
    chat-users.queries.ts      186   mọi câu SQL của chat có đọc `users` (tên, trạng thái): người để nhắn, danh sách,
                                     thành viên, trang tin, tìm, danh sách của Chủ GA (G6)
    chat-message.view.ts        36   toMessage, ChatMessage, một trang tin
    chat-timeline.service.ts   156   ChatTimelineService: ghi tin và đẩy realtime sau commit, tin SYSTEM, báo tin
                                     đã sửa, đọc trang tin, audit thay đổi nhóm
    chat-member-cache.service.ts 29  ChatMemberCache: danh sách thành viên giữ 15 giây cho "đang gõ"

  test/
    unit/  chat-rules, chat-files
    e2e/   conversations, members, messages, files, review, notices
```

Khác với bản thiết kế trước của mục này:

- **Câu SQL đọc `users` gom vào `shared/chat-users.queries.ts`**, theo cách của G3 và `auth` (mục 9.8): gần như mọi câu đọc của chat nối `users` để lấy tên, nên danh sách cuộc trò chuyện, tìm tin, trang tin, danh sách của Chủ GA nằm ở file này thay vì `.queries.ts` của từng nghiệp vụ. Nợ `foreign-read` của chat giữ nguyên 3 mục (chỉ đổi đường dẫn), G6 có một chỗ để sửa.
- **Thêm `shared/chat-timeline.service.ts`**: ghi tin, tin SYSTEM, trang tin và audit thay đổi nhóm được `conversations/`, `members/`, `messages/`, `review/` cùng dùng, nên đặt ở `shared/` thay vì lặp lại.
- **Danh sách người nghe "đang gõ" chuyển vào `messages/chat-typing.service.ts`** (trước là `ChatService.typingTargets`, bảng ở mục 9.5 ghi tên cũ). Bộ nhớ tạm 15 giây thành `shared/chat-member-cache.service.ts`, vì `members/` xóa nó khi thêm hoặc bớt người.
- **Vòng thông báo dùng `claimLease` của `core/persistence/job-lock.ts`** (cùng câu SQL), hết nợ `foreign-write` trên `job_locks` của chat (mục 8 ghi việc này còn phải làm). Tên lớp `ChatNoticesService` đổi thành `ChatNoticesJob`; câu SQL đọc `tenants`, `users` ở `notices/chat-notices.queries.ts` (G6).
- **Không còn `ChatService`**: không module nào dùng, nên `chat.api.ts` chỉ xuất `ChatModule`. Tên lớp mới: `ConversationsService`, `MembersService`, `MessagesService`, `ReviewService`. `ChatController` giữ tên cho phần hội thoại; route của thành viên, tin nhắn, file, tra cứu sang `ChatMembersController`, `ChatMessagesController`, `ChatFilesController`, `ChatReviewController` (đường dẫn giữ nguyên, `operationId` đổi). Không route nào có đường dẫn tĩnh trùng chỗ với `:id`, nên thứ tự controller không đổi kết quả.
- **`chat-files.ts` thành `files/chat-files.rules.ts`** (K8 là quy tắc nhận file); phần đọc multipart ra khỏi controller thành `files/chat-upload.util.ts`. Hàm `send` (87 dòng) tách phần chạy trong transaction thành `sendOnce` để vòng thử lại dễ đọc.
- **E2e**: `chat.e2e-spec.ts` và `chat-files.e2e-spec.ts` tách theo khối `describe`, không đổi kỳ vọng: `conversations` (ba ca đầu của "one-to-one": K1, TEN-7, người ngoài 404), `messages` (sáu ca còn lại của "one-to-one" và khối "search"), `members` (khối "groups"), `review` (khối K3), `files` (khối "files (K8)"), `notices` (khối "unread notices (K6)"). Mỗi file dựng app và dữ liệu riêng, nên thêm khoảng 4 lần khởi động khi chạy test tích hợp.
- Còn lại cho G6: đọc `users`, `tenants` (hai file `.queries.ts` nêu trên). Không có hàm nào cho G5.
- **Bổ sung 22/12/2026:** thư mục `customers/` (`GET /chat/customers`, `GET /chat/customers/cards`; `ChatCustomersService.tagged` kiểm các khách được tag khi gửi, sửa tin) và `shared/chat-customers.rules.ts`. `chat` nay import `LeadsModule`, `ClientsModule` (cùng tầng 2, hai module đó không import `chat`).

### 9.11 `presence` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 7 file ở gốc module (khoảng 760 dòng); `presence.service.ts` 355 dòng; một controller phục vụ cả trực tuyến và DAU; SQL trên `users`, `tenants`, `activity_days` nằm trong hai service. Sau G4: 2 thư mục nghiệp vụ và `shared/`, 11 file code (909 dòng), lớn nhất `presence.service.ts` 321 dòng; mọi câu SQL nằm trong `.queries.ts`.

```text
modules/presence/
  presence.module.ts            15   @Global: 2 controller, 3 provider; export PresenceService, ActivityService
  presence.api.ts                6   PresenceModule, PresenceService (auth, chat dùng)

  online/                            TRỰC TUYẾN, LẦN CUỐI HOẠT ĐỘNG
    presence.controller.ts      41   PresenceController: GET /presence, GET /presence/last-seen
    presence.dto.ts             15   LastSeenQueryDto
    presence.service.ts        321   nhịp tim, ngắt kết nối, trạng thái từ bitmap Redis, báo thay đổi, vòng 15 giây,
                                     đếm người dùng trong ngày; đăng ký điểm móc onPresence (đợt 1)
    last-seen.service.ts        72   K5: chép lần cuối hoạt động sang `users.last_seen_at`, đọc cho trình duyệt
    presence.queries.ts         48   mọi câu SQL của presence trên `users` (số thành viên, last_seen_at; G6)

  activity/                          NGƯỜI DÙNG HOẠT ĐỘNG (DAU / WAU / MAU)
    activity.controller.ts      29   ActivityController: GET /presence/activity (users.manage)
    activity.service.ts        165   số liệu 30 ngày; chép bitmap ngày sang `activity_days` (`snapshot`), lấy lại
                                     khi Redis mất
    activity-snapshot.job.ts    28   (G7 bước 5) ActivitySnapshotJob: đầu mỗi giờ, queue `maintenance`, gọi
                                     `snapshot` (trước là hẹn giờ trong mọi tiến trình)
    activity.queries.ts         31   SQL trên `activity_days`; GA đang hoạt động, số tài khoản (đọc `tenants`, `users`, G6)

  shared/
    presence-bits.rules.ts     117   ngày Việt Nam (DATA-2), khóa Redis của GA, đếm và gộp bit, trạng thái, thay đổi

  test/
    unit/  presence-bits
    e2e/   online, activity
```

Khác với bản thiết kế trước của mục này:

- **Không chỉ dời file**: SQL ra `.queries.ts`, và controller tách hai (`/presence/activity` sang `ActivityController`, `operationId` của route này đổi). `presence-bits.ts` dùng cho cả hai nghiệp vụ nên ở `shared/`, loại `.rules.ts` (trạng thái trực tuyến / vắng mặt, ngày Việt Nam; hàm thuần, nhận thời điểm qua tham số).
- **Thêm `online/last-seen.service.ts`** (K5) để `presence.service.ts` gần mức đích; `PresenceService` gọi nó khi chép lần cuối hoạt động. `PresenceService` vẫn giữ `countToday`, `countRequest` (guard của auth gọi) để không đổi hàm khởi tạo của `auth`.
- **Câu SQL trên `users` gom một file** (`online/presence.queries.ts`, cả đọc lẫn ghi `last_seen_at`) như cách của G3, nên nợ `foreign-read`, `foreign-write` của presence giữ nguyên số mục.
- **E2e**: `presence.e2e-spec.ts` có một khối `describe`; sáu ca đầu thành `online`, hai ca DAU thành `activity`. Hai ca DAU dựa vào việc các ca trước đã mở socket cho head, fc, bm của GA-1 và head của GA-2; `activity.e2e-spec.ts` làm đúng việc đó trong `beforeAll` (mở bốn socket, chờ bitmap ngày đếm đủ 3 và 1, rồi đóng), kỳ vọng không đổi.
- Còn lại cho G6: đọc `tenants`, đọc và ghi `users` (hai file `.queries.ts` nêu trên). Không có hàm nào cho G5.

### 9.12 `reports` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 6 file ở gốc module (1.654 dòng code, chưa kể 1 file unit test); `reports.service.ts` 1.074 dòng làm cả bảy báo cáo, ba hàm trên 100 dòng (`dashboard` 235, `funnel` 134, `activityDetails` 125), mọi câu SQL nằm trong service; một controller giữ 9 route; `report-rules.ts` 316 dòng gom cây báo cáo, kỳ, đếm hoạt động. Sau G4: 7 thư mục nghiệp vụ và `shared/`, 41 file code (2.376 dòng, tăng vì mỗi câu SQL thành một hàm có tên và kiểu dòng trả về, mỗi báo cáo có controller và service riêng), lớn nhất `dashboard.queries.ts` 175 dòng; không hàm nào trên 100 dòng; mọi câu SQL nằm trong `.queries.ts`. Route, dữ liệu gửi và nhận, câu SQL không đổi. `reports` vẫn là nơi đọc chéo có tên (mục 6.3): các `.queries.ts` của nó đọc `leads`, `lead_history`, `interactions`, `clients`, `applications`, `campaigns`, `success_activities`, `agents`, chỉ đọc.

```text
modules/reports/
  reports.module.ts             56   7 controller, 10 provider; import AgentsModule, LeadsModule, TenantsModule, ClientsModule
  reports.api.ts                 5   (không module nào dùng reports)

  dashboard/                         TRANG CHỦ
    dashboard.controller.ts     27   DashboardController: GET /reports/dashboard
    dashboard.dto.ts            14   DashboardQueryDto, DASHBOARD_DAYS (7, 30, 90)
    dashboard.service.ts       144   phạm vi (không có thì available: false), rồi từng khối: pipeline, chuỗi ngày
                                     và kỳ trước, nguồn, so sánh đại lý
    dashboard.queries.ts       175   lead theo giai đoạn, theo ngày, các lần đổi giai đoạn, theo nguồn, theo đại lý
    dashboard.rules.ts          67   đủ các giai đoạn theo thứ tự; số mở và giá trị cuối mỗi ngày tính lùi từ hiện tại (RPT-8)

  conversion/                        R1 CHUYỂN ĐỔI, R8 BÀN GIAO
    conversion.controller.ts    41   ConversionController: GET /reports/conversion, GET /reports/handovers
    conversion.service.ts       87   R1: cột theo Nhu cầu, cơ hội (OPT-11), quá hạn liên hệ theo GA (LEAD-29)
    conversion.queries.ts       51
    handovers.service.ts        70   R8: nhận, bàn giao, bàn giao không liên hệ, số ngày giữ (LEAD-28)
    handovers.queries.ts        83   lead đổi người phụ trách trong kỳ, lịch sử đổi, liên hệ

  activities/                        R2 HOẠT ĐỘNG ĐẠI LÝ
    activities.controller.ts    45   ActivitiesController: GET /reports/activities, GET /reports/activities/details
    activities.dto.ts           55   ActivityDetailsQueryDto, ACTIVITY_COLUMNS, ACTIVITY_SOURCES
    activities.service.ts       46   R2: liên hệ CRM, 07_Activities, lead chốt trong kỳ, dữ liệu Success đến ngày
    activity-details.service.ts 62   danh sách đằng sau một con số (quyết định 26/11/2026), tối đa 500 dòng
    activity-details.view.ts    69   một dòng của danh sách: tính hay không và vì sao, che tên khách và nội dung
                                     theo sổ khách (CUS-16), ghi chú lead (quyết định 29/11/2026)
    activities.queries.ts      160   SQL của R2 và của danh sách
    activities.types.ts         29   CrmDetail, SuccessDetail
    activity-count.rules.ts    133   classifyActivities, countActivities (một người một ngày một lần, bỏ nháp)

  funnel/                            R3 PHỄU
    funnel.controller.ts        27   FunnelController: GET /reports/funnel
    funnel.dto.ts               11   FunnelQueryDto
    funnel.constants.ts          3   FUNNEL_GROUPS
    funnel.service.ts           74   đọc nhóm, APE đã phát hành, chiến dịch; dựng dòng
    funnel.queries.ts           76   lead theo nguồn / chiến dịch / nguồn SĐT, hồ sơ đã phát hành, chiến dịch
    funnel.rules.ts            103   nhãn, dòng, chi phí chiến dịch chỉ cho ai thấy mọi lead, tổng

  pipeline/                          R5 PIPELINE
    pipeline.controller.ts      26   PipelineController: GET /reports/pipeline
    pipeline.service.ts         43
    pipeline.queries.ts         36   lead còn trong pipeline, lúc vào giai đoạn

  care/                              R7 CHĂM SÓC
    care.controller.ts          27   CareController: GET /reports/care
    care.service.ts             69   khách theo từng tín hiệu (SIG-1, điều kiện của danh sách khách), liên hệ, ghi chú
    care.queries.ts             49

  export/                            XUẤT BÁO CÁO (RPT-6)
    export.controller.ts        37   ExportController: POST /reports/exports
    export.dto.ts               20   ExportReportDto, REPORTS
    export.service.ts           35   cần exports.data; ghi audit EXPORT kèm kỳ trong cùng transaction

  shared/
    report-scope.access.ts      91   ReportScope, agentFilter; ReportAccess: phạm vi (RPT-3), một transaction cho
                                     một báo cáo, kỳ báo cáo (RPT-4, RPT-8)
    report-tree.rules.ts       138   Metrics, buildReportTree (RPT-1)
    report-period.rules.ts      36   ngày Việt Nam, kỳ nửa mở, tháng này, số ngày ở giai đoạn
    report-tree.queries.ts      19   đại lý của báo cáo (đọc `agents`)
    report.constants.ts         21   DAY_MS, MAX_DAYS, IN_USE (LEAD-40), PIPELINE_STAGES
    report.dto.ts               16   ReportRangeDto

  test/
    unit/  report-rules
    e2e/   dashboard, conversion, activities, funnel, pipeline, care, export
```

Khác với bản thiết kế trước của mục này:

- **R1 và R8 chung thư mục `conversion/`** như bảng 9.4, nhưng mỗi báo cáo một service và một `.queries.ts` (`conversion`, `handovers`). R2 và danh sách đằng sau con số chung `activities/`, hai service, một `.queries.ts`. Không thư mục nào bị gộp thêm: mỗi báo cáo có route riêng.
- **Phạm vi, transaction và kỳ là class tiêm được `ReportAccess`** trong `shared/report-scope.access.ts` (cần `TenantDb` và `AgentsService.scopeCodes`). Hàm kiểm kỳ (RPT-4) ở đây vì nó ném `ApiException`, không hợp với `.rules.ts`; phần thuần của kỳ ở `report-period.rules.ts`. `PIPELINE_STAGES` (dùng ở Trang chủ và R5) và `IN_USE` ở `report.constants.ts`.
- **`report-rules.ts` tách ba**: cây báo cáo (`shared/report-tree.rules.ts`, giữ lịch sử git), kỳ (`shared/report-period.rules.ts`), đếm hoạt động R2 (`activities/activity-count.rules.ts`). Unit test giữ một file `report-rules.spec.ts`, chỉ đổi đường dẫn import.
- **Hàm dài tách cơ học**: `dashboard` thành các khối pipeline, chuỗi ngày (`trend`, phần tính thuần ở `dashboard.rules.ts`), nguồn, đại lý; `funnel` dựng dòng và tổng ở `funnel.rules.ts`; `activityDetails` đổi từng hoạt động thành dòng ở `activity-details.view.ts`. Thứ tự câu SQL trong mỗi transaction giữ nguyên.
- **7 controller cùng đường dẫn `reports`**, không route nào có tham số, nên thứ tự không đổi kết quả khớp route. Tên lớp mới: `DashboardController`, `ConversionController`, `ActivitiesController`, `FunnelController`, `PipelineController`, `CareController`, `ExportController` (`operationId` của 9 route đổi theo, ví dụ `ReportsController_funnel_v1` thành `FunnelController_funnel_v1`); `ReportsService` tách thành `DashboardService`, `ConversionService`, `HandoversService`, `ActivitiesService`, `ActivityDetailsService`, `FunnelService`, `PipelineService`, `CareService`, `ExportService`.
- **E2e**: `dashboard.e2e-spec.ts` chuyển nguyên. `reports.e2e-spec.ts` chỉ có một khối `describe`, nên tách theo ca, mỗi file giữ nguyên `beforeAll` (đại lý PEER, 5 lead, một liên hệ, một lead quá hạn): `conversion` (R1, RPT-3, R8, RPT-4/RPT-8, TEN-7), `activities` (hai ca R2, ca sau dùng dữ liệu Success ca trước chèn), `funnel` (R3), `pipeline` (R5), `care` (R7), `export` (RPT-6). Đã kiểm các ca tách ra không dựa vào dữ liệu của ca ở file khác; kỳ vọng không đổi. Biến, hàm phụ và lần đăng nhập không dùng tới trong một file được bỏ. Thêm khoảng 5 lần khởi động app khi chạy test tích hợp.
- Còn lại: không hàm nào cho G5; đọc chéo là ngoại lệ có tên nên không có nợ G6.

### 9.13 `agents` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 8 file (1.063 dòng code, chưa kể 2 file unit test), `agents.service.ts` 646 dòng làm mọi việc (danh bạ, cây, một đại lý, thêm tay, sửa, đổi quản lý, tài khoản vào cây, dựng lại cây, phạm vi, tên, bộ chọn, người còn làm), SQL và repository trong service; entity ở `infrastructure/`. Kế hoạch sheet 01 và việc ghi `agents` từ file nằm ở `imports` (`planning/agent-import-plan.rules.ts`, `commit/agent-import.service.ts`, `commit/agent-import.queries.ts`, 323 dòng), `imports` còn tự đọc `agents` ở `planning/import-planning.queries.ts`. Sau G4: 3 thư mục nghiệp vụ và `shared/`, 22 file code (1.778 dòng), lớn nhất `agent-import-plan.rules.ts` 288 dòng; không hàm nào trên 100 dòng (`planAgents` 129 dòng đã tách); mọi câu SQL trong `.queries.ts`. `normalizePhone` đã dùng bản chung ở `common/normalize.ts` từ trước, không còn bản trùng.

```text
modules/agents/
  agents.module.ts              30   2 controller, 6 provider; export AgentsService, AgentTreeService, UserAgentService,
                                     AgentImportService, AgentAccountsService
  agents.api.ts                 28   AgentsModule, AgentsService, AgentTreeService, buildTree, UserAgentService, AgentImportService,
                                     planAgents và kiểu của kế hoạch (PlanIssue, ParsedAgentRow...), Agent, hằng số

  tree/                              XEM CÂY, TÌM, PHẠM VI THEO CÂY
    agents.controller.ts        47   AgentsController: GET /agents, GET /agents/tree, GET /agents/:code
    agent-tree.dto.ts           27   ListAgentsQueryDto
    agent-tree.service.ts      117   AgentTreeService: danh bạ, cây, một đại lý (TEN-3, AGT-6), dựng lại cây (AGT-3)
    agents.service.ts           76   AgentsService (module khác dùng): scopeCodes (SCOPE-1 đến SCOPE-3), namesByCode,
                                     existingCodes, listForPicker (LEAD-23), workingUsers (AGT-7)
    agent-tree.queries.ts      153   QueryBuilder danh bạ và cây, tên, tuyến dưới, bộ chọn, vị trí đang lưu, ghi vị trí mới
    agent-tree.rules.ts         67   buildTree (AGT-3)
    agent.view.ts               54   một dòng danh bạ, một nút cây, một đại lý (ngày sinh, điện thoại theo AGT-6)

  editing/                           THÊM TAY, SỬA, ĐỔI QUẢN LÝ, TÀI KHOẢN VÀO CÂY
    agent-editing.controller.ts 69   AgentEditingController: POST /agents, PATCH /agents/:code, PATCH /agents/:code/manager
    agent-editing.dto.ts       118   CreateAgentDto, UpdateAgentDto, SetManagerDto
    agent-editing.service.ts   180   AgentEditingService: thêm, sửa, đổi quản lý (AGT-5), audit; assertDatesInOrder
    user-agent.service.ts      116   UserAgentService.addForUser (quyết định 26/11, 27/11, 29/11/2026)
    agent-editing.queries.ts    65   có chưa, tìm, thêm, sửa, khóa dòng, có đại lý cấp trên không
    agent-editing.rules.ts      36   cấp theo vai trò (ROLE-2), tài khoản chỉ có Admin, trường được để trống

  import/                            SHEET 01_AGENTS (chuyển từ imports)
    agent-import-plan.rules.ts 288   planAgents (mục 15.2, 22.2; AGT-3 đến AGT-5, IMP-5, IMP-9), ParsedAgentRow, PlanIssue
    agent-import.service.ts     93   AgentImportService: đại lý đang lưu, tuyến dưới, mọi mã, ghi kế hoạch
    agent-import.queries.ts     57   đọc và ghi `agents` cho lần nhập

  shared/
    agent.entities.ts           78   Agent
    agent.constants.ts           9   AGENT_RANKS, AGENT_STATUSES, STOPPED_AGENT_STATUS (AGT-1, AGT-7)
    agent.access.ts             26   scopeOf, visible (AGT-6, SCOPE-2), seesPersonalData (AGT-6)
    agent-users.queries.ts      22   mọi câu SQL của agents có đọc `users` (tài khoản gắn mã, mã của Chủ GA, người còn làm; G6)

  test/
    unit/  agent-tree, agent-editing, agent-import-plan
    e2e/   tree, editing
```

Khác với bản thiết kế trước của mục này:

- **Kế hoạch sheet 01 và phần ghi `agents` chuyển từ `imports` sang `import/`**, cùng ba câu đọc `agents` của `imports/planning/import-planning.queries.ts` (đại lý đang lưu, tuyến dưới của người tải, mọi mã). `imports` gọi `planAgents` và `AgentImportService` qua `agents.api.ts` (tầng 3 gọi tầng 1). `agents` không import `imports`: kiểu `ParsedAgentRow` (trước ở `imports/parsing/agent-cells.rules.ts`) và `PlanIssue` nay khai báo trong `agent-import-plan.rules.ts`, như `leads` và `clients` đã làm; `imports/parsing/` và `imports/planning/cross-row.rules.ts` lấy kiểu qua `agents.api.ts`. Hết nợ `foreign-read` (`import-planning.queries.ts -> agents`) và `foreign-write` (`agent-import.queries.ts -> agents`) của `imports`.
- **Ghi `record_changes` (IMP-21) của sheet 01 ở lại `imports`**: bảng thuộc `clients` (tầng 2), `agents` (tầng 1) không gọi lên được. `AgentImportService.apply` ghi `agents` (thêm, sửa, đánh dấu đã thấy) rồi bước ghi của `imports` (`write-steps.service.ts`) ghi thay đổi, dòng thay đổi dựng bằng `agentChangeRows` trong `commit/import-commit.rules.ts`. Cùng transaction, cùng thứ tự câu lệnh như trước.
- **`planAgents` tách cơ học** thành `planRow` (một dòng của file), `addReferencedManagers` (AGT-4), `warnCycles` (AGT-3), chung một trạng thái `PlanState`; logic không đổi, unit test không đổi.
- **`AgentsService` giữ tên** cho những gì module khác hỏi cây (phạm vi, tên, bộ chọn, người còn làm), để 20 nơi tiêm nó ở `clients`, `leads`, `assignments`, `imports`, `work`, `reports` không đổi. `rebuildTree` trên nó chỉ chuyển tiếp sang `AgentTreeService` (cho `imports` và dữ liệu demo); **đã bỏ ở G6** (mục 12.5), `imports` và dữ liệu demo gọi thẳng `AgentTreeService`. `addForUser` chuyển sang `UserAgentService`; `users` (mời, sửa) và `platform` (tạo GA) tiêm thẳng lớp này, vì nếu `AgentsService` chuyển tiếp thì `tree/` và `editing/` gọi vòng nhau.
- **Câu SQL đọc `users` gom vào `shared/agent-users.queries.ts`** như cách của G3 và `chat`, nên nợ `foreign-read` của agents giữ một mục (đổi đường dẫn), G6 có một chỗ để sửa.
- **Controller tách hai**, cùng đường dẫn `agents`: đọc ở `AgentsController` (giữ tên, `operationId` không đổi), thêm / sửa / đổi quản lý ở `AgentEditingController` (`operationId` của 3 route đổi). `AgentsController` đứng trước trong module; không có đường dẫn tĩnh nào trùng chỗ với `:code` giữa hai controller (GET và POST / PATCH khác phương thức).
- **E2e**: `backend/test/user-agent-tree.e2e-spec.ts` có một khối `describe`, tách theo ca: `tree` giữ hai ca về ai thấy đại lý mới trên cây (tuyến của quản lý thấy FC mới, SCOPE-1; GA-2 không thấy, TEN-7; ca sau dựa vào ca trước nên đi cùng), `editing` giữ bảy ca còn lại (cấp theo vai trò, mã đã có, ngày kết thúc, sửa tài khoản, cấp quản lý, GA mới, Admin). Kỳ vọng không đổi; lần đăng nhập không dùng tới trong `editing` được bỏ. Khối "agent tree" trong `imports/test/e2e/sessions.e2e-spec.ts` ở lại: các ca sau của file đó dựa vào dữ liệu nó tạo.
- Đổi đường dẫn import ngoài module (vì file dời): `app.entities.ts`, hai migration dùng `buildTree` (`1765382400000-director-on-tree.ts`, `1765468800000-admin-on-tree.ts`; chỉ dòng import), `test/support/demo-data.ts`, `imports/test/unit/templates.spec.ts`.
- Còn lại cho G6: đọc `users` (`shared/agent-users.queries.ts`). Không có hàm nào cho G5.

### 9.14 `work` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 8 file code nằm ngang hàng (1.472 dòng, chưa kể 1 file unit test). `work.service.ts` 682 dòng làm cả việc cần làm, bảng Hôm nay, lịch và link ICS; `reminders.service.ts` 389 dòng là vòng nhắc việc và tự viết câu SQL giữ khóa trên `job_locks` (nợ `foreign-write`); câu SQL trên `tasks`, `calendar_tokens` và trên bảng của sáu module khác nằm trong hai service. Sau G4: 4 thư mục nghiệp vụ và `shared/`, 25 file code (1.963 dòng, nhiều hơn vì mỗi câu SQL thành một hàm có tên), lớn nhất `calendar.service.ts` 179 dòng; không hàm nào trên 100 dòng; mọi câu SQL trong `.queries.ts`; vòng nhắc việc giữ khóa bằng `claimLease` (mục 8), cùng câu SQL, cùng thời hạn.

```text
modules/work/
  work.module.ts                43   3 controller, 8 provider; export RemindersJob, TodayService
  work.api.ts                    7   WorkModule, RemindersJob (cho test thông báo), TodayService (cho ai)

  tasks/                             VIỆC CẦN LÀM CỦA LEAD, CỦA KHÁCH, VIỆC CÁ NHÂN
    tasks.controller.ts         93   TasksController: GET/POST /tasks, PATCH /tasks/:id, POST /clients/:clientId/tasks
    task.dto.ts                122   ListTasksQueryDto, CreateTaskDto, CreateClientTaskDto, EditTaskDto
    tasks.service.ts           150   TasksService: danh sách (TASK-1, team=1 chỉ GA director), thêm việc cá nhân,
                                     việc của khách (NOTE-5, SIG-2), sửa / xong / mở lại / hủy (TASK-2), audit
    task.queries.ts            107   lọc danh sách, thêm, khóa một việc, ghi thay đổi

  today/                             BẢNG HÔM NAY
    today.controller.ts         22   TodayController: GET /today
    today.service.ts           147   TodayService: việc hôm nay và trễ, số lead, khách sắp đóng phí / sinh nhật
                                     tuần này (TASK-5), lead mới hôm nay, độ mới của dữ liệu Success (mục 16.2)

  calendar/                          LỊCH VÀ LINK ICS
    calendar.controller.ts      54   CalendarController: GET /calendar, POST /calendar/token, GET /calendar.ics
    calendar.dto.ts             13   CalendarQueryDto
    calendar.service.ts        176   CalendarService: lịch tối đa 62 ngày, link ICS mới (chỉ lưu hash),
                                     feed ICS (TASK-6, TENANT-3, TEN-6)
    calendar.queries.ts         36   lưu token, tìm chủ token (đọc `tenants`: GA tạm ngưng thì feed thôi chạy)
    ics.util.ts                 73   dựng iCalendar (RFC 5545; trước là `ics.ts`)

  reminders/                         VÒNG NHẮC VIỆC
    reminders.job.ts           106   RemindersJob: mỗi phút, giữ khóa `reminders`; mỗi GA: phần mỗi phút, rồi phần
                                     buổi sáng một lần mỗi ngày sau giờ yên lặng (NTF-3): việc trễ, lead trễ của tuyến,
                                     tín hiệu chăm sóc, trả lead không được chăm về kho. Dọn thùng rác lead chuyển
                                     sang `leads/removal/lead-purge.job.ts` (G7 bước 5)
    task-reminders.service.ts   80   việc tới hạn (TASK-7), việc còn mở từ hôm trước
    lead-reminders.service.ts  109   cuộc hẹn trong 15 phút, lead sắp quá hạn liên hệ (LEAD-29), số lead trễ cho
                                     quản lý (NTF-2)
    care-signals.service.ts     90   phí sắp đến hạn, sinh nhật trong 3 ngày (SIG-2)
    reminder.queries.ts         44   việc tới hạn, việc còn mở trước một thời điểm

  shared/
    task-view.service.ts        68   TaskViewService: một danh sách việc kèm tên lead / khách / đại lý và canEdit
                                     (TASK-2, NOTE-5); tasks, today, calendar cùng dùng
    task.queries.ts             71   cột của một việc, điều kiện "việc của tôi" (TASK-1), việc mở trước một thời
                                     điểm (Hôm nay), việc trong một khoảng (lịch)
    work.access.ts               8   workScope: tài khoản không có GA nhận 403
    work.rules.ts               32   ngày Việt Nam, đầu ngày, cộng ngày, các ngày trong tuần (trước là `work-rules.ts`)
    work-leads.queries.ts            G6: thành `leads/shared/lead-lookups.queries.ts`
    work-clients.queries.ts          G6: thành `clients/shared/client-lookups.queries.ts`
    work-people.queries.ts      23   đại lý đang làm (cột công bố của `agents`)

  test/
    unit/  work-rules (ngày trong tuần, ICS)
    e2e/   tasks, today, calendar
```

Khác với bản thiết kế trước của mục này:

- **Một `reminders.job.ts` và ba service**, không phải ba file `task-reminders.job.ts`, `lead-deadline.job.ts`, `care-signals.job.ts`. Đây là một vòng duy nhất: một khóa (`reminders`), một nhịp mỗi phút cho mọi GA, và phần buổi sáng chạy một lần mỗi ngày nhờ một khóa `morning:<ngày>` trong `notice_keys`. Tách thành nhiều job có đồng hồ và khóa riêng sẽ đổi thứ tự và thời điểm chạy. Mỗi bước của vòng nằm trong một service theo đối tượng được nhắc (việc, lead, khách); job chỉ giữ khóa và gọi theo đúng thứ tự cũ.
- **Không có `lead-purge.job.ts` riêng.** Mục 9.1 hẹn file `.job.ts` cho việc dọn thùng rác khi chuyển `work`: việc này là một bước của phần buổi sáng, nay nằm trong `RemindersJob` (gọi `LeadRemovalService.purge` qua `leads.api.ts`), cùng chỗ và cùng lúc như trước.
- **Tên lớp đổi**: `WorkService` tách thành `TasksService`, `TodayService`, `CalendarService`, phần dựng danh sách việc dùng chung thành `TaskViewService`; `RemindersService` thành `RemindersJob`. `ai` (hội thoại, việc tự động, công cụ `my_day`) chỉ gọi `today()`, nay tiêm thẳng `TodayService` qua `work.api.ts` (3 file của `ai` chỉ đổi tên kiểu). `backend/test/notifications.e2e-spec.ts` lấy `RemindersJob` qua `work.api.ts`.
- **Controller tách ba**, đều là `@Controller()` không tiền tố, tag `Tasks`, khai báo theo thứ tự route cũ; không có đường dẫn tĩnh nào trùng chỗ với tham số. Tài liệu OpenAPI giống hệt trước, chỉ `operationId` đổi (`WorkController_*` thành `TasksController_*`, `TodayController_*`, `CalendarController_*`).
- **Entity `Task` vẫn ở `leads/shared/lead.entities.ts`**: `leads` đứng trước `work` trong tầng 2 và tự ghi việc của lead (`leads/shared/lead-tasks.queries.ts`); chuyển entity sang `work` sẽ tạo vòng leads ↔ work.
- **SQL trên bảng của module khác gom vào ba file của `shared/`** theo module sở hữu (`work-leads`, `work-clients`, `work-people`), cộng câu đọc `tenants` trong `calendar/calendar.queries.ts`. Nợ `foreign-read` của work 11 → 7.
- Kiểm `team=1` (chỉ GA director, 403) vẫn nằm trong transaction và trước câu truy vấn, như cũ; câu SQL của danh sách không đổi.
- **E2e**: `backend/test/work.e2e-spec.ts` có một khối `describe` với bốn ca nối tiếp, tách theo nghiệp vụ: `tasks` (TASK-1, TASK-2), `today` (TASK-5), `calendar` (TASK-6). Hai file sau tự dựng lại trong `beforeAll` đúng phần dữ liệu mà hai ca đầu để lại và ca của chúng cần (việc chăm sóc hôm nay của FC, việc liên hệ tự động của lead dời về hôm qua). Kỳ vọng không đổi; lần đăng nhập không dùng tới được bỏ.
- Còn lại cho G6: ba file `shared/work-*.queries.ts` và câu đọc `tenants` của link ICS. Không có hàm nào cho G5.

### 9.15 `campaigns` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 10 file code nằm ngang hàng (1.462 dòng, chưa kể 2 file unit test), `campaigns.service.ts` 675 dòng làm danh sách, thêm, sửa, xóa, trang chiến dịch và người tham dự hội thảo; câu SQL và repository trong hai service, gồm cả câu đọc `leads`, `applications`, `users`, `tenants`. Sau G4: 3 thư mục nghiệp vụ, `adapters/` và `shared/`, 22 file code (1.883 dòng), lớn nhất `campaigns.service.ts` 264 dòng; không hàm nào trên 100 dòng; mọi câu SQL và lời gọi repository trong `.queries.ts`.

```text
modules/campaigns/
  campaigns.module.ts           33   4 controller (thứ tự giữ tài liệu OpenAPI như cũ), 5 provider
  campaigns.api.ts               5   campaignCosts (cho reports)

  management/                        TẠO, SỬA, XÓA, SỐ LIỆU
    campaigns.controller.ts    118   CampaignsController: GET /campaigns, GET /campaigns/owners, POST /campaigns,
                                     GET / PATCH / DELETE /campaigns/:id
    campaign.dto.ts            125   ListCampaignsQueryDto, CampaignFieldsDto, CreateCampaignDto
    campaigns.service.ts       270   CampaignsService: danh sách kèm số lead (CMP-5, LEAD-6), người phụ trách,
                                     tạo, sửa (CMP-1), xóa hoặc chỉ kết thúc (DATA-8), audit
    campaign-detail.service.ts  86   CampaignDetailService: trang chiến dịch (CMP-3), số liệu theo lead người xem thấy
    campaign.view.ts            30   một chiến dịch như API trả, ngân sách chỉ cho người được thấy
    campaign-stats.rules.ts     33   chi phí mỗi lead / mỗi hợp đồng, ngày theo thứ tự, đếm theo trường

  members/                           NGƯỜI THAM DỰ HỘI THẢO
    campaign-members.controller.ts 67  CampaignMembersController: POST /campaigns/:id/members,
                                       PATCH /campaigns/:id/members/:leadId
    campaign-members.dto.ts     33   AddMembersDto, UpdateMemberDto, MAX_MEMBERS
    campaign-members.service.ts 187  CampaignMembersService: mời / đăng ký tối đa 200 lead, đổi trạng thái,
                                     ATTENDED ghi một liên hệ SEMINAR (CMP-2); danh sách người tham dự cho trang
    campaign-members.queries.ts 92   SQL trên `campaign_members`
    seminar-leads.queries.ts    61   chỉ một câu: người tham dự nối `leads` (ngoại lệ có tên, mục 6.3 quy tắc 3)

  public-form/                       FORM CÔNG KHAI /f/:slug (CMP-4)
    public-forms.controller.ts  42   PublicFormsController: GET / POST /public/forms/:slug (không phiên)
    public-form-settings.controller.ts 31  PublicFormSettingsController: PUT /campaigns/:id/form
    public-form.dto.ts          98   PublicFormSettingsDto, SubmitFormDto
    public-form.service.ts     190   cài đặt form, đọc form theo slug (TEN-6), gửi đăng ký: Turnstile, 3 lần / ngày
                                     / số, tạo lead qua LeadCreateService.createFromForm
    public-form.queries.ts      41   chiến dịch theo slug, GA của form (đọc `tenants`, `tenant_settings`), đếm `form_hits`

  adapters/
    turnstile.adapter.ts        51   TurnstileVerifier: Cloudflare Turnstile; không có khóa thì cho qua khi phát triển,
                                     đóng form ở production (trước là `turnstile.verifier.ts`)

  shared/
    campaign.access.ts          41   campaignScope, managesCampaigns (CMP-5), seesAllLeads, requireCampaign (404, TEN-3)
    campaign.queries.ts         81   tìm (có khóa), danh sách, thêm, sửa, xóa chiến dịch
    campaign-leads.queries.ts        G6: các câu về `leads/campaign/campaign-leads.queries.ts` và `clients.api.ts`;
                                     câu còn lại thành `members/seminar-leads.queries.ts`
    campaign-users.queries.ts   50   mọi câu SQL của campaigns trên `users` (G6)

  test/
    unit/  campaign-stats, turnstile
    e2e/   management, members, public-form
```

Khác với bản thiết kế trước của mục này:

- **Entity vẫn ở `leads`, `shared/` không có `.entities.ts`.** `Campaign`, `CampaignMember`, `PublicForm`, các mã trạng thái vẫn ở `leads/shared/lead.entities.ts`, `campaigns` lấy qua `leads.api.ts` như trước (đó là ý "thôi import entity của leads" ở bản thiết kế: không import thẳng file bên trong `leads`). `leads` đứng trước `campaigns` trong tầng 2 và tự đọc chiến dịch khi thêm lead (`leads/shared/lead-campaigns.queries.ts`); chuyển entity sang `campaigns` sẽ tạo cạnh leads → campaigns, thành vòng với campaigns → leads. Để G6 quyết định.
- **Việc ghi sang phía lead**: tạo lead từ form vốn đã là `LeadsService.createFromForm` (từ G6 gọi thẳng `LeadCreateService.createFromForm`). Liên hệ SEMINAR khi điểm danh (bảng `interactions`, chưa có chủ rõ, câu C2 ở mục 14) vẫn do `campaigns` ghi: đưa sang `leads` cần thêm một hàm mới bên `leads`, không phải việc dời file, nên câu ghi này cùng mọi câu đọc `leads` (và `applications` cho APE, LEAD-32) gom vào `shared/campaign-leads.queries.ts` cho G6.
- **Turnstile chỉ có `turnstile.adapter.ts`**, không có `.port.ts`, `.fake.ts`: theo mục 8, chỉ viết cổng khi có từ hai bản cài đặt thật. Lớp `TurnstileVerifier` giữ tên và là token để tiêm; cách chọn theo biến môi trường (có khóa thì gọi Cloudflare, không có khóa thì cho qua khi phát triển và test, đóng form ở production) giữ nguyên trong lớp này. Test e2e vẫn thay nó bằng bản giả qua `overrideProvider`.
- **Route cài đặt form (`PUT /campaigns/:id/form`) chuyển sang `public-form/`** (`PublicFormSettingsController`, cùng đường dẫn `campaigns`, tag `Campaigns`), để mọi thứ của CMP-4 ở một thư mục; route người tham dự sang `CampaignMembersController`. Thứ tự controller trong module (`CampaignsController`, `PublicFormSettingsController`, `CampaignMembersController`, `PublicFormsController`) giữ đúng thứ tự route cũ, nên tài liệu OpenAPI giống hệt trước, chỉ `operationId` của 3 route đổi. Không có đường dẫn tĩnh nào trùng chỗ với `:id` giữa các controller (`owners` vẫn đứng trước `:id` trong `CampaignsController`).
- **`CampaignsService` chia ba**: `CampaignsService` (danh sách, người phụ trách, tạo, sửa, xóa), `CampaignDetailService` (trang chiến dịch, gọi `CampaignMembersService.rows` cho người tham dự hội thảo), `CampaignMembersService`. Các hàm riêng tư cũ (`scopeOf`, `manages`, `requireManage`, `seesAllLeads`, `find`) thành hàm của `shared/campaign.access.ts`.
- **E2e**: `campaigns.e2e-spec.ts` tách thành `management` (CMP-1 + CMP-5, CMP-3, CMP-5 + DATA-8, TEN-7) và `members` (CMP-2); `members` tự dựng lại trong `beforeAll` hai chiến dịch và ba lead mà hai ca đầu tạo. `public-form.e2e-spec.ts` chuyển nguyên, chỉ đổi đường dẫn import (bản giả Turnstile lấy `adapters/turnstile.adapter.js`). Kỳ vọng không đổi. `imports/test/unit/templates.spec.ts` đổi đường dẫn import của `CampaignFieldsDto`.
- Còn lại cho G6: `shared/campaign-leads.queries.ts` (đọc `leads`, `applications`; ghi `interactions`), `shared/campaign-users.queries.ts` (`users`), `public-form/public-form.queries.ts` (`tenants`, `tenant_settings`); phía ngược lại `leads/shared/lead-campaigns.queries.ts` và `clients/lead-link/lead-link.queries.ts` vẫn đọc / ghi bảng của `campaigns`. Không có hàm nào cho G5.

### 9.16 `tenants` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 9 file (859 dòng), `tenants.service.ts` 384 dòng làm mọi việc (GA, cài đặt, ma trận quyền, gói), hai entity trong `infrastructure/`; `tenants.service.ts` lấy `quietHoursOf` từ `notifications` trong khi `notifications` gọi `TenantsService` (vòng tenants ↔ notifications). Sau G4: 4 thư mục nghiệp vụ và `shared/`, 19 file code (1.166 dòng), lớn nhất `tenant-settings.service.ts` 142 dòng; không hàm nào trên 100 dòng; mọi câu SQL và lời gọi repository trong `.queries.ts`; `tenants` không import `notifications`.

```text
modules/tenants/
  tenants.module.ts             26   2 controller, 5 provider; export TenantRegistryService, TenantSettingsService,
                                     PlanLimitsService, SeatCountService
  tenants.api.ts                30   TenantsModule, TenantRegistryService, TenantSettingsService, PlanLimitsService,
                                     TenantPermissionsService, SeatCountService,
                                     PERMISSIONS_VERSION, DEFAULT_LEAD_RULES, TenantStatus, NO_LIMITS, limitsOf,
                                     TenantLimits, các hàm giờ yên lặng (QuietHours, quietHoursOf, inQuietHours...)

  registry/                          GA: ĐỌC, DANH SÁCH, TẠO, SỬA, TRẠNG THÁI
    tenant-registry.service.ts 104   TenantRegistryService: GA của phạm vi, GA bất kỳ cho console (TEN-6), GA đang
                                     hoạt động (TASK-7), danh sách (TENANT-4), tạo với quyền mặc định (PERM-2), sửa
    tenant-registry.queries.ts  75   SQL trên `tenants`, thêm dòng `tenant_settings` khi tạo GA

  settings/                          CÀI ĐẶT GA, GIỜ YÊN LẶNG (mục 5.2)
    settings.controller.ts      65   SettingsController: GET / PUT /settings
    settings.dto.ts            137   UpdateSettingsDto, ProfileDto, LeadRulesDto, QuietHoursDto...
    tenant-settings.service.ts 142   TenantSettingsService: đọc cài đặt, màn hình Cài đặt GA, quy tắc lead (LEAD-29),
                                     lưu theo version (`409 stale_settings`, có audit), khóa khi kiểm Chủ GA cuối (ROLE-5)
    tenant-settings.queries.ts  42   đọc, ghi theo version, khóa dòng `tenant_settings`
    quiet-hours.rules.ts        50   giờ yên lặng (NTF-3), giờ Việt Nam, vòng buổi sáng (từ `notifications`)

  permissions/                       MA TRẬN PHÂN QUYỀN (mục 4.2)
    permissions.controller.ts   64   PermissionsController: GET / PUT /permissions
    permissions.dto.ts          43   UpdatePermissionsDto, GrantsDto
    tenant-permissions.service.ts 101  TenantPermissionsService: khi khởi động cấp quyền mới cho GA cũ (PERM-2, có
                                     audit), ma trận, sửa ma trận (có audit)
    tenant-permissions.queries.ts 43  SQL cấp quyền theo bước, nâng `permissions_version`, ghi ma trận

  plan-limits/                       GÓI DỊCH VỤ: SỐ NGƯỜI, TOKEN AI, DUNG LƯỢNG
    plan-limits.service.ts      41   PlanLimitsService: hạn mức, số ghế đã dùng, chặn khi đủ ghế (`409 plan_user_limit`)
    plan-limits.queries.ts      15   đếm tài khoản chưa lưu trữ (đọc `users`, G6)
    plan-limits.rules.ts        18   TenantLimits, NO_LIMITS, limitsOf (trước nằm trong file entity)

  shared/
    tenant.entities.ts         118   Tenant, TenantSettings, TenantStatus, LeadRules, DEFAULT_LEAD_RULES...
    permission-steps.constants.ts 17  PERMISSION_STEPS, PERMISSIONS_VERSION (registry và permissions cùng dùng)
    tenants.service.ts               G6: đã xóa (mặt tiền chuyển tiếp, mục 12.5)

  test/
    unit/  quiet-hours (từ `notification-rules.spec.ts`)
    e2e/   settings, plan-limits, permissions
```

Khác với bản thiết kế trước của mục này:

- **Cắt vòng tenants ↔ notifications**: quy tắc giờ yên lặng (`minutesOfDay`, `vietnamMinutes`, `QuietHours`, `DEFAULT_QUIET_HOURS`, `quietHoursOf`, `inQuietHours`) chuyển từ `notifications/notification-rules.ts` về `settings/quiet-hours.rules.ts`, kèm `morningRoundDue` (vòng buổi sáng chạy khi hết giờ yên lặng). `work/reminders/reminders.job.ts`, `ai/automation/ai-automation.job.ts`, `ai-automation.rules.ts` lấy các hàm này qua `tenants.api.ts`. `notifications` gọi `tenants` qua `tenants.api.ts`.
- **Giữ mặt tiền `TenantsService`** ở `shared/` (14 file của 8 module gọi nó), chỉ còn những hàm module khác dùng. `platform` và `test/support/demo-data.ts` tiêm thẳng `TenantRegistryService`; hai bộ e2e gọi `TenantPermissionsService.onModuleInit()` thay cho `TenantsService.onModuleInit()`. **Đã xóa ở G6** (mục 12.5): nơi gọi tiêm thẳng `TenantRegistryService` (`getById`, `activeIds`), `TenantSettingsService` (`getSettings`, `leadRules`, `lockHeads`), `PlanLimitsService` (`limits`, `assertSeat`).
- **`PermissionsController` gọi một hàm** `TenantPermissionsService.matrix` (trước controller tự dựng `{ grants, catalog }`); dữ liệu trả về giữ nguyên.
- Tên lớp controller giữ nguyên, `operationId` không đổi.
- **E2e**: `settings`, `plan-limits` chuyển nguyên từ `backend/test/`; `permissions` là khối "permission matrix" của `backend/test/auth.e2e-spec.ts`. Ca TEN-2 (mọi bảng có RLS) ở lại `backend/test/row-level-security.e2e-spec.ts`, vì nó kiểm bảng của mọi module (mục 7).
- Còn lại cho G6: `plan-limits.queries.ts` đọc `users`. Không có hàm nào cho G5.

### 9.17 `notifications` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 8 file (796 dòng), `notifications.service.ts` 408 dòng (vượt trần) làm cả gửi, chuông, danh sách, đã đọc, tùy chọn; SQL trong service, kể cả đọc và ghi `users`. Sau G4: 3 thư mục nghiệp vụ và `shared/`, 16 file code (913 dòng), lớn nhất `notifications.service.ts` 160 dòng; không hàm nào trên 100 dòng; mọi câu SQL trong `.queries.ts`.

```text
modules/notifications/
  notifications.module.ts       22   2 controller, 3 provider; import TenantsModule qua tenants.api.ts
  notifications.api.ts          22   NotificationsModule, NotificationsService, NotificationInput, các hằng nhắc việc
                                     (DUE_LOOKBACK_MS, APPOINTMENT_NOTICE_MS...), nextDayMonths

  delivery/                          GỬI, CHỐNG GỬI TRÙNG
    notifications.service.ts   159   NotificationsService (module khác gọi): người nhận được nhắc (CMT-5), gửi
                                     (NTF-1, NTF-3, NTF-5), theo mã đại lý, giữ khóa nhắc việc (`notice_keys`)
    delivery.queries.ts         32   thêm thông báo, giữ khóa trong `notice_keys`
    notification-requests.job.ts 23  (G7 bước 2) khai báo topic outbox `notification.requested` → queue
                                     `notifications`; worker tạo thông báo request đã yêu cầu (`notifyLater`)
    delivery.constants.ts       10   (G7 bước 2) tên topic, khóa chống trùng `outbox:<id>`

  retention/                         DỌN THÔNG BÁO CŨ (G7 bước 5, mục 4.4 của thiết kế)
    notification-retention.job.ts 80 NotificationRetentionJob: 02:45 mỗi đêm, queue `maintenance`: thông báo quá
                                     180 ngày (mục 18.7), khóa `notice_keys` quá 60 ngày, mỗi lần 5.000 dòng
    notification-retention.queries.ts 47 xóa theo tuổi trên mọi GA (kết nối platform, lý do `maintenance`)

  inbox/                             CHUÔNG, DANH SÁCH, ĐÃ ĐỌC (mục 17.12)
    notifications.controller.ts 59   NotificationsController: GET /notifications, /unread, POST /read
    inbox.dto.ts                37   ListNotificationsQueryDto, MarkReadDto
    inbox.service.ts            68   NotificationInboxService: danh sách kèm tên (NTF-4), số chưa đọc, đánh dấu đã đọc
    inbox.queries.ts           110   trang thông báo, đếm chưa đọc, đánh dấu, tên lead / việc / người / nhóm / khách
    notification.view.ts        30   subjectKey, một dòng của danh sách

  preferences/                       TÙY CHỌN NHẬN (NTF-3)
    notification-prefs.controller.ts 48  NotificationPrefsController: GET / PUT /notifications/prefs
    notification-prefs.dto.ts   31   NotificationPrefDto, NotificationPrefsDto
    notification-prefs.service.ts 69  NotificationPrefsService: xem, bật / tắt theo sự kiện (có audit)

  shared/
    notification.entities.ts    47   Notification, NoticeKey
    notification.rules.ts       68   loại thông báo, kênh, wantsInApp, hằng nhắc việc, nextDayMonths
                                     (trước là `notification-rules.ts`, bỏ phần giờ yên lặng)
    notification.access.ts       8   tài khoản không có GA nhận 403
    notification-users.queries.ts 111  mọi câu SQL của notifications trên `users`: người nhận, theo mã đại lý,
                                     đọc / ghi `notification_prefs` (G6)

  test/
    unit/  notification-rules
    e2e/   delivery, inbox, preferences
```

Khác với bản thiết kế trước của mục này:

- **`NotificationsService` giữ tên và chỉ còn phần gửi**: mọi module khác chỉ gọi `activeActors`, `notify`, `notifyAgent`, `usersByAgent`, `claim`, nên không cần mặt tiền; chuông và tùy chọn sang `NotificationInboxService`, `NotificationPrefsService`.
- **Giờ yên lặng chuyển về `tenants`** (mục 9.16); `notifications.api.ts` thôi xuất các hàm đó.
- **Controller tách hai** (`inbox/`, `preferences/`), cùng đường dẫn `notifications`, tag `Notifications`, theo thứ tự route cũ; tài liệu OpenAPI giống hệt trước, chỉ `operationId` của hai route `prefs` đổi (`NotificationsController_*` thành `NotificationPrefsController_*`).
- **Câu SQL trên `users` gom vào `shared/notification-users.queries.ts`** (nợ `foreign-read`, `foreign-write` giữ một mục mỗi loại).
- **E2e**: `backend/test/notifications.e2e-spec.ts` thành `delivery`; ca NTF-3 tắt sự kiện sang `preferences`, ca "marking read" sang `inbox`. Hai file mới tự dựng lại trong `beforeAll` phần dữ liệu các ca trước để lại (lead của FC, một góp ý FC đã được báo; hai thông báo chưa đọc của FC). Kỳ vọng không đổi.
- Còn lại cho G6: `shared/notification-users.queries.ts`; `inbox.queries.ts` đọc tên trên bảng của `leads`, `work`, `users`, `chat`, `clients` (tên bảng ghép động nên công cụ không đếm). Không có hàm nào cho G5.

### 9.18 `platform` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 6 file (630 dòng); `platform.controller.ts` khai hai controller, `platform.service.ts` 270 dòng gồm quản lý GA, cài đặt nền tảng và câu kiểm Platform Admin đầu tiên, SQL trong service. Sau G4: 3 thư mục nghiệp vụ và `shared/`, 11 file code (734 dòng), lớn nhất `ga-management.service.ts` 222 dòng; mọi câu SQL trong `.queries.ts`.

```text
modules/platform/
  platform.module.ts            28   3 controller, 4 provider
  platform.api.ts                5   (không module nào dùng platform)

  ga-management/                     PLATFORM ADMIN QUẢN LÝ GA, GÓI
    ga-management.controller.ts 121  PlatformController: /platform/tenants (danh sách, tạo, sửa, người dùng của GA,
                                     cấp lại link mời, đặt lại MFA)
    ga-management.dto.ts       132   CreateTenantDto, UpdateTenantDto, TenantLimitsDto, ListTenantsQueryDto
    ga-management.service.ts   225   GaManagementService: danh sách (TENANT-4), tạo GA và Chủ GA (TENANT-2), sửa,
                                     tạm ngưng (TENANT-3), đọc chéo GA luôn có audit trước (TEN-6)

  settings/                          CÀI ĐẶT NỀN TẢNG (USER-16)
    platform-settings.controller.ts 57  PlatformSettingsController: GET / PUT /platform/settings
    platform-settings.dto.ts    12   PlatformSettingsDto
    platform-settings.service.ts 68  PlatformSettingsService: đọc, lưu `mfaEnforced` (có audit)
    platform-settings.queries.ts 27  SQL trên `platform_settings`

  job-failures/                      JOB NỀN HỎNG HẲN: XEM VÀ CHẠY LẠI (thiet-ke-he-thong.md mục 13.1, bổ sung bước 5)
    job-failures.controller.ts  73   JobFailuresController: GET /platform/job-failures, POST /platform/job-failures/{id}/retry (202)
    job-failures.dto.ts        111   ListJobFailuresQueryDto (lọc theo queue), JobFailureDto, JobFailuresPageDto
    job-failures.service.ts    116   JobFailuresConsoleService: danh sách (audit CROSS_TENANT_READ), chạy lại (409 theo lý do,
                                     ghi outbox qua `requestJobRetry` của core, audit UPDATE); SQL trên `job_failures` nằm ở
                                     `core/queue/job-failures.queries.ts` vì bảng thuộc `core`
    job-failures.rules.ts       63   retryRefusal (được chạy lại không, mã lỗi 409), retryState (PENDING, RETRIED, GONE, FAILED_AGAIN)
    job-failures.view.ts        41   dòng → JobFailureDto
    job-failure-tenants.queries.ts 20  tên và mã GA của một trang (cột công bố của `tenants`)

  bootstrap/
    platform-admin-bootstrap.service.ts 45  tạo Platform Admin đầu tiên từ biến môi trường

  shared/
    platform-users.queries.ts   39   mọi câu SQL của platform trên `users`: số người và lần đăng nhập cuối của mỗi
                                     GA, đã có Platform Admin chưa (G6)

  test/
    unit/  job-failures
    e2e/   ga-management, settings, job-failures
```

Khác với bản thiết kế trước của mục này:

- **Thư mục tên `ga-management/`**, không phải `tenants/`, để không lẫn với module `tenants` (trong đó `registry/` giữ bảng `tenants`; `ga-management/` là màn hình của Platform Admin, gọi `TenantRegistryService` qua `tenants.api.ts`).
- `PlatformService` tách thành `GaManagementService`, `PlatformSettingsService`; câu kiểm Platform Admin đầu tiên vào `bootstrap/` (gọi `shared/platform-users.queries.ts`). Tên hai controller giữ nguyên, `operationId` không đổi.
- **E2e**: `ga-management` là khối "platform" của `backend/test/auth.e2e-spec.ts` cộng ca lọc GA theo trạng thái (trước nằm trong khối audit). `settings` là ca "the Platform Admin stops forcing MFA set-up" chuyển từ `auth/test/e2e/mfa.e2e-spec.ts`: ca này kiểm route `/platform/settings`; `beforeAll` dựng lại điều các ca MFA trước để lại (bật buộc MFA, Chủ GA 1 đã bật MFA, GA 1 buộc MFA với mọi người).
- Còn lại cho G6: `shared/platform-users.queries.ts`. Không có hàm nào cho G5.
- **`job-failures/`** (03/12/2026, sau G7 bước 5): bảng `job_failures` thuộc `core/queue`, nên `platform` không có SQL trên bảng này: service gọi các hàm của `core/queue/job-failures.queries.ts` và `core/queue/job-retry.ts` (core là hạ tầng, module nào cũng được import), truyền `db` của transaction `platform-console`. Việc chạy lại ở worker là `core/queue/job-retry.job.ts` (topic outbox `job.retry-requested`, queue `maintenance`), vì nó ghi `job_failures` và hỏi Redis hàng đợi.

### 9.19 `audit` (đã chuyển, G4 ngày 02/12/2026)

Trước G4: 6 file (450 dòng), `audit.service.ts` 215 dòng làm cả ghi sự kiện và màn hình Nhật ký, SQL trong service. Sau G4: 2 thư mục nghiệp vụ và `shared/`, 10 file code (534 dòng).

```text
modules/audit/
  audit.module.ts               13   @Global; 1 controller, 2 provider; export AuditService
  audit.api.ts                   8   AuditService, AuditAction

  log/                               GHI SỰ KIỆN, CHUỖI HASH (AUD-1 đến AUD-4)
    audit.service.ts            69   AuditService.record: trong transaction của người gọi, hash nối sự kiện trước
    audit-log.queries.ts        56   giữ đầu chuỗi (`audit_chains`), thêm sự kiện, ghi hash mới

  viewer/                            MÀN HÌNH NHẬT KÝ (AUD-5, UI-3)
    audit.controller.ts         43   AuditController: GET /audit
    audit.dto.ts                85   ListAuditQueryDto
    audit-viewer.service.ts     67   AuditViewerService: trang nhật ký kèm tên người làm và người bị tác động
    audit-viewer.queries.ts     50   lọc, sắp xếp, phân trang; tên người trong GA; ai là nhân viên DLVN (đọc `users`, G6)
    audit-event.view.ts         42   một dòng: người làm, người bị tác động; nhân viên DLVN chỉ hiện vai trò (TEN-3)

  shared/
    audit.entities.ts           91   AuditEvent, AuditChain, AuditAction

  test/
    e2e/   log, viewer
```

- `AuditService` chỉ còn `record` (mọi module gọi); `list` sang `AuditViewerService`. Tên controller giữ nguyên.
- **E2e** từ khối "AUD: audit trail" của `backend/test/auth.e2e-spec.ts`: `viewer` (ba ca AUD-5, UI-3), `log` (hai ca AUD-1 và ca AUD-4). `viewer` dựng lại trong `beforeAll` một lần đọc chéo GA của Platform Admin (CROSS_TENANT_READ mà ca TEN-6 để lại); `log` dựng lại các sự kiện của chuỗi nền tảng mà ca TENANT-2, TENANT-3 để lại (tạo GA, Chủ GA nhận lời mời, tạm ngưng rồi kích hoạt lại). Kỳ vọng không đổi.
- Còn lại cho G6: `viewer/audit-viewer.queries.ts` đọc `users`.

### 9.20 `access` (đã chuyển, G4 ngày 02/12/2026)

G1 đã đưa quy tắc phân quyền vào `permissions/`, `reach/`, `privacy/` (mục 12.1). G4 dời hai file còn ở gốc:

```text
modules/access/
  access.module.ts               9
  access.api.ts                 20   (giữ nguyên các tên xuất)
  permissions/permissions.rules.ts 73
  reach/reach.rules.ts          11
  reach/access.service.ts       30   AccessService.leadAgentCodes: ai thấy lead của ai (LEAD-6, SCOPE-1..3)
  privacy/contact-privacy.rules.ts 27
  departed/departed-codes.queries.ts 17  CLOSED_CARE, departedCodesSql: mã đại lý của người đã nghỉ (câu 12e,
                                     AGT-7, LEAD-9; trước là `departed.ts`)
  test/unit/permissions.spec.ts
```

- `departedCodesSql` là một đoạn SQL đọc `users`, `agents`, nên đặt tên `.queries.ts` (hết mục `data-access-outside-queries`; hai mục `foreign-read` giữ nguyên, chỉ đổi đường dẫn, G6).
- `access` không có controller nên không có e2e; quyền riêng tư bán hàng được kiểm ở `backend/test/sales-privacy.e2e-spec.ts` (xuyên `leads`, `clients`, `work`, ở lại `backend/test/`, mục 7).

### 9.21 `geo` (đã chuyển, G4 ngày 02/12/2026)

```text
modules/geo/
  geo.module.ts                 12   @Global
  geo.api.ts                     5   GeoService
  units/                             TỈNH, XÃ / PHƯỜNG SAU 1/7/2025
    geo.controller.ts           38   GET /geo/provinces, /geo/provinces/:code/wards (đã ở đây từ G1)
    geo.service.ts             124   GeoService, shortPlaceName, provinceKey
    vn-units.data.ts         3.379   dữ liệu sinh tự động, không sửa tay
  test/
    unit/  units (từ `geo.service.spec.ts`)
    e2e/   units
```

- Hai migration (`1764604800000-geo-units.ts`, `1764864000000-drop-lead-region.ts`) chỉ đổi đường dẫn import tới `units/`.

### 9.22 `feedback` (mới, 17/12/2026)

```text
modules/feedback/
  feedback.module.ts                 GÓP Ý CẢI THIỆN NỀN TẢNG, CHO CHỦ GA
  feedback.api.ts                    FeedbackModule
  inbox/
    feedback.controller.ts           POST /feedback (multipart), GET /feedback, GET /feedback/:id/images/:imageId
    feedback.service.ts              gửi (ảnh, giới hạn, kiểm toán, thông báo), danh sách, ảnh
    feedback.queries.ts              bảng feedback
    feedback.rules.ts                loại, giới hạn, đường dẫn màn hình
    feedback.dto.ts                  trường của form gửi, lọc danh sách
    feedback-upload.util.ts          đọc multipart (multer)
  test/
    unit/  feedback.rules
    e2e/   inbox
```

- Mã hóa lại ảnh dùng chung với ảnh ghi chú lead qua `leads.api.ts` (`processImage`, `reserveUpload`, `sniffImage`), nên `feedback` ở tầng 2, sau `leads`.

### 9.23 `notebook` (mới, 18/12/2026)

```text
modules/notebook/
  notebook.module.ts                 SỔ TAY CỦA TÔI (GHI CHÚ NHANH, CHỈ NGƯỜI VIẾT ĐỌC)
  notebook.api.ts                    NotebookModule
  notes/
    notebook.controller.ts           GET /notebook, POST /notebook, PATCH /notebook/:id, DELETE /notebook/:id
    notebook.service.ts              chủ sổ, giới hạn, kiểm toán
    notebook.queries.ts              bảng quick_notes
    notebook.rules.ts                độ dài, số ghi chú mỗi người
    notebook.dto.ts                  nội dung ghi chú, dạng trả về
  test/
    e2e/   notes
```

- Không dùng module nghiệp vụ nào; đặt ở tầng 2 cạnh `feedback`.

## 10. Giữ cho nhất quán bằng công cụ

Quy tắc không được máy kiểm thì sẽ trôi (chính repo này là ví dụ: ba tài liệu cũ nói ba kiểu). Vì vậy các quy tắc ở mục 3-7 được kiểm tự động bởi ba bộ test trong `backend/test/architecture/`. Chúng chạy cùng unit test (`npm --prefix backend test`), nên có trong `npm run check`, hook trước khi push và CI. Chúng chỉ đọc mã nguồn, không cần database, chạy dưới một giây. Từ G6, **vi phạm nào cũng làm test hỏng**: không còn danh sách nợ (xem dưới).

| Bộ test | Luật (tên đứng đầu thông báo lỗi) | Bắt được |
|---|---|---|
| `layout.spec.ts` | `root-file`, `module-shape`, `folder-name`, `legacy-folder`, `too-deep`, `crowded-folder`, `module-file-class` | File nằm ở gốc module; module thiếu `api.ts`, thư mục nghiệp vụ hoặc `test/`; thư mục `infrastructure/` kiểu cũ; thư mục lồng sâu; thư mục quá 12 file; class khác nằm trong file module |
| | `file-name` | Tên không phải `<tên>.<loại>.ts`, loại ngoài bảng mục 4, tên `utils` / `helpers` |
| | `max-lines`, `max-function-lines` | File vượt trần của loại; hàm trên 100 dòng (đo bằng cây cú pháp của TypeScript) |
| | `test-place`, `no-e2e` | Spec nằm ngoài `test/unit`, `test/e2e`; nghiệp vụ có controller mà không có bộ e2e cùng tên |
| `imports.spec.ts` | `cross-module`, `layer`, `module-cycle` | Import vào bên trong module khác; module tầng dưới import tầng trên; module phụ thuộc vòng |
| | `infrastructure-imports-module` | `core/`, `common/`, `config/` import `modules/` |
| | `file-cycle`, `kind-import` | File import vòng nhau; `.rules.ts` import NestJS / TypeORM / `core/`; controller import `TenantDb`; loại file import loại không được phép |
| `ownership.spec.ts` | `foreign-write`, `foreign-read` | SQL ghi hoặc đọc bảng của module khác (bảng sở hữu ở `ownership.ts`, khớp mục 11), trừ cột công bố (`PUBLISHED_COLUMNS`) và nơi đọc chéo có tên (`CROSS_READERS`, mục 6.3 quy tắc 3) |
| | `data-access-outside-queries` | SQL hoặc lời gọi repository nằm ngoài `.queries.ts` |
| | `entity-owner`, `entity-import`, `entity-export` | Entity khai ở module không sở hữu bảng; module import (dạng giá trị) entity của bảng không phải của mình; `api.ts` xuất lại entity của bảng chỉ có một chủ (mục 12.5) |
| | (không tên) | Bảng mới trong migration chưa khai chủ sở hữu; module mới chưa khai tầng |

Các con số (trần, tầng, loại file) nằm ở `backend/test/architecture/conventions.ts`; đổi ở đó thì sửa cả tài liệu này.

Giới hạn của phép kiểm sở hữu bảng: nó đọc tên bảng trong chuỗi SQL, nên không thấy tên bảng ghép lúc chạy, và không thấy lệnh ghi qua repository của TypeORM (trường hợp đó bị bắt ở luật `cross-module` vì phải import entity của module khác).

**Danh sách nợ (G0 đến G6, đã bỏ).** Lúc G0, vi phạm của code cũ được ghi vào `backend/test/architecture/debt/layout.json`, `imports.json`, `ownership.json` (do `debt.ts` đọc). Test cho qua các mục có trong danh sách, chặn mọi vi phạm mới, báo lỗi khi một mục đã sửa mà chưa gỡ, và file / hàm đã vượt trần không được dài thêm; lệnh `npm --prefix backend run arch:debt` viết lại danh sách sau khi sửa, và danh sách chỉ được ngắn đi. **Từ G6 (03/12/2026) danh sách rỗng nên đã xóa** thư mục `debt/`, file `debt.ts` và lệnh `arch:debt`: mỗi bộ test so thẳng kết quả với danh sách rỗng (`expect(found, '<luật>: <cách sửa>').toEqual([])`), nên vi phạm nào cũng làm test hỏng, thông báo lỗi ghi tên luật và cách sửa. Ngoại lệ chỉ còn những gì có tên trong `ownership.ts` (`PUBLISHED_COLUMNS`, `CROSS_READERS`, mục 6.3); không nới `conventions.ts` hay `ownership.ts` để một tính năng qua được test.

Số nợ qua từng bước (lịch sử; G5: 62 mục, G6: 0 mục, chi tiết ở mục 12.4, 12.5):

| Luật | G0 | G1 | G2 | G3 | G4 | | Luật | G0 | G1 | G2 | G3 | G4 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `cross-module` | 237 | 99 | 99 | 75 | 0 | | `max-lines` | 33 file | 33 | 29 | 13 | 1 |
| `root-file` | 136 | 136 | 116 | 75 | 0 | | `max-function-lines` | 30 hàm | 30 | 28 | 12 | 7 |
| `foreign-read` | 65 | 65 | 61 | 60 | 54 | | `test-place` | 30 | 30 | 23 | 12 | 0 |
| `module-shape` | 63 | 35 | 33 | 27 | 0 | | `foreign-write` | 14 | 14 | 13 | 11 | 8 |
| `module-cycle` | 43 cạnh | 41 | 41 | 37 | 0 | | `infrastructure-imports-module` | 11 | 0 | 0 | 0 | 0 |
| `data-access-outside-queries` | 41 file | 41 | 36 | 25 | 0 | | `legacy-folder` | 10 | 10 | 10 | 7 | 0 |
| `layer` | 4 | 4 | 4 | 2 | 0 | | `module-file-class` | 4 | 1 | 1 | 1 | 0 |
| `kind-import` | 3 | 3 | 3 | 0 | 0 | | `file-cycle`, `too-deep`, `file-name`, `folder-name`, `no-e2e`, `crowded-folder` | 0 | 0 | 0 | 0 | 0 |
| **Tổng** | | | | | | | | 497 | | | 357 | 70 |

Ở mọi bước, không luật nào tăng số mục, và không file hay hàm nào đã vượt trần dài thêm. Khi một file dời chỗ, vi phạm cố ý giữ lại của nó (import trên vòng phụ thuộc, hàm chờ G5, đọc bảng chờ G6) mang đường dẫn mới; mỗi trường hợp như vậy đã được kiểm.

Ngoài công cụ:

- Skill `.claude/skills/ga-crm-feature/SKILL.md` đã viết lại theo tài liệu này (02/12/2026), vì đây là thứ mỗi phiên làm việc đọc trước khi viết code.
- `CLAUDE.md` có một dòng trỏ tới tài liệu này.
- Luật `max-lines` và `import/no-cycle` của oxlint không dùng: lúc G0 oxlint không có danh sách nợ nên bật lên sẽ báo lỗi toàn bộ code cũ. Nay test kiến trúc đã làm hai việc đó (trần theo loại file, vòng giữa file và giữa module) nên không cần bật thêm.

## 11. Module sở hữu bảng nào

| Module | Bảng |
|---|---|
| `tenants` | `tenants`, `tenant_settings` |
| `users` | `users` |
| `auth` | `sessions`, `login_attempts`, `hub_sign_in_codes`, `invitations`, `password_resets` (hai bảng sau hiện do cả `users` và `auth` ghi: chốt khi chuyển hai module này) |
| `audit` | `audit_events`, `audit_chains` |
| `agents` | `agents` |
| `leads` | `leads`, `lead_options`, `lead_history`, `lead_supporters` |
| `campaigns` | `campaigns`, `campaign_members`, `form_hits` |
| `clients` | `clients`, `policies`, `applications`, `family_links`, `insurance_programs`, `record_changes`, `client_care_records`, `client_referrals`, `success_activities` |
| `work` | `tasks`, `calendar_tokens` |
| `assignments` | `assignment_requests` |
| `notifications` | `notifications`, `notice_keys` |
| `imports` | `imports`, `import_rows`, `import_errors`, `import_checkpoints` |
| `chat` | `conversations`, `conversation_members`, `messages`, `chat_files` |
| `feedback` | `feedback` |
| `ai` | `ai_settings`, `ai_provider_keys`, `ai_conversations`, `ai_messages`, `ai_usage`, `ai_preferences`, `ai_memories`, `ai_automations` |
| `presence` | `activity_days` |
| `products` | `products` |
| `geo` | `provinces`, `wards` |
| `platform` | `platform_settings` |
| `core/persistence` | `outbox`, `job_locks`; `idempotency_keys` không code nào dùng, bỏ ở bước 2 (`docs/backlog-schema.md`) |
| `core/queue` | `job_failures` (job hỏng ở lần thử cuối, mọi queue; G7 bước 5) |
| **Chưa có chủ rõ** | `interactions` (ghi chú, liên hệ) và `comments` (góp ý): `leads` và `clients` cùng ghi. Xem câu C2 ở mục 14 |

Cột công bố (mục 6.3, quy tắc 2; `PUBLISHED_COLUMNS` trong `backend/test/architecture/ownership.ts`): module khác chỉ được đọc các cột này, qua bí danh bảng, trong câu SQL của mình. Bảng không có trong danh sách thì đọc qua `api.ts` của chủ bảng.

| Bảng (chủ) | Cột công bố | Dùng để |
|---|---|---|
| `users` (`users`) | `id`, `tenant_id`, `name`, `status`, `agent_code`, `archived_at` | Hiện tên người trong danh sách (chat, người hỗ trợ lead), lọc tài khoản còn hoạt động, nối mã đại lý; `archived_at` chọn tài khoản giữ mã đại lý đã nghỉ gần nhất (việc dở của người đã nghỉ) |
| `tenants` (`tenants`) | `id`, `status`, `name`, `ga_code` | GA còn hoạt động không (kiểm phiên, lịch), tên và mã GA để hiện |
| `agents` (`agents`) | `tenant_id`, `agent_code`, `name`, `status`, `end_date` | Tên trên cây, đại lý còn làm việc không (mã đã nghỉ, lần tải Success gần nhất) |

## 12. Lộ trình chuyển đổi

Nguyên tắc: **không viết lại, không đổi hành vi, không đổi API, không đổi bảng.** Mỗi bước là một PR nhỏ, deploy và hoàn tác độc lập.

Quy tắc cho mọi PR tái cấu trúc:

1. Chỉ dời / tách, không sửa logic. Dời bằng `git mv` để lịch sử file đi theo.
2. `npm run check` xanh; bộ e2e của module đó xanh.
3. Tài liệu OpenAPI (Swagger `/docs`) trước và sau giống hệt nhau.
4. Một thời điểm chỉ chuyển **một** module, ghi ở `docs/HANDOFF.md`; trong lúc đó các phiên khác không sửa module ấy (tránh xung đột khi nhiều phiên cùng làm trong một thư mục).
5. Gỡ các mục đã sửa khỏi danh sách nợ trong cùng PR (`npm --prefix backend run arch:debt`). Từ G6 không còn danh sách nợ: test kiến trúc phải xanh mà không có ngoại lệ nào ngoài những gì có tên ở mục 6.3.

| Bước | Việc | Xong khi | Công sức **[Giả định]** |
|---|---|---|---|
| **G0. Công cụ và quy ước** (**xong 02/12/2026**) | Ba test kiến trúc + danh sách nợ ghi toàn bộ vi phạm hiện có; sửa `vitest.config.ts`, `vitest.config.int.ts`, `tsconfig.build.json` cho thư mục `test/` trong module; viết lại skill `ga-crm-feature`; thêm dòng vào `CLAUDE.md` | Test chặn vi phạm mới; code mới bắt đầu theo khuôn | Đã làm |
| **G1. Dọn nền** (**xong 02/12/2026**) | `common/rbac.ts` → `modules/access` (phần nghiệp vụ); gộp chuẩn hóa số điện thoại; `core/db/entities.ts` → `src/app.entities.ts`; controller ra khỏi file module (`geo`, `products`, `platform`); tạo `<module>.api.ts` cho cả 21 module (re-export đúng những gì đang được dùng từ ngoài) và đổi import chéo sang `api.ts` | Kết quả ở mục 12.1 | Đã làm |
| **G2. Module mẫu: `ai`** (**xong 02/12/2026**) | Dời và tách theo mục 8; chuyển 6 bộ e2e và 7 spec vào `ai/test/` | `ai` đúng khuôn, không còn mục nào của `ai` trong danh sách nợ (45 mục đã gỡ) | Đã làm |
| **G3. Ba module lớn**, lần lượt `leads` → `clients` → `imports` (**xong 02/12/2026**) | Mỗi module theo sơ đồ ở mục 9.1 đến 9.3; chuyển các file kế hoạch nhập về module sở hữu dữ liệu | Kết quả ở mục 12.2 | Đã làm |
| **G4. Các module còn lại** (**xong 02/12/2026**) | 17 module trong 6 đợt, đợt đầu cắt hai vòng phụ thuộc lớn | Kết quả ở mục 12.3 | Đã làm |
| **G5. Chia hàm dài** (**xong 02/12/2026**) | 7 hàm còn trên 100 dòng sau G4, tất cả ở `leads` và `clients`, và file `success-plan.rules.ts` (595 dòng) | Kết quả ở mục 12.4 | Đã làm |
| **G6. Sở hữu bảng** (**xong 03/12/2026**) | Thay SQL đọc / ghi chéo bảng (`users`, `leads`, `clients`, `agents`...) bằng hàm của module sở hữu, cột công bố, điểm móc; đo tốc độ truy vấn trước và sau ở các màn hình danh sách; xóa các service mặt tiền chuyển tiếp | Kết quả ở mục 12.5: danh sách nợ rỗng, đã xóa thư mục `debt/` | Đã làm |
| **G7. Tách tiến trình** (giai đoạn 3-4 của hạ tầng; **xong cả 5 bước 03/12/2026**) | Năm bước: (1) tiến trình worker và nền BullMQ (`core/queue/`, `src/worker.ts`, bốn `.job.ts` thành Job Scheduler), (2) outbox và relay (`core/outbox/`: relay mỗi giây, định tuyến topic do module khai báo; thông báo do request sinh ra đi qua outbox, worker tạo), (3) worker-heavy và nhập file (`worker.js --queues=imports`; file từ 2.000 dòng ghi bằng job `imports/commit/import-commit.job.ts`, có điểm dừng mỗi lô, bảng `import_checkpoints`), (4) tiến trình realtime (`realtime.ts`: chỉ Socket.IO, không REST; API không giữ socket khi `REALTIME_IN_API=false`, mặc định ở production), (5) các queue còn lại: bảng `job_failures` (`core/queue`, ghi ở lần thử cuối của mọi queue, không có dữ liệu cá nhân; lần nhập có job hỏng hẳn được đóng ngay qua điểm móc `QueueService.onFailure` mà `imports` đăng ký), queue `maintenance` thêm dọn thông báo quá 180 ngày và khóa chống trùng quá 60 ngày (`notifications/retention/`), dọn thùng rác lead quá 30 ngày (`leads/removal/lead-purge.job.ts`) và ảnh chụp DAU mỗi giờ (`presence/activity/activity-snapshot.job.ts`); tín hiệu chăm sóc vẫn ở vòng buổi sáng của `reminders` nên không có queue `signals`. Worker và realtime nạp mọi module (job gọi service của gần hết các module; cổng socket cần điểm móc của `auth`, `presence`, `chat`, `platform`), worker không có HTTP server, realtime bỏ hết controller. Niêm phong audit (`audit-seal`, mục 5.6 của thiết kế) không thuộc G7: chờ Product Owner và pháp chế | Theo `docs/thiet-ke-he-thong.md`; tiến độ và chỗ khác thiết kế ở mục 13.1 của tài liệu đó (bước 5: "Bước 5. Các queue còn lại") | Đã làm cả 5 bước. Còn: màn hình Platform Admin xem / chạy lại job hỏng (việc giao diện), `audit-seal` |

### 12.1 Kết quả G1 và việc chuyển sang bước sau

| Việc | Kết quả |
|---|---|
| Danh sách entity | `src/app.entities.ts` (gốc ứng dụng) truyền vào `DbModule.forRoot(ENTITIES)`; `core/` không import module nào (11 → 0 vi phạm). Lệnh migration không cần entity |
| Quy tắc phân quyền | `modules/access/permissions/permissions.rules.ts` (`DEFAULT_GRANTS`, `resolvePermissions`, `actorOf`), `reach/reach.rules.ts` (`resolveReach`), `privacy/contact-privacy.rules.ts` (`seesPhoneOf`, `hasClientBook`); test ở `access/test/unit/permissions.spec.ts`. `common/rbac.ts` còn từ vựng: `Role`, `Permission`, `Actor`, `Reach`, `Grants`, giao diện (`UI_THEMES` ở lại vì là một phần kiểu `Actor`). `access` không còn phụ thuộc module nào (bỏ `AgentsService` không dùng; hằng `STOPPED_AGENT_STATUS` về `agents`) |
| Số điện thoại | `normalizePhone` vào `common/normalize.ts` cạnh `parsePhone` |
| File module | Controller của `geo` → `geo/units/`, của `products` → `products/catalog/`; class tạo Platform Admin đầu tiên → `platform/bootstrap/`. Bộ e2e của `geo`, `products` chuyển vào `test/e2e` của module; `deploy/staging-paths.txt` đã loại `backend/src/modules/*/test/**`. `realtime.module.ts` khai hai module: đã gộp làm một ở G4 (mục 9.5) |
| Mặt tiền | 21 file `<module>.api.ts`, sinh từ đúng những gì module khác đang import. 145 import đổi sang mặt tiền; import vào bên trong module khác giảm 237 → 99 |
| Còn lại | **99 import giữ nguyên** vì hai module cùng nằm trên một vòng phụ thuộc. Hai vòng: (1) `agents`, `audit`, `auth`, `chat`, `notifications`, `presence`, `realtime`, `tenants`, `users`, gây ra chủ yếu bởi cổng socket của `realtime` cần `auth` và `chat`, mà gần như mọi module lại gọi `realtime`; (2) `assignments`, `clients`, `imports`, `leads`, `products` (sau G3 còn `assignments`, `clients`, `leads`, `products`; xem mục 12.2). Trên một vòng, import qua mặt tiền làm NestJS lỗi lúc khởi động: một class được dùng trước khi khai báo xong. Đã thử ngày 02/12/2026 trên một bản sao: đổi cả 99 import thì `AppModule` không nạp được (`Cannot access 'TenantsService' before initialization`); đổi riêng một cặp (`auth` → `users`) thì vẫn nạp được, nên có cặp đổi được nhưng phải thử từng cặp, và việc đó không đáng làm trước khi cắt vòng. Các import đó chỉ đổi được sau khi cắt vòng: vòng (2) ở G3 (kế hoạch nhập về module sở hữu dữ liệu, bản ghi yêu cầu phân công về `assignments`), vòng (1) ở G4 (tách cổng socket khỏi phần đẩy sự kiện của `realtime`) |


Tổng G0-G6 khoảng 35-45 ngày làm việc của một người **[Giả định]**, làm xen với tính năng được. G0-G2 (khoảng một tuần) là phần nên làm ngay, vì từ đó code mới không làm nợ tăng nữa và có một module mẫu để các phiên khác làm theo.

### 12.2 Kết quả G3

Ba module được chuyển lần lượt, mỗi module do một agent làm theo đúng hướng dẫn của mục 3 đến 9 và module mẫu `ai`. Phiên điều phối kiểm lại sau mỗi module: so danh sách nợ với bản chụp trước đó, chạy `npm run check` và cả bộ test tích hợp trên mã cuối cùng. Chi tiết từng file ở mục 9.1, 9.2, 9.3.

| | `leads` | `clients` | `imports` |
|---|---|---|---|
| File lớn nhất trước | `leads.service.ts` 2.789 dòng | `client-editor.service.ts` 1.053 | `imports.service.ts` 1.991, `templates.ts` 1.326 |
| Sau | 58 file, lớn nhất 369 dòng | 70 file, lớn nhất 595 (`success-plan.rules.ts`, chờ G5) | 52 file, lớn nhất 330 (ngoài các file `.data.ts` cột mẫu) |
| Thư mục nghiệp vụ | `pipeline`, `list`, `assignment`, `activity`, `supporters`, `removal`, `options`, `import` | `profile`, `list`, `policies`, `assignment`, `care`, `family`, `records`, `lead-link`, `success-import`, `programs` | `sessions`, `planning`, `commit`, `templates`, `parsing` |
| Bộ e2e chuyển vào module | 11 (từ 10 bộ cũ, tách 1) | 10 (từ 8, tách 2) | 4 (từ 2, tách 1) |
| Nợ toàn dự án sau bước | 497 → 462 | 462 → 394 | 394 → 357 |

Những quyết định chung của G3:

- **Giữ một service mặt tiền** (`LeadsService`, `ClientsService`, `ClientEditorService`) chuyển tiếp sang service của từng nghiệp vụ, để các module khác chưa chuyển không phải đổi hàm khởi tạo. Khi một module được chuyển, nó nên tiêm thẳng service nghiệp vụ nó cần; khi không còn ai dùng thì xóa mặt tiền.
- **Câu SQL trên bảng của module khác** được gom vào vài file `.queries.ts` dùng chung, theo module sở hữu bảng (ví dụ `leads/shared/lead-people.queries.ts` đọc `users`, `agents`, `clients`), để bước G6 có đúng một chỗ cần sửa cho mỗi chủ bảng.
- **Kế hoạch nhập dữ liệu** đã về module sở hữu: lead ở `leads/import/`, Success và hoạt động Success ở `clients/success-import/` (entity `SuccessActivity` vào `clients/shared/`). Kế hoạch cây đại lý vẫn ở `imports/planning/` tới khi `agents` được chuyển (G4).
- **Trang sản phẩm** lấy danh sách hợp đồng từ `clients` qua một hook (mục 6.2): `products` khai báo, `clients` đăng ký lúc khởi động, nên `products` không import `clients`.
- **Vòng phụ thuộc (2)** đã bớt `imports`: còn `assignments`, `clients`, `leads`, `products`. Hai việc còn lại để cắt hẳn: yêu cầu phân công (`assignments/assignment-requests.ts`) mà `leads` và `clients` đang gọi thẳng, và hằng số sản phẩm (`PRODUCT_KEY`) mà `products` lấy từ `clients`. Để ở G4 khi chuyển `assignments` và `products`.
- `operationId` trong tài liệu OpenAPI đổi theo tên controller mới; đường dẫn, tham số, schema giữ nguyên (đã so file OpenAPI trước và sau ở mỗi module).

Việc để lại cho bước sau: các hàm trên 100 dòng (`LeadUpdateService.update` 310, `LeadDetailService.detail` 232, `LeadImportService.applyImportPlan` 249, `planLeads` 181, `ClientInsightsService.insights` 233, `planSuccess` 485, `signals` 101, `planAgents` 129) ở G5; đọc / ghi bảng của module khác ở G6; tách bộ e2e lớn `leads/test/e2e/pipeline.e2e-spec.ts` (khoảng 2.000 dòng, còn phủ cả danh sách, phân công, nhập) theo nghiệp vụ khi có dịp.

**Cắt vòng ở G4 (đợt 1, 02/12/2026).** Vòng (2) hết hẳn: hằng số sản phẩm về `products` (hết products → clients), duyệt yêu cầu phân công đi qua điểm móc mà `leads`, `clients` đăng ký (hết assignments → leads / clients), nên `assignments`, `clients`, `leads`, `products` không còn vòng (mục 9.6, 9.7). Vòng (1) vỡ khi `realtime` thành lá: cổng socket hỏi `auth`, `chat`, `presence` qua điểm móc thay vì import (mục 9.5). Còn hai vòng nhỏ: `auth` ↔ `users` và `tenants` ↔ `notifications`, cắt khi chuyển các module đó. Mọi import giữa hai module không còn chung vòng đã đổi sang `api.ts` (38 import do công cụ của G1 đổi, phần còn lại sửa tay khi dời file); app vẫn khởi động (test tích hợp, nạp `main.ts`). Nợ `module-cycle` 37 → 4, `layer` 2 → 0, `cross-module` 75 → 10. Vòng `auth` ↔ `users` cắt ở đợt 2: `users` khai báo điểm móc `AccountLinks` (lời mời, link đặt lại, đăng xuất mọi nơi) mà `auth` đăng ký lúc khởi động, nên chỉ còn cạnh auth → users, mọi import giữa hai module và từ `platform` đi qua `api.ts`, `module-cycle` 4 → 2 (còn `tenants` ↔ `notifications`; mục 9.8, 9.9). Vòng `tenants` ↔ `notifications` cắt ở đợt 6: quy tắc giờ yên lặng chuyển từ `notifications` về `tenants/settings/quiet-hours.rules.ts`, nên `tenants` không còn import `notifications`, còn `notifications` gọi `tenants` qua `tenants.api.ts`; app vẫn khởi động, `module-cycle` 2 → 0 và `cross-module` 3 → 0: không còn vòng phụ thuộc nào giữa các module (mục 9.16, 9.17).

### 12.3 Kết quả G4

17 module được chuyển trong 6 đợt, mỗi đợt do một agent làm, lần lượt (không song song, vì bộ test tích hợp dùng chung một database). Phiên điều phối kiểm lại sau mỗi đợt: so danh sách nợ với bản chụp trước đợt (không luật nào tăng, không file hay hàm nào dài thêm), xem log test tích hợp chạy sau lần sửa code cuối, và `npm run check`. Tài liệu OpenAPI được dựng lại ngoài máy chủ (từ bản build) trước và sau mỗi đợt: đường dẫn, tham số, schema giữ nguyên; chỉ `operationId` đổi theo tên controller mới. Chi tiết từng file ở mục 9.5 đến 9.21.

| Đợt | Module | Việc chính | Nợ toàn dự án | Test tích hợp |
|---|---|---|---|---|
| 1 | `realtime`, `products`, `assignments` | Cắt hai vòng lớn bằng điểm móc (cổng socket, duyệt yêu cầu phân công); hằng số sản phẩm về `products`; đổi mọi import còn lại sang `api.ts` | 357 → 235 | 53 file, 510 test |
| 2 | `auth`, `users` | Cắt vòng `auth` ↔ `users` bằng điểm móc `AccountLinks`; `auth.service.ts` (639) và `users.service.ts` (784) chia theo nghiệp vụ | 235 → 197 | 62 file, 510 test |
| 3 | `chat`, `presence` | `chat.service.ts` (1.000) chia thành 4 nghiệp vụ và phần dùng chung; vòng thông báo tin chưa đọc thành `.job.ts`, giữ khóa bằng `claimLease` | 197 → 171 | 67 file, 510 test |
| 4 | `reports`, `agents` | `reports.service.ts` (1.074) thành một service và một `.queries.ts` cho mỗi báo cáo; kế hoạch nhập cây đại lý từ `imports` về `agents/import/`; chia `dashboard`, `funnel`, `planAgents` | 171 → 145 | 73 file, 510 test |
| 5 | `work`, `campaigns` | Vòng nhắc việc thành `reminders.job.ts` với `claimLease`; `campaigns.service.ts` (675) chia theo quản lý, người tham dự, form công khai | 145 → 113 | 76 file, 510 test |
| 6 | `tenants`, `notifications`, `platform`, `audit`, `access`, `geo` | Cắt vòng cuối: quy tắc giờ yên lặng về `tenants/settings/`; các bộ e2e còn lại vào module | 113 → 70 | 83 file, 510 test |

Kết quả chung:

- **Không còn vòng phụ thuộc giữa các module** và không còn import vào bên trong module khác: `module-cycle`, `cross-module`, `layer` đều 0. Ba vòng cắt bằng điểm móc (mục 6.2): `realtime` khai báo cái cổng socket cần (`auth` xác thực, `presence` cập nhật trực tuyến, `chat` cho biết ai nghe "đang gõ"); `assignments` khai báo việc áp dụng một yêu cầu được duyệt (`leads`, `clients` đăng ký); `users` khai báo lời mời, link đặt lại, đăng xuất mọi nơi (`auth` đăng ký). Hai vòng còn lại cắt bằng cách chuyển quy tắc về module thấp hơn (hằng số sản phẩm về `products`, giờ yên lặng về `tenants`).
- **Không còn file ở gốc module, thư mục `infrastructure/` kiểu cũ, spec sai chỗ, SQL ngoài `.queries.ts`.** Một file còn trên trần: `clients/success-import/success-plan.rules.ts` (595 dòng, theo hàm `planSuccess`).
- **Bộ e2e:** từ 53 lên 83 file vì bộ lớn được tách theo thư mục nghiệp vụ; số test giữ 510, không đổi kỳ vọng nào. Khi một ca phụ thuộc dữ liệu do ca trước tạo, file mới tự dựng lại dữ liệu đó trong `beforeAll`. Ở `backend/test/` chỉ còn các bộ phủ nhiều module: `row-level-security.e2e-spec.ts` (TEN-2, mọi bảng có RLS), `sales-privacy.e2e-spec.ts`, `tenancy.int-spec.ts`.
- **Khóa chạy nền:** `ai`, `chat`, `work` đều giữ khóa qua `claimLease` (`core/persistence/job-lock.ts`); không module nào tự viết SQL trên `job_locks`.
- **Đổi ngoài module:** hai migration cũ của cây đại lý và hai migration của `geo` đổi một dòng import vì hàm hoặc dữ liệu dời chỗ; không đổi schema.

Còn lại sau G4:

- **G5:** 7 hàm trên 100 dòng, tất cả ở `leads` và `clients` (đã làm, mục 12.4).
- **G6:** 54 chỗ đọc và 8 chỗ ghi bảng của module khác, đã gom theo chủ bảng vào vài file `.queries.ts` mỗi module (ví dụ `work/shared/work-leads.queries.ts`). `campaigns/shared/campaign-leads.queries.ts` còn ghi `interactions` qua repository, việc mà công cụ kiểm tra chưa bắt.
- **Service mặt tiền chuyển tiếp** vẫn còn và còn người dùng: `LeadsService`, `ClientsService`, `ClientEditorService`, `tenants/shared/tenants.service.ts`, `users/shared/users.service.ts`. Nên cho các nơi gọi tiêm thẳng service nghiệp vụ rồi xóa mặt tiền; việc này chỉ đổi hàm khởi tạo, làm cùng G6 vì cùng chạm các nơi gọi. **Đã làm ở G6 đợt 3** (mục 12.5).
- **Entity `Campaign`, `CampaignMember`, `Task`** vẫn khai ở `leads/shared/lead.entities.ts`, vì `leads` dùng chúng và chuyển đi sẽ tạo vòng `leads` ↔ `campaigns` / `work`; G6 giải quyết cùng việc đọc bảng chéo.

### 12.4 Kết quả G5

Hai lượt, mỗi lượt một agent, lần lượt `leads` rồi `clients`. Mỗi hàm chỉ được **tách thành các bước có tên** (hàm riêng trong cùng file, hoặc file `.rules.ts` / `.view.ts` cạnh đó khi file sẽ vượt trần): giữ nguyên câu lệnh, thứ tự, câu SQL, ranh giới transaction, audit, chỗ ném lỗi và dữ liệu trả về; không sửa logic. Agent giữ bản gốc và tự đối chiếu thứ tự `await`, lỗi ném ra và thời điểm lấy giờ của bản cũ với bản mới; phiên điều phối kiểm lại vài chỗ đổi cấu trúc (if lồng thành return sớm, cờ `notActive`). Unit test và bộ e2e không đổi kỳ vọng nào. Chi tiết từng file ở mục 9.1 và 9.2.

| Hàm | Trước | Sau | Tách thành |
|---|---|---|---|
| `LeadUpdateService.update` | 310 | 49 | 8 bước (liên hệ, nguồn, phân loại, số hồ sơ, giai đoạn, việc kế tiếp, lưu) + `pipeline/lead-update.rules.ts` |
| `LeadImportService.applyImportPlan` | 249 | 64 | 4 bước + `import/lead-import-rows.rules.ts` (dòng lead, dòng đi kèm) |
| `LeadDetailService.detail` | 232 | 57 | 6 bước (hoạt động, người, trường lead, lịch sử đã che, bàn giao, quyền) |
| `planLeads` | 181 | 58 | `resolveAssignee`, `planUpdate`, `planInsert` + `import/lead-import-values.rules.ts` |
| `planSuccess` | 485 | 54 | mỗi sheet một phần: `policy-plan.rules.ts` (03), `product-plan.rules.ts` (04), `success-plan-context.rules.ts`; `success-plan.rules.ts` 595 → 258 dòng |
| `ClientInsightsService.insights` | 233 | 64 | `familyOf`, `coverageOf` + `care/family-tab.rules.ts`, `care/client-insights.view.ts` |
| `signals` | 101 | 52 | `policySignals` |

Nợ: 70 → 62 mục; `max-function-lines` 7 → 0, `max-lines` 1 → 0, danh sách `debt/layout.json` rỗng. Test tích hợp sau mỗi lượt: 83 file, 510 test xanh; `npm run check` xanh. Còn lại: G6 (54 chỗ đọc, 8 chỗ ghi bảng của module khác; xóa các service mặt tiền, mục 12.3).

### 12.5 Kết quả G6

Cách làm do chủ dự án chốt ngày 02/12/2026 ("Kết hợp", mục 6.3 quy tắc 2): đọc đơn giản qua `api.ts` của chủ bảng, cột công bố đọc được trong câu SQL của mình, ghi chỉ ở chủ bảng, điểm móc khi module đọc nằm dưới chủ bảng. Làm hai đợt, mỗi đợt một agent; không đổi route, dữ liệu gửi và nhận, thứ tự, phân trang, che số, audit, RLS, schema.

**Công cụ (đợt 1).** `backend/test/architecture/ownership.ts` có thêm `PUBLISHED_COLUMNS` (cột ở mục 11). `ownership.spec.ts` cho một module đọc bảng của module khác khi bảng có trong danh sách, mọi chỗ nhắc tới bảng trong chuỗi SQL đều có bí danh (`FROM users u`, `JOIN users AS u`) và mọi `<bí danh>.<cột>` của chuỗi là cột công bố. Cột không công bố báo `<file> -> <bảng>.<cột>`, bảng nhắc tới không bí danh báo `<file> -> <bảng>`, cùng luật `foreign-read`. Bảy ca tự kiểm chạy trên câu SQL mẫu. Phép kiểm không thấy: cột viết không kèm bí danh; bảng gọi qua QueryBuilder (`.from('users', 'u')`); bí danh dùng cho hai bảng trong một chuỗi. Chuỗi chỉ chứa một mẩu câu (không có `FROM`, `JOIN`) được so với bí danh mà các chuỗi khác của cùng file đặt cho bảng công bố.

**Đợt 1 (02/12/2026): các bảng của tầng nền.**

| Bảng | Nơi đọc / ghi | Bây giờ |
|---|---|---|
| `users`, đọc đơn giản | `assignments`, `campaigns`, `chat`, `clients/care`, `imports/sessions`, `leads` (chi tiết, đã xóa), `platform`, `presence`, `work` | Hàm của `users.api.ts` trong `users/shared/user-lookups.queries.ts`: `userNames`, `userStatuses`, `userExists`, `colleagues`, `activeUsersByName`, `activeUserIdsWithRoles`, `activeUser`, `activeUsers`, `countActiveUsers`, `memberNumbers`, `memberNumbersOf`, `storedLastSeen`, `saveLastSeen` (ghi), `tenantUserStats`, `platformAdminExists`. Câu SQL giữ nguyên; nơi gọi tự đổi kết quả sang Map / Record như trước |
| `users`, việc của `auth` | đăng nhập, mật khẩu, lời mời, chuyển tài khoản, cột MFA, họ tên và giao diện của mình | `users/shared/user-account.queries.ts` qua `users.api.ts` (`signInAccount`, `markSignedIn`, `ownPassword`, `setOwnPassword`, `activeAccountEmail`, `setResetPassword`, `invitee`, `activateUser`, `devAccounts`, `stampSignIn`, các hàm MFA, `updateOwnProfile`). `auth/shared/account.queries.ts`, `auth/me/me.queries.ts` đã xóa; `auth/mfa/mfa.queries.ts` chỉ còn mở phiên chờ mã |
| `users`, `tenants`, `tenant_settings`, `platform_settings`: dựng Actor mỗi request | `SessionsService.authenticate`, `loadActor`, chuyển tài khoản | Câu SQL cũ giữ nguyên trong `auth/sign-in/actor.queries.ts` (`findSession`, `findActorRow`), nơi đọc chéo có tên thứ ba (mục 6.3 quy tắc 3, `CROSS_READERS`); không công bố thêm cột nào |
| `users`, cột công bố | `access/departed` (mã đã nghỉ), `agents/shared/agent-users` (`workingUserIds`), `audit` (lọc theo IP), `auth/sign-in/sessions.queries` (`validTokenHashes`), `chat/shared/chat-users` (tên, trạng thái thành viên và người gửi), `chat/notices` (thành viên còn hoạt động), `leads/supporters`, `leads/shared/lead-people` (`departedWork`) | Giữ câu SQL, chỉ đọc `id`, `tenant_id`, `name`, `status`, `agent_code`, `archived_at` qua bí danh |
| `users`, module tầng dưới | `agents`, `audit`, `notifications` (đọc và ghi cài đặt thông báo), `tenants` (đếm ghế) | Điểm móc: `AgentAccountsService` (`agents/shared/`), `AuditPeopleService` (`audit/viewer/`), `NotificationUsersService` (`notifications/shared/`), `SeatCountService` (`tenants/plan-limits/`). `users/shared/user-hooks.service.ts` đăng ký cả bốn lúc khởi động, câu SQL ở `users/shared/user-hooks.queries.ts`. `notifications/shared/notification-users.queries.ts`, `tenants/plan-limits/plan-limits.queries.ts` đã xóa |
| `tenants`, `tenant_settings` | `auth` (đăng nhập), `campaigns/public-form`, `chat/notices`, `presence/activity`, `realtime`, `work/calendar` | `tenants.api.ts` (`tenants/shared/tenant-lookups.queries.ts`): `activeTenantIds`, `actorTenant` (đăng nhập), `publicFormTenant`. `work/calendar` và câu kiểm phiên đọc cột công bố `t.status` |
| `agents` | `access/departed`, `leads/shared/lead-people`, `users/directory`, `work/shared/work-people` | `agentNames` (có sẵn trong `agents/tree/agent-tree.queries.ts`) qua `agents.api.ts` cho `users/directory`; ba nơi kia đọc cột công bố |
| `sessions` | `realtime/publisher` (quét socket) | Điểm móc `SocketHooksService.onSessionCheck`; `auth/sign-in/socket-session.service.ts` đăng ký, câu SQL về `auth/sign-in/sessions.queries.ts`. `realtime` vẫn là lá, `realtime-sessions.queries.ts` đã xóa |
| `audit_events` | `users` (USER-14, đã có lịch sử chưa) | `hasActed` của `audit.api.ts` |
| `platform_settings` | `auth` (công tắc buộc MFA) | Mỗi request: `actor.queries.ts` (ở trên). Khi đăng nhập: điểm móc `MfaSwitchService` (`auth/sign-in/`), `PlatformSettingsService` đăng ký; chưa ai đăng ký thì coi như không có dòng (null) |

Câu truy vấn đổi hình (kết quả giữ nguyên):

1. **Đăng nhập bằng mật khẩu** (`SignInService.signIn`): trước một câu nối `users` (kèm mã băm mật khẩu), `tenants`, `tenant_settings` và câu con `platform_settings`; nay tài khoản (users), GA và cài đặt (tenants), và công tắc MFA (platform) chỉ đọc khi nó đổi được kết quả, tức tài khoản có vai trò GAD, Admin, Platform Admin hoặc GA bật "MFA cho mọi người", với `MFA_ENFORCE` bật. Dựng Actor ở mỗi request (`authenticate`, `loadActor`) và chuyển tài khoản lúc đầu cũng tách như vậy, rồi được chủ dự án cho trở lại đúng một câu như trước G6 (`auth/sign-in/actor.queries.ts`, nơi đọc chéo có tên) để giữ tốc độ.
2. **Xem lời mời, link đặt lại mật khẩu**: đọc token (auth) rồi tài khoản (users), hai câu thay một.
3. **Nhật ký audit lọc theo email hoặc vai trò**: câu con trên `users` thay bằng danh sách id do users trả (`event.user_id = ANY(...)`), cùng phạm vi RLS. Lọc theo IP giữ câu con, đọc cột công bố `u.id`.
4. **Báo tin chat chưa đọc** (việc nền mỗi phút): bỏ `u.member_no` khỏi câu, lấy số thành viên của những người cần báo bằng một câu theo lô (`memberNumbersOf`).

Đo trên `ga_crm_test` với dữ liệu giả thêm trong một transaction rồi hoàn tác (1 GA, 3.000 người, 6.000 phiên, 300.000 dòng audit, 1.500 cuộc trò chuyện, 30.000 tin), `EXPLAIN (ANALYZE, BUFFERS)`, thời gian thực thi:

| Truy vấn | Trước | Sau |
|---|---|---|
| Dựng Actor, thời gian thật mỗi request (máy cục bộ, Docker) | 0,45 ms (1 câu) | khi tách: 0,90 ms (3 câu, đại lý), 1,24 ms (4 câu, GAD / Admin); sau khi trả về một câu: 0,43 ms |
| Audit, email "perf12": trang / đếm | 4,5 / 3,8 ms | 0,6 (users) + 0,1 / 2,0 ms |
| Audit, email khớp 1.111 người: trang / đếm | 43,9 / 45,3 ms | 0,6 (users) + 0,05 / 33,9 ms |
| Audit, vai trò SM (420 người): trang / đếm | 0,2 / 36,5 ms | 0,3 (users) + 0,06 / 27,3 ms |
| Audit, vai trò AGENT (2.520 người): trang / đếm | 0,1 / 74,8 ms | 0,7 (users) + 0,06 / 83,1 ms |
| Báo tin chat chưa đọc (2.851 dòng) | 6,4 ms | 6,0 + 0,7 ms (số thành viên) |

Màn audit nhanh bằng hoặc hơn trước. Tách việc dựng Actor làm mỗi request chậm thêm khoảng 0,5 ms (mỗi câu thêm là một lượt đi về với database). Câu đó cần cả `users.email`, cột không được công bố, nên chủ dự án chọn để đúng một file của `auth` đọc chéo (mục 6.3 quy tắc 3) thay vì công bố thêm cột; mỗi request lại về một câu, 0,43 ms. Đăng nhập (một lần mỗi phiên, cần mã băm mật khẩu) giữ cách tách.

Kiểm tra sau đợt 1 (cả sau khi trả việc dựng Actor về một câu): typecheck, lint, unit (47 file, 329 test), test tích hợp (83 file, 510 test, không đổi kỳ vọng nào) xanh; tài liệu OpenAPI dựng ngoài máy chủ trước và sau giống hệt nhau.

Nợ sau đợt 1: `foreign-read` 54 → 19, `foreign-write` 8 → 4; mọi mục còn lại là bảng nghiệp vụ (`leads`, `clients`, `policies`, `applications`, `campaigns`, `campaign_members`, `tasks`, `imports`, `assignment_requests`, `ai_memories`), để đợt 2. Danh sách `debt/layout.json`, `debt/imports.json` vẫn rỗng; không thêm vòng phụ thuộc. Các cây file ở mục 9 chỉ cập nhật số dòng; file mới (`user-lookups`, `user-account`, `user-hooks`, `tenant-lookups`, các service điểm móc) và file đã xóa ghi ở bảng trên. Ngoài danh sách nợ, công cụ chưa bắt ghi qua repository: `imports/commit/import-commit.queries.ts` ghi `record_changes`, `campaigns/shared/campaign-leads.queries.ts` ghi `interactions`.

**Đợt 2 (02/12/2026): các bảng nghiệp vụ.** Không công bố cột nào của bảng nghiệp vụ. Câu SQL dời sang module sở hữu giữ nguyên chữ; nơi gọi tự đổi kết quả sang Map như trước.

| Bảng | Nơi đọc / ghi | Bây giờ |
|---|---|---|
| `leads`, đọc | `work` (việc, lịch, "Hôm nay", nhắc việc), `clients` (người phụ trách lead đã liên kết; liên kết lead - khách), `campaigns` (đếm lead, trang chiến dịch, lead thấy được, chiến dịch còn dùng không) | Hàm của `leads.api.ts`: `leads/shared/lead-lookups.queries.ts` (`taskLeads`, `leadNamesByIds`, `newLeadsOn`, `appointmentsBetween`, `appointmentsSoon`, `leadsNearDeadline`, `linkedLeadAgents`; file cũ `work/shared/work-leads.queries.ts`), `leads/link/lead-link.queries.ts` (`linkedClientIds`, `otherLinkedLead`, `leadsToAdvance`, `linkedLeadOf`), `leads/campaign/campaign-leads.queries.ts` (`leadCountsByCampaign`, `campaignFacets`, `campaignHasLeads`, `visibleLeads`; file cũ của `campaigns`) |
| `leads`, `lead_history`, ghi qua repository | `clients/lead-link` (liên kết, hủy liên kết, chuyển giai đoạn sau lần nhập Success) | `updateLead`, `insertHistory` (có sẵn trong `leads/shared/lead.queries.ts`) qua `leads.api.ts` |
| `interactions`, ghi qua repository | `campaigns` (liên hệ SEMINAR khi điểm danh) | `insertSeminarContacts` của `leads.api.ts`. `clients` vẫn tự ghi vì là chủ chung (câu C2) |
| `clients`, `policies`, `applications`, đọc | `work`, `campaigns` (APE đã phát hành), `imports/planning` (khách, hợp đồng, hồ sơ đang lưu, mã Success) | Hàm của `clients.api.ts`: `clients/shared/client-lookups.queries.ts` (`taskClients`, `ownedClients`, `premiumsDue`, `policiesDueBetween`, `signalClients`, `issuedApe`; file cũ `work/shared/work-clients.queries.ts`), `clients/success-import/success-stored.queries.ts` (file cũ `imports/planning/success-planning.queries.ts`: `storedPolicies`, `storedApplications`, `clientsByCodeOrId`, `successCodesOf`, `knownSuccessCodes`) |
| `record_changes`, ghi qua repository | `imports/commit` | `insertRecordChanges` của `clients.api.ts` (`clients/shared/client.queries.ts`) |
| `assignment_requests` | `leads/supporters` (đọc, duyệt yêu cầu người hỗ trợ) | `approveSupportRequests`, `waitingSupportRequest`, `waitingLeaveRequest` của `assignments.api.ts` (`leads` gọi xuống `assignments`, không vòng) |
| `campaigns`, `campaign_members` | `leads` (kiểm chiến dịch, tên, tạo chiến dịch khi nhập file, đăng ký hội thảo, gộp lead), `clients` (tên chiến dịch, LEAD-34) | Điểm móc (dưới), câu SQL ở `campaigns/shared/campaign-store.queries.ts` (file cũ `leads/shared/lead-campaigns.queries.ts`) |
| `tasks` | `leads` (15 hàm: tạo, hủy, hoàn thành, tạm ngừng khi xóa lead, dời khi gộp, xóa tên việc theo PDP-6...) | Điểm móc (dưới), câu SQL ở `work/shared/task-store.queries.ts` (file cũ `leads/shared/lead-tasks.queries.ts`) |
| `leads`, `clients` từ `assignments` | tên lead, khách trên trang yêu cầu | Điểm móc (dưới), câu SQL ở `lead-lookups.queries.ts` (`requestLeadNames`) và `client-lookups.queries.ts` (`requestClientNames`) |
| `leads`, `clients`, `ai_memories` từ `users` | người nghỉ còn giữ việc không (câu 12e), trợ lý quên người bị lưu trữ | Điểm móc (dưới). `users/lifecycle/user-lifecycle.queries.ts` chỉ còn hỏi mã đại lý còn ai giữ không; `forgetAiMemories` về `ai/memory/ai-memory.queries.ts` |
| `clients` từ `leads` | tên khách lead đã thành (trang lead), số khách của người đã nghỉ | Điểm móc (dưới) |
| `imports` | `clients/care` (tên file của một thay đổi), `work/today` (lần tải Success gần nhất của mỗi đại lý) | Điểm móc (dưới), câu SQL ở `imports/shared/import-lookups.queries.ts` |

Điểm móc mới (mục 6.2): module tầng dưới khai báo trong `api.ts`, chủ bảng đăng ký lúc khởi động.

| Khai báo ở | Cho việc | Đăng ký ở |
|---|---|---|
| `leads/activity/task-store.service.ts` (`TaskStoreService`) | việc của lead trên `tasks`; `leads` dùng kiểu `LeadTask` (`activity/lead-task.types.ts`) thay entity | `work/shared/task-hooks.service.ts` |
| `leads/shared/campaign-store.service.ts` (`CampaignStoreService`) | 5 hàm trên `campaigns`, `campaign_members`; `clients` cũng đọc tên chiến dịch qua đây. Form công khai đưa chiến dịch cho `leads` dưới kiểu `FormCampaign` | `campaigns/shared/campaign-hooks.service.ts` |
| `leads/pipeline/client-names.service.ts` (`ClientNamesService`) | tên khách trên trang lead | `clients/shared/client-hooks.service.ts` |
| `users/lifecycle/user-departure.service.ts` (`UserDepartureService`) | số lead mở và số khách theo mã đại lý, quên trí nhớ trợ lý | `leads/assignment/departed-leads.service.ts`, `clients/shared/client-hooks.service.ts`, `ai/memory/ai-memory.service.ts` |
| `assignments/requests/assignment-appliers.service.ts` (thêm `onNames`, `names`) | tên lead, khách trên trang yêu cầu | `LeadAssignmentService`, `ClientAssignmentService` (cạnh `onAssign`) |
| `clients/care/import-files.service.ts` (`ImportFilesService`) | tên file của thay đổi (CUS-15), lần tải Success gần nhất cho "Hôm nay" | `imports/shared/import-hooks.service.ts` |

Lần tải Success gần nhất khai báo ở `clients` chứ không ở `work`: `work` đã gọi `clients`, còn nếu `ImportsModule` import `WorkModule` thì NestJS nạp `work` sớm hơn và các đường dẫn của `work` đổi chỗ trong tài liệu OpenAPI (nội dung giống, thứ tự khác). Đặt ở `clients` thì tài liệu giống hệt. `LeadsModule`, `ClientsModule`, `AiModule` import thêm `UsersModule`.

**Dời entity.** `Campaign`, `CampaignMember` (cùng `CAMPAIGN_TYPES`, `CAMPAIGN_STATUSES`, `FORM_FIELDS`, `PublicForm`, `MEMBER_STATUSES`) sang `campaigns/shared/campaign.entities.ts`; `Task` (cùng `TASK_STATUSES`, `TASK_SOURCES`) sang `work/shared/task.entities.ts`; `src/app.entities.ts` sửa theo. `campaigns`, `work` không còn lấy gì của chúng từ `leads.api.ts`. `leads.api.ts` xuất `Lead`, `LeadHistory` dưới dạng `export type`; `Comment`, `Interaction` vẫn xuất như giá trị vì `clients` cũng là chủ hai bảng đó. `agents.api.ts` (`Agent`) và `users.api.ts` (`User`) chuyển sang `export type`. Các file `.entities.ts` khác không khai entity của bảng module khác.

**Luật mới của công cụ.** `ownership.spec.ts` thêm ba luật, mỗi luật một danh sách nợ (hiện đều rỗng); `source.ts` đọc thêm bảng của `@Entity('...')` và tên được import / xuất lại:

- `entity-owner`: entity khai ở module sở hữu bảng của nó.
- `entity-import`: module chỉ import (dạng giá trị) entity của bảng mình sở hữu, kể cả qua `api.ts`. `import type` được phép vì không chạm được database; hiện dùng ở `clients/lead-link/lead-link.service.ts` (`Lead`, `LeadHistory`) và `imports/planning/` (`Client`, `Policy`, `Application`, hai file).
- `entity-export`: `api.ts` chỉ xuất lại entity (dạng giá trị) của bảng có nhiều chủ (`interactions`, `comments`).

Ba luật đã thử bằng cách cố ý làm sai (xuất `Client` từ `clients.api.ts`, import giá trị `Client` ở `imports`, đổi bảng của `CampaignMember`) rồi hoàn lại. `src/app.entities.ts` nằm ngoài `modules/` nên không bị kiểm. Tìm thêm ghi qua repository hay QueryBuilder trên entity của module khác: không còn chỗ nào ngoài ba chỗ đã nêu.

Câu truy vấn đổi hình. Đo trên `ga_crm_test` với dữ liệu giả thêm trong một transaction rồi hoàn tác (1 GA, 2.000 đại lý, 2.000 tài khoản, 60.000 khách, 100.000 lead trong đó 20.000 đã liên kết, một hội thảo 3.000 người, 5.000 lần nhập Success), role `crm_app` có RLS, `EXPLAIN (ANALYZE, BUFFERS)`; "thời gian thật" là trung bình nhiều lần gọi từ Node, gồm lượt đi về:

| Truy vấn | Trước (thực thi / thời gian thật) | Sau | Kết quả |
|---|---|---|---|
| "Hôm nay": lần tải Success của 1.900 đại lý | 6,9 / 8,9 ms (một câu nối `imports`) | 5,2 + 1,0 / 9,7 ms (đại lý, rồi `imports` qua điểm móc) | Giữ cách mới (+9%) |
| Lead và khách của người đã nghỉ (597 mã) | 2.175 / 2.062 ms | 11,7 + 1.898 / 1.872 ms (đếm khách qua điểm móc) | Giữ cách mới (nhanh hơn) |
| Người tham dự hội thảo, mọi lead (3.000) | 1,9 / 4,3 ms (một câu nối `leads`) | 0,7 + 1,0 / 7,1 ms (thành viên, rồi lead qua `leads.api.ts`) | **Giữ câu cũ** (+64%) |
| Người tham dự hội thảo, lead của 200 mã | 1,5 / 2,0 ms | 0,6 + 0,7 / 5,8 ms | **Giữ câu cũ** (gần gấp 3) |
| Gợi ý khách cho lead (LEAD-32), theo tên / số | 0,5 / 0,9 ms (`NOT EXISTS` trên `leads`) | cách A (lấy 20.000 khách đã liên kết rồi loại): 19,3 ms; cách B (50 ứng viên rồi hỏi `leads`, lấy bù): 2,3 ms | **Giữ câu cũ** |
| Gợi ý khách, tìm "khach 1" trong phạm vi một đại lý | 4,4 / 3,8 ms | A: 22,9 ms; B: 8,3 ms | **Giữ câu cũ** |
| Gợi ý khách, tìm "khach 1" cả GA (đủ 50 dòng) | 0,1 / 0,6 ms | A: 18,8 ms; B: 3,5 ms | **Giữ câu cũ** |

Mọi cách mới cho ra đúng các dòng như cách cũ (so từng dòng; với gợi ý khách là cùng tập khách, vì câu cũ không có `ORDER BY`). Hai câu chậm hơn quá 20% khi tách nên giữ nguyên chờ chủ dự án quyết, và là hai mục nợ còn lại: `campaigns/shared/campaign-leads.queries.ts` (`memberLeads`, file chỉ còn câu này) và `clients/lead-link/lead-link.queries.ts` (`suggestionCandidates`). Hướng có thể chọn: chấp nhận chậm hơn; hoặc để `leads` xuất một mẩu điều kiện SQL do chính `leads` viết (ví dụ "khách đã liên kết với lead khác", "lead còn sống người này thấy") cho câu của module khác ghép vào, giữ một câu và tốc độ như cũ, nhưng đó là một dạng công bố bảng nghiệp vụ mà quyết định ngày 02/12/2026 chưa cho. Ghi chú thêm: danh sách người đã nghỉ chậm sẵn từ trước (2 giây với 60.000 khách) vì `mã = ANY(c.owner_agent_codes)` không dùng được chỉ mục GIN; viết `c.owner_agent_codes @> ARRAY[mã]` sẽ dùng được, nhưng đó là sửa câu, để một PR riêng.

Các chỗ đổi hình khác không phải màn danh sách nên không đo: kiểm chiến dịch còn được dùng trước khi xóa (DATA-8) thành hai câu `EXISTS` (lead, rồi người tham dự); báo việc dở khi khóa / lưu trữ tài khoản thành tối đa ba câu (mã còn ai giữ, rồi lead mở, rồi khách) và dừng ngay khi mã còn người giữ; tên chiến dịch trên trang khách (LEAD-34) dùng `campaignNames` (`id = ANY`) thay câu một id.

Kiểm tra sau đợt 2: typecheck, lint, unit (47 file, 332 test, gồm 3 test mới của luật entity), test tích hợp (83 file, 510 test, không đổi kỳ vọng nào) xanh; app khởi động và mọi điểm móc đã được đăng ký; tài liệu OpenAPI dựng ngoài máy chủ trước và sau giống hệt nhau.

Nợ sau đợt 2: `foreign-read` 19 → 2, `foreign-write` 4 → 0; `entity-owner`, `entity-import`, `entity-export` 0. `debt/layout.json`, `debt/imports.json` vẫn rỗng; không thêm vòng phụ thuộc (`leads` gọi `assignments`, `campaigns` gọi `clients`, `imports` và `ai` gọi xuống như trước). Các cây file ở mục 9 cập nhật số dòng của file đã sửa và ghi chỗ mới của file đã dời; file mới ghi ở các bảng trên.

**Đợt 3 (03/12/2026): hai ngoại lệ có tên, bỏ service mặt tiền, bỏ danh sách nợ.** Không đổi route, dữ liệu gửi và nhận, thứ tự, phân trang, che số, audit, RLS, schema; không đổi câu SQL nào.

Hai câu đọc `leads` cuối cùng (hai mục nợ còn lại sau đợt 2) chậm hơn quá 20% với mọi cách tách đã đo, nên được giữ nguyên chữ và thành ngoại lệ có tên, chỉ đọc, như `auth/sign-in/actor.queries.ts` (mục 6.3 quy tắc 3). Mỗi câu nằm riêng một file chỉ chứa câu đó; `CROSS_READERS` trong `ownership.ts` có thêm đúng hai đường dẫn này, mỗi đường dẫn có chú thích lý do và số đo.

| File mới | Câu | Trước ở | Số đo khi tách (thời gian thật) |
|---|---|---|---|
| `campaigns/members/seminar-leads.queries.ts` | `memberLeads`: người tham dự hội thảo nối `leads` (CMP-2) | `campaigns/shared/campaign-leads.queries.ts` (đã xóa, file chỉ còn câu này) | 4,3 → 7,1 ms (3.000 người); 2,0 → 5,8 ms (lead của 200 mã) |
| `clients/lead-link/link-suggestions.queries.ts` | `suggestionCandidates`: khách được gợi ý, `NOT EXISTS` trên `leads` (LEAD-32) | `clients/lead-link/lead-link.queries.ts` (còn lại các câu khác, 191 → 162 dòng) | tốt nhất 0,9 → 2,3 ms; trong phạm vi một đại lý 3,8 → 8,3 ms |

**Bỏ service mặt tiền chuyển tiếp** (việc còn lại của mục 12.3). Nơi gọi tiêm thẳng service làm việc; chỉ đổi hàm khởi tạo và tên đối tượng được gọi, thân hàm không đổi gì khác. Test chỉ đổi class lấy từ container.

| Mặt tiền (đã xóa) | Số file đổi nơi gọi | Nay tiêm |
|---|---|---|
| `LeadsService` (`leads/shared/leads.service.ts`) | 16 file code (`ai` 4, `campaigns` 2, `clients` 3, `imports` 2, `work` 5) và 2 bộ e2e | `LeadAccess` (`canWork` thay `mayWork`, `requireWorkable` thay `workable`), `LeadDetailService`, `LeadListService`, `LeadCreateService`, `LeadCountsService`, `LeadDeadlineService`, `LeadReleaseService`, `LeadImportService`, `LeadReassignService` |
| `ClientsService` (`clients/shared/clients.service.ts`) | 6 (`ai` 4, `imports` 1, `reports` 1) | `ClientAccess` (`visibleTo`), `ClientDetailService`, `ClientListService`, `SuccessImportService`, `ClientLinksService` |
| `ClientEditorService` (`clients/shared/client-editor.service.ts`) | 1 (`work/tasks`) | `ClientAccess` (`ownedClient`) |
| `TenantsService` (`tenants/shared/tenants.service.ts`) | 14 (`ai` 3, `auth` 1, `chat` 1, `leads` 2, `notifications` 1, `reports` 1, `users` 3, `work` 2) | `TenantRegistryService`, `TenantSettingsService`, `PlanLimitsService` |
| `UsersService` (`users/shared/users.service.ts`) | 2 (`platform`) và `test/support/demo-data.ts` | `UserDirectoryService`, `UserInvitationsService`, `UserLifecycleService` |
| `AgentsService.rebuildTree` (một hàm, class giữ lại) | 1 (`imports/commit`) và `test/support/demo-data.ts` | `AgentTreeService` |

Quét thêm bằng cây cú pháp mọi class không phải controller có hàm chỉ gọi tiếp một service khác: không còn class mặt tiền nào. Những hàm một dòng còn lại là đăng ký điểm móc (`onModuleInit`, `onReassign`...), ghi audit, hoặc nhận thêm việc (ví dụ `GaManagementService.resendInvite` đổi phạm vi sang GA được chọn trước khi gọi).

Hệ quả nhỏ: `ai/crm-context/crm-tools.tool.ts` (`CrmServices`) có bốn trường `leadDetails`, `leadList`, `clientDetails`, `clientList` thay hai trường `leads`, `clients`. `leads.module.ts` phải xuất thêm 9 provider và vượt trần 100 dòng (105), nên 14 provider module khác tiêm gom vào hằng `EXPORTED`, dùng cho cả `providers` và `exports` (95 dòng). `clients`, `tenants`, `users`, `agents` xuất thêm các service trên qua `api.ts`.

**Bỏ danh sách nợ.** Sau hai việc trên, cả ba danh sách `debt/*.json` rỗng (`foreign-read` 2 → 0). Đã xóa thư mục `backend/test/architecture/debt/`, file `debt.ts` và lệnh `arch:debt` trong `backend/package.json`. Mỗi phép kiểm của ba bộ test giờ là `expect(found, '<luật>: <cách sửa> See docs/kien-truc-backend.md.').toEqual([])` (luật có kích thước: `toEqual({})`), nên vi phạm nào cũng làm test hỏng, thông báo ghi tên luật và cách sửa như trước. Đã thử bằng một file đặt sai chỗ ở gốc module rồi xóa. Cập nhật theo: `CLAUDE.md` (dòng về cấu trúc backend), skill `ga-crm-feature` (phần kiểm tra, bỏ đoạn "đang chuyển", luật sở hữu bảng ghi cột công bố và nơi đọc chéo có tên), mục 6.3, 10, 12 của tài liệu này, hai chỗ trong `docs/HANDOFF.md`.

Kiểm tra sau đợt 3: typecheck, lint, unit (47 file, 332 test, ba bộ test kiến trúc không còn danh sách nợ), test tích hợp (83 file, 510 test, không đổi kỳ vọng nào) xanh; app khởi động và mọi điểm móc đã được đăng ký; tài liệu OpenAPI dựng ngoài máy chủ trước và sau giống hệt nhau (171 đường dẫn, `operationId` không đổi); `npm run check` xanh.

## 13. Bảo trì và triển khai

| Việc | Thiết kế này giúp thế nào |
|---|---|
| Sửa một quy tắc nghiệp vụ | Tìm mã quy tắc (`LEAD-14`) → ra đúng một `.rules.ts` và test của nó trong `test/unit/` |
| Sửa một màn hình | Thư mục nghiệp vụ trùng tên màn hình: controller, service, SQL, view nằm cạnh nhau |
| Đổi một cột trong bảng | Chỉ sửa `.entities.ts` và `.queries.ts` của module sở hữu, cộng một migration |
| Đổi nhà cung cấp (AI, email, lưu file) | Thêm một `.adapter.ts`; nghiệp vụ không đổi |
| Tìm lỗi khi vận hành | Lỗi ở route nào → nghiệp vụ nào → kịch bản nào, mỗi cấp một thư mục / file |
| Nhiều người (và nhiều phiên AI) cùng làm | File nhỏ, mỗi nghiệp vụ một thư mục → ít xung đột khi merge |
| Triển khai | Vẫn một bản build, một lần deploy. PR tái cấu trúc không có migration nên hoàn tác bằng cách revert. Việc chạy nền gom trong `.job.ts`, sẵn sàng để tách tiến trình worker mà không sửa nghiệp vụ |
| Người mới vào dự án | Đọc mục 3-5 của tài liệu này và một module mẫu (`ai`) là đủ để đặt file đúng chỗ |

## 14. Việc cần chủ dự án chốt

| # | Câu hỏi | Gợi ý |
|---|---|---|
| C1 | Trần kích thước: file 400 dòng (đích 250-300), hàm 100 dòng (đích 60). Đồng ý, hay chặt hơn? | Giữ mức này; chặt hơn sẽ làm G5 dài thêm |
| C2 | Bảng `interactions` (ghi chú, liên hệ) và `comments` (góp ý) dùng cho cả lead và khách. Lập một module riêng (tên gợi ý `timeline`, tầng 2, đứng trước `leads`) sở hữu hai bảng này, hay để `leads` sở hữu và `clients` gọi qua `api.ts`? | Lập module riêng: đúng nghĩa "nhật ký chăm sóc" dùng chung, và test `comments.e2e-spec.ts` có chỗ ở |
| C3 | Thứ tự so với tính năng: làm G0-G2 ngay (khoảng một tuần) rồi xen G3-G6 với các lát chức năng, hay dừng tính năng để làm một mạch? | Làm G0-G2 ngay, phần còn lại xen kẽ, mỗi lúc đóng băng một module |
| C4 | Tên thư mục nghiệp vụ ở mục 8-9: chủ dự án đọc lại và sửa tên nào chưa đúng cách gọi của nghiệp vụ | Sửa trực tiếp vào mục 9 trước khi bắt đầu G2 |

## 15. Nguồn

- Mã nguồn `backend/src`, đếm bằng `wc -l` và đọc tên hàm ngày 01/12/2026 (nhánh `refactor/ui`, commit `2c40c23`).
- Tài liệu dự án: `CLAUDE.md`, `docs/thiet-ke-he-thong.md`, `docs/decisions.md`, `.claude/skills/ga-crm-feature/SKILL.md`, `deploy/staging-paths.txt`, `backend/vitest.config.ts`, `backend/vitest.config.int.ts`, `backend/tsconfig.build.json`.
- Tham khảo trên web, đọc qua kết quả tìm kiếm ngày 01/12/2026, chưa mở hết trang gốc:
  - Alistair Cockburn, [Hexagonal Architecture](https://alistaircockburn.com/Articles/Hexagonal-Architecture).
  - Martin Fowler, [Bounded Context](https://martinfowler.com/bliki/BoundedContext.html).
  - NestJS, [Modules](https://docs.nestjs.com/modules).
  - Shopify Engineering, [Deconstructing the Monolith](https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity) và [Enforcing Modularity with Packwerk](https://shopify.engineering/enforcing-modularity-rails-apps-packwerk): modular monolith và việc ép ranh giới bằng công cụ.
