# Tối ưu truy vấn khi dữ liệu lớn: việc cần làm

Ngày 22/12/2026. Mục tiêu (spec §22):

- Danh sách và trang chi tiết: P95 < 300 ms, với 200 nghìn lead và 500 nghìn hợp đồng trong một GA.
- Khách hàng 360: < 800 ms.
- Danh sách lead kèm bộ lọc và số đếm: < 500 ms.
- Báo cáo tháng của GA có 500 đại lý: < 2 s, hoặc dùng snapshot.

Việc sửa cột của bản rà soát field nằm ở [backlog-schema.md](backlog-schema.md).

## Cách đo

**Dữ liệu:** DB giả `ga_crm_perf`, tạo bằng `generate_series`, không có dữ liệu thật. Đã chạy hết migration. GA chính có:

| Bảng | Số dòng |
|---|---|
| Đại lý (cây SUM > AD > 10 BM > 50 UM > 538 FC) | 600 |
| Lead | 200.000 |
| Lần liên hệ | 600.000 |
| Việc | 96.000 |
| Khách hàng | 150.000 |
| Hợp đồng | 500.000 |
| Hồ sơ | 50.000 |
| Sự kiện audit | 1.000.000 |
| Thông báo | 180.000 |

GA thứ hai nhỏ hơn 10 lần, để RLS phải lọc.

**Môi trường:**
- API bản build cố định (không watch) chạy trên Mac dev.
- PostgreSQL 18 trong Docker, cấu hình mặc định (`work_mem` 4 MB, `shared_buffers` 128 MB).
- Một người dùng gọi tuần tự, mỗi endpoint 5 đến 10 lần, bỏ 2 lần đầu.
- Đo cả bước xác thực, RLS và JSON.

**Hạn chế:** Staging là VPS 2 vCPU dùng chung với Valkey, MinIO và 4 tiến trình Node, nên chậm hơn máy dev. Khi nhiều người dùng cùng lúc, các con số còn tăng thêm. Bảng `success_activities` và `record_changes` trống, nên báo cáo R2 và lịch sử khách 360 ở đây nhanh hơn thực tế.

## Kết quả đo (ms, P95)

Cột FC là một FC có khoảng 370 lead, 280 khách, 930 hợp đồng. Dấu "–" nghĩa là vai trò đó không có quyền gọi.

| Endpoint | Giám đốc GA (thấy cả GA) | UM (1 line) | FC | Đạt mục tiêu? |
|---|---:|---:|---:|---|
| `GET /clients?q=<tên>` (tìm khách) | **> 30.000, lỗi 500** | 214 | **> 30.000, lỗi 500** | Không: hết `statement_timeout` |
| `GET /clients/contracts/counts` | **1.297** | **1.972** | **1.143** | Không |
| `GET /reports/care` (R7) | 735 | **1.723** | 223 | Sát mức 2 s |
| `GET /clients/contracts` | **709** | 202 | 159 | Không (GAD) |
| `GET /clients/counts` | **658** | 304 | **447** | Không |
| `GET /today` | **468** | 229 | 272 | Không (GAD) |
| `GET /leads/counts` | 448 | 236 | 183 | Không: cộng với danh sách là quá 500 |
| `GET /leads/board` (Kanban, 189 KB) | 337 | 423 | 435 | Không |
| `GET /reports/pipeline` | 231 | 50 | 4 | Đạt |
| `GET /reports/dashboard` | 167 | 94 | 8 | Đạt; tính lại mỗi 5 s khi có realtime |
| `GET /leads/tracking` | 133 | 21 | – | Đạt |
| `GET /clients/:id` (khách 360) | 115 | – | 130 | Đạt |
| `GET /leads` | 82 | 71 | 153 | Đạt |
| `GET /leads?q=<tên hoặc số>` | 41 | 75 | 88 | Đạt |
| `GET /clients` | 68 | 80 | 214 | Đạt |
| `/leads/:id`, `/tasks`, `/notifications`, `/agents/tree`, `/audit`, `/lead-options`, `/chat/conversations` | < 40 | < 25 | < 40 | Đạt |

EXPLAIN ANALYZE dưới role `crm_app` (có RLS) xác nhận 2 nguyên nhân. Cách sửa đã thử trên `ga_crm_perf`:

| Truy vấn | Hiện tại | Sau khi sửa |
|---|---:|---:|
| Tìm khách: `name LIKE … OR EXISTS (policies …) OR phone LIKE …` | > 60.000 ms | 115 ms (UNION 3 nhánh + index `(tenant_id, policy_no text_pattern_ops)`) |
| Đếm "Quá hạn cập nhật" (careDue) | 413 ms (truy vấn con chạy 165.000 lần) | 37 ms (JOIN `lead_options`) |

## Cần sửa

Đây là các chỗ đã vượt mục tiêu ở 200 nghìn lead / 500 nghìn hợp đồng, hoặc làm cả GA chờ nhau. Nên làm trước khi một GA lớn lên production. Công sức: S dưới 1 ngày, M 1 đến 3 ngày, L hơn 3 ngày.

| # | Việc | Chỗ trong code | Nguyên nhân | Cách sửa | Công sức |
|---|---|---|---|---|---|
| 1 | Tìm khách theo tên, số hoặc số HĐ bị timeout | `clients/list/client-list.queries.ts:50`, `clients/lead-link/lead-link.queries.ts:54` | `EXISTS (policies …)` nằm trong `OR` nên mất index, thành seq scan khách và dò policies cho từng dòng. Với collation `en_US.utf8`, `policy_no LIKE 'x%'` không dùng được btree | Viết lại thành `c.id IN (… UNION …)` (đã đo: 115 ms). Thêm `CREATE INDEX … ON policies (tenant_id, policy_no text_pattern_ops)`, cùng loại cho `clients.success_code` | S |
| 2 | Số đếm tab "Theo hợp đồng" | `clients/contracts/contract.queries.ts:98-159`, `contract.service.ts:58,74` | Mỗi tab một `COUNT(DISTINCT COALESCE(holder_client_id::text, 'policy:'\|\|policy_no))` trên 500 nghìn hợp đồng. Trang danh sách gom nhóm toàn bộ 2 lần. `policiesOfHolders` lọc theo biểu thức nên seq scan ở mọi trang | Thêm `CREATE INDEX … ON policies (tenant_id, holder_client_id)`. Lấy trang từ `clients` bằng `EXISTS` theo `holder_client_id`; hợp đồng chưa có khách đi nhánh `UNION ALL` với index riêng (`WHERE holder_client_id IS NULL`). Gộp các số đếm thành một câu `count(*) FILTER (…)`; cache 60 s | M |
| 3 | Số đếm tab khách hàng và lọc theo tín hiệu (kéo theo công cụ AI `list_clients` và báo cáo R7) | `clients/list/client-list.service.ts:50,86`, `client-list.queries.ts:117,130`, `reports/care/care.queries.ts:12` | `SELECT DISTINCT status FROM policies`, rồi kéo id và `clients` jsonb của hàng trăm nghìn hợp đồng về Node, rồi `id = ANY($100k uuid)`. R7 kéo `owner_agent_codes` của mọi khách về Node để đếm | Đưa vào SQL bằng semi-join trên `policies` (tab đến hạn và nợ chỉ cần `holder_client_id`). Thêm cột `policies.status_kind` (ACTIVE / LAPSED / ENDED) ghi khi nhập hoặc sửa, có index `(tenant_id, status_kind)` và index riêng cho nợ phí. R7: `unnest(owner_agent_codes) … GROUP BY` | M |
| 4 | Số đếm tab lead và điều kiện "Quá hạn cập nhật" | `leads/list/lead-counts.service.ts:86-108`, `leads/shared/lead-care-due.queries.ts:14-23`; `/today` gọi lại cùng hàm | 10 đến 15 câu `count` chạy tuần tự, mỗi câu tính lại phạm vi nhìn thấy. careDue là truy vấn con theo từng dòng | Một câu `count(*) FILTER (WHERE …)` cho mọi tab. careDue thành `JOIN lead_options` (đã đo: 37 ms). Sau này thêm cột `care_due_at` có index | S–M |
| 5 | Kanban | `leads/list/lead-list.service.ts:118-123` | 8 giai đoạn × (50 thẻ + `count`) = 16 câu tuần tự, không có index theo `stage`. Trả 189 KB | Một câu `GROUP BY stage` cho số đếm. `unnest(stages) CROSS JOIN LATERAL (… LIMIT 50)` cho thẻ, kèm index `(tenant_id, stage, next_action_at, …) WHERE deleted_at IS NULL`. Chỉ chọn cột mà thẻ hiện | M |
| 6 | Khóa chuỗi audit trong thao tác hàng loạt | `audit/log/audit.service.ts:44,64`; vòng lặp ở `lead-assignment.service.ts:258`, `lead-release.service.ts:120`, `removed-agent-leads.service.ts:80`, `removed-agent-clients.service.ts:60` | Mỗi sự kiện tốn 3 câu dưới khóa dòng `audit_chains` của GA, khóa giữ tới khi COMMIT. Giao 200 lead là 600 câu; xóa một đại lý có 5.000 lead là 15.000 câu trong một transaction. Trong lúc đó mọi thao tác ghi khác của GA, kể cả xem khách hàng (audit VIEW) và AI đọc, phải chờ, tới 30 s vì `lock_timeout` = 0 | Thêm `AuditService.recordMany`: lấy chuỗi một lần, tính hash trong JS, INSERT nhiều dòng một lần. Ghi audit ở bước cuối trước COMMIT. Thao tác không giới hạn số dòng thì chia lô 500. `UPDATE … FROM unnest(...)` thay cho từng dòng | S–M |
| 7 | Xác thực mỗi request đi qua pool platform chỉ có 4 kết nối | `auth/sign-in/sessions.service.ts:74`, `core/db/db.module.ts:37-45` | 4 lượt gọi DB (BEGIN, `set_config`, SELECT, COMMIT) trên pool 4 kết nối. Pool này còn dùng chung với socket và outbox. Tải tăng đột ngột thì request xếp hàng tới 5 s, không metric nào thấy | Một câu SELECT không cần transaction. Pool platform khoảng 8, cấu hình qua env. Có thể cache actor trong Valkey vài giây, xóa khi khóa tài khoản hoặc đăng xuất (USER-10) | S |
| 8 | PostgreSQL production chạy cấu hình mặc định | `docker-compose.yml` (không có `command:`, `shm_size`) | `work_mem` 4 MB (EXPLAIN danh sách lead đã phải sort ra đĩa 9 MB), `random_page_cost` 4 trên SSD, không có `pg_stat_statements`, không log câu chậm, không `lock_timeout` hay `idle_in_transaction_session_timeout`, `/dev/shm` 64 MB | Cho máy 3,8 GB: `shared_buffers` 768MB, `effective_cache_size` 2GB, `work_mem` 16MB, `maintenance_work_mem` 256MB, `random_page_cost` 1.1, `effective_io_concurrency` 200, `shared_preload_libraries` pg_stat_statements + auto_explain (500 ms), `log_min_duration_statement` 300ms, `log_lock_waits` on, `track_io_timing` on, `shm_size` 512m. Migration `ALTER ROLE crm_app SET lock_timeout='5s', idle_in_transaction_session_timeout='60s'` (tương tự cho `crm_platform`) | S |
| 9 | Không thấy được P95 theo endpoint và câu SQL chậm | `core/metrics/metrics.ts:24`, `platform/monitoring/monitoring.rules.ts:140` | Màn Giám sát chỉ có một P95 chung. Bucket nhảy từ 0,25 lên 0,5 nên ngưỡng 300 ms chỉ là nội suy. Không có thời gian DB theo request, không có metric pool | Thêm bucket 0,15 / 0,2 / 0,3 / 0,4 / 0,8. Thêm bảng "10 route chậm nhất" theo `sum by (le, route)`. Thêm histogram `db_transaction_seconds{route}` và gauge pool (đang chờ / rảnh / tổng). Đặt `maxQueryExecutionTime` 200 ms có ghi route. Bật `stat_statements` cho postgres-exporter | M |
| 10 | Thiếu index cho khóa ngoại và cột lọc thường dùng | — | Xóa, gộp hay đổi tên khách, nhắc phí theo FC (TASK-5, chạy cho 500 FC), xem trước xóa lần nhập đều seq scan 500 nghìn hợp đồng | Index `policies (tenant_id, holder_client_id)`, `policies (tenant_id, insured_client_id) WHERE insured_client_id IS NOT NULL`, `interactions (tenant_id, occurred_at)`, `success_activities (tenant_id, activity_date)`, `tasks (tenant_id, due_at) WHERE status='OPEN'`, `leads (tenant_id, next_action_at) WHERE stage='APPOINTMENT'` (2 job nhắc việc chạy mỗi phút), `family_links (tenant_id, lead_id)`, `ai_usage (conversation_id)` / `(message_id)`. Tạo bằng `CREATE INDEX CONCURRENTLY` trong migration riêng có `transaction = false` | S |
| 11 | Ghi file Success ở bước cuối | `clients/shared/client-links.service.ts:21-45`, `imports/commit/write-steps.service.ts:233-289`, `core/persistence/upsert.ts:30` | `recomputeLinks` lọc `policies.filter` cho từng khách (khoảng 20k × 30k), rồi UPDATE từng khách, tất cả trong một transaction. `bySignature` sao chép lại mảng ở mỗi dòng (bậc hai, khoảng 100 nghìn thay đổi mỗi lần nhập) | Gom `Map` clientId → hợp đồng một lần. UPDATE hàng loạt bằng `jsonb_to_recordset` (`updateRows` đã có). Chia lô 500 có checkpoint. Trong `bySignature` dùng `push` | S–M |

## Cần cải thiện

Đây là các chỗ hiện vẫn đạt mục tiêu nhưng chậm dần theo dữ liệu, hoặc tốn tài nguyên không cần thiết.

**Lead**
- **Thứ tự mặc định của danh sách:** sắp xếp theo biểu thức `CASE`/`COALESCE`, nên với giám đốc GA mỗi trang đọc 200 nghìn dòng rồi top-N sort.
  - Cách sửa: tách thành 2 đoạn `UNION ALL` (quá hạn, còn lại).
  - Thêm index `(tenant_id, next_action_at, assigned_at DESC, id DESC) WHERE deleted_at IS NULL`.
  - Chỉ chọn cột mà danh sách cần, rồi chuyển sang keyset thay cho OFFSET.
- **Phạm vi UM/BM:** `assigned_agent_code = ANY(...) OR EXISTS (lead_supporters ...)` làm mất index.
  - Cách sửa: lấy trước id các lead được hỗ trợ (đã có index), rồi lọc `OR id = ANY($ids)`.
- **Tuyến dưới bị tính nhiều lần:** `downlineCodes` / `lineCodes` chạy 4 lần cho một trang danh sách, khoảng 18 lần cho Kanban và số đếm.
  - Cách sửa: nhớ kết quả trong phạm vi request hoặc transaction.
- **Facets (`/leads/facets`):** 4 câu `SELECT DISTINCT` trên mọi lead.
  - Cách sửa: lấy từ danh mục hoặc cache 5 phút.
- **Bảng theo dõi (`/leads/tracking`):** 4 lần quét.
  - Cách sửa: gộp bằng `GROUPING SETS`.
- **Lead mới chưa xem của giám đốc GA:**
  - Cách sửa: thêm partial index `WHERE assignee_viewed_at IS NULL`.
- **Job buổi sáng TEAM_OVERDUE:** đếm riêng cho từng quản lý.
  - Cách sửa: một câu `GROUP BY assigned_agent_code`.
- **Tải về lead và hợp đồng:** tối đa 20 nghìn dòng dựng trong bộ nhớ, trong một transaction.
  - Cách sửa: chuyển thành job nền và stream (`WorkbookWriter`).

**Khách hàng và hợp đồng**
- **Dòng sản phẩm:** `jsonb_array_elements(products)` bung khoảng 1,5 triệu dòng, 3 lần mỗi request.
  - Cách sửa: bảng `policy_products` giữ bằng trigger như `policies_client_ids` (L).
- **Lịch sử trong khách 360:** nhánh `split_part(entity_key, '/', 1) = ANY(...)` quét mọi dòng `policy_product`.
  - Cách sửa: index biểu thức trên `record_changes`.
- **Lập kế hoạch nhập Success:** nạp đủ entity jsonb của tối đa 20 nghìn hợp đồng, 2 đến 3 lần.
  - Cách sửa: chia lô 2–5 nghìn, chỉ chọn cột cần so.
  - `adoptCode` và `addSheetLink` UPDATE từng dòng: gom thành một câu.
- **`advanceLinkedLeads`:** nạp mọi lead đã liên kết của GA ở mỗi lần nhập.
  - Cách sửa: chỉ lấy khách do lần nhập chạm tới.
- **Xóa đại lý, chuyển khách:** `agent_links @>` và `agents @> … OR servicing_agent_code =` đều seq scan.
  - Cách sửa: thêm GIN `jsonb_path_ops`, tách `OR` thành `UNION`.
  - `ownedClientCounts` dùng `code = ANY(owner_agent_codes)`: đổi thành `@>` để dùng GIN.
- **Tab sinh nhật (SIG-2):**
  - Cách sửa: index `(tenant_id, birth_day_month)`.

**Báo cáo**
- **R2 (hoạt động):** kéo mọi lần liên hệ và mọi hoạt động Success của tháng về Node để đếm. `successAsOf` lấy `max` trên toàn bộ lịch sử.
  - Cách sửa: gom nhóm trong SQL, lấy ngày nhập gần nhất từ bảng `imports`, snapshot cho tháng đã đóng.
- **Pipeline:** mỗi lead một truy vấn con vào `lead_history`, không giới hạn số dòng.
  - Cách sửa: `GROUP BY` trong SQL, lưu `stage_changed_at` trên lead.
- **Dashboard:** 5 câu quét GA, chạy lại mỗi 5 s cho mỗi màn đang mở (`realtime.service.ts:77`).
  - Cách sửa: cache trong Valkey theo (GA, phạm vi) với TTL 5 s.
  - Thêm index `lead_history (tenant_id, field, changed_at)` và `leads (tenant_id, first_contact_at)`.

**Chung**
- **Index GIN không có `tenant_id` ở đầu** (trigram tên/số của lead và khách, `visible_agent_codes`, `policies.agents/clients/products`): chi phí tăng theo tổng số GA trên nền tảng.
  - Cách sửa: cài `btree_gin`, dùng `gin (tenant_id, name_norm gin_trgm_ops)`.
  - Bắt chuỗi tìm từ 3 ký tự (hiện `q` không có `MinLength`).
- **Bảng chỉ ghi thêm chưa có thời hạn giữ:** `audit_events` (5 năm, AUD-5), `record_changes`, `lead_history`, `ai_usage`, `ai_messages`, `import_errors`, `job_failures`, `login_attempts`, `sessions` hết hạn.
  - Cách sửa: mở rộng job dọn kiểu `notification-retention.job.ts`.
  - Partition theo tháng cho `audit_events` và `record_changes`.
  - **Cần chủ dự án chốt thời hạn giữ cho từng bảng.**
- **Trang xem audit:** `getManyAndCount` đếm chính xác trên cả GA, lọc IP bằng `LIKE '%…%'`.
  - Cách sửa: keyset `(at, id)`, bắt buộc khoảng thời gian (ví dụ tối đa 90 ngày), lọc IP theo tiền tố.
- **Outbox:** không bao giờ được HOT update.
  - Cách sửa: `autovacuum_vacuum_scale_factor` 0,01. Dùng `queue.addBulk` thay cho 200 lần `await` trong transaction.
- **Worker:** queue thông báo chạy 20 job song song, trong khi pool chỉ có 10 kết nối.
  - Cách sửa: hạ concurrency xuống bằng pool, hoặc cho worker một pool riêng.
- **`TenantDb.run` thêm 3 lượt gọi DB mỗi lần:** một request thường mở 1 đến 3 lần nối tiếp.
  - Cách sửa: gộp thành một lần `run` cho mỗi use case.
- **Danh mục và cài đặt GA đọc lại ở mỗi request:**
  - Cách sửa: cache trong tiến trình theo GA và phiên bản.

## Backlog

- **PgBouncer** (đã ghi là bắt buộc ở `docs/thiet-ke-he-thong.md`): cần khi thêm một bản API. Hiện 4 tiến trình × 14 kết nối = 56 trên `max_connections` 100.
  - Khi bật, chuyển `statement_timeout` sang `ALTER ROLE`, vì PgBouncer không nhận tham số khởi động.
- **Throttler đếm trong bộ nhớ:** khi có nhiều bản API thì giới hạn bị nhân lên. Chuyển sang Valkey.
- **Sao lưu:** `pg_dump` hằng ngày trên cùng ổ đĩa, chưa đạt RPO 15 phút. Cần WAL archiving (pgBackRest).
- **Snapshot báo cáo tháng** (R2, R4, R6, R8) cho các tháng đã đóng, khi GA vượt khoảng 500 đại lý.
- **Trang chi tiết lead:** khoảng 15 câu tuần tự. Lần liên hệ, góp ý, lịch sử chưa phân trang. `latestNotes` nên dùng `LATERAL … LIMIT 1`.
- **Xóa hẳn lead** (purge) và xóa lần nhập: đang xóa trong một transaction, nên chia lô.
- **`import_checkpoints.plan`:** jsonb nhiều MB mỗi lần nhập.
- **Thao tác platform:** `namedProducts` / `lockLinesNamed` quét mọi GA. Sẽ tự hết khi có `policy_products`.
- **Index thừa hoặc rộng:**
  - `lead_history_field_idx` chứa cột text.
  - `leads_pkey` và `leads_tenant_id_id_key` cùng tồn tại (cần cho FK kép).
- **Chat:** `conversations.last_seq + 1` tuần tự hóa tin nhắn của một nhóm lớn. Chấp nhận được ở quy mô hiện tại.

## Thứ tự đề xuất

1. **Tuần này (đều S):** mục 1, 4, 7, 8, 10 của "Cần sửa". Hai việc đầu đã có cách sửa được đo.
2. **Tiếp theo:** mục 2, 3, 5, 6, 9, 11, kèm test hiệu năng tự động: chạy lại bộ dữ liệu giả này trong CI hoặc theo lịch, và báo lỗi khi một endpoint vượt mục tiêu.
3. **Sau đó:** "Cần cải thiện" theo số đo thật của staging, khi mục 9 đã có P95 theo route.

Không đổi nghiệp vụ nào, trừ một chỗ: bắt chuỗi tìm từ 3 ký tự. Việc này nên hỏi chủ dự án trước.
