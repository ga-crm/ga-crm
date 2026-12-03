# Thiết kế hệ thống GA CRM

Ngày lập: 11/11/2026. Đây là đề xuất để thảo luận, chưa có code nào đi kèm. Tài liệu thay cho phần kỹ thuật trong `requirement/02-kien-truc-va-cong-nghe.md`. Cấu trúc code của backend (module, thư mục, loại file) nằm ở [kien-truc-backend.md](kien-truc-backend.md), làm lại ngày 01/12/2026. Hai thứ vẫn giữ nguyên: quy tắc nghiệp vụ (mã LEAD-, USER-, CMT-...) và các nguyên tắc bắt buộc trong `CLAUDE.md`.

## 0. Giả định và cách đọc

| # | Giả định | Nếu sai thì sao |
|---|---|---|
| G1 | **Đã xác nhận (11/11/2026):** chưa có GA nào dùng thật trên production, nên đổi database lúc này không phải chuyển dữ liệu | Nếu đã có dữ liệu thật, cần thêm kế hoạch chuyển dữ liệu (mục 13), hoặc giữ MongoDB |
| G2 | **Đã xác nhận (14/11/2026):** 2.000 phiên đang mở trong giờ cao điểm, rải trên nhiều GA; giờ cao điểm tạm giả định 8:00–11:30 và 13:30–17:00 giờ Việt Nam. Mục tiêu là khoảng 2.000 người dùng hoạt động trong giờ cao điểm, quy mô dữ liệu theo đặc tả mục 22 (200 nghìn lead và 500 nghìn hợp đồng mỗi GA) | Mục 12 phải tính lại |
| G3 | Toàn bộ hệ thống chạy trong một region, theo quyết định lưu trú dữ liệu (đặc tả 22.6, còn OPEN) | Nếu phải nhiều region, kiến trúc dữ liệu thay đổi lớn |

Nhãn số liệu: **[Đặc tả]** lấy từ `requirement/22`, **[Tài liệu]** lấy từ tài liệu chính thức (mục 16), **[Giả định]** là số tự đặt và cần xác nhận. Không có con số nào về sức chịu tải được coi là đúng trước khi load test.

---

## 1. Tóm tắt quyết định

| Câu hỏi | Quyết định | Lý do ngắn |
|---|---|---|
| Kiểu kiến trúc | **Modular monolith**: một codebase NestJS, nhiều tiến trình (api, realtime, worker) | Nghiệp vụ cần transaction xuyên module và audit trong cùng transaction. Microservices làm mất điều đó mà không giải quyết được vấn đề tải |
| Database chính | **PostgreSQL** | Dữ liệu CRM có quan hệ chặt. Row-Level Security cô lập tenant ngay trong database. Khóa ngoại, ràng buộc, join, tìm kiếm tiếng Việt bằng `pg_trgm` |
| Cache, khóa, rate limit | **Redis** (hoặc Valkey) | Dữ liệu tạm, truy cập nhanh, dùng chung giữa nhiều bản API |
| Việc nền | **BullMQ** trên một Redis riêng, chạy trong **worker** riêng | Nhập, xuất, nhắc việc, báo cáo, gửi thông báo, AI không chặn request của người dùng |
| Đẩy sự kiện tới trình duyệt | **WebSocket** (Socket.IO, Redis adapter) | Thông báo, cập nhật kanban, tiến độ nhập, người đang xem cùng hồ sơ |
| Stream câu trả lời AI | **HTTP streaming (SSE)** | Luồng một chiều gắn với một request, đi qua proxy dễ, không cần giữ kết nối lâu |
| Đồng bộ dữ liệu giữa DB và các kênh khác | **Transactional outbox** | Không mất sự kiện, không gửi sự kiện cho thay đổi đã bị rollback |
| File | **Object storage** tương thích S3, URL có chữ ký | File nhập gốc, file xuất, tài liệu kiến thức |
| Tìm kiếm | `pg_trgm` + `unaccent` trong PostgreSQL | Đủ cho tên, số điện thoại, mã khách. Chưa cần máy tìm kiếm riêng |
| Vector cho AI | `pgvector` trong PostgreSQL | Không cần thêm database vector riêng ở quy mô này |
| Quan sát hệ thống | OpenTelemetry, log JSON, Sentry | Trace xuyên api, worker và realtime |

---

## 2. Tổng quan hệ thống

```mermaid
flowchart LR
  subgraph Browser
    SPA[React SPA]
  end
  CDN[CDN<br/>file tĩnh SPA]
  LB[Load balancer<br/>TLS, WAF]
  subgraph Compute["Cùng một image, khác lệnh chạy"]
    API[api × N<br/>REST]
    RT[realtime × K<br/>WebSocket]
    WK[worker × M<br/>BullMQ]
    WH[worker-heavy × 1..2<br/>nhập, xuất, sandbox]
  end
  subgraph Data
    PG[(PostgreSQL<br/>primary + replica)]
    PGB[PgBouncer]
    RC[(Redis cache<br/>cache, khóa, rate limit,<br/>pub/sub realtime)]
    RQ[(Redis queue<br/>BullMQ)]
    S3[(Object storage)]
  end
  EXT[Email, Web Push,<br/>AI provider, Turnstile]

  SPA --> CDN
  SPA -- REST --> LB --> API
  SPA -- WebSocket --> LB --> RT
  API --> PGB --> PG
  WK --> PGB
  WH --> PGB
  API --> RC
  RT --> RC
  API -- outbox --> PG
  WK -- relay outbox --> RQ
  WK & WH -- consume --> RQ
  WK -- publish sự kiện --> RC
  WH --> S3
  API -- URL có chữ ký --> S3
  WK --> EXT
```

### 2.1 Vai trò từng tiến trình

| Tiến trình | Làm gì | Không làm gì | Scale theo |
|---|---|---|---|
| `api` | REST, kiểm tra quyền, ghi dữ liệu kèm audit và outbox trong một transaction | Không chạy việc dài hơn khoảng 1 giây [Giả định], không gửi email, không gọi AI đồng bộ (trừ stream AI) | CPU, p95 |
| `realtime` | Giữ kết nối WebSocket, xác thực, cho vào room, đẩy sự kiện | Không trả dữ liệu nghiệp vụ, chỉ gửi id và loại sự kiện | Số kết nối |
| `worker` | Relay outbox, gửi thông báo, nhắc việc, tín hiệu chăm sóc, báo cáo, AI nền | Không mở cổng HTTP công khai | Độ sâu hàng đợi |
| `worker-heavy` | Nhập file, xuất Excel, việc tốn CPU, chạy trong sandbox | | Số job đang chờ |

Cả bốn tiến trình đến từ **một codebase và một image Docker**, chỉ khác lệnh khởi động (`node dist/main.js`, `dist/realtime.js`, `dist/worker.js --queues=...`). Lúc đầu, `realtime` có thể chạy chung với `api`. Tách riêng khi số kết nối WebSocket ảnh hưởng tới thời gian phản hồi REST.

### 2.2 Đường đi của một thao tác ghi

Ví dụ: Chủ GA giao 50 lead cho một đại lý.

```mermaid
sequenceDiagram
  participant U as SPA
  participant A as api
  participant P as PostgreSQL
  participant W as worker
  participant Q as Redis queue
  participant R as realtime
  U->>A: POST /leads/assign (Idempotency-Key)
  A->>P: BEGIN; set_config('app.tenant_id', ..., true)
  A->>P: UPDATE leads ... WHERE id = ANY(...) AND version = ...
  A->>P: INSERT lead_history, audit_events
  A->>P: INSERT outbox (LeadsAssigned, ids)
  A->>P: COMMIT
  A-->>U: 200 { assigned: 50 }
  W->>P: lấy outbox chưa gửi (FOR UPDATE SKIP LOCKED)
  W->>Q: add job notifications (jobId = outbox.id)
  W->>R: publish "leads.changed" tới room tenant/agent
  R-->>U: sự kiện leads.changed {ids}
  U->>A: refetch danh sách (TanStack Query invalidate)
  Q->>W: job notifications
  W->>P: INSERT notifications ON CONFLICT DO NOTHING
  W->>R: publish "notification.new" tới user:{agent}
```

Bốn nguyên tắc rút ra từ sơ đồ:

1. **Một transaction duy nhất** chứa thay đổi, audit và outbox. Có cả ba hoặc không có gì.
2. **Sự kiện realtime chỉ là tín hiệu.** Trình duyệt tự đọc lại dữ liệu qua REST, nên quyền và việc che dữ liệu chỉ phải kiểm tra ở một nơi.
3. **Mọi bước sau commit đều xử lý ít nhất một lần.** Vì vậy bước nào cũng phải idempotent (`ON CONFLICT DO NOTHING`, `jobId` cố định).
4. **Người dùng nhận phản hồi ngay sau commit.** Thông báo và email đến sau, chậm vài trăm mili giây đến vài giây [Giả định].

---

## 3. Bản đồ chức năng sang công nghệ

Phần chính của tài liệu: mỗi nhóm chức năng của GA CRM dùng công nghệ gì, và vì sao.

| Chức năng | Kỹ thuật | Công nghệ | Vì sao hiệu quả | Bảo đảm nhất quán |
|---|---|---|---|---|
| **Đăng nhập, phiên, MFA** | Session cookie HTTP-only. Bảng `sessions` lưu hash token. Cache thông tin người dùng ngắn hạn kèm `auth_version` | PostgreSQL, Redis cache | Bỏ được 3–4 truy vấn mỗi request. Khóa tài khoản có hiệu lực ngay nhờ tăng `auth_version` | Nguồn đúng nằm ở PostgreSQL. Cache sai phiên bản thì bỏ |
| **Giới hạn đăng nhập sai, rate limit** | Bộ đếm theo cửa sổ thời gian, theo IP, người dùng và tenant | Redis cache (throttler storage) | Đúng khi chạy nhiều bản API | Bộ đếm khóa tài khoản lưu ở PostgreSQL, nên Redis chết thì vẫn khóa đúng |
| **Phân quyền và phạm vi nhìn thấy** | Module `access`: RBAC theo vai trò và quyền, cộng phạm vi theo cây đại lý | PostgreSQL (`ltree` hoặc closure table cho cây), Redis cache có phiên bản theo tenant | Phạm vi cây tính một lần rồi dùng lại tới khi cây đổi | Phiên bản cây tăng trong cùng transaction với thay đổi cây |
| **Cô lập tenant** | Row-Level Security cộng `tenant_id` trong mọi khóa | PostgreSQL RLS | Database tự chặn, kể cả khi code quên điều kiện | Mục 6.2 |
| **Danh sách lead, bộ lọc, kanban** | Index ghép theo bộ lọc chính, phân trang keyset, đếm có giới hạn | PostgreSQL | p95 ổn định khi dữ liệu lớn [Đặc tả: danh sách < 500 ms] | Đọc từ primary, nên thấy ngay thứ vừa ghi |
| **Giao lead hàng loạt, đổi giai đoạn** | Một transaction, khóa lạc quan theo `version` | PostgreSQL | Không ghi đè thay đổi của người khác | Audit và outbox trong cùng transaction |
| **Cập nhật kanban và danh sách theo thời gian thực** | Sự kiện `leads.changed` gửi tới room theo tenant và đại lý | WebSocket (Socket.IO, Redis adapter) | Không phải poll, nhiều người cùng thấy thay đổi | Sự kiện chỉ chứa id. Dữ liệu đọc lại qua REST |
| **Ghi chú, góp ý, @tên, dòng thời gian** | Module `activities`, gắn với lead hoặc khách qua `subject_type` và `subject_id` | PostgreSQL | Một bảng hoạt động dùng chung cho lead và khách | Thông báo @tên tạo qua outbox, có khóa chống trùng |
| **Người đang xem cùng hồ sơ** | Presence trong room `lead:{id}` hoặc `client:{code}` | WebSocket, Redis (TTL) | Biết người khác đang sửa, giảm xung đột ghi | Chỉ là gợi ý. Khóa lạc quan mới là chốt chặn |
| **Thông báo trong app** | Ghi bảng `notifications` trong worker, đẩy `notification.new`. Số chưa đọc giữ trong Redis | BullMQ, PostgreSQL, WebSocket | Không poll mỗi 60 giây. Chuông cập nhật ngay | `UNIQUE (tenant_id, dedupe_key)` chống trùng |
| **Email, web push, email tóm tắt hằng ngày** | Job theo người nhận, có retry và backoff | BullMQ, nhà cung cấp email, Web Push (VAPID) | Không chặn request. Nhà cung cấp lỗi thì tự thử lại | Lưu trạng thái gửi. Khóa chống trùng theo thông báo và kênh |
| **Nhắc việc, lịch hẹn, hạn SLA lead** | Job Scheduler mỗi phút và cron buổi sáng theo giờ Việt Nam | BullMQ Job Schedulers | Chạy đúng một lần dù có nhiều worker | Khóa chống trùng theo nhắc nhở |
| **Tín hiệu chăm sóc khách** (sinh nhật, đáo hạn, đóng phí) | Job hằng đêm tính sẵn vào bảng `client_signals` | BullMQ, PostgreSQL | Màn hình đọc bảng đã tính, không tính lại mỗi lần mở | Tính lại toàn bộ theo tenant, idempotent |
| **Nhập dữ liệu** (Success, đại lý, lead) | Upload thẳng lên S3 bằng URL có chữ ký. Job kiểm tra, rồi ghi theo lô, mỗi lô một transaction. Tiến độ đẩy qua WebSocket | S3, BullMQ (worker-heavy), PostgreSQL `COPY` vào bảng tạm rồi `INSERT ... ON CONFLICT` | 20.000 dòng không giữ request HTTP [Đặc tả: < 3 phút] | Bảng staging theo `import_id`. Checkpoint theo lô. Chạy lại được |
| **Xuất Excel** | Job dựng file, đưa lên S3, gửi link qua thông báo | BullMQ (sandbox), S3 | Không làm treo trình duyệt hay API | Audit lúc yêu cầu. Link hết hạn ngắn |
| **Báo cáo R1–R6** | Bảng tổng hợp theo ngày (rollup) cộng materialized view. Kỳ hiện tại tính trên replica | PostgreSQL, BullMQ (refresh), Redis cache 5–15 phút | Báo cáo tháng < 2 giây [Đặc tả] | Rollup idempotent theo (tenant, ngày) |
| **Tìm kiếm khách hàng và lead** | Chuẩn hóa tên bỏ dấu, index trigram | PostgreSQL `pg_trgm`, `unaccent` | Tìm theo một phần tên hoặc số vẫn dùng được index | Cùng database, không phải đồng bộ |
| **Trang khách hàng 360°** | Đọc song song: khách, hợp đồng, gia đình, hoạt động gần nhất. Ghi audit lần xem | PostgreSQL | < 800 ms [Đặc tả] | Audit lần xem là một `INSERT` ngắn |
| **Form lead công khai** | Turnstile, rate limit theo IP và form, idempotency key | Redis, PostgreSQL | Chặn bot, không tạo lead trùng khi bấm hai lần | `UNIQUE (tenant_id, phone)` |
| **Trợ lý AI** | Stream câu trả lời. Ẩn danh trước khi gửi ra ngoài. Đếm token theo tenant | SSE, BullMQ (việc AI nền), `pgvector` (kho kiến thức), Redis (hạn mức) | Token đầu < 3 giây [Đặc tả] | Ghi mức dùng và audit `AI_READ` trong transaction |
| **Audit** | Ghi trong cùng transaction. Chuỗi hash được niêm phong bởi worker | PostgreSQL (bảng chỉ cho INSERT, partition theo tháng), BullMQ | Không còn điểm nghẽn tuần tự trong request | Mục 5.6 |
| **Yêu cầu của chủ thể dữ liệu (PDP)** | Quy trình nhiều bước, có hạn xử lý | BullMQ, PostgreSQL | Xuất hoặc xóa dữ liệu một người trên mọi bảng | Mỗi bước có trạng thái và audit |
| **Gói và hạn mức** (người dùng, token AI, dung lượng) | Kiểm tra trong transaction. Bộ đếm token theo tháng | PostgreSQL, Redis (đếm nhanh, đối soát với PostgreSQL) | Chặn ngay khi vượt | Nguồn đúng là PostgreSQL |

---

## 4. Thiết kế dữ liệu

### 4.1 Phân miền và quyền sở hữu bảng

Mỗi module sở hữu các bảng của mình. Module khác chỉ đọc hoặc ghi qua service công khai của module đó. Báo cáo là ngoại lệ duy nhất: được đọc nhiều miền, nhưng chỉ đọc.

| Miền | Bảng chính |
|---|---|
| Identity & Platform | `tenants`, `tenant_settings`, `plans`, `users`, `user_roles`, `sessions`, `login_attempts`, `invitations`, `mfa_factors` |
| Organization & Access | `agents` (cây, `path ltree`), `agent_closure` (nếu không dùng ltree), `role_permissions` |
| Sales | `leads`, `lead_stage_history`, `lead_assignments`, `campaigns`, `public_forms` |
| Customers | `clients`, `policies`, `policy_parties`, `families`, `programs`, `client_signals` |
| Engagement | `activities` (ghi chú, cuộc gọi, gặp), `comments`, `mentions`, `tasks` |
| Communication | `notifications`, `notification_prefs`, `deliveries` (email, push) |
| Data exchange | `import_runs`, `import_rows` (staging), `export_jobs`, `files` |
| Insights | `report_daily_*` (rollup), materialized view |
| Governance | `audit_events` (partition), `audit_seals`, `dsr_requests` |
| AI | `ai_settings`, `ai_keys` (mã hóa), `ai_usage`, `knowledge_chunks` (`vector`) |
| Hệ thống | `outbox`, `idempotency_keys`, `schema_migrations` |

### 4.2 Quy tắc thiết kế bảng

- **Mọi bảng nghiệp vụ có `tenant_id`**, và khóa chính ghép hoặc unique có `tenant_id` đứng đầu.
- **Khóa ngoại ghép** `(tenant_id, x_id)` → `x(tenant_id, id)`. Một lead của GA-1 không thể trỏ tới đại lý của GA-2, kể cả khi code sai.
- **Khóa tự nhiên kiểu `text`**: mã khách, số hợp đồng, số hồ sơ, mã đại lý giữ số 0 ở đầu (DATA-1). Có `CHECK` định dạng khi đặc tả quy định.
- **`CHECK` cho giá trị liệt kê** (giai đoạn lead, trạng thái), hoặc dùng bảng tra cứu khi GA được tự cấu hình.
- **Xóa mềm**: cột `deleted_at`. Unique chỉ áp cho bản ghi còn sống: `CREATE UNIQUE INDEX ... ON leads (tenant_id, phone) WHERE deleted_at IS NULL`.
- **Cột `version int`** cho mọi bản ghi người dùng sửa được (khóa lạc quan).
- **JSONB chỉ dùng cho dữ liệu thật sự linh hoạt**: field của form công khai, cấu hình tầng AI, `meta` của audit. Không dùng cho dữ liệu cần lọc hay join.
- **Thời gian lưu kiểu `timestamptz`.** Mọi phép tính ngày theo `Asia/Ho_Chi_Minh` (DATA-2).
- **Không có cột nào chứa số CCCD, số tài khoản ngân hàng hay dữ liệu sức khỏe** từ file Success (PDP, CLAUDE.md số 5). Bộ nhập bỏ các cột này trước khi ghi staging.

### 4.3 Index và truy vấn

- Index theo thứ tự: điều kiện bằng → cột sắp xếp → điều kiện khoảng. Luôn bắt đầu bằng `tenant_id`.
- Danh sách chính dùng **phân trang keyset**: `WHERE (sort_key, id) > ($1, $2) ORDER BY sort_key, id LIMIT 26`. Bảng nhỏ vẫn dùng offset.
- **Đếm có giới hạn**: `SELECT count(*) FROM (SELECT 1 ... LIMIT 10001) t`. UI hiển thị "hơn 10.000".
- Thứ tự "quá hạn trước" của LEAD-38: lưu sẵn `sla_due_at` khi giao lead, đặt về `NULL` khi có liên hệ đầu tiên. Truy vấn sắp xếp theo `(sla_due_at < now()) DESC, next_action_at, assigned_at DESC`, với index biểu thức hoặc hai truy vấn nối bằng `UNION ALL`. Chọn cách nào phải dựa trên `EXPLAIN (ANALYZE, BUFFERS)`.
- Tìm kiếm: cột `name_search = unaccent(lower(name))` sinh tự động, index `GIN (name_search gin_trgm_ops)`. Số điện thoại và mã khách dùng index `text_pattern_ops` cho tìm theo đầu chuỗi.
- **Cổng kiểm tra khi review code**: truy vấn danh sách mới phải có kết quả `EXPLAIN ANALYZE` trên dữ liệu cỡ đặc tả. Không có `Seq Scan` trên bảng lớn, không sắp xếp ra đĩa.

### 4.4 Bảng lớn và thời gian lưu

| Bảng | Tăng theo | Cách quản lý |
|---|---|---|
| `audit_events` | Mọi thao tác ghi và lần xem khách | Partition theo tháng. Thời gian lưu chờ pháp chế (22.6) |
| `activities`, `comments` | Hoạt động của đại lý | Partition theo tháng khi vượt khoảng 50 triệu dòng [Giả định] |
| `notifications` | Thông báo | Xóa sau 180 ngày bằng job hằng đêm (thay cho TTL của MongoDB) |
| `outbox`, `idempotency_keys` | Mọi thao tác ghi | Xóa bản ghi đã xử lý sau 7 ngày, 24 giờ |
| `import_rows` | Mỗi lần nhập | Xóa staging sau khi xong lần nhập cộng 30 ngày [Giả định] |

### 4.5 Kết nối, replica, sao lưu

- **PgBouncer chế độ transaction** đứng trước PostgreSQL. Nhiều bản API và worker dùng chung một số kết nối thật nhỏ.
  - Ở chế độ này, client không được dùng tính năng gắn với phiên [Tài liệu]. Vì vậy tenant được đặt bằng `set_config('app.tenant_id', $1, true)`: tham số `true` giới hạn giá trị trong transaction, nên không rò sang client khác.
  - Không dùng `LISTEN/NOTIFY` hay advisory lock cấp phiên qua PgBouncer.
- **Một replica đọc** cho báo cáo, xuất file và rollup. Danh sách và chi tiết luôn đọc từ primary.
- **Sao lưu**: dùng PostgreSQL managed (RDS, Cloud SQL hoặc tương đương) có PITR. Đặc tả yêu cầu RPO ≤ 15 phút, RTO ≤ 4 giờ, snapshot giữ 35 ngày, diễn tập khôi phục mỗi quý [Đặc tả].
- **Migration**: file SQL có thứ tự, chạy như một bước riêng trước khi deploy. Theo kiểu expand và contract. Tạo index trên bảng lớn bằng `CREATE INDEX CONCURRENTLY`.

### 4.6 ORM

**TypeORM 1.x** với `@nestjs/typeorm` (Product Owner chọn ngày 12/11/2026). Cách dùng để giữ được các yêu cầu ở trên:

- Hai kết nối: mặc định là `crm_app` (luôn chịu RLS), và `platform` là `crm_platform` (chỉ cho đăng nhập, phiên, lời mời, form công khai, console nền tảng, relay outbox).
- Code nghiệp vụ chỉ chạm database qua `TenantDb.run(scope, db => ...)`: mỗi đơn vị công việc là một transaction có `set_config('app.tenant_id', ..., true)` ở đầu. Đường xuyên tenant đi qua `PlatformDb.run(reason, ...)` và phải nêu lý do.
- `synchronize: false`. Migration là class TypeORM chứa SQL viết tay (RLS, unique có điều kiện, `CHECK`, quyền), liệt kê theo thứ tự trong `migrations/index.ts`, chạy bằng `npm run db:migrate` với role owner.
- Entity, migration được liệt kê tường minh, không quét file (backend là ESM).
- Cột snake_case trong SQL, camelCase trong TypeScript (`SnakeNamingStrategy`).
- Truy vấn phức tạp (`FOR UPDATE SKIP LOCKED`, CTE, `ON CONFLICT`) viết bằng QueryBuilder hoặc `db.query` có tham số.
- Bảng mà API chỉ được ghi (outbox) phải insert không có `RETURNING`, vì `RETURNING` cần quyền đọc.

---

## 5. Nhất quán dữ liệu

### 5.1 Ranh giới transaction

- Một use case ghi tương ứng với **một transaction**. Transaction chứa: thay đổi nghiệp vụ, audit, outbox, và tăng phiên bản cache nếu có.
- Không gọi mạng ra ngoài (Redis, S3, email, AI) bên trong transaction.
- Mức cô lập mặc định `READ COMMITTED`. Chỗ nào cần đọc rồi ghi dựa trên kết quả đọc (giới hạn chỗ ngồi của gói, cấp mã) thì dùng `SELECT ... FOR UPDATE` trên đúng dòng đó, không nâng cả transaction lên `SERIALIZABLE`.

### 5.2 Ràng buộc trong database

Database là lớp kiểm tra cuối cùng, kể cả khi code có lỗi:

- `UNIQUE (tenant_id, phone) WHERE deleted_at IS NULL` cho lead.
- `UNIQUE (tenant_id, client_code)`, `UNIQUE (tenant_id, policy_no)`.
- Một khách chỉ liên kết tối đa một lead (LEAD-32): `UNIQUE (tenant_id, client_code) WHERE link_status = 'CONFIRMED'`.
- Khóa ngoại ghép theo tenant (mục 4.2).
- `CHECK` cho trạng thái và khoảng giá trị.

Lỗi vi phạm ràng buộc được chuyển thành mã lỗi API (ví dụ `lead_phone_exists`), theo quy ước `{ error, issues? }`.

### 5.3 Khóa lạc quan

- Client gửi `version` đang có. Câu lệnh: `UPDATE ... SET ..., version = version + 1 WHERE tenant_id = $1 AND id = $2 AND version = $3`.
- Không dòng nào bị cập nhật thì trả `409 stale_version`. UI báo "Hồ sơ vừa được người khác sửa" và tải lại.
- Presence qua WebSocket (mục 3) giúp người dùng biết trước để tránh xung đột. Nhưng chỉ khóa lạc quan mới bảo đảm.

### 5.4 Outbox

```sql
CREATE TABLE outbox (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    uuid NOT NULL,
  topic        text NOT NULL,          -- 'leads.assigned', 'comment.mentioned' ...
  payload      jsonb NOT NULL,         -- ids only, never personal data
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (id) WHERE published_at IS NULL;
```

Relay trong worker:

```sql
-- Several workers can relay at once without picking the same rows
WITH batch AS (
  SELECT id FROM outbox
  WHERE published_at IS NULL
  ORDER BY id
  LIMIT 200
  FOR UPDATE SKIP LOCKED
)
UPDATE outbox o SET published_at = now()
FROM batch WHERE o.id = batch.id
RETURNING o.*;
```

Relay là chỗ duy nhất được giữ transaction trong lúc gọi Redis, vì transaction này ngắn và chỉ chạm bảng `outbox`. Với mỗi dòng: thêm job BullMQ với `jobId = 'outbox:' || id`, và publish sự kiện realtime. Nếu Redis lỗi thì rollback, nên các dòng vẫn chờ lượt sau. Thứ tự được giữ theo `id`.

Bảng `outbox` là bảng hệ thống, không bật RLS: relay đọc mọi tenant nhưng không trả dữ liệu cho người dùng. Role của relay chỉ có quyền trên `outbox`.

Bản đã làm (G7 bước 2, chi tiết ở mục 13.1) khác mấy điểm nhỏ: bảng **có** RLS, nhưng chỉ để chặn API ghi dòng cho GA khác (`crm_app` chỉ được `INSERT` đúng tenant của mình, không đọc được); relay dùng role `crm_platform` (bỏ qua RLS) chứ chưa có role riêng chỉ có quyền trên `outbox`. `jobId` là `outbox-<id>` vì BullMQ 6 không nhận dấu `:` trong id tự đặt. Relay chỉ thêm job, chưa publish sự kiện realtime (các sự kiện `leads.changed`... vẫn đi bằng `afterCommit`). Relay chỉ lấy dòng của các topic mà tiến trình đang chạy biết, chạy bằng một Job Scheduler mỗi giây trên queue riêng `outbox`.

### 5.5 Idempotency

| Lớp | Cách làm |
|---|---|
| API | Header `Idempotency-Key` cho các thao tác dễ bị bấm hai lần: giao hàng loạt, nhập, gửi form công khai, tạo khách. Lưu `(tenant_id, key) → response` trong 24 giờ |
| Job | `jobId` cố định. Processor ghi bằng `ON CONFLICT DO NOTHING` hoặc theo khóa tự nhiên |
| Thông báo | `UNIQUE (tenant_id, dedupe_key)`, ví dụ `task_due:{taskId}:{dueAt}` |
| Nhập | Upsert theo khóa tự nhiên. Checkpoint theo lô |

BullMQ chỉ bảo đảm xử lý **ít nhất một lần**: job bị treo (stalled) sẽ chạy lại [Tài liệu]. Không có exactly-once, nên idempotency ở bên xử lý là bắt buộc.

### 5.6 Audit có chuỗi hash mà không tạo nút thắt

Hiện trạng: mọi lệnh ghi trong một GA phải cập nhật cùng một bản ghi chuỗi hash, nên các lệnh ghi xếp hàng chờ nhau. Đề xuất:

1. Trong transaction: chỉ `INSERT audit_events` với `id` tăng dần. Không đọc hash trước đó.
2. Job `audit-seal` chạy mỗi vài giây, mỗi tenant một luồng. Job đọc các sự kiện chưa niêm phong theo thứ tự `id`, tính `hash = sha256(event || prev_hash)` rồi ghi vào `audit_seals`.
3. Role của app chỉ có quyền `INSERT` trên `audit_events`, không có `UPDATE` hay `DELETE` [Đặc tả 22.4: audit chỉ insert].
4. Bộ kiểm tra chuỗi chấp nhận một khoảng ngắn chưa niêm phong ở cuối.

Điều này thay đổi cách hiểu AUD-1 (hash có ngay hay có sau vài giây), nên **cần Product Owner và pháp chế đồng ý** (câu hỏi 3).

### 5.7 Cache không được làm sai dữ liệu

- Cache chỉ dùng cho dữ liệu ít đổi: phiên, cấu hình GA, cây phạm vi, số chưa đọc, kết quả báo cáo.
- **Key có phiên bản** (`t:{tenant}:agentTree:v{n}`). Phiên bản tăng trong cùng transaction với thay đổi, nên dữ liệu cũ không bao giờ được đọc nhầm.
- Xóa key **sau khi commit**, không làm trong transaction.
- Redis chết thì đọc thẳng PostgreSQL. Chậm hơn nhưng không sai.
- **Không cache danh sách, trang chi tiết hay kết quả tìm kiếm.** Truy vấn chậm thì sửa truy vấn.

---

## 6. Bảo mật dữ liệu

### 6.1 Các lớp bảo vệ

```mermaid
flowchart TB
  N[Mạng: TLS, HSTS, WAF, mạng riêng cho DB và Redis]
  I[Danh tính: session HTTP-only, MFA TOTP, khóa khi sai nhiều lần, SSO sau này]
  Z[Phân quyền: RBAC + phạm vi theo cây đại lý trong module access]
  T[Tenant: RLS trong PostgreSQL + khóa ngoại ghép]
  M[Che dữ liệu: serializer theo vai trò, áp cả cho xuất file]
  E[Mã hóa: TLS khi truyền, mã hóa đĩa, mã hóa trường cho bí mật]
  A[Truy vết: audit trong transaction, chuỗi hash, log không có PII]
  N --> I --> Z --> T --> M --> E --> A
```

### 6.2 Cô lập tenant bằng Row-Level Security

```sql
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;  -- the owner is subject to policies too

CREATE POLICY tenant_isolation ON leads
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

Cách dùng:

- App kết nối bằng role `crm_app`, không phải owner, không có `BYPASSRLS`. Superuser và role có `BYPASSRLS` luôn bỏ qua RLS, còn owner bỏ qua trừ khi bật `FORCE` [Tài liệu].
- Mỗi transaction gọi `set_config('app.tenant_id', scope.tenantId, true)`. `tenantId` lấy từ phiên ở server, không bao giờ lấy từ dữ liệu client gửi (CLAUDE.md số 2).
- Thiếu `app.tenant_id` thì `current_setting` báo lỗi, hoặc trả chuỗi rỗng làm phép ép kiểu `::uuid` lỗi. Cả hai trường hợp truy vấn đều thất bại. Đây là cách "quên lọc tenant thì lỗi, không lộ dữ liệu".
- Các lối đi xuyên tenant (đăng nhập, tra lời mời, form công khai theo slug, console nền tảng có audit) dùng role riêng `crm_platform` với policy riêng, chỉ trên đúng các bảng cần.
- Bản ghi của tenant khác trả 404, vì RLS khiến nó không tồn tại với truy vấn (TEN-3).
- Test bắt buộc: GA-1 không đọc được dữ liệu của GA-2 qua mọi endpoint (TEN-7), cộng một test ở mức SQL với role `crm_app`.

### 6.3 Phân quyền và phạm vi nhìn thấy

- Kiểm tra quyền theo route bằng decorator, ở API, kể cả khi UI đã ẩn nút (PERM-4).
- Phạm vi bản ghi (đại lý thấy lead của mình, quản lý thấy tuyến dưới) do module `access` trả về dưới dạng điều kiện SQL, ví dụ `assigned_agent_path <@ $scopePath` với `ltree`. Mọi danh sách dùng chung một hàm này.
- Sự kiện WebSocket: chỉ cho vào room khi `access` cho phép. Payload chỉ có id, nên lọt room cũng không lộ nội dung.

### 6.4 Che dữ liệu

- Marketing chỉ thấy dữ liệu Success đã che. Quản lý tuyến chỉ thấy số điện thoại lead đã che (CLAUDE.md số 3).
- Che ở **DTO đầu ra** (serializer theo vai trò) trên server. Bản gốc không bao giờ rời API. Áp dụng như nhau cho danh sách, chi tiết, xuất file và AI.
- Có test theo vai trò cho từng trường bị che.

### 6.5 Mã hóa và bí mật

| Dữ liệu | Cách bảo vệ |
|---|---|
| Mật khẩu | scrypt hoặc argon2id |
| Token phiên, token mời | Chỉ lưu SHA-256 |
| Bí mật MFA, khóa API AI của GA | AES-256-GCM với khóa riêng từng loại, có AAD theo người dùng hoặc tenant (đã có `secret-box`) |
| Khóa gốc | Secret manager của cloud, xoay vòng theo runbook |
| Database, Redis, S3 | Mã hóa khi lưu (managed), TLS khi truyền, chỉ trong mạng riêng |
| File xuất, file nhập | S3 private, URL có chữ ký hết hạn sau 15 phút [Giả định], tự xóa theo vòng đời |
| Log, trace | Không có email, số điện thoại, tên. Chỉ id và `tenant_id` |

### 6.6 Dữ liệu cá nhân và AI

- Bộ nhập loại bỏ CCCD, tài khoản ngân hàng và dữ liệu sức khỏe trước khi ghi (PDP).
- AI chỉ nhận dữ liệu đã ẩn danh: thay tên và số điện thoại bằng mã tạm, rồi đổi lại ở phía server khi hiển thị. Mọi lần AI đọc đều có audit `AI_READ`.
- Yêu cầu của chủ thể dữ liệu (PDP-6) chạy như một job: xuất JSON mọi dữ liệu về người đó, hoặc xóa theo chế độ PDP, có audit từng bước.

### 6.7 Chống lạm dụng

- Rate limit theo IP, người dùng và **tenant** (chống một GA làm chậm GA khác), lưu ở Redis.
- Turnstile cho form công khai.
- Giới hạn kích thước upload. Chỉ nhận đúng loại file mẫu.
- Worker giới hạn số job đồng thời cho mỗi tenant với các việc nặng (một lần nhập mỗi GA tại một thời điểm).

---

## 7. Redis

Dùng **hai instance riêng**, vì yêu cầu trái ngược nhau:

| | Redis cache | Redis queue |
|---|---|---|
| Dùng cho | Cache, rate limit, khóa ngắn, presence, pub/sub cho Socket.IO adapter | Chỉ BullMQ |
| `maxmemory-policy` | `allkeys-lru` | `noeviction`, bắt buộc với BullMQ [Tài liệu] |
| Lưu xuống đĩa | Không cần | AOF, `everysec` [Tài liệu] |
| Mất dữ liệu | Chấp nhận được | Không. Outbox giúp dựng lại job |
| Client | `enableOfflineQueue: false`, timeout ngắn, lỗi thì bỏ qua | Worker: `maxRetriesPerRequest: null`. Queue phía API: `enableOfflineQueue: false` [Tài liệu] |

Quy ước key: `t:{tenantId}:{loại}:...` cho dữ liệu của tenant, `sys:...` cho dữ liệu hệ thống. Chỉ tạo key qua một hàm dùng chung, để không key nào thiếu tenant.

| Key | TTL | Ghi chú |
|---|---|---|
| `t:{t}:sess:{hash}` | 60 giây | Kèm `auth_version` |
| `t:{t}:authv:{user}` | Không hết hạn | Tăng khi khóa, đổi vai trò, reset MFA |
| `t:{t}:settings:v{n}` | 10 phút | |
| `t:{t}:scope:v{n}:{agent}` | 1 giờ | Phạm vi cây |
| `t:{t}:unread:{user}` | 5 phút | Số thông báo chưa đọc |
| `t:{t}:report:{name}:{hash}` | 5–15 phút | |
| `t:{t}:presence:{subject}` | 30 giây, gia hạn bằng heartbeat | Ai đang xem hồ sơ |
| `t:{t}:lock:{name}` | Vài giây | Khóa ngắn, single-flight |

Bản quyền: Redis 8 phát hành theo ba giấy phép, trong đó có AGPLv3, từ tháng 5/2025. Valkey là bản fork theo giấy phép BSD [Tài liệu]. Dùng dịch vụ managed, hoặc tự chạy Valkey.

---

## 8. BullMQ và worker

### 8.1 Danh sách queue

| Queue | Tiến trình | Concurrency [Giả định] | Retry | Việc |
|---|---|---|---|---|
| `notifications` | worker | 20 | 5, backoff mũ | Tạo thông báo, đẩy realtime |
| `deliveries` | worker | 10, có limiter theo nhà cung cấp | 5 | Email, web push |
| `reminders` | worker | 1 | 1 (lượt sau sẽ bù) | Nhắc việc, lịch hẹn, hạn SLA, vòng quét buổi sáng |
| `signals` | worker | 2 | 3 | Tín hiệu chăm sóc khách hằng đêm |
| `reports` | worker | 2 | 3 | Rollup, refresh materialized view |
| `audit-seal` | worker | 1 mỗi tenant | Vô hạn | Niêm phong chuỗi hash |
| `imports` | worker-heavy | 2 | 3 | Kiểm tra, ghi theo lô |
| `exports` | worker-heavy (sandbox) | 2 | 3 | Dựng Excel, đưa lên S3 |
| `privacy` | worker | 1 | 3 | Yêu cầu của chủ thể dữ liệu |
| `ai` | worker | Theo hạn mức của nhà cung cấp | 3 với lỗi 429/5xx | Việc AI nền |
| `maintenance` | worker | 1 | 3 | Dọn lead đã xóa quá 30 ngày, outbox, staging, thông báo cũ |

### 8.2 Quy tắc

- **Job Schedulers** (`upsertJobScheduler`) cho mọi việc định kỳ, cron theo `Asia/Ho_Chi_Minh`. API repeat kiểu cũ đã bị loại ở v6 [Tài liệu].
- **Job chỉ mang id.** Worker đọc lại dữ liệu và **kiểm tra lại quyền** của người tạo job, vì quyền có thể đã đổi.
- **Lỗi vĩnh viễn** (dữ liệu sai, người dùng đã bị khóa) ném `UnrecoverableError` để không retry vô ích.
- **Lần thử cuối thất bại** thì ghi `job_failures` (không có dữ liệu cá nhân), cảnh báo, và có màn hình cho Platform Admin chạy lại.
- **Việc tốn CPU** chạy trong sandbox. Nếu không, event loop bị chặn, job bị coi là treo rồi chạy lại song song [Tài liệu].
- **Tắt an toàn**: khi nhận SIGTERM, `worker.close()` chờ job đang chạy xong [Tài liệu]. Grace period dài hơn một lô nhập, không phải cả lần nhập.

---

## 9. Realtime

### 9.1 Chọn công nghệ

| Nhu cầu | Hướng | Công nghệ |
|---|---|---|
| Server đẩy sự kiện (thông báo, kanban, tiến độ nhập) | Server → client | WebSocket |
| Presence (ai đang xem hồ sơ) | Hai chiều (heartbeat) | WebSocket |
| Stream câu trả lời AI | Server → client, gắn với một request | SSE (HTTP streaming) |

Chọn **Socket.IO** vì có sẵn room, tự kết nối lại, heartbeat, và NestJS hỗ trợ gateway. Khi chạy nhiều bản, dùng `RedisIoAdapter` với `@socket.io/redis-adapter`. Tài liệu NestJS lưu ý chỉ Redis thôi chưa đủ: phải tắt long-polling (`transports: ['websocket']`) hoặc bật sticky session ở load balancer [Tài liệu]. Đề xuất: chỉ dùng transport `websocket`.

### 9.2 Room và quyền

| Room | Ai được vào | Sự kiện |
|---|---|---|
| `user:{userId}` | Chính người đó | `notification.new`, `export.ready`, `import.progress` |
| `t:{tenant}:agent:{code}` | Người có phạm vi chứa đại lý đó | `leads.changed`, `tasks.changed` |
| `t:{tenant}:lead:{id}` | Người xem được lead đó | `lead.updated`, `comment.added`, presence |
| `t:{tenant}:client:{code}` | Người xem được khách đó | `client.updated`, `comment.added`, presence |

- **Xác thực khi bắt tay**: dùng cookie phiên (cùng domain) và kiểm tra `Origin`. Phiên bị thu hồi thì `realtime` ngắt kết nối khi nhận sự kiện `session.revoked`.
- **Mọi lần vào room đều hỏi module `access`.** Room của tenant khác luôn bị từ chối.
- **Payload chỉ có loại sự kiện và id.** Client gọi REST để lấy dữ liệu, nên che dữ liệu và kiểm tra quyền chỉ ở một nơi.
- **Mất kết nối**: TanStack Query tự refetch khi kết nối lại. Nếu WebSocket không dùng được, chuông quay về poll 60 giây như hiện nay.

Chat 1:1, chat nhóm và trạng thái trực tuyến (Redis bitmap) được đề xuất riêng ở [thiet-ke-chat-realtime.md](thiet-ke-chat-realtime.md).

---

## 10. Cấu trúc source code

**Backend:** định nghĩa duy nhất nằm ở [kien-truc-backend.md](kien-truc-backend.md) (làm lại ngày 01/12/2026): khuôn của một module, định nghĩa từng loại file, nguyên tắc viết code, thư mục test của từng module, sơ đồ tách từng module và lộ trình chuyển đổi. Sơ đồ thư mục backend từng nằm ở mục này (`api/`, `application/`, `domain/`, `infrastructure/`) đã bỏ.

Phần còn lại của repo, từ 16/11/2026 thư mục gốc gồm `backend/` (API) và `frontend/` (web), không còn `apps/`:

```text
frontend/src/
    app/              router, providers, shell, kết nối socket
    shared/           ui kit, i18n, api client, hooks
    features/leads/   api.ts  components/  pages/  realtime.ts
packages/
  contracts/          type sinh từ OpenAPI, mã lỗi, tên sự kiện realtime
  db/                 (sau) entity và migration dùng chung khi có workspaces; hiện nằm trong backend
```

---

## 11. Quan sát hệ thống và vận hành

| Lớp | Công cụ | Theo dõi gì |
|---|---|---|
| Trace | OpenTelemetry (http, pg, ioredis, socket.io), collector | Một trace đi xuyên api → outbox → worker → realtime. `traceparent` nằm trong payload outbox và job |
| Log | pino (JSON) | `requestId`, `tenantId`, `userId`, route, thời gian. Không có PII |
| Lỗi | Sentry | Gắn tag tenant, không gửi body của request |
| Metric API | RED theo route mẫu | RPS, tỉ lệ lỗi, p50/p95/p99 |
| Metric PostgreSQL | `pg_stat_statements`, metric của dịch vụ managed, PgBouncer stats | Truy vấn chậm, thời gian chờ kết nối, lock wait, độ trễ replica |
| Metric Redis | INFO | Bộ nhớ, eviction (queue phải luôn bằng 0), số kết nối |
| Metric BullMQ | Số job theo trạng thái, tuổi job lâu nhất | Độ sâu hàng đợi, lỗi, job bị treo |
| Metric realtime | Số kết nối, số room, độ trễ phát sự kiện | |
| Metric Node | Event loop lag | Dấu hiệu sớm của việc tốn CPU |
| Nghiệp vụ | Metric riêng | Outbox chưa gửi, độ trễ niêm phong audit, thời gian nhập, token AI theo tenant |

Health check: `liveness` chỉ kiểm tra tiến trình còn sống. `readiness` kiểm tra PostgreSQL và Redis queue. Redis cache chết không làm API mất readiness.

---

## 12. Hiệu năng và dự trù tải

Mục tiêu theo đặc tả [Đặc tả]:

| Chỉ tiêu | Mục tiêu |
|---|---|
| Danh sách và chi tiết, p95 | < 300 ms ở 200 nghìn lead / 500 nghìn hợp đồng mỗi tenant |
| Danh sách lead kèm bộ lọc và đếm | < 500 ms |
| Trang khách hàng 360° | < 800 ms |
| Báo cáo tháng cho GA 500 đại lý | < 2 giây |
| Nhập 2.000 dòng | < 30 giây |
| Nhập 20.000 dòng | < 3 phút |
| Token đầu tiên của AI, p95 | < 3 giây |
| Sẵn sàng | 99,9% mỗi tháng |

Cách xác định số máy, không đoán trước:

1. Tạo dữ liệu cỡ đặc tả trong một database riêng cho load test.
2. Chạy k6 tăng dần tải trên **một** bản API để tìm `R1`: số request mỗi giây cao nhất mà mọi chỉ tiêu ở trên vẫn đạt.
3. Số bản API = `ceil(RPS đỉnh ÷ (0,6 × R1)) + 1`. Hệ số 0,6 và phần +1 là [Giả định] để chừa chỗ dao động và chịu mất một bản.
4. RPS đỉnh lấy từ hành vi thật của người dùng (số lời gọi API mỗi thao tác, nhịp thao tác), đo qua tab Network và log, không tự đặt.
5. Kịch bản bắt buộc: giờ cao điểm, đăng nhập đầu giờ, 300 người cùng ghi trong một GA (kiểm tra tranh chấp), 2.000 kết nối WebSocket, nhập 20.000 dòng giữa giờ cao điểm, tắt Redis cache, failover PostgreSQL.

---

## 13. Lộ trình

| Giai đoạn | Nội dung | Điều kiện xong |
|---|---|---|
| **1. Nền móng** | API mới (nay là `backend/`) chạy song song với bản cũ trên MongoDB. PostgreSQL + TypeORM + RLS + migration. Module `core` (tenancy, transaction, outbox, idempotency). Chuyển identity, tenants, users, agents, access. Test TEN-7 ở mức SQL | Đăng nhập, quản lý người dùng và cây đại lý chạy trên PostgreSQL, test xanh |
| **2. Nghiệp vụ lõi** | Chuyển leads, activities, clients, campaigns, work. DTO đầu ra kèm che dữ liệu. Tìm kiếm trigram | Toàn bộ test e2e viết lại xanh. `EXPLAIN` đạt trên dữ liệu cỡ đặc tả |
| **3. Bất đồng bộ** | Redis (hai instance), BullMQ, worker và worker-heavy. Relay outbox. Chuyển nhập, xuất, nhắc việc, thông báo, tín hiệu, báo cáo, niêm phong audit. S3 | Không còn việc nặng nào trong request |
| **4. Realtime** | Tiến trình realtime, room, presence, thay polling | 2.000 kết nối ổn định trong load test |
| **5. Kiểm chứng** | k6 đủ kịch bản, observability, diễn tập khôi phục, kiểm thử xâm nhập | Đạt mục 12 với số máy đã tính |

Nếu giả định G1 sai (đã có dữ liệu thật trên MongoDB), cần thêm hai bước: script chuyển dữ liệu theo tenant có đối soát số lượng và checksum, và một khoảng bảo trì ngắn cho mỗi GA. Không chạy hai database song song cho cùng một nghiệp vụ, vì audit phải nằm cùng transaction.

### 13.1 Tiến độ giai đoạn 3-4 (G7)

Chủ dự án chọn làm đủ theo thiết kế (03/12/2026). Cả năm bước đã xong (03/12/2026). Việc chia năm bước, mỗi bước một lần làm: (1) tiến trình worker và nền BullMQ, (2) outbox và relay, (3) worker-heavy và nhập file, (4) tiến trình realtime, (5) các queue còn lại (`signals`, `maintenance`, `job_failures`). Niêm phong audit (`audit-seal`, mục 5.6) nằm ngoài G7 vì còn chờ Product Owner và pháp chế.

**Bước 1. Worker và nền BullMQ (xong 03/12/2026)**

Bốn việc định kỳ trước đây chạy bằng `setInterval` bên trong API nay chạy trong tiến trình **worker** bằng BullMQ Job Scheduler. API không còn chạy việc nào trong bốn việc này.

| Tiến trình | Lệnh | Làm gì |
|---|---|---|
| `api` | `node dist/main.js` (máy dev: `npm run dev:api`) | Như trước, trừ bốn việc định kỳ. Không ghi scheduler, không xử lý job nào |
| `worker` | `node dist/worker.js`, tùy chọn `--queues=a,b` (máy dev: `npm run dev:worker`) | Chạy processor và scheduler của các queue nó phục vụ. Không mở cổng HTTP, không có socket gateway. Mặc định phục vụ mọi queue của tiến trình `worker` |

| Queue (mục 8.1) | Concurrency | Việc định kỳ | Lịch (giờ Việt Nam) | File |
|---|---|---|---|---|
| `reminders` | 1 | `reminders`: nhắc việc mỗi phút và vòng buổi sáng | `* * * * *` | `work/reminders/reminders.job.ts` |
| `notifications` | 20 | `chat-notices`: báo tin nhắn chưa đọc 5 phút, dọn file chưa gửi | `* * * * *` | `chat/notices/chat-notices.job.ts` |
| `ai` | 1 | `ai-automation`: việc trợ lý AI tự làm | `* * * * *` | `ai/automation/ai-automation.job.ts` |
| `maintenance` | 1 | `stalled-imports`: đóng lần ghi theo lô đã dừng quá 10 phút | `*/5 * * * *` | `imports/commit/stalled-imports.job.ts` |

Cách chạy:

- Mỗi `.job.ts` khai báo việc của mình lúc khởi động (`QueueService.schedule` trong `onModuleInit`). Khai báo chỉ ghi lại hàm xử lý trong bộ nhớ, chưa đụng Redis. Chỉ `worker.ts` gọi `QueueService.start`: ghi scheduler vào Redis (`upsertJobScheduler`, `tz: Asia/Ho_Chi_Minh`), xóa scheduler không còn khai báo, rồi mở một BullMQ worker cho mỗi queue có processor. Vì vậy API và test không bao giờ chạy scheduler hay processor nào.
- Nội dung việc không đổi. Các hàm test vẫn gọi giữ nguyên: `RemindersJob.tick(now)`, `ChatNoticesJob.tick(now)`, `AiAutomationJob.tick(now)`, `StalledImportsJob.closeStalled(now)`. Job chỉ mang `{}`, không có dữ liệu cá nhân.
- Khi nhận SIGTERM (hoặc Ctrl+C), worker chờ các job đang chạy xong (`worker.close()`), rồi mới đóng kết nối database và Redis (mục 8.2).
- **Khóa `job_locks` (`claimLease`) vẫn giữ** ở `reminders`, `chat-notices`, `ai-automation`. BullMQ đã bảo đảm mỗi lượt của scheduler chỉ có một job, nhưng khóa vẫn chặn hai lượt bắt đầu trong cùng một phút trong ba trường hợp: chạy hai worker, job bị coi là treo rồi chạy lại, và lúc deploy khi API của bản cũ (còn `setInterval`) chạy song song với worker của bản mới. Khóa chỉ là một dòng SQL mỗi phút. `stalled-imports` không cần khóa: đóng một lần nhập là một câu `UPDATE ... WHERE status = 'COMMITTING'`, lượt thứ hai không còn gì để đóng.
- **Sự kiện realtime từ worker**: worker không giữ socket nào. `worker.ts` gắn cho `RealtimeService` một `RedisPublisher` (`modules/realtime/publisher/redis-publisher.adapter.ts`): một server Socket.IO không mở cổng, dùng cùng `@socket.io/redis-adapter` như API. Sự kiện worker phát đi qua Redis tới socket mà API đang giữ; `fetchSockets` (kiểm người dùng còn kết nối không) cũng hỏi được các bản API. Nhờ vậy `RealtimeService` chạy giống nhau ở cả hai tiến trình. Không dùng `@socket.io/redis-emitter` vì emitter không có `fetchSockets`, và cách này không cần thêm gói. Worker thiếu `REDIS_URL` thì sự kiện không tới trình duyệt (worker ghi cảnh báo lúc khởi động).

Cấu hình và hạ tầng:

| Mục | Giá trị |
|---|---|
| Biến mới | `QUEUE_REDIS_URL`: Redis / Valkey riêng cho BullMQ (mục 7). Để trống thì máy dev và test dùng `REDIS_URL`. Production: worker từ chối khởi động nếu thiếu. API không cần biến này ở bước 1 |
| Docker | Dịch vụ `valkey-queue` (cổng 6381, `noeviction`, AOF `everysec`, volume `valkey_queue_data`); `npm run db:up` bật cùng các dịch vụ khác. `.env.example` có `QUEUE_REDIS_PORT`, `QUEUE_REDIS_URL` |
| Gói npm | `bullmq` 6.7.7 (ghim đúng phiên bản, phát hành 17/11/2026). BullMQ 6 dùng `ioredis` có sẵn của dự án |
| Deploy | `deploy/systemd/ga-crm-worker.service` (người dùng `gacrm-api`, sandbox như API, chờ tối đa 90 giây khi tắt). `setup-server.sh` cài và bật unit, thêm quyền sudo khởi động lại / dừng worker và đọc log, thêm `QUEUE_REDIS_URL` vào `.env` nếu chưa có. `remote-deploy.sh` bật `valkey-queue`, dừng ngay từ đầu nếu server chưa chạy lại `setup-server.sh`, khởi động lại worker sau API, coi worker là hỏng nếu nó không chạy liền 10 giây, và khi quay về một bản cũ chưa có `dist/worker.js` thì dừng worker (bản cũ tự chạy việc nền trong API). VPS đã dựng trước G7 phải chạy lại `setup-server.sh` một lần (`deploy/README.md`) |
| Máy dev | `npm run dev:worker` biên dịch vào `backend/dist-worker` (`tsconfig.worker.json`), để không xóa `dist` của `dev:api` đang chạy |

File mới: `core/queue/queues.ts` (danh sách queue, chọn queue theo `--queues`, chọn URL Redis), `core/queue/queue.service.ts`, `core/queue/queue.module.ts`, `core/queue/queues.spec.ts`; `src/app.features.ts` (các module dùng chung cho API và worker, cùng thứ tự cũ nên tài liệu OpenAPI không đổi), `src/worker.module.ts`, `src/worker.ts`; `modules/realtime/publisher/redis-publisher.adapter.ts`; `backend/test/worker.e2e-spec.ts`.

Test: không cần hàm hỗ trợ mới, vì test vẫn gọi thẳng vòng của từng việc như trước; không bộ test cũ nào phải sửa. Bộ mới `test/worker.e2e-spec.ts` chứng minh: API không ghi scheduler nào vào Redis; worker ghi đúng bốn scheduler theo giờ Việt Nam và xóa scheduler cũ; một job trên queue chạy đúng vòng của module; job không ai khai báo hỏng ngay, không thử lại; thông báo do worker tạo tới đúng socket người nhận trên API qua Redis, GA khác không nhận (TEN-7).

Khác với thiết kế ở mục 8 và 9, và lý do:

- **Worker nạp mọi module**, không chỉ các `.job.ts` (mục 12 của `kien-truc-backend.md`). Bốn việc gọi service của gần hết các module (thông báo, lead, khách, cài đặt GA, AI), nên tách riêng không đáng. Worker khởi động bằng `NestFactory.createApplicationContext`: không có HTTP server nên controller được tạo ra nhưng không phục vụ gì; không có guard, không có throttler; socket gateway không được gắn vào server nào.
- **Lượt định kỳ chỉ thử một lần** ở mọi queue (lượt sau bù), kể cả queue có số lần thử lớn hơn ở mục 8.1. Số lần thử của queue dùng cho job thêm bằng `QueueService.add` (bước 2 trở đi).
- `ai` chạy 1 job một lúc cho tới khi đo được hạn mức nhà cung cấp. `chat-notices` nằm ở `notifications` vì nó tạo thông báo; `stalled-imports` ở `maintenance`.
- Hai vòng nhỏ khác vẫn chạy trong mỗi tiến trình như trước: vòng trạng thái trực tuyến (chỉ xét socket của chính tiến trình, nên ở worker không làm gì) và ảnh chụp DAU mỗi giờ (có khóa Redis nên chỉ một tiến trình làm). Bước 5 đã chuyển ảnh chụp DAU sang `maintenance` (xem bước 5).
- `StalledImportsJob` vẫn bỏ qua lần nhập mà `ImportCommitService.isRunning` thấy đang chạy, nhưng hàm này chỉ biết lần ghi của tiến trình mình. Lần ghi theo lô vẫn chạy trong API ở bước 1, nên ở worker thứ bảo vệ thật là quy tắc "10 phút không tiến" (mỗi lô cập nhật `updated_at`). Bước 3 phải thay bằng trạng thái job trên queue `imports` (đã làm, xem bước 3).

Thời điểm thay đổi: các vòng chạy đúng đầu mỗi phút (và mỗi 5 phút) theo giờ Việt Nam, thay vì 60 giây sau lúc API khởi động. Máy dev không chạy worker thì việc nền không xảy ra. Production: worker dừng thì nhắc việc và thông báo nền chờ tới khi worker chạy lại.

**Bước 2. Outbox và relay (xong 03/12/2026)**

Thông báo do thao tác của người dùng sinh ra không còn được tạo trong request. Request ghi thay đổi, audit và **một dòng `outbox`** trong cùng một transaction (mục 2.2); worker đọc dòng đó, tạo thông báo và đẩy `notification.new` tới chuông. Người dùng nhận phản hồi như cũ; thông báo tới chậm khoảng 1-2 giây.

| Phần | Cách làm |
|---|---|
| Bảng | Bảng `outbox` có sẵn từ migration `1762876800000-foundation.ts` và khớp mục 5.4 (`id bigint` identity, `topic`, `payload jsonb`, `published_at`, chỉ mục một phần `outbox_pending_idx` trên dòng chưa gửi). Quyền đúng như cần: `crm_app` chỉ `INSERT` (không `RETURNING`, không đọc), `crm_platform` đọc / sửa / xóa. **Không cần migration mới** |
| Ghi | `NotificationsService.notifyLater(scope, userIds, input, db)` và `notifyAgentLater(scope, agentCode, input, { except, db })`: cùng tham số với `notify` / `notifyAgent`, nhưng chỉ ghi một dòng topic `notification.requested` bằng `enqueue` (`core/persistence/outbox.ts`) trong transaction của nơi gọi. Payload chỉ có id người nhận, loại thông báo, đường dẫn và `data` (đếm và id, NTF-4), không có tên hay số điện thoại. Mã đại lý được đổi ra id người dùng ngay trong request, như trước |
| Relay | `core/outbox/outbox-relay.job.ts`. Một Job Scheduler `outbox-relay` chạy **mỗi giây** (`every: 1000`) trên queue mới `outbox` (concurrency 1, thử 1 lần). Mỗi lượt: trong một transaction `crm_platform` lấy tối đa 200 dòng chưa gửi `FOR UPDATE SKIP LOCKED` theo thứ tự `id`, đánh dấu `published_at`, thêm mỗi dòng một job vào queue của topic với `jobId = 'outbox-<id>'`; lặp tới khi lô không đầy (tối đa 10 lô một lượt). Redis lỗi hoặc không trả lời trong 10 giây thì transaction rollback, các dòng chờ lượt sau |
| Định tuyến topic | `core/outbox/outbox-topics.service.ts` (`OutboxTopics`). `core` không được biết module, nên mỗi module tự khai báo topic của mình lúc khởi động: `consume(topic, queue, handler)` vừa ghi đường đi topic → queue, vừa khai báo processor (tên job = tên topic). Relay chỉ lấy dòng của topic đã khai báo; dòng của topic lạ (bản mới hơn ghi, bản cũ đang chạy) nằm chờ worker biết nó |
| Xử lý | `notifications/delivery/notification-requests.job.ts` khai báo `notification.requested` → queue `notifications` (concurrency 20, thử 5 lần, backoff mũ). Processor (`NotificationsService.deliverRequested`) chạy `notify` như cũ (NTF-3 sở thích, NTF-5 chỉ người còn hoạt động của đúng GA, xét tại lúc gửi) và trong cùng transaction giữ khóa `outbox:<id>` ở bảng `notice_keys`, nên job chạy lại không tạo thông báo hai lần (mục 5.5). Khóa chống trùng của các vòng định kỳ (`task_due:...`, `morning:...`) giữ nguyên |
| Dọn dẹp | Scheduler `outbox-cleanup` trên `maintenance`, 02:30 mỗi đêm giờ Việt Nam: xóa dòng đã gửi quá 7 ngày, mỗi lần 5.000 dòng |

File mới: `core/outbox/outbox.module.ts`, `outbox-topics.service.ts`, `outbox-relay.job.ts`, `outbox.queries.ts`; `modules/notifications/delivery/notification-requests.job.ts`, `delivery.constants.ts`; `backend/test/support/outbox.ts`, `backend/test/outbox.e2e-spec.ts`. Sửa: `core/queue/queues.ts` (queue `outbox`), `core/queue/queue.service.ts` (scheduler theo khoảng `every`), `app.features.ts` (nạp `OutboxModule`), `notifications.service.ts` (`notifyLater`, `notifyAgentLater`, `deliverRequested`) và 13 file service gọi thông báo. Không thêm biến cấu hình, gói npm hay unit systemd: relay chạy trong worker đã có.

Nơi đã chuyển sang outbox (đều chạy trong request): giao lead (`leads/assignment`), lead mới / đăng ký lại qua form (`leads/pipeline`), bình luận và @nhắc tên trên lead (`leads/activity`) và trên khách (`clients/care`), người hỗ trợ và yêu cầu hỗ trợ (`leads/supporters`), giao khách (`clients/assignment`), yêu cầu giao chờ duyệt và kết quả duyệt (`assignments/requests`), @nhắc tên trong chat (`chat/messages`), lời mời được nhận (`auth/invitations`), người nghỉ còn việc (`users/lifecycle`), nhập lead từ file (`leads/import`, ghi theo lô vẫn chạy trong API tới bước 3).

Giữ gọi thẳng `notify` / `notifyAgent`, vì đã chạy trong worker và có khóa chống trùng riêng: vòng nhắc việc (`work/reminders`: nhắc việc, lịch hẹn, hạn liên hệ, tín hiệu chăm sóc, vòng buổi sáng), báo tin nhắn chưa đọc (`chat/notices`), việc AI tự làm (`ai/automation`). Đi qua outbox ở đây chỉ thêm một bước trễ mà không thêm an toàn.

Test: hàm mới `drainOutbox(app)` (`backend/test/support/outbox.ts`) chạy relay thật rồi gọi processor ngay trong tiến trình test, không cần Redis, không chờ. Test nào kiểm thông báo sau một request thì gọi nó sau request; không có `sleep`, không kỳ vọng nào bị nới. Bộ mới `test/outbox.e2e-spec.ts`: rollback thì không có dòng nào; payload chỉ có id; relay lấy theo thứ tự, chỉ một lần, bỏ qua topic lạ, Redis lỗi thì dòng quay lại chờ; job chạy hai lần chỉ tạo một thông báo; người của GA khác không nhận (TEN-7); dọn dòng quá 7 ngày. `test/worker.e2e-spec.ts` thêm: scheduler `outbox-relay` và `outbox-cleanup`, và một request thật (tạo lead giao cho FC) mà thông báo tới socket của FC qua relay và queue BullMQ thật.

Khác với thiết kế, và lý do:

- **Một topic chung `notification.requested`** thay vì topic theo sự kiện (`leads.assigned`, `comment.mentioned`). Ai nhận, loại nào, đường dẫn nào vẫn do code nghiệp vụ trong request quyết như trước, nên chuyển sang outbox không đổi nghiệp vụ; worker chỉ làm phần ghi. Topic theo sự kiện thêm sau, khi một sự kiện cần nhiều việc nền (thông báo, email, realtime).
- **Relay chạy bằng Job Scheduler mỗi giây** trên queue riêng `outbox` (không có ở mục 8.1), không phải vòng lặp riêng. BullMQ bảo đảm mỗi giây chỉ một lượt dù chạy nhiều worker, tắt an toàn theo cùng cách với các job khác, và `--queues` chọn được tiến trình nào chạy relay; queue riêng để relay không phải chờ sau 20 job thông báo hay việc dọn dẹp. `SKIP LOCKED` vẫn giữ để hai lượt chồng nhau (job treo chạy lại, lúc deploy) không lấy trùng dòng. Đổi lại: trễ tối đa khoảng 1 giây cộng thời gian xử lý, và Redis có thêm một job mỗi giây.
- `jobId` là `outbox-<id>` (mục 5.4 viết `outbox:` nhưng BullMQ 6 từ chối dấu `:`). Relay chưa publish realtime: các sự kiện thay đổi dữ liệu (`leads.changed`...) vẫn đi bằng `afterCommit` như trước (bước này không đổi).
- Relay dùng role `crm_platform` (lý do `outbox-relay` trong `PlatformDb`), chưa có role riêng chỉ có quyền trên `outbox`.
- Khóa chống trùng `outbox:<id>` thêm một dòng `notice_keys` cho mỗi yêu cầu thông báo. Bước 5 dọn khóa quá 60 ngày (xem bước 5).

Thời điểm thay đổi: thông báo do request sinh ra tới chuông sau khoảng 1-2 giây thay vì ngay khi request xong. Sở thích (NTF-3) và trạng thái người nhận (NTF-5) được xét lúc worker gửi, không phải lúc request. Máy dev không chạy worker thì không có thông báo mới (dòng nằm chờ trong `outbox`, worker chạy lên sẽ gửi bù). Production: worker dừng thì thông báo dồn lại và đi ra khi worker chạy lại. Khi deploy, API bản mới ghi `outbox` trước khi worker bản mới chạy: dòng chờ vài giây. Quay về bản cũ (không có relay) thì các dòng còn chờ không được gửi.

**Bước 3. worker-heavy và nhập file (xong 03/12/2026)**

File nhập từ 2.000 dòng (câu hỏi mở I) không còn được ghi trong tiến trình API. Request xác nhận chỉ nhận việc (trạng thái "đang ghi") và ghi **một dòng `outbox`** trong cùng transaction; worker chuyển dòng đó thành job trên queue `imports`; tiến trình **worker-heavy** ghi theo lô. File dưới 2.000 dòng vẫn ghi ngay trong request, một transaction, có đủ hoặc không có gì, như trước (thiết kế không yêu cầu đổi phần này).

| Tiến trình | Lệnh | Làm gì |
|---|---|---|
| `worker-heavy` | `node dist/worker.js --queues=imports` | Chỉ chạy job của queue `imports`. Cùng code và cùng `worker.ts` với worker, không mở cổng |
| `worker` | như bước 1 | Ngoài production, khi không có `--queues`, phục vụ **mọi** queue (gồm `imports`), nên máy dev chỉ cần `npm run dev:worker`. Production và test: mặc định vẫn chỉ các queue của `worker` |

| Queue | Tiến trình | Concurrency | Thử | Job | File |
|---|---|---|---|---|---|
| `imports` | worker-heavy | 2 | 3 lần, backoff mũ từ 2 giây | `import.commit-requested`, id `import-<id lần nhập>` | `imports/commit/import-commit.job.ts` |

Cách chạy:

- **Request** (`ImportCommitService.commit`): khóa lần nhập, kiểm quyền, chuyển sang `COMMITTING`, ghi dòng outbox topic `import.commit-requested` với `{ importId, actorId }` (chỉ id). Phản hồi như cũ.
- **Relay** (worker, mỗi giây) thêm job với `jobId = import-<id>` thay vì `outbox-<id dòng>`: `OutboxTopics.consume` nhận thêm tùy chọn `jobId` để module đặt id cố định của mình. Nhờ vậy vòng quét hỏi được BullMQ về đúng lần nhập.
- **Job** (`ImportCommitJob.run`): đọc lại người nhập (`SessionsService.loadActor`, nay xuất qua `auth.api.ts`: còn hoạt động, GA còn hoạt động, quyền theo vai trò hiện tại), đọc lại lần nhập (phải của người đó, trong GA đó, còn `COMMITTING`) và kiểm lại quyền nhập loại file (mục 8.2). Không còn hoạt động, không còn quyền, không thấy lần nhập (kể cả người của GA khác, TEN-7) → `UnrecoverableError`, không thử lại, không ghi gì; vòng quét đóng lần nhập sau đó.
- **Điểm dừng.** Lần chạy đầu lập kế hoạch rồi lưu nguyên kế hoạch vào bảng mới `import_checkpoints`, cùng transaction. Mỗi lô là một transaction: khóa dòng `imports`, kiểm `progress.done` đúng bằng số thứ tự lô, ghi lô, ghi `progress.done + 1` (và số vòng lặp của cây đại lý nếu có). Lô hỏng: lỗi từng dòng, `progress` và số thứ tự lô hỏng (`failed_steps`) ghi trong một transaction. Job chạy lại (lỗi tạm, tiến trình chết, deploy) lấy kế hoạch đã lưu và các lô hỏng, rồi **ghi tiếp từ lô kế**, cùng đồng hồ (`committed_at`) với request. Không lập kế hoạch lại, vì sau khi đã ghi một phần, kế hoạch mới sẽ coi dòng đã ghi là "cập nhật" hay "không đổi" và số liệu, audit sẽ sai. Hai lần chạy cùng một lần nhập (BullMQ tưởng job treo rồi chạy lại) không ghi trùng lô: lần nào thấy `progress.done` khác số lô của mình thì dừng.
- **Kết thúc** như trước (số lượng, lỗi chéo dòng, xóa dòng chờ, `COMMITTED`, audit IMPORT) và xóa điểm dừng, trong một transaction. Job chạy lại sau khi đã xong không làm gì.
- **Tắt an toàn** (mục 8.2): khi SIGTERM, `QueueService` báo cho job đang chạy (`JobControl.stopping`); job ghi xong lô đang ghi rồi tự trả về hàng đợi (`JobControl.putBack`: `moveToWait`, không tính là một lần thử). Worker-heavy kế tiếp ghi tiếp từ lô kế. Unit systemd chờ tối đa 180 giây: một lô, cộng lúc lập kế hoạch nếu job vừa bắt đầu; lô bị cắt giữa chừng thì rollback và được ghi lại sau.
- **Tiến độ** như trước: sự kiện `import.progress` tới tab của người nhập, nay đi từ worker-heavy qua Redis (`RedisPublisher` của bước 1), và lưu ở `imports.progress`.
- **Vòng quét `stalled-imports`** (worker, mỗi 5 phút), ý nghĩa giữ nguyên: lần ghi không nhúc nhích quá 10 phút thì đóng như hiện trạng, báo `import_interrupted`. `ImportCommitService.isRunning` (chỉ biết tiến trình của mình) được thay bằng hai câu hỏi đúng trên mọi tiến trình: còn dòng outbox chưa chuyển cho lần nhập này không (`pendingPayloadValues` của `core/outbox`), và job `import-<id>` còn chờ, đang chạy hay chờ thử lại không (`QueueService.isLive`). Còn thì để yên, dù lâu bao nhiêu (worker-heavy đang bận hai file khác, hoặc đang dừng). Không hỏi được Redis thì lượt này cũng để yên. Đóng lần nhập cũng xóa điểm dừng.

Vì sao qua outbox mà không gọi `QueueService.add` sau commit:

- Nhận việc và tạo job nằm trong một transaction (mục 2.2). Không có lần nhập "đang ghi" mà thiếu job vì API chết giữa commit và lệnh gửi Redis, hay Redis hàng đợi lỗi đúng lúc đó (khi ấy phải hoàn tác trạng thái và trả lỗi 503).
- API vẫn không nói chuyện với Redis hàng đợi, không cần `QUEUE_REDIS_URL`, giữ đúng bước 1-2.
- Test dùng luôn `drainOutbox`, không cần cơ chế giả hàng đợi mới.
- Đổi lại: chậm thêm tối đa khoảng 1 giây (relay), và job chỉ vào hàng đợi khi worker (relay) chạy.

Cấu hình và hạ tầng:

| Mục | Giá trị |
|---|---|
| Biến | Không có biến mới |
| Bảng mới | `import_checkpoints` (migration `1766592000000-import-checkpoints.ts`): khóa chính `(tenant_id, import_id)`, khóa ngoại tới `imports` (xóa theo), `plan jsonb`, `failed_steps integer[]`, `cycles`, `created_at`. RLS `FORCE` theo `app_tenant()`, `crm_app` đọc / ghi / xóa. Thuộc module `imports` (`backend/test/architecture/ownership.ts`). Chỉ tồn tại trong lúc ghi; dữ liệu giống dòng chờ `import_rows` (không có số CCCD, tài khoản ngân hàng, sức khỏe: các cột đó bị loại ở bước đọc ô, PDP). Máy dev phải chạy `npm run db:migrate` một lần |
| Deploy | `deploy/systemd/ga-crm-worker-heavy.service`: cùng người dùng và sandbox như worker, `ExecStart=/usr/bin/node dist/worker.js --queues=imports`, `TimeoutStopSec=180`. `setup-server.sh` cài và bật unit, thêm quyền sudo khởi động lại / dừng / đọc log. `remote-deploy.sh` dừng ngay từ đầu nếu server chưa có unit, khởi động lại worker-heavy sau worker, coi hỏng nếu một trong hai worker không chạy liền 10 giây, và khi quay về bản chưa có `backend/dist/modules/imports/commit/import-commit.job.js` thì dừng worker-heavy (bản đó tự ghi trong API). `deploy/README.md`: VPS đã dựng chạy lại `setup-server.sh` một lần |
| Máy dev | Không có lệnh mới: `npm run dev:worker` phục vụ mọi queue, kể cả `imports`. Muốn thử riêng một worker-heavy: `npm --prefix backend run build` rồi `cd backend && node dist/worker.js --queues=imports` (worker của `dev:worker` vẫn nhận job `imports`, hai bên chia nhau) |
| Test | `vitest.config.int.ts` đặt `QUEUE_REDIS_URL` rỗng: BullMQ trong test dùng Redis database 15 (`REDIS_URL`), không dùng Valkey hàng đợi mà `.env` (tạo từ `.env.example` trên CI) trỏ tới, vì CI không bật dịch vụ đó |
| Gói npm | Không thêm |

File mới: `imports/commit/import-commit.job.ts`, `imports/commit/plan-snapshot.util.ts`, `migrations/1766592000000-import-checkpoints.ts`, `imports/test/unit/plan-snapshot.spec.ts`, `deploy/systemd/ga-crm-worker-heavy.service`. Sửa: `core/queue/queues.ts` (queue `imports`, mặc định theo môi trường của `servedQueues`), `core/queue/queue.service.ts` (`JobControl`, `isLive`), `core/outbox/outbox-topics.service.ts` (tùy chọn `jobId`, `jobIdOf`), `core/outbox/outbox-relay.job.ts`, `core/outbox/outbox.queries.ts` (`pendingPayloadValues`), `imports/commit/import-commit.service.ts` (bỏ `waitForCommit`, `isRunning`, `onModuleDestroy`; ghi outbox), `import-batches.service.ts` (điểm dừng), `import-commit.queries.ts` (SQL của `import_checkpoints`), `stalled-imports.job.ts`, `shared/import.constants.ts` (topic, `importJobId`), `imports.module.ts`, `auth/auth.api.ts` (xuất `SessionsService`), `worker.ts`.

Test: không cần hàm hỗ trợ mới; `drainOutbox(app)` chạy luôn job ghi theo lô trong tiến trình test. Đã đổi đúng 4 chỗ `app.get(ImportCommitService).waitForCommit(id)` thành `drainOutbox(app)` (3 ở `imports/test/e2e/commit-batches.e2e-spec.ts`, 1 ở `imports/test/e2e/sessions.e2e-spec.ts`); không kỳ vọng nào đổi. Test mới: ở `commit-batches` (xác nhận ghi đúng một dòng outbox chỉ có id, chưa ghi gì tới khi job chạy; job dừng ở điểm dừng rồi chạy lại ghi tiếp từ lô kế, số liệu và audit như chạy một lèo, chạy lần nữa không làm gì; job từ chối người khác / GA khác / người không tồn tại và không ghi gì; vòng quét để yên lần nhập còn dòng outbox chờ hoặc job đang chờ, đóng khi job không còn), ở `test/worker.e2e-spec.ts` (một file 2.000 dòng qua API: relay thật đưa job `import-<id>` vào BullMQ, một worker-heavy riêng ghi xong và người nhập nhận tiến độ qua socket; worker-heavy tắt giữa chừng thì job về `waiting` với 0 lần thử, worker-heavy mới ghi tiếp tới xong), unit `plan-snapshot.spec.ts` và `queues.spec.ts`.

Khác với thiết kế, và lý do:

- **Không chạy trong sandbox** (mục 8.2). Việc ghi là I/O database theo lô; phần tốn CPU là lập kế hoạch lúc job bắt đầu (vài giây với 20.000 dòng [Giả định]). Lock của BullMQ mặc định 30 giây; nếu event loop bị chặn lâu hơn, BullMQ có thể chạy lại job song song, nhưng việc kiểm `progress.done` ở mỗi lô ngăn ghi trùng. Chuyển sang sandbox khi đo thấy cần.
- **Kế hoạch lưu nguyên** trong `import_checkpoints.plan` (vài MB với 20.000 dòng). Lý do ở trên. Nếu deploy một bản đổi cách chia bước đúng lúc một file đang ghi, lần chạy sau có thể không khớp kế hoạch cũ; rủi ro nhỏ, chỉ khi deploy giữa lúc ghi.
- **Lần thử cuối hỏng**: job chuyển `failed`, lần nhập vẫn "đang ghi" tới khi vòng quét đóng (10-15 phút), đúng ý nghĩa cũ. Bước 5 ghi lại vào `job_failures` và đóng lần nhập ngay (xem bước 5).
- **Không có queue `exports`**: `reports/export` chỉ ghi audit EXPORT, trình duyệt dựng file. Máy chủ chỉ dựng file mẫu (IMP-11, tĩnh) và báo cáo lỗi của một lần nhập (IMP-10, tối đa 20.000 dòng) ngay trong request; để nguyên, là ứng viên cho `exports` khi có S3 và đo thấy chậm.
- `jobId` là `import-<id>` (dấu `-`, BullMQ 6 từ chối `:`).

Thời điểm thay đổi: file từ 2.000 dòng bắt đầu ghi sau khoảng 1 giây (relay) thay vì ngay sau request. Worker hoặc worker-heavy dừng thì lần nhập nằm "đang ghi" tới khi chúng chạy lại, rồi ghi tiếp. Mỗi worker-heavy ghi tối đa 2 file cùng lúc; file thứ ba chờ. Khởi động lại hay deploy worker-heavy giữa lúc ghi **không còn đóng lần nhập**: nó ghi tiếp từ lô kế (trước đây API khởi động lại thì lần nhập bị đóng sau 10 phút và người dùng phải tải lại file). Máy dev không chạy worker thì file lớn không được ghi.

Bước kế: tiến trình realtime (bước 4, đã làm, xem dưới).

**Bước 4. Tiến trình realtime (xong 03/12/2026)**

Ở production, WebSocket của trình duyệt nay do tiến trình **realtime** giữ. API chỉ phục vụ REST; sự kiện mà API và worker phát ra đi qua Redis tới socket ở tiến trình realtime. Trình duyệt không đổi gì: vẫn nối `/socket.io` trên cùng tên miền, nginx chuyển sang realtime.

| Tiến trình | Lệnh | Làm gì |
|---|---|---|
| `realtime` | `node dist/realtime.js` (máy dev: `npm run dev:realtime`) | Giữ socket: bắt tay bằng cookie phiên và kiểm `Origin` (USER-18), vào phòng của người dùng và của GA, nhịp tim trực tuyến, "đang gõ", vòng trực tuyến 15 giây và vòng kiểm phiên 60 giây cho socket của chính nó. Cổng `REALTIME_PORT` (4201). Chỉ trả lời `/socket.io` và `GET /health`; mọi đường khác trả 404 `{ error: 'not_found' }`. Thiếu `REDIS_URL` thì không khởi động |
| `api` | như trước | `REALTIME_IN_API=false` (mặc định ở production): không giữ socket nào, `/socket.io` trên cổng API bị từ chối. Vẫn phát sự kiện, hỏi người dùng còn kết nối không (`isConnected`) và ngắt socket hết phiên (`recheckUsers`, `recheckTenant`), tất cả qua Redis |

Cách chạy:

- **`realtime.ts`** khởi động `RealtimeAppModule` (`src/realtime-app.module.ts`) bằng `NestFactory.create`. Module này nạp **mọi module** như worker, vì cổng socket hỏi `auth` (socket là của ai, phiên nào còn hiệu lực), `presence` (trực tuyến) và `chat` (ai nghe "đang gõ") qua điểm móc, và `auth` lại đọc điểm móc của `platform` (công tắc bắt buộc MFA). Chọn tay một phần module thì tiến trình vẫn khởi động được nhưng thiếu điểm móc, và quyết định khác API mà không báo lỗi. `configureRealtime` (`src/configure-realtime.ts`) bỏ hết controller trước khi Nest gắn route (không có route REST nào, không có guard), đặt một middleware đầu tiên trả `GET /health` và 404 cho mọi yêu cầu HTTP khác, và chạy Socket.IO trên `RedisIoAdapter`.
- **API**: `main.ts` gọi `useApiSockets` (cùng file). `REALTIME_IN_API` để trống nghĩa là `true` ở máy dev và test, `false` ở production (`socketsInApi` trong `config/env.validation.ts`). Khi `false`, cổng socket vẫn khởi động nhưng trên một server Socket.IO không gắn vào HTTP (`RedisIoAdapter` với `listen: false`), giống `RedisPublisher` của worker: mọi lời gọi `RealtimeService` đi qua Redis. `REALTIME_IN_API=false` mà thiếu `REDIS_URL` thì cấu hình bị từ chối lúc khởi động.
- **Vì sao máy dev mặc định giữ socket trong API**: `npm run dev:api` một mình vẫn đủ app (chuông, trực tuyến, chat tức thời), các bộ test e2e cũ không phải đổi cách khởi động, còn production tách đúng thiết kế. Cùng một biến cho phép quay về cách cũ ở production (`REALTIME_IN_API=true`, dừng `ga-crm-realtime`) mà không cần bản build khác.

Những việc chạy theo socket (đã rà):

| Việc | Chạy ở đâu | Vì sao không chạy hai lần |
|---|---|---|
| Nhịp tim, ngắt kết nối, "đang gõ" | Chỉ nơi giữ socket (realtime; API khi `REALTIME_IN_API=true`) | Mỗi socket nằm ở một tiến trình |
| Vòng trực tuyến 15 giây (`PresenceService.tick`) | Hẹn giờ có ở mọi tiến trình nạp `presence`, nhưng chỉ xét GA có socket **của chính tiến trình** (`localTenantIds`); API không giữ socket và worker nên không làm gì | Nhiều bản realtime: khóa Redis theo GA và theo lượt (`SET NX`), như trước |
| Kiểm phiên định kỳ 60 giây (`recheckLocal`) | Mọi tiến trình đã gắn server, nhưng chỉ socket của chính tiến trình (`local.fetchSockets`) | Mỗi socket chỉ do tiến trình giữ nó kiểm |
| Ngắt socket ngay sau đăng xuất, đổi mật khẩu, reset MFA, khóa người dùng, tạm dừng GA (`recheckUsers`, `recheckTenant`) | Tiến trình có thay đổi (API) hỏi socket của mọi tiến trình qua Redis (`fetchSockets`), kiểm phiên một lần ở API, lệnh ngắt đi qua Redis tới realtime | Một lời gọi sau commit |
| Ảnh chụp DAU mỗi giờ (`ActivityService.snapshot`) | Hẹn giờ ở mọi tiến trình (API, worker, realtime) | Khóa Redis `sys:lock:activity:<giờ>`; không liên quan socket. Bước 5 đã chuyển sang queue `maintenance` |

Frontend: `frontend/src/lib/realtime.ts` đã dùng `transports: ['websocket']` (mục 9.1) từ lát C0, không cần đổi. Proxy của Vite (`frontend/vite.config.ts`) đọc `.env` gốc: có `REALTIME_IN_API=false` thì `/socket.io` sang `http://localhost:<REALTIME_PORT>`, không thì sang API như trước; biến `REALTIME_TARGET` ghi đè cả hai.

Cấu hình và hạ tầng:

| Mục | Giá trị |
|---|---|
| Biến mới | `REALTIME_PORT` (mặc định 4201). `REALTIME_IN_API` (`true` / `false`; trống: `true` ngoài production, `false` ở production). Cả hai có trong `.env.example` |
| nginx | File mới `deploy/nginx/ga-crm-upstreams.conf`, cài vào `/etc/nginx/conf.d/` mỗi lần chạy `setup-server.sh`: upstream `ga_crm_realtime` gồm cổng 4201 và API cổng 4200 làm dự phòng (`backup`). Site: `location /socket.io/` chuyển vào upstream đó, giữ header nâng cấp WebSocket, `proxy_connect_timeout 5s`, `proxy_read_timeout` và `proxy_send_timeout` 3600 giây; `/api/` vẫn vào API. Site đã có chứng chỉ (certbot đã sửa) thì `setup-server.sh` chỉ sửa đúng dòng `proxy_pass` của `/socket.io/`, bản cũ lưu ở `ga-crm.before-realtime` |
| Dự phòng | Khi realtime không chạy, nginx đưa lần bắt tay sang API: bản cũ (quay về bản trước G7 bước 4) hoặc API có `REALTIME_IN_API=true` giữ được socket; còn không thì API từ chối, trình duyệt thử lại và chuông quay về hỏi 60 giây |
| systemd | `deploy/systemd/ga-crm-realtime.service`: người dùng `gacrm-api`, sandbox như API, `LimitNOFILE=65536`, `TimeoutStopSec=20` (SIGTERM đóng socket, trình duyệt tự nối lại) |
| Deploy | `setup-server.sh` cài và bật unit, thêm quyền sudo khởi động lại / dừng / đọc log, cài upstream; tường lửa giữ cả 4200 và 4201 sau nginx. `remote-deploy.sh` dừng ngay từ đầu nếu thiếu unit hoặc upstream, khởi động lại realtime ngay sau API, health check thêm `GET http://127.0.0.1:$REALTIME_PORT/health`, và khi quay về bản chưa có `backend/dist/realtime.js` thì dừng realtime (bản đó giữ socket trong API). `deploy/README.md`: VPS đã dựng chạy lại `setup-server.sh` một lần |
| Máy dev | `npm run dev:realtime` biên dịch vào `backend/dist-realtime` (`tsconfig.realtime.json`), không xóa `dist` của `dev:api` |
| Gói npm | Không thêm |

File mới: `src/realtime.ts`, `src/realtime-app.module.ts`, `src/configure-realtime.ts`, `backend/tsconfig.realtime.json`, `backend/test/realtime-process.e2e-spec.ts`, `deploy/systemd/ga-crm-realtime.service`, `deploy/nginx/ga-crm-upstreams.conf`. Sửa: `main.ts` (gọi `useApiSockets`), `config/env.validation.ts` (+ spec), `modules/realtime/gateway/redis-io.adapter.ts` (tùy chọn `listen`), chú thích của `realtime.gateway.ts` và `realtime.service.ts`, `frontend/vite.config.ts`, `deploy/nginx/ga-crm.conf.template`, `setup-server.sh`, `remote-deploy.sh`, `deploy/README.md`, `.env.example`, `package.json` (gốc và backend), `.gitignore`, `tsconfig.json` / `tsconfig.build.json` của backend.

Test: không cần hàm hỗ trợ mới và **không bộ test cũ nào phải sửa**: ở test `REALTIME_IN_API` trống nên API vẫn giữ socket như trước. Bộ mới `test/realtime-process.e2e-spec.ts` khởi động API như production (`useApiSockets(app, false)`) và tiến trình realtime riêng (`RealtimeAppModule` + `configureRealtime`), cả hai trên Redis database 15, rồi chứng minh: realtime giữ socket và không phục vụ REST (404 cả đường đăng nhập), API không nhận socket; realtime vẫn từ chối phiên lạ và origin lạ; thông báo và sự kiện sau một request REST ở API tới đúng socket ở realtime, người khác và GA khác không nhận (TEN-7), API thấy người dùng đang kết nối ở tiến trình kia; đăng xuất qua API ngắt đúng socket của phiên đó ở realtime, máy khác của cùng người và GA khác giữ kết nối; kiểm lại theo GA từ API chỉ ngắt socket của GA đó; vòng kiểm phiên của realtime ngắt socket của nó còn API không có gì để kiểm; trực tuyến và "đang gõ" chạy ở realtime và đọc được qua API. Unit: hai test mới ở `env.validation.spec.ts`.

Khác với thiết kế, và lý do:

- **Tiến trình realtime nạp mọi module** (mục 12 của `kien-truc-backend.md` ghi "`realtime.ts` chỉ nạp `realtime`"). Lý do ở trên: điểm móc. Đổi lại, bộ nhớ và thời gian khởi động gần bằng API; controller vẫn được tạo nhưng bị bỏ trước khi gắn route, nên không có đường REST nào.
- **Có `GET /health`** trên cổng realtime (không có trong thiết kế) để `remote-deploy.sh` kiểm được tiến trình đã nghe cổng. Không đọc dữ liệu nào.
- **Cache thành viên chat** (15 giây, cho "đang gõ") nằm trong realtime; API xóa cache của chính nó khi đổi thành viên nhóm, không xóa được cache ở realtime. Nên trong tối đa 15 giây, người vừa bị bỏ khỏi nhóm vẫn có thể thấy dấu "đang gõ" (không có nội dung). Trước đây chạy nhiều bản API cũng vậy.
- **Chưa có load test 2.000 kết nối** (điều kiện xong của giai đoạn 4 ở bảng trên): để cho giai đoạn 5 (k6).

Thời điểm thay đổi: không đổi gì về nghiệp vụ; sự kiện từ API tới trình duyệt thêm một chặng qua Redis. Ở production, khởi động lại API không còn ngắt socket; khởi động lại realtime (mỗi lần deploy) làm mọi tab mất socket vài giây rồi tự nối lại, TanStack Query đọc lại khi nối lại. Realtime dừng thì REST vẫn chạy bình thường, chuông quay về hỏi mỗi 60 giây, chấm trực tuyến không cập nhật.

Bước kế: các queue còn lại (bước 5, đã làm, xem dưới).

**Bước 5. Các queue còn lại (xong 03/12/2026)**

Bước này ghi lại job hỏng hẳn và gom việc dọn dẹp định kỳ vào queue `maintenance` của worker. Không thêm tiến trình, biến cấu hình, gói npm hay unit systemd. Có một bảng mới (`job_failures`), máy dev chạy `npm run db:migrate` một lần.

Đã chuyển hoặc thêm:

| Việc | Trước | Nay | Queue, lịch (giờ Việt Nam) | File |
|---|---|---|---|---|
| Ghi job hỏng hẳn | Chỉ ghi log; Redis giữ job hỏng 7 ngày | Một dòng `job_failures` khi lần thử cuối hỏng, mọi queue | Ngay lúc hỏng | `core/queue/job-failures.ts`, `job-failures.queries.ts`, `queue.service.ts` |
| Đóng lần nhập có job ghi theo lô hỏng hẳn | Vòng quét `stalled-imports` đóng sau 10-15 phút | Đóng ngay khi job hỏng hẳn (cùng cách đóng, cùng lỗi `import_interrupted`, cùng audit). Vòng quét vẫn giữ cho trường hợp tiến trình chết | `imports`, ngay lúc hỏng | `imports/commit/stalled-imports.job.ts` (`closeFailed`) |
| Xóa thông báo cũ | Không có (giữ mãi) | Xóa thông báo quá 180 ngày | `maintenance`, `notification-retention`, 02:45 mỗi đêm | `notifications/retention/notification-retention.job.ts`, `.queries.ts` |
| Xóa khóa chống trùng cũ (`notice_keys`) | Không có (mỗi yêu cầu thông báo thêm một dòng từ bước 2) | Xóa khóa quá 60 ngày, cùng job trên | như trên | như trên |
| Dọn thùng rác lead (LEAD-40) | Vòng buổi sáng của `reminders`, mỗi GA lúc hết giờ yên lặng | Job riêng, mọi GA đang hoạt động, mỗi GA một transaction và một dòng audit như trước | `maintenance`, `lead-purge`, 03:15 mỗi đêm | `leads/removal/lead-purge.job.ts` |
| Ảnh chụp DAU (`ActivityService.snapshot`) | Hẹn giờ mỗi giờ trong mọi tiến trình, khóa Redis theo giờ | Job đầu mỗi giờ, chỉ worker. Khóa Redis giữ nguyên (lúc deploy bản cũ còn chạy hẹn giờ) | `maintenance`, `activity-snapshot`, `0 * * * *` | `presence/activity/activity-snapshot.job.ts` |

Mỗi bước dọn dẹp xóa theo tuổi, mỗi transaction tối đa 5.000 dòng, nên chạy hai lần hay dừng giữa chừng đều không sao: lượt sau làm tiếp. Xóa trên mọi GA bằng kết nối `crm_platform` với lý do mới `maintenance` (chỉ xóa theo tuổi, không trả dữ liệu cho ai); ghi `job_failures` dùng lý do mới `job-failures`. Thùng rác lead vẫn xóa theo từng GA qua `TenantDb`, như trước.

Thời gian lưu và nguồn:

| Dữ liệu | Giữ | Nguồn |
|---|---|---|
| `notifications` | 180 ngày | Đặc tả mục 18.7 ("TTL 180 ngày"), mục 4.4 ở trên; hằng `RETENTION_DAYS` có sẵn trong `notifications/shared/notification.rules.ts` |
| `notice_keys` | 60 ngày | `decisions.md` ngày 11/11/2026 (lát 6d): "`noticeKeys` (TTL 60 ngày)". Khóa giữ lâu nhất cần là 8 ngày: phí đến hạn trong 7 ngày (SIG-2, `due:<đại lý>:<hợp đồng>:<ngày đến hạn>`). Các khóa khác cần vài giờ hoặc một ngày (việc tới hạn 2 giờ, hẹn 15 phút, sắp quá hạn 4 giờ, sinh nhật 4 ngày, vòng buổi sáng và việc AI một ngày); `outbox:<id>` chỉ cần sống qua các lần thử lại của job |
| Lead trong thùng rác | 30 ngày | LEAD-40 (`RESTORE_DAYS`) |
| `outbox` đã chuyển | 7 ngày | Mục 4.4 (bước 2, không đổi) |
| `job_failures` | Chưa xóa | Thiết kế không nêu; hỏi chủ dự án (xem dưới) |

Giữ nguyên, và lý do:

- **Tín hiệu chăm sóc (SIG-2) vẫn ở vòng buổi sáng của `reminders`; không tạo queue `signals`.** `decisions.md` ngày 11/11/2026 chốt "ban đêm" của SIG-2 là tính đêm, **báo buổi sáng** ngay khi hết giờ yên lặng của từng GA. Ở code hiện tại phần tính và phần báo là một bước (không có bảng lưu tín hiệu), nên chạy ban đêm sẽ báo vào ban đêm, hoặc phải thêm bảng mới để tách tính và báo. Giữ nguyên thì người dùng nhận thông báo đúng lúc như trước. Bộ test vòng buổi sáng (`notifications/test/e2e/delivery.e2e-spec.ts`) không đổi và vẫn xanh.
- Trả lead không được chăm về kho (`releaseIdle`) vẫn ở vòng buổi sáng: có thông báo, ngoài phạm vi bước này.
- **`idempotency_keys`**: bảng có từ migration đầu nhưng chưa có code nào ghi (header `Idempotency-Key` ở mục 5.5 chưa làm), nên chưa có gì để dọn. Khi làm header thì thêm việc dọn 24 giờ vào `maintenance`.
- Dọn staging `import_rows`, phiên, lời mời và bộ đếm đăng nhập: không đổi ở bước này.

`job_failures` (migration `1766678400000-job-failures.ts`, thuộc `core`):

- Cột: `queue`, `job_name`, `job_id` (với lượt của Job Scheduler là id của scheduler, nên một vòng hỏng mỗi phút vẫn chỉ một dòng), `scheduled`, `tenant_id` (chỉ khi dữ liệu job có id GA, như job từ outbox), `attempts`, `failures` (số lần job id này hỏng hẳn), `error_class`, `error_code` (SQLSTATE, `ECONNREFUSED`...), `message`, `first_failed_at`, `last_failed_at`. Duy nhất theo `(queue, job_id)`.
- **Không có dữ liệu cá nhân**: không lưu dữ liệu của job ngoài id GA. Câu báo lỗi bị cắt còn 300 ký tự và bỏ: đoạn trong ngoặc kép / đơn, từ có chữ ngoài ASCII (code viết thông báo bằng tiếng Anh nên chữ tiếng Việt là dữ liệu, như tên người), địa chỉ email, dãy từ 6 chữ số (điện thoại, CCCD, số tài khoản). Giữ id (UUID). Tên viết không dấu nằm ngoài ngoặc thì không nhận ra được, nên quy tắc vẫn là câu báo lỗi chỉ mang id (mục 8.2).
- Bảng có RLS `FORCE` không policy: `crm_app` không đọc được (kể cả của GA mình), chỉ `crm_platform`.
- Ghi ở sự kiện `failed` của BullMQ worker khi job đã vào tập failed (`finishedOn` có giá trị: hết lần thử, hoặc `UnrecoverableError`); lần hỏng còn được thử lại thì không ghi. Khi tắt (SIGTERM) worker chờ các dòng đang ghi xong rồi mới đóng database. Ghi không được (database lỗi) thì chỉ ghi log.
- Điểm móc: `QueueService.onFailure(queue, tên job, hàm)`; `core` không biết module, nên `imports` tự đăng ký lúc khởi động. Hàm của `imports` kiểm job `import-<id>` không còn sống rồi đóng lần nhập đúng như vòng quét.
- Giới hạn: job bị BullMQ đánh hỏng vì treo quá số lần cho phép (bộ kiểm job treo, không qua worker) không phát sự kiện `failed` ở worker nên không có dòng; lần nhập trong trường hợp này vẫn được vòng quét đóng.

Test: không cần hàm hỗ trợ mới. `QueueService.failedForGood(queue, job, lỗi)` là hàm worker gọi; test gọi thẳng với một job tự dựng. Bộ test mới hoặc thêm:

- `core/queue/job-failures.spec.ts` (unit): chỉ lần hỏng cuối được ghi; giữ queue, job, id GA, loại lỗi, bỏ dữ liệu job; lượt của scheduler gộp theo id scheduler; câu báo lỗi bỏ số điện thoại, email, chữ trong ngoặc, chữ tiếng Việt, giữ id, tối đa 300 ký tự.
- `test/worker.e2e-spec.ts`: job thật trên `maintenance` hỏng 3 lần (cách 2 rồi 4 giây): sau lần 1 job ở `delayed` và chưa có dòng nào; sau lần 3 có đúng một dòng, `tenant_id` là GA-1, câu báo lỗi không còn số điện thoại, tên, email; `crm_app` của GA-1 và GA-2 đều bị từ chối khi đọc bảng (TEN-7); job không ai khai báo ở `reminders` cũng có dòng riêng. Ba job `maintenance` mới chạy được trong worker.
- `imports/test/e2e/commit-batches.e2e-spec.ts`: job ghi theo lô bị từ chối (người khác): lần hỏng còn thử lại thì không ghi và lần nhập vẫn "đang ghi"; lần hỏng cuối thì lần nhập đóng ngay (không chờ 10 phút) với lỗi `import_interrupted`, không ghi agent nào, và `job_failures` có đúng một dòng không có mã đại lý, tên hay id người nhập.
- `notifications/test/e2e/retention.e2e-spec.ts` (mới): thông báo 181 ngày và khóa 61 ngày (cả hai GA, cộng 5.001 khóa cũ để phải lặp nhiều lô) bị xóa; thông báo 179 ngày và khóa 59 ngày còn; khóa còn giữ vẫn chặn gửi trùng; chạy lần hai không xóa gì.
- `leads/test/e2e/removal.e2e-spec.ts`: `LeadPurgeJob.tick(now)` xóa lead đã xóa 31 ngày ở GA-1 và GA-2, giữ lead 29 ngày (vẫn khôi phục được), mỗi GA một dòng audit, chạy lần hai không xóa gì.

Test cũ đã sửa: chỉ một chỗ, `test/worker.e2e-spec.ts` danh sách scheduler của `maintenance` thêm `activity-snapshot`, `lead-purge`, `notification-retention` (scheduler mới, không nới kỳ vọng nào). Không bộ test nào khác phải sửa; bộ test DAU (`presence/test/e2e/activity.e2e-spec.ts`) vẫn gọi `snapshot` như trước.

Việc sau (không làm ở bước này):

- **Màn hình Platform Admin xem và chạy lại job hỏng**: đã làm, xem "Bổ sung bước 5" ngay dưới.
- **Cảnh báo** khi có dòng mới (mục 8.2 "cảnh báo"): chưa có kênh cảnh báo; làm cùng observability ở giai đoạn 5.
- **Câu hỏi cho chủ dự án**: giữ `job_failures` bao lâu (đề xuất 90 ngày); có cần dọn phiên, lời mời, bộ đếm đăng nhập hết hạn bằng `maintenance` không (`decisions.md` ngày 12/11/2026 ghi "chưa làm").

Khác với thiết kế, và lý do:

- **Không có queue `signals`**: lý do ở trên (giữ giờ nhận thông báo).
- **Dọn thùng rác lead chạy 03:15 thay vì lúc hết giờ yên lặng**: không ai được báo nên giờ chạy không đổi gì với người dùng; lead vẫn đi ở lượt đầu tiên sau đủ 30 ngày, và từ ngày thứ 30 đã không còn trong thùng rác, không khôi phục được (như trước).
- **Ảnh chụp DAU ở `maintenance`** (không có trong mục 8.1): việc nhỏ mỗi giờ, cùng tiến trình với các việc định kỳ khác.

Thời điểm thay đổi: người dùng không còn thấy thông báo cũ hơn 180 ngày trong chuông và trang thông báo (đúng đặc tả; trước đây giữ mãi). Lần nhập lớn có job hỏng hẳn được báo `import_interrupted` ngay thay vì sau 10-15 phút. Lead quá 30 ngày trong thùng rác bị xóa lúc 03:15 thay vì sáng. Ảnh chụp DAU chạy đúng đầu giờ, chỉ khi worker chạy: máy dev không chạy `npm run dev:worker` thì bản sao trong PostgreSQL không cập nhật (màn hình DAU vẫn đọc Redis nên số liệu vẫn đúng).

**Bổ sung bước 5: màn hình job hỏng của Platform Admin (xong 03/12/2026)**

Platform Admin xem các job hỏng hẳn và chạy lại job được, ở trang mới **Nền tảng > Job nền hỏng** (`/platform/job-failures`). Chỉ Platform Admin; mọi vai trò khác nhận 403 (API kiểm, không chỉ ẩn trên giao diện).

| Route | Trả về |
|---|---|
| `GET /platform/job-failures?queue=&page=&pageSize=` | `{ items: [{ id, queue, jobName, jobId, scheduled, tenant: { id, name, gaCode } \| null, attempts, failures, errorClass, errorCode, message, firstFailedAt, lastFailedAt, canRetry, retryRefusal, retry: { status, requestedAt, doneAt } \| null }], page, pageSize, total }`, mới nhất trước. `queue` chỉ nhận tên queue của bản này (`invalid_input` nếu khác). Đọc qua `PlatformDb('platform-console')`, mỗi lần đọc ghi một audit `CROSS_TENANT_READ` (entity `job_failure`, chuỗi của nền tảng, meta chỉ có queue, trang, số dòng) trong cùng transaction |
| `POST /platform/job-failures/{id}/retry` | `202` không có body. `409` với một trong bốn mã: `job_scheduled_round` (lượt của lịch định kỳ: một dòng đại diện mọi lượt, lượt sau tự chạy), `job_gone` (lần hỏng cuối quá 7 ngày, hoặc worker đã báo Redis không còn job), `job_not_retryable` (job không có GA, hoặc queue không còn trong bản này), `job_already_retried` (đang chờ worker, hoặc đã chạy lại và chưa hỏng lần nữa). `404` khi không có dòng. Audit `UPDATE` (entity `job_failure`, `entityId` = id dòng, meta `{ retry: true, queue, jobName }`) cùng transaction |

Cách chạy lại (API vẫn không nói chuyện với Redis hàng đợi, giữ đúng bước 1-3):

- **Request**: khóa dòng `job_failures` (`FOR UPDATE`), xét được chạy lại không (`job-failures.rules.ts` của `platform`), đánh dấu dòng `retry_status = 'PENDING'`, `retry_requested_at`, rồi ghi **một dòng `outbox`** topic `job.retry-requested` với payload `{ failureId, requestedAt }`, tất cả trong một transaction. Dòng outbox thuộc GA mà job đã làm việc cho (mọi dòng outbox phải có GA); vì vậy job không có GA không chạy lại được. Trong code hiện tại mọi job không phải lượt định kỳ đều do relay thêm từ outbox nên đều có GA.
- **Worker** (`core/queue/job-retry.job.ts`, queue `maintenance`): đọc lại dòng; nếu yêu cầu này không còn chờ (đã xử lý, hay có yêu cầu mới hơn) thì thôi. Hỏi Redis **ngoài transaction** (`QueueService.retryFailed`): job ở trạng thái `failed` thì `job.retry('failed', { resetAttemptsMade, resetAttemptsStarted })` (về hàng đợi, đủ số lần thử của queue, dữ liệu giữ nguyên); job đã về hàng đợi hoặc đã xong (lần chạy trước của chính yêu cầu này) thì coi như đã chạy lại; không còn job (BullMQ giữ job hỏng 7 ngày / 1.000 job mỗi queue) hoặc queue lạ thì `GONE`. Rồi ghi `retry_status = 'RETRIED' | 'GONE'`, `retried_at` vào dòng, chỉ khi dòng vẫn đang chờ đúng yêu cầu đó. Chạy hai lần không chạy lại job hai lần.
- **Hỏng lại**: job chạy lại rồi hỏng hẳn lần nữa thì cập nhật dòng như cũ (`failures + 1`, `last_failed_at` mới); trang hiện "Hỏng lại" (`last_failed_at > retried_at`) và cho chạy lại lần nữa.
- `canRetry` không hỏi Redis (API không có kết nối đó): dựa vào cái dòng biết (không phải lượt định kỳ, có GA, queue còn, lần hỏng cuối trong 7 ngày, không có yêu cầu đang chờ). Job đã bị đẩy khỏi Redis sớm hơn 7 ngày (queue quá 1.000 job hỏng) thì worker ghi `GONE` và trang hiện "Không còn job".

| Mục | Giá trị |
|---|---|
| Migration | `1766764800000-job-failure-retries.ts`: thêm ba cột vào `job_failures`: `retry_status` (`PENDING` / `RETRIED` / `GONE`, có `CHECK`), `retry_requested_at`, `retried_at`. Máy dev chạy `npm run db:migrate` một lần |
| Code `core` | `core/queue/job-failures.queries.ts` (trang, khóa dòng, đánh dấu chờ, đọc yêu cầu đang chờ, ghi kết quả: mọi SQL trên `job_failures`), `job-failures.ts` (kiểu `JobFailureRow`), `job-retry.ts` (topic, `requestJobRetry`: đánh dấu và ghi outbox), `job-retry.job.ts` (`JobRetryJob`, đăng ký trong `QueueModule`), `queue.service.ts` (`retryFailed`, hằng `FAILED_JOBS_KEPT_MS`), `queues.ts` (xuất `isQueue`) |
| Code `platform` | Thư mục nghiệp vụ mới `job-failures/` (controller, dto, service, rules, view, `job-failure-tenants.queries.ts` đọc tên và mã GA qua cột công bố của `tenants`) |
| Mã lỗi mới | `job_scheduled_round`, `job_gone`, `job_not_retryable`, `job_already_retried` (câu tiếng Việt trong `vi.json`) |
| Giao diện | `frontend/src/pages/JobFailuresPage.tsx`; mục "Job nền hỏng" trong nhóm Nền tảng của thanh bên (chỉ Platform Admin). Lọc theo hàng đợi (trên URL), phân trang, nút "Tải lại", nút "Chạy lại" có hộp xác nhận và toast; cột "Chạy lại" hiện trạng thái (Chờ worker, Đã về hàng đợi, Không còn job, Hỏng lại) hoặc lý do không chạy lại được. Không tải trước trang kế và không tải trước khi rê chuột ở thanh bên, vì mỗi lần đọc là một dòng audit. Sau khi chạy lại, trang tự đọc lại một lần sau 2,5 giây để hiện kết quả |
| Test | `modules/platform/test/e2e/job-failures.e2e-spec.ts` (5 ca), `modules/platform/test/unit/job-failures.spec.ts` (7 ca), `frontend/test/nav.test.ts` (nhóm Nền tảng có thêm mục) |

Giới hạn và việc để lại:

- **Không có "đánh dấu đã xử lý"** (`resolved_at`): cần route, cột, bộ lọc "chưa xử lý" và quyết định dòng đã xử lý có ẩn mặc định không. Để khi chủ dự án muốn.
- **Thời gian giữ `job_failures`**: vẫn chưa xóa dòng nào (chưa có quyết định; đề xuất 90 ngày ở trên).
- Job ghi theo lô của một lần nhập (hàng đợi `imports`) **không chạy lại được** từ màn hình này (409 `job_not_retryable`, chủ dự án chốt 03/12/2026): khi job hỏng hẳn, lần nhập đã bị đóng (`import_interrupted`), chạy lại chỉ hỏng lại mà không ghi gì. Người dùng tải lại file như trước.
- Mỗi lần mở hoặc lật trang ghi một dòng audit `CROSS_TENANT_READ`, như danh sách người dùng của một GA.

---

## 14. Bảng công nghệ

| Lớp | Công nghệ | Mức | Ghi chú |
|---|---|---|---|
| Frontend | React, Vite, TanStack Query, React Hook Form, Zod, Socket.IO client | Giữ | Tổ chức lại theo `features/` |
| API | NestJS (Express adapter) | Giữ | Có thể thử `@nestjs/platform-node` sau khi đo [Tài liệu] |
| Database | PostgreSQL (bản ổn định hiện tại là 18 [Tài liệu]), managed, có PITR | Bắt buộc | RLS, `pg_trgm`, `unaccent`, `ltree`, `pgvector` |
| Pool kết nối | PgBouncer (transaction mode) | Bắt buộc khi có nhiều bản | |
| ORM | TypeORM 1.x + `@nestjs/typeorm` | Bắt buộc | Product Owner chọn (12/11/2026) |
| Cache | Redis hoặc Valkey (managed) | Bắt buộc | Instance cache |
| Hàng đợi | BullMQ + `@nestjs/bullmq` trên Redis riêng | Bắt buộc | |
| Realtime | Socket.IO, `@nestjs/websockets`, `@socket.io/redis-adapter` | Nên có | Giai đoạn 4 |
| File | S3 tương thích | Bắt buộc khi làm nhập và xuất bất đồng bộ | |
| Email | Nhà cung cấp email giao dịch (chưa chọn, câu hỏi C trong open-questions) | Nên có | |
| Web push | Web Push (VAPID) | Sau | |
| Chống bot | Cloudflare Turnstile | Đã có | |
| Quan sát | OpenTelemetry, pino, Sentry | Bắt buộc | |
| Load test | k6 | Bắt buộc | |
| Kiểm tra ranh giới | dependency-cruiser | Nên có | |
| Bí mật | Secret manager của cloud | Bắt buộc | |

**Không dùng ở quy mô này**: microservices, Kafka, event sourcing, service mesh, Elasticsearch/OpenSearch, database vector riêng, mỗi tenant một database, Redis Cluster, multi-region active-active. Xem lại khi số đo cho thấy cần.

---

## 15. Câu hỏi cần trả lời

1. **Chạy trên cloud nào, region nào?** Cần chọn PostgreSQL, Redis và S3 dạng managed, và câu này liên quan đặc tả 22.6.
2. **Chuỗi hash audit có được niêm phong bất đồng bộ** (hash có sau vài giây, mục 5.6) không? Cần Product Owner và pháp chế trả lời.
3. **Nhập dữ liệu**: lỗi giữa chừng thì hoàn tác cả lần nhập (staging rồi mới đưa vào), hay giữ phần đã nhập và cho chạy tiếp?
4. **Realtime cần tới đâu**: chỉ thông báo, hay cả kanban, presence và cập nhật danh sách? Câu trả lời quyết định giai đoạn 4 lớn hay nhỏ.

---

## 16. Nguồn

Kiểm tra ngày 11/11/2026:

- PostgreSQL Row Security Policies (bản 18): https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- PgBouncer configuration (transaction pooling, `max_prepared_statements`): https://www.pgbouncer.org/config.html
- NestJS WebSocket adapter (`RedisIoAdapter`, `@socket.io/redis-adapter`, sticky session hoặc chỉ dùng websocket): https://docs.nestjs.com/websockets/adapter
- NestJS queues: https://docs.nestjs.com/techniques/queues
- NestJS performance (NodeAdapter): https://docs.nestjs.com/techniques/performance
- BullMQ Job Schedulers: https://docs.bullmq.io/guide/job-schedulers
- BullMQ migration lên phiên bản mới: https://docs.bullmq.io/guide/migration-to-newer-versions
- BullMQ going to production (`noeviction`, AOF, `maxRetriesPerRequest`, `enableOfflineQueue`): https://docs.bullmq.io/guide/going-to-production
- BullMQ stalled jobs: https://docs.bullmq.io/guide/workers/stalled-jobs
- BullMQ graceful shutdown: https://docs.bullmq.io/guide/workers/graceful-shutdown
- Redis trở lại mã nguồn mở với AGPLv3: https://www.theregister.com/2025/05/01/redis_returns_to_open_source/
- Valkey: https://redis.io/blog/what-is-valkey/
