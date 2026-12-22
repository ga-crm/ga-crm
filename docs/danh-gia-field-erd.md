# Rà soát field của ERD theo nghiệp vụ

Ngày 22/12/2026. Nguồn: schema của DB dev (migration `LeadCareEvery1769227200000`, 63 bảng, 780 cột), code `backend/src` và `frontend/src`, spec `requirement/`, `docs/decisions.md` và [docs/danh-gia-logic-nghiep-vu.md](danh-gia-logic-nghiep-vu.md).

Cách làm: đếm chỗ code đọc và ghi từng cột (bỏ test và migration), đếm số dòng có giá trị trên DB dev (chỉ đếm, không đọc dữ liệu), rồi đối chiếu cột nghi vấn với quy tắc nghiệp vụ. DB dev là dữ liệu demo, nên một cột trống ở đây chưa chắc là cột thừa.

## Tóm tắt

- **Đã thôi dùng, xoá ở bước 2**: 7 mục (chi tiết ngay dưới).
- **Trùng có chủ đích, giữ**: 11 mục, sao chép để truy vấn nhanh hoặc để lọc phạm vi xem (chi tiết dưới).
- **Backlog** ([backlog-schema.md](backlog-schema.md)): “Trùng nên gộp” 7 mục; “Chỉ ghi vào, không ai dùng: cần PO quyết” 11 mục; “Chỉ ghi vì tính năng chưa làm: giữ” 5 mục; “Đúng nghiệp vụ nhưng sai kiểu hoặc chưa chuẩn” 3 mục; nghiệp vụ cần mà chưa có 11 mục, rủi ro riêng tư 3 chỗ, 11 câu hỏi cho chủ dự án.

Phần còn lại của 63 bảng là cột cần cho nghiệp vụ hoặc cho kỹ thuật (khoá, `tenant_id` và RLS, audit, chuẩn hoá tìm kiếm, nguồn gốc lần nhập).

## Đã thôi dùng, xoá ở bước 2

Không có nghiệp vụ nào đọc hoặc chúng chỉ là bản sao của cột khác. Bước 1 (migration StopUsingUnusedColumns1769400000000, 22/12/2026): code thôi đọc và ghi, DB còn giữ cột để bản trước vẫn chạy khi deploy quay lui. Bước 2 xoá hẳn, SQL soạn sẵn ở docs/backlog-schema.md. Người dùng không thấy gì thay đổi.

| Bảng | Cột | Vì sao | Đề xuất |
|---|---|---|---|
| `idempotency_keys` | `(cả bảng)` | Không có code nào đọc hay ghi, 0 dòng. Spec §17.1 đặt khoá chống gửi lặp trong Redis | Bỏ bảng; khi làm thì làm bằng Redis |
| `users` | `version` | Ghi chú "optimistic concurrency" nhưng không code nào tăng hay kiểm tra; DB toàn 0 | Bỏ |
| `lead_options` | `is_final` | LEAD-14 (khoá Nhu cầu) đã bỏ ngày 20/12/2026; màn sửa danh mục vẫn ghi, không chỗ nào đọc | Bỏ cột và bỏ khỏi DTO, hằng số mặc định |
| `applications` | `holder_name_norm` | Ghi ở success-plan.rules.ts:135, không query nào đọc (ô tìm theo tên dùng policies.holder_name_norm) | Bỏ |
| `leads` | `assignee_seen_at` | Luôn được ghi và xoá cùng lúc với assignee_viewed_at (lead-pipeline.queries.ts:63-64), chỉ dùng để xét NULL; 0 dòng lệch | Gộp vào assignee_viewed_at |
| `success_activities` | `customer_phone` | Số thô của khách chỉ để tạo phone_key, không chỗ nào đọc, nằm ngoài cơ chế che số (CLAUDE.md quy tắc 3) | Không lưu, chỉ giữ phone_key |
| `success_activities` | `duration_seconds` | Bằng ended_at − started_at, không chỗ nào đọc | Bỏ |

Không bỏ `leads.age`: file lead có cột TUỔI, một lead có thể chỉ có tuổi mà không có ngày sinh (câu hỏi cho chủ dự án trong backlog).

## Trùng có chủ đích: giữ

| Bảng | Cột | Vì sao giữ |
|---|---|---|
| `clients` | `agent_links → visible_agent_codes, owner_agent_codes` | Gốc là agent_links; hai mảng có GIN index để lọc phạm vi xem (CUS-4 đến CUS-7) |
| `policies` | `clients jsonb → client_ids, holder_client_id, insured_client_id` | client_ids do trigger tính, có GIN (CUS-8); hai id có FK để join (CUS-10) |
| `policies` | `agents jsonb → current_agent_codes` | GIN cho phạm vi xem (SCOPE-5) |
| `policies` | `holder_name, holder_name_norm` | Bản sao tên khách để ô tìm theo tên chạy nhanh; insured_name thì cần vì 100/114 NĐBH chưa là khách |
| `clients` | `birth_month, birth_day_month` | Index cho tab sinh nhật; Success có thể gửi ngày/tháng không có năm |
| `agents` | `ancestors` | Lấy cả tuyến dưới bằng một điều kiện ancestors @> (AGT-3, quy tắc 12) |
| `leads` | `province (text)` | Cột "KHU VỰC" của file lead, giữ tỉnh cũ khi gõ tay; đồng bộ theo province_code |
| `leads` | `first_contact_at, last_contact_at` | Suy ra được từ interactions nhưng giữ sẵn cho danh sách, nhắc việc, báo cáo (LEAD-29) |
| `interactions` | `next_on, late_days` | Bản chụp lúc ghi, hiện trên từng dòng nhật ký |
| `import_rows` | `cells, data` | cells là ô gốc để người duyệt sửa, data là kết quả đọc (quyết định 11/12/2026) |
| `product_code_requests` | `first_file_name` | Giữ tên file kể cả khi lần nhập đã bị xoá |

## Đã kiểm về riêng tư

- record_changes lưu *** cho phone/email (949 dòng, 0 giá trị thô); policies.contact_address bị che và mỗi lần xem có audit.

## Còn lại: backlog

Các nhóm cột trùng, cột chỉ ghi chờ chủ dự án quyết, cột chờ tính năng, cột sai kiểu, trường còn thiếu, rủi ro riêng tư và câu hỏi cho chủ dự án nằm ở [backlog-schema.md](backlog-schema.md), cùng SQL của bước 2.
