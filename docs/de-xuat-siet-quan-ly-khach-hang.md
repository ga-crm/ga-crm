# Siết chặt nghiệp vụ quản lý khách hàng: lỗ hổng và tính năng cần thêm

**Ngày:** 22/12/2026, theo code ở commit `464e125`. Mọi lỗ hổng dưới đây đã đọc tận code nhưng chưa chạy thử trên app, đường dẫn tính từ `backend/src/modules/`. Đây là đề xuất để chủ dự án quyết, chưa sửa code.

**Đã chốt ngày 22/12/2026**, các phần dưới đã viết theo:

- Một khách có thể có nhiều người phụ trách, ngang quyền nhau.
- Giao khách trong CRM thì người nhận thấy hợp đồng ngay, FC đang phụ trách vẫn quản lý khách đó.
- FC nghỉ thì khách về mục "Phân công lại khách hàng" để Giám đốc GA và Quản trị viên giao cho người khác.

Tài liệu liên quan: [danh-gia-logic-nghiep-vu.md](danh-gia-logic-nghiep-vu.md) (23 điểm, thiên về lead) và [nghien-cuu-domain-ban-bao-hiem.md](nghien-cuu-domain-ban-bao-hiem.md) (mục P1, P3 trùng với F2, F6 ở đây).

## 1. Kết luận

**Phần lead đã khá chặt, phần khách hàng thì chưa.** Lead có người giữ, hạn liên hệ, chu kỳ chăm sóc, kho thu hồi và cảnh báo cho quản lý. Khi lead chốt thành khách, gần như toàn bộ các lớp kiểm soát đó biến mất.

| Câu hỏi quản lý | Lead | Khách hàng |
|---|---|---|
| Ai chịu trách nhiệm? | Một người giữ | Có thể nhiều người, không thấy ai đang làm gì |
| Bao lâu phải liên hệ một lần? | Chu kỳ theo Kết quả chăm sóc (22/12/2026) | Không có |
| Lần liên hệ có kết quả và hẹn lại không? | Bắt buộc | Chỉ một ô ghi chú, kết quả gõ tự do |
| Quá hạn thì ai biết? | FC và quản lý tuyến | Không ai |
| FC bỏ bê thì sao? | Lead tự về kho | Không có gì xảy ra |
| FC nghỉ thì sao? | Vào nhóm kho riêng, giao lại trọn vẹn | Chỉ có một dòng nhắc, giao lại không trọn vẹn |

## 2. Lỗ hổng, xếp theo mức độ

### Cao

**H1. Giao khách cho FC mới nhưng hợp đồng không đi theo.** Phân công khách chỉ đổi liên kết `MANUAL`, đại lý trên hợp đồng giữ nguyên (ASG-3, `clients/assignment/client-assignment.service.ts`). Ví dụ FC A nghỉ, Giám đốc giao khách cho FC B:

- B thấy khách nhưng **không thấy hợp đồng** của khách, vì hợp đồng chỉ hiện cho đại lý có tên trên hợp đồng (`policiesSeen`, `clients/shared/client.queries.ts:40`).
- B nhận thông báo "khách đến hạn phí", bấm vào thì không thấy khách đó trong danh sách, vì tab này cũng lọc theo `policiesSeen`.
- B nhập file Success của khách đó thì bị từ chối `policy_of_other_agent`, vì A vẫn đứng trên hợp đồng (`heldByOthers`, `clients/success-import/policy-plan.rules.ts:89`).
- A vẫn được tính là người sở hữu, nên dòng nhắc "Người đã nghỉ còn N khách" không giảm dù đã giao xong.

**H2. Khách có nhiều người phụ trách nhưng họ không phối hợp được với nhau.** `ownerAgentCodes` là một danh sách, cộng dồn từ hợp đồng, hồ sơ, lead, file nhập và phân công tay (`clients/shared/client-links.rules.ts`). Mỗi người trong danh sách đều sửa được khách, thấy số điện thoại và nhận thông báo. Báo cáo chăm sóc R7 đếm khách đó cho từng người. Giữ nhiều người là đúng ý chủ dự án. Lỗ hổng nằm ở chỗ một lời nhắc gửi cho tất cả mà không ai biết người kia đã xử lý chưa, nên khách có thể bị gọi trùng hoặc không ai gọi.

**H3. Hợp đồng quá hạn đóng phí biến mất đúng lúc rủi ro nhất.** Tín hiệu "Đến hạn phí" chỉ bật khi ngày đến hạn từ hôm nay trở đi (`clients/care/care-signals.rules.ts`). Qua ngày đó, nếu file Success không ghi phí chưa đóng hoặc nợ APL, hợp đồng rời cả tab "Đến hạn phí" lẫn tab "Nợ phí / APL". Ngày hết gia hạn (`graceEndDate`) đã lưu nhưng không quy tắc nào dùng.

**H4. Hợp đồng nợ phí, vay đóng phí hoặc mất hiệu lực không báo cho ai.** Vòng nhắc buổi sáng chỉ báo hai việc: phí đến hạn trong 7 ngày và sinh nhật trong 3 ngày (`work/reminders/care-signals.service.ts`). Các tín hiệu còn lại chỉ thấy khi có người tự mở danh sách. Quản lý không nhận cảnh báo nào về khách. Nếu FC đã nghỉ thì thông báo không tới ai, vì chỉ gửi cho tài khoản đang hoạt động.

**H5. FC có thể xóa hoặc ghi đè số điện thoại của khách, và không tìm lại được số cũ.** Lịch sử chỉ lưu `**********` cho cả giá trị cũ lẫn mới (`clients/profile/client-profile.service.ts`, hàm `write`). Người sắp nghỉ có thể sửa hàng loạt số. Giám đốc biết là có thay đổi nhưng chỉ còn cách khôi phục từ bản sao lưu.

### Trung bình

**H6. Không có chuẩn chăm sóc cho khách.** Bản ghi khách không có ngày liên hệ gần nhất, chu kỳ hay hẹn lần sau. Không lọc được "khách lâu chưa ai liên hệ". Liên hệ với khách còn ghi lùi được về bất kỳ ngày nào (`clients/care/client-notes.service.ts`), trong khi lead giới hạn 7 ngày.

**H7. Quản lý không giao được việc trên khách cho FC.**

- Giám đốc tạo việc trên khách thì việc đứng tên Giám đốc, không phải FC phụ trách (`agentCode: actor.agentCode ?? ...`, `work/tasks/tasks.service.ts`).
- BM và UM không tạo được, vì chỉ được xem khách của tuyến.
- Cả hai chỉ có thể để lại góp ý, mà góp ý không có hạn và không có trạng thái "đã xử lý".

**H8. Hồ sơ YCBH chờ hoặc bị hủy không quay lại quy trình.** Hồ sơ "Đang chờ Bổ sung thông tin" hay "Đã hủy" không có danh sách, không có cảnh báo. File Success chỉ đẩy lead tiến, không bao giờ lùi (`stageFromSuccess`, `clients/lead-link/lead-link.rules.ts`), nên lead có hồ sơ đã hủy vẫn là "Đã chốt".

**H9. Trạng thái hợp đồng do FC tự khai lẫn với dữ liệu Success.** FC sửa được trạng thái, ngày đến hạn, phí chưa đóng của cả hợp đồng đến từ Success, trạng thái là chữ tự do (`clients/policies/policy-update.service.ts`). Đổi "Mất hiệu lực" thành "Đang hiệu lực" là hợp đồng rời khỏi tab cảnh báo.

**H10. Người đọc không biết dữ liệu cũ hay mới.** `lastSeenAt` được ghi khi nhập file nhưng không hiện ở danh sách hay trang khách. FC có thể gọi nhắc phí một khách đã đóng.

**H11. Khách được giới thiệu không thành lead.** Giới thiệu là bảng riêng, kết quả "Thành công" và số phí do FC tự nhập, không nối với lead hay hợp đồng nào (`clients/records/`).

### Cần hỏi thêm

**H12. Khách hàng không có trường đồng ý liên hệ**, chỉ lead có. Cần Pháp chế cho biết có bắt buộc khi liên hệ để bán thêm không.

**H13. Hệ thống ghi "tiền khi ký" (`SIGNING_CASH`) cho khách.** Cần Pháp chế DLVN xác nhận việc này có được phép và có nên lưu không.

## 3. Tính năng cần thêm

| Đợt | Tính năng | Lấp lỗ hổng | Cỡ |
|---|---|---|---|
| 1 | F1. Giao khách kèm hợp đồng và mục "Phân công lại khách hàng" | H1, H2 | Lớn |
| 1 | F2. Danh sách "Giữ hợp đồng" | H3, H4 | Vừa |
| 1 | F3. Cảnh báo leo thang và giao việc cho FC | H4, H7 | Vừa |
| 1 | F4. Giữ lại số liên hệ cũ | H5 | Nhỏ |
| 2 | F5. Chu kỳ chăm sóc khách hàng | H6 | Vừa |
| 2 | F6. Theo dõi hồ sơ đang chờ | H8 | Vừa |
| 2 | F7. Nhãn "FC khai" và "Success xác nhận" | H9, H10 | Vừa |
| 3 | F8. Giới thiệu tạo ra lead | H11 | Nhỏ |
| 3 | F9. Bảng điều hành khách hàng | Tổng hợp | Vừa |

### Đợt 1: chặn mất khách, mất hợp đồng

**F1. Giao khách kèm hợp đồng và mục "Phân công lại khách hàng"**

Đã chốt:

- **Giao thêm người, không thay người.** Giám đốc hoặc Quản trị viên giao khách cho FC B thì B thấy khách và hợp đồng của khách ngay. FC A đang phụ trách vẫn quản lý khách đó.
- **Giám đốc và Quản trị viên** luôn thấy mọi khách của GA và người đang phụ trách từng khách. Phần này app đã có.
- **FC nghỉ:** khách của họ vào mục "Phân công lại khách hàng". Chỉ Giám đốc và Quản trị viên thấy mục này. Họ chọn khách, chọn người nhận và giao.

Đề xuất chi tiết, chờ duyệt:

- Mục mới nằm cạnh "Khách hàng" trên thanh bên, có số đếm, giống màn hình "Lead chưa phân công". Lọc theo người đã nghỉ, giao được nhiều khách một lần.
- Khách còn người khác phụ trách vẫn hiện trong mục, có ghi "Còn FC ... phụ trách", để người điều phối chọn giao thêm hay để nguyên.
- Khóa, lưu trữ tài khoản hay xóa khỏi cây đại lý đều đưa khách về mục này. Giám đốc không còn tự động đứng tên khách.
- Người đã nghỉ hết là người phụ trách khi khách được giao lại, hoặc khi người điều phối chọn để nguyên. Lịch sử vẫn ghi họ từng phụ trách.
- Việc đang mở của người nghỉ trên khách đi theo người nhận.
- Trên hợp đồng ghi rõ hai vai: "Đại lý phục vụ theo Success" và "Người phụ trách trong GA". Giao khách không đổi tên đại lý theo Success, và người nhận nhập được file Success của khách đó.
- Nhắc việc gửi cho mọi người phụ trách. Một người bấm "Tôi xử lý" hoặc đã liên hệ khách thì tính cho tất cả.
- Báo cáo theo FC vẫn đếm khách cho từng người. Tổng của tuyến và của GA chỉ đếm mỗi khách một lần.

**F2. Danh sách "Giữ hợp đồng"**

- Gom hợp đồng theo ba nhóm: sắp đến hạn, đã quá hạn, mất hiệu lực. Xếp theo ngày, hiện số ngày đã quá hạn hoặc còn lại.
- Hợp đồng chỉ rời danh sách khi file Success ghi đã đóng phí, hoặc FC ghi kết quả xử lý.
- Kết quả chọn từ danh sách: đã đóng, hẹn đóng ngày, muốn hủy, không liên lạc được.

**F3. Cảnh báo leo thang và giao việc**

- Cả nhóm phụ trách được báo trước. Quá N ngày chưa ai xử lý thì báo UM của từng người, thêm M ngày thì báo BM và Giám đốc. GA tự đặt N và M.
- Quản lý giao việc trên khách cho một FC cụ thể trong nhóm phụ trách, có hạn và trạng thái. Quản lý thấy việc đã xong hay quá hạn.
- Mọi người phụ trách đều đã nghỉ thì cảnh báo chuyển thẳng lên cấp trên.

**F4. Giữ lại số liên hệ cũ**

- Khi số bị sửa hoặc xóa, lưu số cũ dạng mã hóa. Chỉ Giám đốc xem lại và khôi phục được, có audit.
- Cảnh báo Giám đốc khi một người sửa liên hệ của nhiều khách trong một ngày.

### Đợt 2: chăm sóc có chuẩn, số liệu tin được

**F5. Chu kỳ chăm sóc khách hàng.** Dùng lại form "Ghi nhận chăm sóc" của lead: cách liên hệ, kết quả, hẹn lần sau. GA đặt chu kỳ theo hạng khách. Có tab "Lâu chưa liên hệ". Giới hạn ghi lùi giống lead.

**F6. Theo dõi hồ sơ đang chờ.** Danh sách hồ sơ theo tình trạng và số ngày chờ. Hồ sơ cần bổ sung thông tin thì tạo việc cho FC. Hồ sơ bị hủy thì báo FC và quản lý, lead rời "Đã chốt" (chuyển về đâu là câu N8).

**F7. Nhãn nguồn dữ liệu.** Mỗi hợp đồng hiện "FC khai" hoặc "Success xác nhận ngày dd/mm". FC không sửa được trạng thái, phí và ngày đến hạn đã có từ Success, chỉ gửi báo sai. Báo cáo tách riêng số đã xác nhận.

### Đợt 3: khai thác và điều hành

**F8. Giới thiệu tạo ra lead.** Thêm người được giới thiệu thì tạo lead nguồn "Giới thiệu". Kết quả và số phí lấy từ lead và hợp đồng thật.

**F9. Bảng điều hành khách hàng.** Theo từng FC và từng tuyến: số khách, khách chưa liên hệ đúng chu kỳ, hợp đồng quá hạn phí, hợp đồng mới mất hiệu lực trong tháng, khách chờ phân công lại. Bấm số mở đúng danh sách.

## 4. Quy trình sau khi siết

```mermaid
flowchart TD
    A["Lead chốt / nhập file / thêm tay"] --> B["Khách có một hoặc nhiều<br/>người phụ trách"]
    B --> C["Chăm sóc theo chu kỳ:<br/>kết quả + hẹn lần sau"]
    C -->|"Đúng hạn"| C
    B --> D["Hợp đồng đến hạn phí"]
    D --> E["Danh sách Giữ hợp đồng"]
    C -->|"Quá chu kỳ"| F["Báo cả nhóm phụ trách"]
    E -->|"Chưa xử lý"| F
    F -->|"Quá N ngày"| G["Báo UM, giao việc cho FC"]
    G -->|"Thêm M ngày"| H["Báo BM và Giám đốc"]
    H --> I["Giám đốc / Quản trị viên<br/>giao khách kèm hợp đồng"]
    J["FC nghỉ"] --> K["Mục Phân công lại khách hàng"]
    K --> I
    I -->|"Người nhận thấy ngay<br/>khách và hợp đồng"| B
```

## 5. Cần chủ dự án quyết trước khi làm

| # | Câu hỏi | Đề xuất | Chặn |
|---|---|---|---|
| Q1 | Mỗi khách có đúng một người phụ trách chính không? | **Đã chốt 22/12/2026: không, giữ nhiều người** như quyết định 06/12/2026 | Không còn |
| Q2 | Giao khách trong CRM thì người nhận có được thấy hợp đồng ngay không, hay chờ DLVN đổi đại lý phục vụ trên Success? | **Đã chốt 22/12/2026: thấy ngay** | Không còn |
| Q3 | Bao nhiêu ngày thì báo UM, bao nhiêu ngày thì báo Giám đốc? | GA tự đặt | F3 |
| Q4 | Ngày đến hạn phí trong file Success là kỳ kế tiếp hay kỳ chưa đóng cũ nhất? (hỏi DLVN) | Chưa rõ thì chỉ hiện số ngày, không tự kết luận mất hiệu lực | F2 |
| Q5 | Chu kỳ chăm sóc đặt theo hạng khách hay theo thứ khác? | Theo hạng khách | F5 |
| Q6 | FC có còn được sửa trạng thái hợp đồng đã có từ Success không? | Không | F7 |

**Nên làm trước:** F4 vì nhỏ và không vướng câu hỏi nào. Sau đó F1, đã đủ quyết định để làm, vì F2, F3 và F5 đều dùng quy tắc "một người xử lý thì tính cho cả nhóm".
