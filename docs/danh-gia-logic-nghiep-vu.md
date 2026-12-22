# Đánh giá độ chặt chẽ của logic nghiệp vụ

**Ngày:** 22/12/2026. Đi kèm `docs/nghiep-vu-workflow-use-case.md`.

**Cách làm:**

- Rà các workflow đã vẽ để tìm chỗ hai quy tắc mâu thuẫn nhau, chỗ người dùng lách được để làm đẹp số liệu, và chỗ dữ liệu bị kẹt không ai xử lý.
- Đối chiếu từng điểm với code và `docs/decisions.md`. Điểm nào đã xem tận code thì có đường dẫn file. Điểm ghi "lấy từ tóm tắt" thì chưa mở code để kiểm.
- Đây là **đề xuất để Product Owner quyết**. Chưa sửa gì trong code.

## Tóm tắt

| # | Điểm | Nhóm | Mức | Đã kiểm code |
|---|---|---|---|---|
| 1 | Giám đốc của một GA sửa được danh mục sản phẩm dùng chung cho mọi GA | Phân tách GA | **Cao** | Có |
| 2 | FC tự khai "Đang hiệu lực" khi chốt, lead nhảy sang "Đã phát hành HĐ" | Số liệu | **Cao** | Có |
| 3 | Ghi lùi 7 ngày biến lần liên hệ trễ thành "Đúng hẹn" | Số liệu | **Cao** | Có |
| 4 | Đổi trạng thái thay cho liên hệ: lead không bao giờ về kho, không bị tính "chậm liên hệ" | Số liệu | **Cao** | Có |
| 5 | Lead "Không quan tâm" nằm mãi ở FC; nhóm kho "Không quan tâm" không còn đường vào | Vòng đời lead | **Cao** | Có |
| 6 | Hai trường "Không quan tâm" (Nhu cầu và Kết quả chăm sóc) cho hai kết quả khác nhau | Vòng đời lead | Trung bình | Có |
| 7 | Thất bại chọn tay = Chốt xịt = về kho, kể cả lead FC tự khai thác | Vòng đời lead | Trung bình | Có |
| 8 | Lý do chốt xịt gõ tự do, API không bắt buộc, không thống kê được | Số liệu | Trung bình | Lấy từ tóm tắt |
| 9 | Ba ngưỡng "chậm liên hệ" khác nhau (12 giờ, 48 giờ, cài đặt GA) | Số liệu | Trung bình | Có |
| 10 | Hai đường "nghỉ việc" cho hai kết quả khác nhau; Giám đốc thành chủ của khách | Bàn giao | **Cao** | Lấy từ tóm tắt |
| 11 | Quản trị viên thấy số của khách nhưng không thấy số của lead (cùng một người) | Riêng tư | Trung bình | Lấy từ tóm tắt |
| 12 | Báo trùng số cho biết một số đã có trong CRM, kể cả với người không được thấy | Riêng tư | Thấp | Có |
| 13 | Quản lý tuyến sửa được lead, trái bài học "kèm cặp chứ không sửa" | Vai trò | Thấp | Lấy từ tóm tắt |
| 14 | Mã khách hàng bắt buộc khi thêm tay: không thêm được khách chưa có trên Success | Khách hàng | **Cao** | Theo CLAUDE.md quy tắc 6 |
| 15 | Hồ sơ "Từ chối" bị tính là "mất hiệu lực"; lead đã chốt không quay lại pipeline | Khách hàng | **Cao** | Lấy từ tóm tắt |
| 16 | "Chờ phát hành" không có hạn, không có nhắc | Khách hàng | Thấp | Lấy từ tóm tắt |
| 17 | File lớn ghi một phần khi lỗi, file nhỏ thì không ghi gì | Nhập file | Trung bình | Lấy từ tóm tắt |
| 18 | File hoạt động (07) không qua duyệt, không xóa được | Nhập file | Trung bình | Lấy từ tóm tắt |
| 19 | Mã sản phẩm "khác danh mục" chỉ được Bỏ qua | Nhập file | Thấp | Lấy từ tóm tắt |
| 20 | Cấp AD (thư ký) làm quản lý tuyến được trên cây | Vai trò | Thấp | Theo CLAUDE.md quy tắc 12 |
| 21 | Tắt MFA ở nền tảng đè cả lựa chọn của GA | Bảo mật | Trung bình | Có |
| 22 | Quản trị viên và việc AI tự làm: code và quyết định nói khác nhau | AI | Thấp | Lấy từ tóm tắt |
| 23 | Thông báo hoạt động đội đổ về Giám đốc từ cả GA | Thông báo | Thấp | Lấy từ tóm tắt |

---

## A. Phân tách GA và bảo mật

### 1. Một GA sửa được danh mục sản phẩm của mọi GA (Cao)

- **Hiện tại:** danh mục sản phẩm dùng chung cho mọi GA (TENANT-5, 25/11/2026). Từ 30/11/2026, route `platform/products` cho cả Quản trị nền tảng lẫn **Giám đốc GA** quyền thêm, sửa, ẩn sản phẩm và nhập file 11_Products (`products/catalog/platform-products.controller.ts:45`, `@RequireRoles(Role.PlatformAdmin, Role.GAD)`). Hàng "Mã sản phẩm chờ duyệt" cũng có lựa chọn Thêm hoặc Gộp vào danh mục, do Giám đốc hoặc Quản trị viên của GA quyết.
- **Vì sao bất hợp lý:** Giám đốc của GA-1 ẩn hay đổi tên một sản phẩm thì GA-2 cũng bị ảnh hưởng: hợp đồng của GA-2 khớp sai sản phẩm, quyền lợi và khoảng trống tính sai. Đây là một người trong GA ghi được dữ liệu dùng chung, trái tinh thần quy tắc 1 (tách GA).
- **Đề xuất:**
  - chỉ Quản trị nền tảng sửa danh mục chung;
  - GA gửi đề xuất mã mới, hàng chờ duyệt chuyển lên Quản trị nền tảng;
  - hoặc mỗi GA có bảng tên gọi riêng đè lên danh mục chung.

### 21. Tắt MFA ở nền tảng đè lựa chọn của GA (Trung bình)

- **Hiện tại:** `platform_settings.mfa_enforced = false` thì phiên đăng nhập bỏ yêu cầu MFA (`auth/sign-in/sessions.service.ts:124-168`), kể cả với Giám đốc và Quản trị viên, và kể cả khi GA đã bật "MFA cho mọi người".
- **Vì sao bất hợp lý:** GA tự bật một lớp bảo vệ, rồi một công tắc ở cấp khác tắt mất mà GA không biết.
- **Đề xuất:** công tắc nền tảng chỉ tắt phần **bắt buộc mặc định**. GA đã bật `mfaForAll` thì vẫn giữ. Ở môi trường production, không cho tắt MFA với Giám đốc và Quản trị viên.

### 12. Báo trùng số cho biết số đã có trong CRM (Thấp)

- **Hiện tại:** tạo lead bằng một số đã có thì luôn nhận `409 phone_exists`. Chỉ người được thấy số mới nhận thêm `leadId` (`leads/shared/lead.access.ts:342-359`).
- **Vì sao đáng xem:** FC thử nhập lần lượt các số sẽ biết số nào đang là khách của GA, trái tinh thần quy tắc 3 ("một số không tìm ra khách mà người tìm không được thấy số"). Muốn giữ mỗi số một lead (LEAD-1) thì phải chấp nhận việc này ở một mức nào đó.
- **Đề xuất:** PO xác nhận đây là đánh đổi chấp nhận được. Có thể thêm giới hạn số lần báo trùng mỗi ngày cho mỗi người, kèm audit.

---

## B. Số liệu có thể bị làm đẹp

Báo cáo lead, R1, R2 và chỉ tiêu "dưới 24 giờ từ phân công đến liên hệ" (spec 1.4) đều dựa trên các mốc dưới đây. Mốc nào FC tự đặt được thì số liệu không còn đáng tin.

### 2. FC tự khai "Đang hiệu lực" thì lead sang "Đã phát hành HĐ" (Cao)

- **Hiện tại:** khi chốt lead, FC chọn trạng thái hợp đồng là "Đang hiệu lực" hoặc "Chờ phát hành". Chọn "Đang hiệu lực" thì lead sang `ISSUED` ngay (`clients/lead-link/lead-convert.service.ts:66-67`, quyết định 21/12/2026). Nhưng khi chọn giai đoạn bằng tay, **chỉ người quản lý lead** mới được đưa lead vào `ISSUED` (`lead-update.rules.ts`).
- **Vì sao bất hợp lý:**
  - cùng một bước "phát hành", đi đường thẳng thì bị chặn, đi đường chốt thì được;
  - "Đã phát hành HĐ" là căn cứ của chuyển đổi và doanh số, nhưng lại chỉ dựa vào lời khai, không có số liệu của DLVN.
- **Đề xuất:**
  - chốt lead chỉ đưa tới `SUBMITTED`;
  - `ISSUED` chỉ đến từ file Success (LEAD-33) hoặc từ người quản lý lead xác nhận;
  - hoặc giữ lựa chọn của FC nhưng gắn nhãn "FC tự khai", để file Success sau đó xác nhận hoặc sửa lại.

### 3. Ghi lùi 7 ngày biến lần liên hệ trễ thành "Đúng hẹn" (Cao)

- **Hiện tại:** khi ghi nhận chăm sóc, FC chọn được thời điểm xảy ra lùi tối đa 7 ngày. Số ngày trễ tính bằng `lateDaysOf(lead.nextActionAt, occurredAt)`, tức theo **thời điểm FC tự khai** (`leads/care/care-log.service.ts:52`, `care-log.rules.ts:74`).
- **Vì sao bất hợp lý:** FC quên gọi 3 ngày, sau đó ghi lùi về đúng ngày hẹn là được chấm "Đúng hẹn". Mốc liên hệ đầu tiên và mốc liên hệ gần nhất cũng có thể bị ghi lùi theo, tùy cách lưu.
- **Đề xuất:** tính đúng hẹn hay trễ hẹn theo **lúc ghi vào hệ thống**. Ghi lùi vẫn được, nhưng hiện nhãn "ghi lùi N ngày" cho quản lý, và báo cáo tách riêng các lần ghi lùi.

### 4. Đổi trạng thái thay cho liên hệ (Cao)

> **Cập nhật 22/12/2026:** quyết định "Chu kỳ cập nhật lead" đã giải một phần. Nhắc "Quá hạn cập nhật" chỉ tính lần ghi nhận chăm sóc. Vòng thu hồi về kho và cột "chậm liên hệ" thì vẫn như mô tả dưới đây.

- **Hiện tại:**
  - Lead tự về kho khi không được chăm sóc quá `abandonDays` ngày. Mốc tính là thời điểm muộn nhất trong ba mốc: liên hệ gần nhất, `cared_at`, lúc được giao (`leads/assignment/lead-assignment.queries.ts:63-70`). `cared_at` được ghi mỗi khi người phụ trách đổi kết quả chăm sóc, nhu cầu, giai đoạn hoặc lịch hẹn (17/12/2026).
  - Báo cáo lead đếm "chưa liên hệ sau 12 giờ" là lead có `firstContactAt IS NULL AND interest IS NULL` (`leads/list/lead-tracking.queries.ts:10`).
- **Vì sao bất hợp lý:**
  - FC chỉ cần đổi Nhu cầu mỗi tháng một lần là giữ được lead mãi mà không gọi khách. Quy tắc trả lead về kho mất tác dụng.
  - Đặt một Nhu cầu bất kỳ là lead ra khỏi cột "chậm liên hệ", dù chưa có lần liên hệ nào.
- **Đề xuất:**
  - chỉ một lần **ghi nhận liên hệ** mới làm mới mốc tính quá hạn;
  - "chậm liên hệ" chỉ xét `firstContactAt`. Quyết định 20/12/2026 đã bắt lead rời "Mới" phải có lần liên hệ, nên điều kiện này giờ làm được.

### 9. Ba ngưỡng "chậm liên hệ" khác nhau (Trung bình)

- **Hiện tại:**
  - Báo cáo lead dùng 12 giờ, viết cứng trong code (`LATE_CONTACT_MS = 12 * 3_600_000`, `lead-tracking.queries.ts:7`).
  - Việc "Liên hệ khách trong N giờ" và nhắc `LEAD_DEADLINE_SOON` dùng `contactDeadlineHours` trong Cài đặt GA, mặc định 48 giờ (LEAD-29).
  - Chỉ tiêu trong spec 1.4: dưới 24 giờ, quá hạn khi hơn 48 giờ.
- **Vì sao bất hợp lý:** GA đặt hạn 24 giờ nhưng báo cáo vẫn đếm theo 12 giờ. FC chưa bị nhắc trễ mà đã nằm trong cột "chậm".
- **Đề xuất:** báo cáo đọc `contactDeadlineHours` của GA, hoặc GA có thêm một ngưỡng "chậm" riêng. Mọi nơi ghi rõ đang dùng ngưỡng nào.

### 8. Lý do chốt xịt (Trung bình)

- **Hiện tại:**
  - 10/12/2026: lý do chọn trong danh mục. 15/12/2026: bỏ hẳn. 20/12/2026: gõ tự do, bắt buộc trên form, **không bắt buộc ở API**.
  - Dòng trong file lead ghi "Chốt xịt" vẫn đưa lead về kho dù không có lý do.
- **Vì sao bất hợp lý:** GA không thống kê được vì sao mất khách, trong khi đây là dữ liệu để kèm cặp FC. Chữ gõ tự do thì không nhóm được.
- **Đề xuất:** một danh mục lý do ngắn do GA quản lý, cộng ô ghi thêm. Bắt buộc ở API với thao tác của người dùng; với file thì cho trống nhưng hiện cảnh báo.

---

## C. Vòng đời lead có chỗ kẹt

### 5. Lead "Không quan tâm" nằm mãi ở FC (Cao)

- **Hiện tại:**
  - Kết quả chăm sóc "Không quan tâm" thì lead sang Thất bại (`leads/shared/lead.rules.ts:98`).
  - Không về kho: từ 20/12/2026 chỉ "Chốt xịt" về kho (`lead-update.rules.ts:156-168`).
  - Vòng quét quá hạn **bỏ qua** lead có kết quả `NOT_INTERESTED` (`lead-assignment.queries.ts:68`).
  - Kho vẫn còn nhóm "Không quan tâm" (`lead-pool.constants.ts`), nhưng không còn đường nào đưa lead vào nhóm này (`releaseReason = 'NOT_INTERESTED'` không còn được ghi). Nhóm chỉ chứa lead từ trước 20/12.
- **Vì sao bất hợp lý:** lead "Không quan tâm" tích lại ở từng FC mãi mãi. Không ai chăm sóc lại sau vài tháng, dù trong bảo hiểm khách đổi ý theo hoàn cảnh là chuyện thường. Nhóm kho trên màn hình thì luôn trống, dễ gây hiểu nhầm.
- **Đề xuất:** PO chọn một trong hai:
  - (a) Sau N ngày (ví dụ 90), lead "Không quan tâm" về nhóm kho "Không quan tâm" để chăm sóc lại.
  - (b) Bỏ nhóm kho này đi, và tạo việc "Liên hệ lại sau N tháng" cho FC.

### 6. Hai trường "Không quan tâm" (Trung bình)

- **Hiện tại:**
  - Nhu cầu có giá trị "Không quan tâm", Kết quả chăm sóc cũng có giá trị "Không quan tâm".
  - Ghi nhận chăm sóc với kết quả "Từ chối" chỉ đặt **Nhu cầu** (`care-log.rules.ts:104`), nên giai đoạn không đổi.
  - Chọn **Kết quả** "Không quan tâm" thì lead sang Thất bại.
  - Không có ràng buộc nào giữa hai trường: một lead có thể mang Nhu cầu "Quan tâm nhân thọ" cùng Kết quả "Không quan tâm".
- **Vì sao bất hợp lý:** cùng là "khách từ chối", đi hai đường cho hai giai đoạn khác nhau. Báo cáo theo Nhu cầu và theo Kết quả cho hai con số khác nhau.
- **Đề xuất:** chọn một trường làm gốc. Ví dụ Kết quả "Không quan tâm" tự đặt Nhu cầu "Không quan tâm", và ngược lại. Hoặc bỏ giá trị "Không quan tâm" khỏi một trong hai danh sách.

### 7. Thất bại chọn tay = Chốt xịt = về kho, kể cả lead tự khai thác (Trung bình)

- **Hiện tại:**
  - Chọn tay giai đoạn "Thất bại" thì kết quả tự thành "Chốt xịt" (`lead-update.rules.ts`).
  - Sáng hôm sau mọi lead Chốt xịt về kho, **kể cả lead FC tự khai thác** (FC_OWN, 20/12/2026).
  - Trong khi đó, lead FC tự khai thác không được giao cho người khác khi người tạo còn làm (LEAD-9).
- **Vì sao bất hợp lý:**
  - khách FC tự tìm (người quen, giới thiệu) vào kho chung và có thể được giao cho FC khác, trái LEAD-9;
  - FC sẽ né bấm Thất bại để giữ khách, làm số "Thất bại" thấp hơn thực tế.
- **Đề xuất:** lead FC_OWN bị Chốt xịt thì ở lại với người tạo, hoặc để người tạo chọn "trả về kho" hay "giữ lại".

---

## D. Bàn giao khi người nghỉ

### 10. Hai đường nghỉ việc, hai kết quả (Cao)

- **Hiện tại:**
  - **Lưu trữ hoặc khóa tài khoản:** lead và khách vẫn đứng tên mã đại lý. Lead hiện trong nhóm kho "Của người đã nghỉ", Giám đốc được báo để giao lại (câu hỏi mở 12e).
  - **Xóa đại lý khỏi cây:** lead, khách, hợp đồng, hồ sơ và việc đang mở **chuyển hết cho Giám đốc** (09/12/2026).
- **Vì sao bất hợp lý:**
  - cùng một sự việc (FC nghỉ) mà dữ liệu đi hai ngả, tùy người thao tác bấm nút nào trước;
  - ở đường "xóa khỏi cây", Giám đốc thành **chủ sở hữu** hàng trăm khách. Điều này trái bài học 1.6: "ai sở hữu khách hàng phải tách bạch với ai được xem";
  - khách của người nghỉ không vào kho để chia lại cho FC khác chăm sóc;
  - với lead, việc mở của người nghỉ dồn vào danh sách việc của Giám đốc.
- **Đề xuất:** một quy trình "bàn giao khi nghỉ" chung cho cả hai đường:
  - lead về kho nhóm "Của người đã nghỉ";
  - khách vào danh sách "Khách chờ giao lại", Giám đốc hoặc Quản trị viên giao theo lô;
  - việc mở bị hủy, hoặc đi theo lead và khách tới người nhận mới.

---

## E. Quyền riêng tư và vai trò chưa nhất quán

### 11. Quản trị viên thấy số của khách, không thấy số của lead (Trung bình)

- **Hiện tại (15/12/2026):** Quản trị viên thấy liên hệ của mọi khách, nhưng không thấy liên hệ của lead.
- **Vì sao bất hợp lý:**
  - lead đã chốt thì liên kết với khách: cùng một người, mở trang khách thì thấy số, mở trang lead thì bị che;
  - Quản trị viên là người vận hành kho lead, giao lead và nhập file lead có cột số, nhưng sau khi nhập lại không thấy số mình vừa nhập. Họ không gọi xác minh được lead trùng hay lead lỗi.
- **Đề xuất:** PO chọn một trong hai:
  - (a) Quản trị viên thấy số của lead trong kho (chưa có người giữ), còn số của lead đã có người giữ vẫn bị che;
  - (b) Giữ như hiện nay, nhưng che cả số của khách đã liên kết với lead, cho nhất quán.

### 13. Quản lý tuyến sửa được lead (Thấp)

- **Hiện tại (15/12/2026):** BM và UM thấy **và sửa** lead của tuyến.
- **Vì sao đáng xem:** bài học từ PoC (spec 1.6) là "quản lý muốn kèm cặp chứ không sửa". Quản lý sửa thì lịch sử chăm sóc của FC lẫn với thao tác của quản lý, và báo cáo hoạt động của FC không còn sạch.
- **Đề xuất:** xác nhận lại với PO. Nếu vẫn cho sửa, hiện rõ "quản lý đã sửa" trên lead, và không tính các lần sửa đó vào số liệu của FC.

### 20. Cấp AD trên cây (Thấp)

- **Hiện tại:** cây có cấp AD (Quản trị viên) ngay dưới SUM. Quy tắc "quản lý cấp cao hơn" cho phép BM, UM, FC đứng dưới AD.
- **Vì sao đáng xem:** Quản trị viên là thư ký. Nếu có đại lý đứng dưới AD, Quản trị viên thành quản lý tuyến của nhóm đó: nhận thông báo hoạt động và được tính số của đội. Theo mô tả vai trò, điều này có lẽ không phải ý định.
- **Đề xuất:** PO xác nhận có cho ai đứng dưới AD không. Nếu không, chặn bằng một mã lỗi riêng.

### 22. Quản trị viên và AI (Thấp)

> **Đính chính 22/12/2026:** phần đọc dữ liệu CRM không mâu thuẫn. Quyết định 04/12/2026 đã cho Quản trị viên đọc như Giám đốc, thay quyết định cũ. Chỉ còn cần rà việc AI tự làm.

- **Mâu thuẫn:** `readsCrm` trong `ai/shared/ai.access.ts` (code 04/12/2026) cho Quản trị viên đọc dữ liệu CRM qua AI. Nhưng quyết định 7f lại ghi Quản trị viên bị từ chối việc AI tự làm (`ai_agent_unavailable`).
- **Đề xuất:** sửa cho khớp một bên.

---

## F. Khách hàng và hợp đồng

### 14. Mã khách hàng bắt buộc khi thêm tay (Cao)

- **Hiện tại (07/12/2026, CLAUDE.md quy tắc 6):** thêm tay Bên mua BH bắt buộc nhập Mã khách hàng 10 số. Chốt lead cũng phải có mã này.
- **Vì sao bất hợp lý:** spec 1.2 điểm 5 nêu đúng vấn đề cần giải: "Không phải khách hàng nào cũng đã có trong file Success khi FC cần chăm sóc: FC cần tự nhập khách hàng và hợp đồng". Khách chưa có trên Success thì chưa có mã, nên FC không nhập được. Với khách vừa nộp hồ sơ, chưa chắc FC đã biết mã.
- **Đề xuất:** cho phép khách "chưa có mã", hiện nhãn "Chờ mã Success". Lần nhập file Success sau sẽ ghép theo số HĐ hoặc số hồ sơ, rồi điền mã. Khi đã có mã thì vẫn không xóa được như hiện nay.

### 15. Hồ sơ bị "Từ chối" tính là "mất hiệu lực" (Cao)

- **Hiện tại:** "Mất hiệu lực, Hủy, Chấm dứt, **Từ chối**, Thanh lý" đều tính là mất hiệu lực (`isLapsedStatus`, 21/12/2026). Lead chốt với "Chờ phát hành" mang kết quả "Đã chốt" ở giai đoạn `SUBMITTED`.
- **Vì sao bất hợp lý:**
  - hồ sơ bị DLVN từ chối thẩm định thì chưa bao giờ có hiệu lực, nhưng vẫn vào tab "Có HĐ mất hiệu lực", lẫn với hợp đồng từng có hiệu lực rồi mất. Cách chăm sóc hai nhóm này khác hẳn nhau;
  - lead vẫn "Đã chốt" và không quay lại pipeline. Báo cáo chuyển đổi đếm nó là thành công.
- **Đề xuất:**
  - "Từ chối" và "Hoãn" của hồ sơ thì đưa lead về "Đã tư vấn" hoặc "Thất bại", và báo FC;
  - tab "mất hiệu lực" chỉ gồm hợp đồng đã từng có hiệu lực.
  - Đây là quy tắc bảo hiểm, cần PO quyết.

### 16. "Chờ phát hành" không có hạn (Thấp)

- **Hiện tại:** lead chốt với "Chờ phát hành" nằm ở `SUBMITTED` cho tới khi file Success cập nhật.
- **Vì sao đáng xem:** nếu FC không nhập file Success, lead nằm đó mãi và không ai được nhắc.
- **Đề xuất:** quá N ngày (ví dụ 30) mà chưa phát hành thì tạo việc cho FC, kèm tín hiệu cho quản lý.

---

## G. Nhập file

### 17. File lớn ghi một phần khi lỗi (Trung bình)

- **Hiện tại:**
  - File dưới 2.000 dòng ghi trong một giao dịch: lỗi thì không ghi gì.
  - File từ 2.000 dòng ghi theo lô 500 dòng. Lô lỗi hoặc lần ghi đứng 10 phút thì dừng (`import_interrupted`), và **không chạy tiếp được**. Dữ liệu đã ghi ở lô trước vẫn nằm lại.
- **Vì sao bất hợp lý:** cùng một thao tác, kết quả khi lỗi lại khác nhau tùy số dòng. Người nhập không biết phần nào đã vào. File đại lý và file hoạt động thì không xóa được.
- **Đề xuất:** cho chạy tiếp từ lô lỗi. Hoặc khi ghi theo lô bị lỗi, tự xóa những gì lần nhập đó đã ghi (có sẵn cơ chế xóa dữ liệu một lần nhập cho lead và khách).

### 18. File hoạt động không qua duyệt (Trung bình)

- **Hiện tại:** chỉ file lead và file khách của nhân viên phải gửi duyệt (11/12/2026). File hoạt động 07_Activities không phải duyệt và không xóa được.
- **Vì sao bất hợp lý:** báo cáo R2 (hoạt động đại lý) dựa trên file này. Một file sai, hoặc cố ý làm đẹp, đi thẳng vào báo cáo và không gỡ ra được.
- **Đề xuất:** cho file hoạt động vào luồng duyệt, và cho xóa dữ liệu của một lần nhập hoạt động. Cần kiểm thêm: hiện ai được nhập file này.

### 19. Mã sản phẩm "khác danh mục" chỉ được Bỏ qua (Thấp)

- **Hiện tại:** yêu cầu loại `DIFFERENT` (file ghi khác tên, loại hoặc vai trò so với danh mục) chỉ có lựa chọn Bỏ qua.
- **Vì sao đáng xem:** nếu danh mục sai và file đúng, người duyệt không sửa được từ hàng chờ. Họ phải sang danh mục sửa tay, và chỉ Giám đốc làm được.
- **Đề xuất:** thêm lựa chọn "Cập nhật danh mục theo file". Lựa chọn này phụ thuộc cách giải điểm 1.

---

## H. Thông báo

### 23. Thông báo hoạt động đội đổ về Giám đốc (Thấp)

- **Hiện tại:** mọi cấp trên trên cây, cộng Giám đốc và Quản trị viên, nhận thông báo hoạt động của mọi FC (16/12/2026). Thông báo được gộp theo người, loại và ngày.
- **Vì sao đáng xem:** GA vài trăm FC, mỗi FC có vài loại hoạt động mỗi ngày, nên Giám đốc có thể nhận hàng trăm thông báo mỗi ngày. Thông báo quan trọng (yêu cầu chờ duyệt, file chờ duyệt) dễ bị chìm.
- **Đề xuất:** Giám đốc và Quản trị viên nhận một bản tóm tắt theo ngày thay cho từng thông báo. Hoặc chỉ cấp trên trực tiếp nhận ngay, cấp cao hơn nhận bản tóm tắt.

---

## Nên làm gì tiếp

1. **Đưa các điểm 1, 2, 3, 4, 5, 10, 14, 15 cho PO quyết trước** (đã ghi vào `open-questions.md`, câu N1-N8). Các điểm này ảnh hưởng tới phân tách GA, độ tin của báo cáo, hoặc làm dữ liệu kẹt lại.
2. Điểm nào PO chốt thì ghi vào `docs/decisions.md` rồi làm theo lát dọc (schema, service, API, giao diện, test).
3. Điểm nào chưa chốt thì thêm vào `docs/open-questions.md`.
4. Các điểm 1, 3, 4, 9, 21 sửa nhỏ và ít phụ thuộc quy tắc bảo hiểm, làm được ngay khi PO đồng ý.
