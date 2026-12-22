# Backlog schema

Tách từ bản rà soát field ERD ngày 22/12/2026 ([danh-gia-field-erd.md](danh-gia-field-erd.md)). Đây là việc chưa làm: mỗi việc bỏ hoặc gộp cột là một migration riêng, làm theo kiểu expand và contract ([thiet-ke-he-thong.md](thiet-ke-he-thong.md), mục Migration). Việc tối ưu truy vấn khi dữ liệu lớn nằm ở [toi-uu-truy-van.md](toi-uu-truy-van.md).

## 1. Bước 2: xoá hẳn 7 mục đã thôi dùng

Điều kiện: bản có migration `StopUsingUnusedColumns1769400000000` đã chạy ổn trên staging và production, và không còn bản nào cũ hơn có thể được quay lui về. Lý do: `deploy/remote-deploy.sh` chạy migration trước khi khởi động lại API, và quay về bản trước nếu health check hỏng, mà bản trước vẫn đọc các cột này (entity `User` chọn `users.version`, nên mất cột là đăng nhập lỗi).

Cách làm: tạo migration mới (ví dụ `DropUnusedColumns<timestamp>`) với `up` như dưới (dòng `UPDATE` đầu bắt các lead mà bản cũ ghi sau bước 1); `down` dựng lại cột rỗng (bảng `idempotency_keys` kèm RLS `tenant_isolation` và GRANT cho `crm_app`, `crm_platform`; `holder_name_norm` để trống được; `is_final` boolean NOT NULL DEFAULT false; `version` integer NOT NULL DEFAULT 0). Bỏ `idempotency_keys` khỏi `backend/test/architecture/ownership.ts` và bảng `core/persistence` trong `docs/kien-truc-backend.md`. Đã thử trên bản sao DB demo ngày 22/12/2026: chạy sạch, mọi cột còn lại của 61 bảng giữ nguyên.

```sql
UPDATE leads SET assignee_viewed_at = assignee_seen_at
       WHERE assignee_viewed_at IS NULL AND assignee_seen_at IS NOT NULL;
ALTER TABLE leads DROP COLUMN assignee_seen_at;
DROP TABLE idempotency_keys;
ALTER TABLE users DROP COLUMN version;
ALTER TABLE lead_options DROP COLUMN is_final;
ALTER TABLE applications DROP COLUMN holder_name_norm;
ALTER TABLE success_activities
        DROP COLUMN customer_phone,
        DROP COLUMN duration_seconds;
```

## 2. Trùng nên gộp

Hai cột cùng nói một điều và phải sửa song song, nên sớm muộn sẽ lệch nhau.

| Bảng | Cột | Vì sao | Đề xuất |
|---|---|---|---|
| `leads` | `link_status` | Luôn CONFIRMED khi có client_id, NONE/NULL khi không (lead-link.service.ts:117,180) | Thay bằng client_id IS NOT NULL (sửa khoảng 10 query, như funnel.queries.ts:36) |
| `policies` | `servicing_agent_code` | Suy ra từ agents[].isServicing (policy-plan.rules.ts:297); removed-agent-clients.queries.ts:88 phải sửa cả hai | Gộp vào agents, hoặc tính bằng trigger như client_ids |
| `users / agents` | `name` | Tên chép một lần khi tạo đại lý; người dùng sửa tên thì agents.name không đổi, còn file đại lý ghi đè agents.name | Hỏi PO nguồn nào là chuẩn |
| `lead_options` | `interest + care_status` | Cả hai danh mục đều có "Không quan tâm", hai đường cho ra hai giai đoạn khác nhau (lead.rules.ts:98, care-log.rules.ts:104) | Hỏi PO chọn một trường gốc (điểm 6 bản đánh giá logic) |
| `imports` | `snapshot_date` | Luôn bằng ngày của created_at theo giờ VN (import-session.service.ts:75); trường DTO đã deprecated | Gộp vào created_at |
| `agents` | `depth` | Bằng cardinality(ancestors) | Giữ cũng được (rẻ) |
| `activity_days` | `active` | Bằng số bit bật trong bits, không chỗ nào đọc | Giữ cũng được (rẻ) |

## 3. Chỉ ghi vào, không ai dùng: cần PO quyết

Có nguồn ghi (thường là file nhập) nhưng không màn hình, báo cáo hay quy tắc nào dùng tới.

| Bảng | Cột | Vì sao | Đề xuất |
|---|---|---|---|
| `leads` | `external_id, message_status, registered_at, ref_link, product_secondary` | Cột của mẫu "Chia Lead" cũ, giờ chỉ là tên phụ (uploadOnly) của file nhập; FE không hiện. registered_at là text, trùng nghĩa lead_date | Bỏ cả nhóm nếu PO đồng ý |
| `leads` | `follow_up_10d/15d/20d, handling_note, cdyt_stats, cdyt_profile` | Cũng của mẫu cũ; trang lead chỉ hiện khi có giá trị; 0/75 lead có dữ liệu | Bỏ, hoặc cho hiện và sửa |
| `leads` | `age` | Chỉ file ghi (cột TUỔI), FE không hiện, AI dùng khi không có dob. Một lead có thể chỉ có tuổi mà không có ngày sinh | Giữ; hoặc đổi tuổi thành năm sinh nếu PO đồng ý |
| `leads` | `value_vnd` | Dashboard và báo cáo pipeline cộng tổng, nhưng chỉ file nhập ghi, không có ô nhập tay | Hỏi PO ai nhập; thêm ô nhập hoặc bỏ khỏi báo cáo |
| `leads` | `cared_at` | Đổi trạng thái làm mới mốc tự trả lead về kho (điểm 4 bản đánh giá logic) | Nếu chỉ lần liên hệ mới tính thì bỏ cột |
| `policies` | `sum_assured_vnd, grace_end_date, assignment_type/date, advance/total_paid/top_up_premium_vnd, contact_address` | Có hiện ở PolicyDetail.tsx:92-105 nhưng file thật 24 cột không có; 0/114 hợp đồng có giá trị | Hỏi PO có file nào cung cấp; không thì ẩn hoặc bỏ |
| `policies` | `basic_premium_vnd` | decisions.md ghi rõ cần chủ dự án xác nhận có phải là base_premium_vnd không | Nếu là một thì bỏ |
| `clients` | `loyalty_points` | Chỉ mẫu 02_Clients ghi; file "Danh sách KH" không đọc; form ẩn; 0/105 | Bỏ, hoặc lưu số lẻ nếu cần |
| `success_activities` | `leader_code, office_code, program_code, program_month, record_mode, activity_method, call_outcome, ended_at, call_phone_hash, customer_id` | Báo cáo hoạt động (activities.queries.ts) không đọc; leader_code là bản chụp của cây đại lý | Giữ cột báo cáo R4 cần; customer_id dùng để nối với khách |
| `leads, users, agents, ai, campaign_members` | `assigned_by, linked_by, archived_by, mfa_enabled_at, removed_by, updated_by_import_id, last_seen_at, feedback_at, updated_by` | Cột "ai làm, lúc nào" chỉ ghi; audit đã có cùng thông tin | Giữ (rẻ, spec có ghi) hoặc bỏ cho gọn |
| `leads` | `last_import_id` | Ghi khi nhập, nhưng xoá một lần nhập lại tìm lead theo origin + created_at + created_by (lead-import-removal.queries.ts:21) | Dùng cột này để xoá lần nhập cho chắc |

## 4. Chỉ ghi vì tính năng chưa làm: giữ

Đã có chỗ lưu, phần đọc nằm trong việc còn lại của roadmap.

| Bảng | Cột | Vì sao | Đề xuất |
|---|---|---|---|
| `ai_usage` | `agent_kind, feature, task, tier, provider, model, cache/reasoning tokens…` | Chỉ input + output token được cộng (ai-usage.queries.ts:60) | Giữ cho tab Sử dụng và chi phí (AI-37, AI-38) |
| `tasks` | `signal` | API có nhận và trả, FE chưa gửi; 0 dòng | Giữ nếu làm SIG-2, không thì bỏ |
| `leads` | `consent_marketing, consent_at, consent_source, consent_ip_hash` | Bằng chứng đồng ý (PDP-5); cài đặt consentForTelesales chưa áp dụng | Giữ; LEAD-26 chưa làm |
| `products` | `fit_rule, trigger_event, rule_status` | Spec §19.9 ghi "chưa dùng (OPEN)" | Giữ chờ câu hỏi mở 3 |
| `ai_memories` | `source_conversation_id` | Chỉ ghi | Giữ nếu sẽ hiện "học từ hội thoại nào" |

## 5. Đúng nghiệp vụ nhưng sai kiểu hoặc chưa chuẩn

Nên giữ, nhưng đổi cách lưu.

| Bảng | Cột | Vì sao | Đề xuất |
|---|---|---|---|
| `clients` | `dob` | Kiểu text; 98/98 giá trị đều là ngày ISO | Đổi sang date |
| `clients` | `province` | Chữ tự do (17 giá trị khác nhau), trong khi lead dùng province_code có FK | Hỏi PO: thêm province_code như lead |
| `products` | `alias_of` | Chỉ đọc khi gộp mã tiếp; báo cáo và quyền lợi không gộp theo mã gốc | Dùng để gộp số liệu theo mã gốc |

## 6. Nghiệp vụ cần mà schema chưa có

| Mức | Thiếu gì | Hiện trạng | Quy tắc |
|---|---|---|---|
| Cao | Nguồn của ngày đến hạn đóng phí | policies.premium_due_date có cột nhưng file thật không có cột này, 0/114. Tín hiệu PREMIUM_DUE, tab "Đến hạn phí 30 ngày" và nhắc ban đêm luôn trống | SIG-1, SIG-2 |
| Cao | Lead do khách nào giới thiệu | Spec có referredByClientCode; nguồn REFERRAL cần liên kết ngược về khách. client_referrals không nối tới lead, chỉ nối được qua family_links.lead_id | §18.4, LEAD-2 |
| Trung bình | Danh mục lý do chốt xịt | lost_reason đang là chữ tự do nên không thống kê được | Điểm 8 bản đánh giá logic |
| Trung bình | Hạn chăm sóc lại lead "Không quan tâm" | Chưa có cột hay quy tắc; giá trị release_reason NOT_INTERESTED không còn được ghi từ 20/12 | Điểm 5 bản đánh giá logic |
| Trung bình | Quy tắc đồng ý liên hệ cho telesales | Có cột lưu đồng ý, chưa có quy tắc chặn đưa lead chưa đồng ý vào chiến dịch TELESALES | LEAD-26 |
| Trung bình | Người thụ hưởng (vai trò BEN) | Chỉ có cờ has_beneficiary | CUS-11 |
| Trung bình | Nối hoạt động Success với khách | activity-details.view.ts:69 để clientId null; customer_id có thể nối với clients.success_code | CUS-16 |
| Thấp | clients.province_code | Để tỉnh của khách đồng bộ với lead | Quyết định 07/12/2026 |
| Thấp | Bốn bảng số liệu Success cho báo cáo R4/R6 | productionMonthly, activityMovements, activityTargets, agentMonthly | IMP-33, §18.5 (OPEN) |
| Thấp | AI: ai_conversations.coach/score, bảng ai_prices, ai_messages.sources, hạn mức token theo người theo ngày | Luyện xử lý từ chối, chi phí ước tính, nguồn trích dẫn | AI-13, AI-31 đến AI-35, AI-38 |
| Thấp | tenants.logo_key, push_subscriptions, dsr_requests | Đã ghi là để sau | §5.2, NTF-1, PDP-6 |

## 7. Rủi ro riêng tư (PDP)

- **success_activities.customer_phone**: Lưu số thô của khách mà không đường nào dùng, ngoài cơ chế che số; khi xoá theo yêu cầu (PDP-6) phải nhớ xoá cả bảng này. Nên không lưu.
- **clients.care_info**: File Success vẫn nhận cột "thông tin chăm sóc" (success-sheets.data.ts:159) mà không chặn nội dung sức khoẻ, trong khi PDP-1 cấm lưu sức khoẻ từ file Success. AI có đọc ô này cho người phụ trách, có lọc câu sức khoẻ (client.tool.ts:68); ghi chú "assistant never reads it" ở client.entities.ts:105 đã lỗi thời.
- **client_care_records loại CLAIM**: Lưu nơi điều trị, gần với dữ liệu sức khoẻ; cần đưa vào xuất / xoá theo PDP-6.

## 8. Câu hỏi cho chủ dự án

1. Ngày đến hạn đóng phí lấy từ đâu: file khác hay nhập tay? Nếu không có, tab "Đến hạn phí" luôn trống.
2. Các cột của mẫu "Chia Lead" cũ (message_status, follow_up_10/15/20d, handling_note, cdyt_*, registered_at, ref_link, product_secondary, external_id): bỏ hẳn hay cho hiện và sửa?
3. "Không quan tâm" lấy trường nào làm gốc: Nhu cầu hay Kết quả chăm sóc?
4. "Phí bảo hiểm cơ bản" và "Phí định kỳ/cơ bản định kỳ" là một hay hai số? Tám trường DLVN còn lại của hợp đồng có file nào cung cấp không?
5. Tên của người bán lấy theo users.name (người dùng tự sửa) hay agents.name (file Success)?
6. Giá trị lead (value_vnd) đang cộng vào dashboard: ai nhập? Có cần ô nhập tay không?
7. Hoạt động Success: chỉ giữ các cột báo cáo dùng, bỏ số thô, hash, leader, office, program, record_mode, method, outcome?
8. Tỉnh của khách: chuyển sang mã tỉnh có FK như lead? Điểm thưởng: bỏ hẳn?
9. Tuổi của lead (cột TUỔI): giữ như hiện nay, hay đổi thành năm sinh để bỏ cột tuổi?
10. Các cột "ai làm, lúc nào" mà audit đã có: giữ cho đúng spec hay bỏ cho gọn?
11. Lead do khách giới thiệu: có cần nối lead với khách giới thiệu (referredByClientCode) như spec không?
