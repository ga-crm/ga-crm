# Nghiên cứu domain bán bảo hiểm nhân thọ qua tổng đại lý

Tài liệu nghiên cứu, lập ngày 25/11/2026. Mục đích: hiểu việc bán bảo hiểm nhân thọ của một tổng đại lý (GA) để biết GA CRM nên làm gì tiếp, với trọng tâm là đưa đúng dữ liệu tới người bán thật nhanh.

Đây **không phải** quyết định. Mọi quy tắc nghiệp vụ nêu ở đây là đề xuất kèm nguồn, chờ Product Owner duyệt (CLAUDE.md: không tự đặt quy tắc bảo hiểm). Tài liệu không thay đổi `HANDOFF.md`, `ROADMAP.md` hay `viec-con-lai.md`.

Cách ghi nguồn trong tài liệu:

| Ký hiệu | Nghĩa |
|---|---|
| [N1], [N2]... | Nguồn trên web, danh sách ở mục 8 |
| LEAD-29, CUS-14... | Mã quy tắc của đặc tả v2.1 (`docs/requirements/rules/`) |
| `đường/dẫn.ts:dòng` | Mã nguồn của repo tại ngày lập tài liệu |
| [Giả thuyết] | Chưa có nguồn hoặc chưa đo, cần kiểm chứng trước khi dựa vào |

## 0. Tóm tắt cho chủ dự án

**Bối cảnh thị trường đã đổi.** Phí khai thác mới bảo hiểm nhân thọ giảm 44,5% năm 2023 và vẫn giảm 10,6% trong 9 tháng đầu 2026 [N31][N32]. Hoa hồng cộng thưởng năm đầu giảm từ hơn 100% xuống khoảng 60% phí năm đầu, nên các đơn vị đại lý chuyển trọng tâm từ tuyển dụng sang **giữ hợp đồng và phí tái tục** [N33]. Tỉ lệ duy trì hợp đồng năm hai (K2) là chỉ số DLVN đã đưa vào app của đại lý [N5].

**DLVN đã cho đại lý một công cụ cá nhân khá đủ.** App Daiichi Success có quản lý khách hiện hữu và khách tiềm năng, nhắc phí, báo cáo K2, thi đua, thu nhập, nộp hồ sơ điện tử [N5][N6]. GA CRM vì vậy không nên làm lại một "Success thứ hai" cho từng FC. Giá trị riêng của GA CRM nằm ở bốn chỗ Success không làm được:

1. Lead của GA (do Marketing mua và chia) và đo nguồn nào ra hợp đồng.
2. Quản lý kèm cặp cả tuyến trên cùng một dữ liệu.
3. Dữ liệu ở lại với GA khi FC nghỉ.
4. Gộp dữ liệu Success của mọi đại lý thành việc cần làm hằng ngày.

**Năm việc nên làm trước** (chi tiết ở mục 5):

1. **Danh sách "Giữ hợp đồng"**: phí đến hạn, quá hạn, mất hiệu lực, sắp theo ngày, kèm số ngày còn lại trong thời gian gia hạn 60 ngày và thời hạn khôi phục 2 năm [N13][N14]. Cần sửa cách tính tín hiệu khách hàng (D4) trước, vì hiện danh sách không sắp được theo ngày đến hạn.
2. **Ghi rõ dữ liệu Success "tính đến ngày nào"** ở mọi nơi FC đọc phí và hợp đồng. Việc nhỏ, nhưng tránh gọi nhắc phí sai người.
3. **Danh sách "Hồ sơ đang chờ"** từ bảng `applications`: hồ sơ YCBH chưa phát hành, chờ bổ sung gì, đã chờ bao lâu.
4. **Báo lead mới ra ngoài app** (PWA, web push) và đo thời gian tới liên hệ đầu tiên theo phút. Nghiên cứu về tốc độ phản hồi lead cho thấy khả năng chuyển đổi giảm mạnh ngay trong 30 phút đầu [N35][N36], trong khi CRM hiện chỉ có hạn 48 giờ và báo trong app.
5. **Đo và sửa đường truy xuất dữ liệu trước khi thêm màn hình**: dựng bộ dữ liệu cỡ đặc tả, chạy `EXPLAIN`, rồi sửa thứ tự sắp danh sách lead (D2, D3) và cách tính tín hiệu khách hàng (D4).

**Câu hỏi chặn lớn nhất** không phải kỹ thuật: dữ liệu khách hàng thuộc về ai. Hợp đồng đại lý của AIA ghi mọi dữ liệu khách hàng là tài sản duy nhất của công ty bảo hiểm [N7]; hợp đồng của DLVN không công khai. Thêm vào đó, từ 01/01/2026 lịch sử giao dịch bảo hiểm là dữ liệu cá nhân nhạy cảm [N21]. Cần DLVN và pháp chế trả lời trước go-live (mục 6, câu 1, 7).

## 1. Domain: tổng đại lý bán bảo hiểm nhân thọ như thế nào

### 1.1 Tổng đại lý và các bên

- **GA là doanh nghiệp độc lập**, ký hợp đồng tổng đại lý với công ty bảo hiểm (thường 1-3 năm), được trả hoa hồng và phí quản lý đại lý. Prudential mở mô hình năm 2003; AIA, Dai-ichi, Hanwha, Generali làm theo [N1][N2].
- **DLVN mở văn phòng tổng đại lý** bằng công ty riêng, ví dụ một văn phòng tổng đại lý khai trương tại TP.HCM tháng 02/2023 [N57]. Cuối 2025 DLVN báo "hơn 200 văn phòng và tổng đại lý" và 5,2 triệu khách hàng [N4]. Từ 2026 công ty viết tên là "Daiichi Life Việt Nam".
- **Công ty bảo hiểm chịu trách nhiệm về đại lý**: quản lý, đào tạo, và vẫn bị ràng buộc bởi hợp đồng đại lý thu xếp (Luật KDBH 2022 Điều 128) [N3].
- **Một đại lý nhân thọ chỉ làm cho một công ty nhân thọ** từ 2026 (Điều 127 sửa bởi Luật 139/2025/QH15) [N18][N19].
- **Tổ chức đại lý** phải có ít nhất 3 nhân viên đại lý, quy trình giám sát, và hệ thống công nghệ cho thông tin hợp đồng chính xác (Nghị định 46/2023) [N55].

### 1.2 Hệ thống DLVN mà đại lý đang dùng

| Hệ thống | Cho ai | Có gì | Nguồn |
|---|---|---|---|
| **Daiichi Success** (D-Success), từ 19/09/2022 | Tư vấn tài chính, quản lý | Khách hiện hữu và khách tiềm năng, tình trạng hồ sơ YCBH và bồi thường, nhắc phí đến hạn, báo cáo K2 / K2+, thi đua, thu nhập, báo cáo hằng ngày, tuyển dụng; quản lý xem đội, duyệt ứng viên; nộp hồ sơ điện tử | [N5][N6] |
| **AD-Portal** | Đại lý | Tra kết quả kinh doanh và hợp đồng. Một trang thứ ba ghi nó theo dõi IP, FYP, RYP, K2 / K2+ [Giả thuyết] | [N58] |
| **Daiichi Connect** | Khách hàng | Hợp đồng điện tử, đóng phí, bồi thường, thay đổi hợp đồng, yêu cầu khôi phục, thông tin đại lý phục vụ | [N15] |

Điều này quan trọng cho định vị sản phẩm. Success là công cụ của **từng đại lý trên dữ liệu của DLVN**. GA CRM là công cụ của **GA trên dữ liệu của GA** (lead, chiến dịch, ghi chú, kèm cặp), cộng một bản sao dữ liệu Success để làm việc. Đặc tả mô tả Success là "không có API" và đại lý xuất Excel (mục 1.1); nguồn công khai không cho biết DLVN có cung cấp luồng dữ liệu cho GA hay không.

### 1.3 Cấp bậc và thước đo

**Cấp bậc.** DLVN không công bố thang cấp bậc và ngưỡng thăng cấp, chỉ nói có "lộ trình thăng tiến công khai, minh bạch" [N59]. Hợp đồng đại lý của Generali công bố một thang tương tự: Tiền Trưởng Nhóm, UM, SUM, BM (Trưởng Ban), SBM. Công ty tự quyết thăng và giáng cấp; đại lý và quản lý phải đạt "tỷ lệ hoạt động, tỷ lệ duy trì hợp đồng bảo hiểm, tuyển dụng" [N8]. Thang FC → UM → BM → GAD trong đặc tả (mục 00) là của GA, không phải số liệu công khai của DLVN.

**Thước đo.**

| Thước đo | Nghĩa | Nguồn | Trong CRM |
|---|---|---|---|
| FYP | Phí năm đầu (sản phẩm chính và bổ trợ, không gồm phí đóng thêm) | [N9] | Không có |
| AFYP / APE | FYP quy năm | [N9], đặc tả mục 00 | `applications.ape_vnd`, `leads.value_vnd`; dùng trong R3, R5 |
| FYC, RYP | Hoa hồng năm đầu; phí tái tục | [N9] | Ngoài phạm vi (đặc tả 1.5: không tính hoa hồng) |
| K2 / K2+ | "Tỷ lệ thu phí năm hai trở lên", theo chữ của DLVN; công thức chính xác chưa công bố | [N5] | Không có |
| Tỉ lệ duy trì | Khoảng 75-80% năm 2-3 và 85-90% về sau (ước tính ngành 2019); trên 80% được coi là "lý tưởng" | [N10][N11] | Không có |
| Tỉ lệ đại lý hoạt động | Định nghĩa của DLVN chưa tìm thấy | [Giả thuyết] | Đặc tả 1.4 có "FC hoạt động hằng tuần" nhưng là dùng app, không phải bán hàng |
| Số hợp đồng, số hồ sơ | | | Đếm được từ `applications` |

**Thu hồi hoa hồng.** Hợp đồng đại lý của AIA buộc đại lý hoàn lại mọi thù lao khi phí được hoàn hoặc hợp đồng bị hủy "với bất kỳ lý do nào", và coi hợp đồng mới trong vòng một năm trước hoặc sau một lần hủy là thay thế [N7]. Generali và Bảo Việt có điều khoản tương tự [N8][N60]. Quy định của DLVN chưa công khai. Hệ quả: hợp đồng mới phát hành trong thời gian cân nhắc 21 ngày, và hợp đồng năm đầu bỏ phí, là rủi ro tiền thật của FC và GA.

### 1.4 Chu trình bán và các mốc thời gian

| Bước | Việc của FC | Mốc thời gian, quy tắc | Nguồn | CRM hiện có |
|---|---|---|---|---|
| Tìm khách, hẹn | Gọi, nhắn Zalo, hội thảo | Gọi quảng cáo cần đồng ý trước, kiểm tra danh sách không nhận cuộc gọi quảng cáo (DNC), tối đa 1 cuộc mỗi 24 giờ, 08:00-17:00 (Nghị định 91/2020) | [N27][N28] | Lead, liên hệ, đồng ý liên hệ (PDP-5); LEAD-26 chưa làm |
| Gặp, phân tích nhu cầu | Khảo sát tài chính | Bảng câu hỏi năng lực tài chính bắt buộc với sản phẩm hỗn hợp, liên kết, hưu trí; thêm khẩu vị rủi ro với liên kết đơn vị; chỉ tư vấn sản phẩm phù hợp (Thông tư 67/2023 Điều 30, từ 01/07/2024) | [N16] | Giai đoạn `MET`; không lưu bảng câu hỏi (nằm ở hệ thống DLVN) |
| Bảng minh họa | Trình bày giải pháp | Do công ty lập, khách ký, ghi tên đại lý và số chứng chỉ (Điều 29); đại lý không tự làm tài liệu bán hàng | [N16][N61] | Giai đoạn `PROPOSAL` |
| Nộp HSYCBH | Nộp hồ sơ điện tử | Ghi âm khi khách ký hồ sơ sản phẩm liên kết đầu tư (Điều 53), lưu ít nhất 5 năm | [N17][N61] | Giai đoạn `SUBMITTED`, `applications` |
| Thẩm định | Bổ sung giấy tờ, khám sức khỏe | Thời gian xử lý và hạn bổ sung chưa tìm thấy nguồn công khai | [Giả thuyết] | Tình trạng hồ sơ (CUS-13) nhưng không có danh sách theo dõi |
| Phát hành, bàn giao | Giao hợp đồng | Bộ hợp đồng gồm hồ sơ, báo cáo đánh giá năng lực tài chính, bảng minh họa; có hợp đồng điện tử | [N15] | `ISSUED`, `applications.issued_date`; không có ngày bàn giao |
| Cân nhắc | Giữ khách không hủy | **21 ngày** từ ngày bên mua nhận hợp đồng, với hợp đồng trên 1 năm (Luật KDBH Điều 35); sản phẩm liên kết, hỗn hợp, hưu trí tính từ ngày khách xác nhận đã nhận bản giấy (Thông tư 67 Điều 27) | [N12][N16] | Không có |
| Đóng phí tái tục | Nhắc phí | Công ty nhắc qua Zalo / SMS, email, app; khách không được nộp vào tài khoản cá nhân của đại lý | [N15] | Tín hiệu `PREMIUM_DUE`, `UNPAID`, `APL` |
| Gia hạn | Thu phí quá hạn | **60 ngày** gia hạn đóng phí (Điều 37); theo quy tắc sản phẩm 2025 của DLVN tính từ ngày đến hạn | [N13][N14] | Không tính số ngày còn lại |
| Mất hiệu lực, khôi phục | Vận động khôi phục | Khôi phục trong **2 năm** (Điều 37); theo DLVN tính từ ngày mất hiệu lực, có thẩm định lại, có thể bị từ chối vì sức khỏe; một số sản phẩm ngắn hơn | [N13][N14][N15] | Tín hiệu `NOT_ACTIVE`, `LAPSED`; không tính thời hạn khôi phục |
| Bồi thường, đáo hạn | Hỗ trợ hồ sơ | Nộp trong 12 tháng từ sự kiện; trả trong 30 ngày từ khi đủ hồ sơ; đáo hạn trả trong 5 ngày làm việc (một sản phẩm DLVN 2025) | [N14] | Tín hiệu `MATURITY` (12 tháng) |
| Chăm sóc, bán thêm | Rà soát hằng năm | Rà soát hỏi về sinh con, kết hôn, ly hôn, đổi sức khỏe, sản phẩm bổ trợ [N62]; một phần tư người mới mua là mua thêm cho bảo vệ đang có [N52]; thưởng chăm sóc phí tái tục tối đa 7% (Thông tư 67 Điều 52) [N61] | | Quyền lợi, lỗ hổng, gia đình, sinh nhật (COV, FAM, SIG) |

Lưu ý: Thông tư 67/2023 đã được sửa bởi Thông tư 96/2026/TT-BTC (02/07/2026), chủ yếu về hoa hồng đại lý [N20]. Chưa đọc toàn văn bản sửa này.

### 1.5 Lead, sở hữu khách và khách "mồ côi"

- **Nguồn khách.** Hợp đồng đại lý AIA nêu ba nguồn: quản lý giao, công ty giao, đại lý tự tìm [N7]. Thị trường người quen vẫn chiếm phần lớn; khách mua "vì cả nể" thì khi đại lý nghỉ trở thành khách "mồ côi", và trưởng nhóm thường nhận lại [N29]. Tỉ lệ kênh (Facebook, Zalo, telesales, hội thảo) ở GA chưa có nguồn [Giả thuyết]; đặc tả mục 1.1 ghi một GA thí điểm có khoảng 300 lead mới mỗi tháng.
- **Khách mồ côi.** Bảo Việt phân công tư vấn viên khác và báo khách tên, mã, số điện thoại người mới [N30]. Cách làm của DLVN chưa công khai.
- **Ai sở hữu dữ liệu khách.** Hợp đồng AIA: mọi dữ liệu khách hiện có và tiềm năng là "tài sản thuộc quyền sở hữu duy nhất" của AIA Việt Nam; Generali và Bảo Việt có điều khoản bảo mật và bàn giao tương đương [N7][N8]. Luật buộc đại lý giữ bí mật thông tin khách (Điều 129) [N3].
- **Tỉ lệ phễu.** Tỉ lệ kiểu "10 cuộc gọi - 3 cuộc hẹn - 1 hợp đồng" chỉ là quy ước nghề, không tìm được nguồn cho thị trường Việt Nam [Giả thuyết]. CRM nên tính tỉ lệ thật của từng GA thay vì đặt sẵn.

### 1.6 Thị trường 2023-2026

- Phí khai thác mới 2023: 28.179 tỷ đồng, giảm 44,5%; bốn tháng đầu 2024 giảm 31,6% [N31]. Nửa đầu 2025 tăng 8,6%, DLVN đứng thứ hai về khai thác mới với 11,45% thị phần [N63].
- Chín tháng đầu 2026: số hợp đồng mới tăng 4,3% nhưng phí mới giảm 10,6%; bảo hiểm tử kỳ chiếm 50,3% số hợp đồng mới; kênh đại lý mang về hơn 51% phí mới [N32].
- Kết luận thanh tra 2023 của Bộ Tài chính (về bancassurance năm 2021) nêu tỉ lệ duy trì năm đầu rất thấp ở một số công ty, ví dụ 59% ở một công ty và tỉ lệ hủy 73% qua một ngân hàng ở công ty khác [N10]. Đây là số kênh ngân hàng, không phải kênh đại lý.
- Nửa đầu 2026 số đại lý tuyển mới giảm hơn 20%, đại lý hoạt động giảm hơn 8% [N53]. Hoa hồng và thưởng năm đầu đã giảm từ hơn 100% xuống khoảng 60% phí năm đầu; đơn vị đại lý chuyển sang giữ khách và phí tái tục [N33].
- Thông tư 67/2023 thêm ghi âm khi bán sản phẩm liên kết, buộc công ty kiểm tra chất lượng tư vấn, kéo dài cách chi hoa hồng [N34].

### 1.7 Pháp lý ràng buộc việc dùng dữ liệu

Phần này để định hướng sản phẩm, không thay ý kiến của Pháp chế DLVN (đặc tả mục 00, PDP-10).

| Quy định | Nội dung liên quan tới CRM | Nguồn |
|---|---|---|
| Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 (hiệu lực 01/01/2026) và Nghị định 356/2025/NĐ-CP thay Nghị định 13/2023 | Đặc tả (mục 00) dẫn cả Nghị định 13/2023 và luật mới, nhưng chưa có nghị định hướng dẫn mới; các mốc thời hạn trong đặc tả (mục 22.6) theo khung cũ | [N21] |
| Luật 91/2025 Điều 7, 9 | Cấm mua bán dữ liệu cá nhân; đồng ý theo từng mục đích, không gộp, im lặng không phải đồng ý | [N22] |
| Luật 91/2025 Điều 26 | Kinh doanh bảo hiểm phải có đồng ý của chủ thể dữ liệu | [N24] |
| Luật 91/2025 Điều 28 | Dùng dữ liệu cho quảng cáo cần đồng ý sau khi khách biết nội dung, cách thức, tần suất; phải có cơ chế từ chối; phải chứng minh được việc dùng hợp pháp | [N25] |
| Nghị định 356/2025 | Lịch sử giao dịch bảo hiểm và tình trạng sức khỏe là **dữ liệu nhạy cảm**; doanh nghiệp nhỏ xử lý dữ liệu nhạy cảm không được miễn nghĩa vụ | [N21][N64] |
| Nghị định 356/2025, thời hạn trả lời yêu cầu của chủ thể dữ liệu | Các bản tóm tắt cho mốc vài ngày làm việc tới 20 ngày, 30 ngày khi phải yêu cầu bên xử lý; không còn là 72 giờ của Nghị định 13. Chưa đọc được toàn văn, cần pháp chế xác nhận | [N21][N65] |
| Luật 91/2025, phạt | Mua bán dữ liệu tới 10 lần khoản thu; vi phạm chuyển dữ liệu ra nước ngoài tới 5% doanh thu năm trước; còn lại tới 3 tỷ đồng | [N23] |
| Nghị định 330/2026 (xử phạt) | Không có đồng ý hợp lệ tới 50 triệu đồng; trễ hạn trả lời yêu cầu tới 40 triệu đồng | [N26] |
| Báo cáo vi phạm | 72 giờ từ khi phát hiện | [N23] |
| Nghị định 91/2020 (tin nhắn rác, cuộc gọi rác) | Đồng ý trước, kiểm tra DNC, lưu đồng ý và từ chối 1 năm; giới hạn số cuộc và giờ gọi; dừng ngay khi khách từ chối | [N27][N28] |
| Luật KDBH Điều 129, Thông tư 67 | Đại lý giữ bí mật thông tin khách, không tự điền hồ sơ thay khách, không xúi khách hủy hợp đồng đang hiệu lực; không tự làm tài liệu bán hàng | [N3][N61] |

### 1.8 CRM khác cho người bán gì

Tính năng gặp ở ít nhất ba sản phẩm (CRM bảo hiểm ở Mỹ và app đại lý của các công ty nhân thọ ở châu Á) [N39]-[N47]:

1. Thu nhận lead và chia theo quy tắc (vùng, kỹ năng, người rảnh kế tiếp).
2. Nhắc tái tục, nhắc phí theo ngày trên hợp đồng.
3. Hồ sơ khách kèm hợp đồng.
4. Việc cần làm, theo dõi hoạt động, danh sách việc hôm nay.
5. Bảng số liệu cá nhân và đội.
6. Thu nhập, hoa hồng (ngoài phạm vi của GA CRM, đặc tả 1.5).
7. Chăm sóc tự động bằng email, tin nhắn (ngoài phạm vi, đặc tả 1.5).
8. App trên điện thoại là màn hình chính.
9. Nộp hồ sơ điện tử (thuộc hệ thống DLVN).
10. Chỉ tiêu và kế hoạch kinh doanh.
11. Phễu tuyển dụng cho quản lý.
12. Thông báo đẩy.

Ít gặp hơn, có thể là điểm khác biệt: liên kết hộ gia đình và sự kiện đời sống (Salesforce) [N43], chấm điểm lead bằng AI, phát hiện trùng, dùng được khi mất mạng (SunSmart) [N47].

Không tìm được CRM nội địa nào làm riêng cho tổng đại lý nhân thọ; đại lý dùng app của công ty bảo hiểm, Excel, Google Sheets và Zalo cá nhân. Khi nhân viên nghỉ, danh bạ Zalo đi theo họ [N48][N49]. Đây đúng là vấn đề 1 của đặc tả (mục 1.2).

Bằng chứng về hiệu quả (nghiên cứu ở Mỹ, không riêng bảo hiểm):

- Khả năng tiếp cận được một lead giảm 21 lần khi thời gian phản hồi tăng từ 5 lên 30 phút [N35].
- Liên hệ trong giờ đầu có khả năng tiếp cận cao gần 7 lần so với giờ sau đó [N36].
- Gần 40% chủ hợp đồng hiếm khi được công ty liên lạc sau khi mua; một nửa số người bỏ hợp đồng làm vậy trong 3 năm đầu; 48% nói sẽ giữ hợp đồng nếu được hướng dẫn chủ động [N37].
- Phân tích sổ khách hiện hữu tìm ra cơ hội mua thêm; lead có xác suất cao có thể giảm chi phí khai thác 10-20% [N38].

## 2. Domain nói gì về hướng sản phẩm

Năm nguyên tắc rút ra từ mục 1. Đây là đề xuất để Product Owner duyệt.

1. **Bổ sung Success, không làm lại Success.** Những gì Success đã cho từng FC (nhắc phí, K2, thi đua, thu nhập, nộp hồ sơ) thì CRM chỉ cần gộp cho GA và cho quản lý, gắn với việc cần làm và kèm cặp. Phần CRM làm tốt hơn hẳn là lead của GA, dòng thời gian liên hệ, góp ý của quản lý, nguồn ra doanh thu, và dữ liệu không mất khi FC nghỉ.
2. **Giữ hợp đồng quan trọng ngang bán mới.** Kinh tế của nghề đã chuyển sang phí tái tục và tỉ lệ duy trì [N33][N10]. Các mốc pháp lý (21 ngày cân nhắc, 60 ngày gia hạn, 2 năm khôi phục) là lịch làm việc có sẵn của FC.
3. **Tốc độ tới lead đo bằng phút.** Hạn 48 giờ hợp với lead chia tay từ file; lead từ form công khai và quảng cáo cần được báo ngay trên điện thoại [N35][N36].
4. **Mọi con số từ Success phải mang ngày của nó.** Dữ liệu Success chỉ mới bằng lần tải gần nhất. Người bán cần biết mình đang đọc dữ liệu ngày nào.
5. **Đồng ý liên hệ là dữ liệu bán hàng, không chỉ là trường pháp lý.** Luật 91/2025 và Nghị định 91/2020 khiến việc gọi lead, nhắn khách hiện hữu để bán thêm phụ thuộc vào đồng ý đã ghi nhận [N25][N27]. Khách hàng nhập từ Success hiện không có trường đồng ý nào.

## 3. Người bán cần dữ liệu gì, lúc nào

Bảng dưới đi theo một ngày làm việc của từng vai trò. Cột "Hiện có" đối chiếu với sản phẩm tại nhánh `feature/ui-maintenance` ngày 25/11/2026: **Có**, **Một phần** (nêu phần thiếu), **Chưa**.

Yêu cầu chung về tốc độ lấy từ đặc tả mục 22.1: danh sách và chi tiết dưới 300 ms ở p95, danh sách lead kèm đếm dưới 500 ms, trang khách hàng dưới 800 ms, ở cỡ 200 nghìn lead và 500 nghìn hợp đồng mỗi GA. Chưa có số đo nào trên dữ liệu cỡ đó (mục 4.3).

Về độ mới, có hai loại dữ liệu khác hẳn nhau:

- **Dữ liệu CRM tự sinh** (lead, ghi chú, việc, phân công): mới tức thì, vì ghi thẳng vào CRM.
- **Dữ liệu Success** (khách hàng, hợp đồng, phí đến hạn, hồ sơ YCBH, hoạt động): chỉ mới bằng lần đại lý xuất Excel và tải lên gần nhất. Đặc tả đặt mục tiêu 70% FC tải file mỗi tuần (mục 1.4), nghĩa là dữ liệu chăm sóc khách có thể cũ 7 ngày hoặc hơn.

### 3.1 Tư vấn tài chính (FC)

FC làm việc chủ yếu trên điện thoại, ngoài đường (đặc tả mục 1.3, TASK-5).

| Lúc | Câu hỏi của FC | Dữ liệu cần | Hình thức | Nhanh, mới đến đâu | Hiện có |
|---|---|---|---|---|---|
| Đầu ngày | Hôm nay gọi ai, gặp ai? | Việc đến hạn và quá hạn, cuộc hẹn, lead mới được giao, lead sắp quá hạn liên hệ | Màn hình "Hôm nay" trên điện thoại | Mở là thấy; lead mới phải biết trong vài phút, kể cả khi không mở app | **Một phần.** Có `GET /today` và bảng "Hôm nay". Thiếu kênh báo ngoài app: web push và email chưa làm (NTF-1), nên FC không mở app thì không biết có lead mới |
| Đầu ngày | Khách nào của tôi sắp có chuyện về phí? | Hợp đồng đến hạn phí, đã quá hạn bao nhiêu ngày, phí chưa đóng, nợ APL, hợp đồng vừa mất hiệu lực | Danh sách xếp theo ngày đến hạn, kèm số tiền, một chạm để gọi hoặc tạo việc | Mới bằng file Success; phải ghi rõ "dữ liệu tính đến ngày nào" | **Một phần.** "Hôm nay" có phí đến hạn 7 ngày; danh sách khách có tab Đến hạn 30 ngày, Nợ phí / APL, Có HĐ mất hiệu lực (SIG-1). Thiếu: sắp theo ngày đến hạn (đang sắp theo tên), số ngày đã quá hạn, số ngày còn lại để khôi phục, ngày của dữ liệu |
| Đầu ngày | Có dịp nào để hỏi thăm? | Sinh nhật, ngày kỷ niệm hợp đồng, hợp đồng sắp đáo hạn | Danh sách nhắc | Theo ngày | **Một phần.** Có sinh nhật (tuần này, tháng này) và đáo hạn 12 tháng. Chưa có ngày kỷ niệm hợp đồng (ngày hiệu lực đã lưu trong `policies.effective_date`) |
| Khi lead về | Người này là ai, từ đâu, đã đồng ý cho liên hệ chưa, ai từng chăm? | Hồ sơ lead, nguồn gốc, chiến dịch, đồng ý liên hệ, lịch sử phụ trách, ghi chú cũ | Trang lead, hoặc panel xem nhanh | Ngay khi được giao | **Có** (LEAD-3, LEAD-28, `LeadPeek`) |
| Trước cuộc gọi hay cuộc gặp | Khách đang có gì, thiếu gì, gia đình thế nào, lần trước nói gì? | Hợp đồng, quyền lợi theo từng người, lỗ hổng, gia đình, ghi chú, cơ hội chăm sóc | Một màn hình khách hàng 360 | Dưới 1 giây | **Có** (CUS-15, COV, FAM, SIG) |
| Khi khách gọi tới, hoặc công ty báo về một hợp đồng | Số điện thoại này, số hợp đồng này, số hồ sơ này là của ai? | Tra theo số điện thoại, tên không dấu, mã khách hàng, số HĐBH, số HSYCBH | Một ô tìm dùng chung cho lead và khách | Tức thì | **Một phần.** Danh sách khách tìm theo tên, mã, số điện thoại. Danh sách lead: FC chỉ tìm được theo tên, không theo số điện thoại (LEAD-35 chỉ cho người quản lý lead). Không tìm được theo số HĐBH, số hồ sơ. Không có ô tìm chung (`GET /clients/search` chưa làm) |
| Ngay sau khi liên hệ | Ghi lại và hẹn bước kế | Ghi chú kèm loại liên hệ, hẹn liên hệ tiếp, chuyển giai đoạn | Nhập bằng một tay, vài chạm | Lưu ngay | **Một phần.** Có trên trang lead và trang khách (NOTE-3, LEAD-31). Chưa có: bấm số để gọi hoặc mở Zalo, ghi nhanh từ "Hôm nay", thanh điều hướng dưới trên điện thoại (TASK-5, mục 16) |
| Sau khi nộp hồ sơ | Hồ sơ của tôi đang chờ gì? | Hồ sơ YCBH theo tình trạng (chờ bổ sung thông tin, chờ phát hành...), số ngày đã chờ | Danh sách "Hồ sơ đang chờ" | Mới bằng file Success | **Chưa.** Dữ liệu có trong bảng `applications` (CUS-13) nhưng chỉ hiện trong trang từng khách |
| Sau khi phát hành | Hợp đồng mới: đã bàn giao chưa, khách còn trong thời gian cân nhắc không? | Ngày phát hành, ngày bàn giao hợp đồng | Việc nhắc tự tạo | Theo ngày | **Chưa.** Có `applications.issued_date`; không có ngày bàn giao (Success không xuất) |
| Cuối tuần, cuối tháng | Tôi đạt bao nhiêu so với chỉ tiêu? | Số hoạt động, số hồ sơ nộp, phí (APE) nộp và phát hành, tỉ lệ duy trì hợp đồng | Thẻ số liệu cá nhân | Hằng ngày | **Một phần.** Có dòng của mình ở báo cáo chuyển đổi (R1), hoạt động (R2), thẻ lead ở Trang chủ. Chưa có sản lượng (R6), chỉ tiêu (R4), tỉ lệ duy trì |

### 3.2 Quản lý tuyến (UM, BM, GAD)

Quản lý vừa bán vừa dẫn đội. Trên CRM họ thấy lead của tuyến với số điện thoại che (PDP-3), chỉ đọc khách của tuyến dưới (CUS-6), và kèm cặp bằng góp ý (CMT-1).

| Lúc | Câu hỏi của quản lý | Dữ liệu cần | Hình thức | Nhanh, mới đến đâu | Hiện có |
|---|---|---|---|---|---|
| Đầu ngày | Hôm qua và hôm nay đội làm gì, ai không hoạt động? | Số cuộc gọi, hẹn, gặp, tư vấn, hồ sơ nộp theo từng người | Bảng theo cây, so với chỉ tiêu tuần | Hằng ngày | **Một phần.** Có R2 theo kỳ, theo cây; Trang chủ có biểu đồ lead đang mở và đã liên hệ theo đại lý. Chưa có chỉ tiêu (R4 chờ cột sheet 09), chưa có số cuộc gọi, cuộc gặp hôm nay của đội ở "Hôm nay" (mục 16.2) |
| Đầu ngày | Lead nào của đội đang bị bỏ? | Lead quá hạn liên hệ, lead lâu không có liên hệ, hẹn tiếp đã trôi qua | Danh sách lọc, bấm từ con số | Tức thì | **Một phần.** Có tab Quá hạn, R1, R8 (bàn giao 0 liên hệ), thông báo sáng. Chưa có bộ lọc "không liên hệ quá N ngày" dù `last_contact_at` đã lưu |
| Khi kèm cặp | Ca này vướng gì? | Chi tiết lead, ghi chú, lịch sử | Trang lead và góp ý, @nhắc tên | Tức thì | **Có** (CMT-1 đến CMT-5). Chưa có ô "góp ý tôi gửi chưa được đọc" (mục 16.2) |
| Giữa tháng | Tháng này đội về bao nhiêu? | Số ca và giá trị theo giai đoạn; hồ sơ đang chờ phát hành | Pipeline theo đội | Hằng ngày | **Một phần.** Có R5 (đếm và giá trị theo giai đoạn). Hồ sơ đang chờ: chưa |
| Giữa tháng | Sổ khách của đội có gì phải lo? | Phí đến hạn, nợ phí, mất hiệu lực theo từng FC; lead và khách của người đã nghỉ | Báo cáo bấm được vào danh sách | Mới bằng file Success | **Một phần.** Có R7 (đếm theo đại lý), nhắc người đã nghỉ, phân công lại lead trong tuyến (`leads.assign_line`). Phân công lại khách chỉ Chủ GA (ASG-1) |
| Cuối kỳ | Đội đạt sản lượng, tỉ lệ hoạt động, tỉ lệ duy trì chưa? | Phí theo đại lý và đội, số đại lý có hợp đồng, tỉ lệ duy trì | Báo cáo theo cây | Hằng ngày đến hằng tuần | **Chưa.** R6 chờ cột sheet 06, 10 (IMP-33) |

### 3.3 Chủ GA

| Câu hỏi | Dữ liệu cần | Hình thức | Hiện có |
|---|---|---|---|
| Lead có được chia và gọi kịp không? | Lead chưa phân công, quá hạn, thời gian tới liên hệ đầu tiên | Thẻ số liệu, tab, R1 | **Có** (LEAD-29, LEAD-30, Trang chủ) |
| Nguồn nào, chiến dịch nào ra hợp đồng, tốn bao nhiêu? | Phễu từ lead tới phát hành, chi phí mỗi lead và mỗi ca | R3 | **Có**, đúng tới mức FC chịu liên kết lead với khách (LEAD-32; mục tiêu 80% ở mục 1.4) |
| Đội nào, người nào yếu? | Hoạt động, chuyển đổi, bàn giao, sản lượng, duy trì | R1, R2, R8, R6 | **Một phần.** Chưa có sản lượng và duy trì |
| Sổ khách của GA có đang được chăm không? | Tín hiệu theo đại lý, khách của người đã nghỉ | R7, dải nhắc | **Có** |
| Dữ liệu Success của ai đang cũ? | Lần tải gần nhất theo đại lý | Bảng ở Trang chủ | **Có** (`work.service.ts:486`) |
| Lấy dữ liệu ra để làm việc khác | Xuất lead, xuất khách | File Excel có audit | **Một phần.** Chỉ xuất được bảng báo cáo; chưa xuất danh sách lead và khách (RPT-6) |

### 3.4 Marketing

| Câu hỏi | Dữ liệu cần | Hình thức | Hiện có |
|---|---|---|---|
| Lead mới về, chia cho ai? | Lead chưa phân công, số lead đang mở của từng FC | Danh sách, thanh phân công | **Có** (LEAD-21 đến LEAD-24). Tự chia (LEAD-27) chưa làm |
| Lead tôi mua có chất lượng không? | Tỉ lệ liên hệ được, cơ hội, chốt, lý do chốt xịt theo nguồn và chiến dịch | R3, lọc theo lý do | **Một phần.** Có R3. Chưa có thống kê lý do chốt xịt theo nguồn dù `lost_reason` đã lưu |
| Nhóm khách hiện hữu nào nên làm chiến dịch bán thêm? | Cơ cấu sản phẩm, nhóm tuổi, phí, mất hiệu lực, đã che danh tính | Danh mục khách hàng ẩn danh | **Chưa** (CUS-16, PDP-4; đặc tả xếp "Sau này"). Hiện Marketing không thấy gì về khách hàng |

### 3.5 Quản trị viên và Quản trị nền tảng

Hai vai trò này không bán hàng. Việc của họ ảnh hưởng tới người bán qua một điểm: dữ liệu Success và cây đại lý có được nhập đủ và đúng không. Màn hình nhập, lịch sử nhập, báo cáo lỗi, cây đại lý, người dùng đều đã có. Không có khoảng trống nào ở đây chặn việc bán.

## 4. Sản phẩm hiện có so với nhu cầu

### 4.1 Điểm đã vững

Phần thu nhận và chăm lead đã đủ để thay file "Chia Lead": một số điện thoại một lead, nguồn gốc do GA tự quản, phân công đơn và lô, hạn liên hệ, kanban, ghi chú và liên hệ trên một dòng thời gian, góp ý của quản lý, lịch sử phụ trách, bộ lọc đã lưu, xóa và gộp. Phần khách hàng có trang 360 với quyền lợi theo từng người, lỗ hổng, gia đình, 10 loại cơ hội chăm sóc. Báo cáo đi theo cây đại lý, bấm số ra danh sách. Tách tenant bằng row-level security, che số theo vai trò và audit làm đúng ngay từ lớp dữ liệu.

### 4.2 Khoảng trống sản phẩm

Xếp theo mức ảnh hưởng tới việc bán, không theo thứ tự trong đặc tả.

1. **Hồ sơ YCBH đang chờ không có chỗ theo dõi.** Bảng `applications` đã có tình trạng và ngày (CUS-13), nhưng không có danh sách, bộ lọc, tín hiệu hay thông báo. Đây là khoản doanh thu gần nhất của FC mà CRM chưa giúp đẩy.
2. **Việc giữ hợp đồng (thu phí, khôi phục) mới dừng ở mức đếm.** Tab tín hiệu sắp theo tên khách, không theo ngày đến hạn; không có số ngày đã quá hạn hay còn lại; không chọn nhiều để tạo việc; R7 chỉ đếm.
3. **Dữ liệu Success không ghi "tính đến ngày nào" ở nơi FC đọc.** Ngày dữ liệu (`imports.snapshotDate`) chỉ hiện ở lịch sử nhập. FC có thể gọi nhắc phí một khách đã đóng sau ngày xuất file.
4. **Tra cứu chưa đủ cho người đang nghe điện thoại.** Không có ô tìm chung; FC không tìm lead của chính mình theo số điện thoại; không tìm theo số HĐBH, số hồ sơ.
5. **Dùng trên điện thoại còn thiếu phần "một tay".** Chưa có PWA (không có manifest và service worker trong `frontend/`), chưa có web push, chưa có thanh điều hướng dưới, chưa bấm số để gọi hay mở Zalo, chưa ghi nhanh từ "Hôm nay".
6. **Khai thác sổ khách hiện hữu mới lọc được theo hạng và tín hiệu.** Danh sách khách chưa lọc theo nhóm quyền lợi còn thiếu, nhóm tuổi, hôn nhân, năm hiệu lực, mức phí, chưa dùng D-Connect; chưa có bộ lọc đã lưu cho khách (lead thì có); chưa có ngày kỷ niệm hợp đồng.
7. **Quản lý chưa có chỉ tiêu để so.** R4 và R6 chờ DLVN xác nhận cột sheet 06, 08-10 (IMP-33). Trong lúc chờ, CRM không có cách nào để GA tự đặt chỉ tiêu hoạt động.
8. **Sản lượng chưa hiện ở đâu ngoài phễu R3.** `applications.ape_vnd` và ngày phát hành đã có, đủ để dựng "phí nộp và phí phát hành theo đại lý, theo tháng" mà không cần sheet mới.
9. **Marketing không có dữ liệu khách hiện hữu để chọn phân khúc** (CUS-16 chưa làm).
10. **Chưa xuất được danh sách lead và khách** (RPT-6), kể cả bản đã che cho Marketing.

### 4.3 Khoảng trống truy xuất dữ liệu và hiệu năng

Các điểm dưới đây đọc từ mã nguồn. Chưa điểm nào được đo trên dữ liệu cỡ đặc tả, vì repo chưa có bộ dữ liệu tải và chưa có kiểm thử tải (lát 8d). Vì vậy mức ảnh hưởng là [Giả thuyết] cho tới khi có `EXPLAIN (ANALYZE, BUFFERS)`.

| # | Chỗ | Hiện trạng | Vì sao đáng lo | Thiết kế đã định nhưng chưa làm |
|---|---|---|---|---|
| D1 | Cả hệ thống | Không có dữ liệu cỡ 200 nghìn lead / 500 nghìn hợp đồng để thử; không có cổng `EXPLAIN` khi review | Mọi nhận định về tốc độ đều chưa có số | `thiet-ke-he-thong.md` mục 4.3 và mục 12 |
| D2 | Danh sách lead, thứ tự mặc định | Sắp theo biểu thức `CASE ... quá hạn` rồi `COALESCE(next_action_at)` (`backend/src/modules/leads/leads.service.ts:764`), không index nào phục vụ được | Người thấy cả GA (Chủ GA, Marketing, Admin) buộc PostgreSQL đọc và sắp mọi lead của GA cho mỗi trang | Cột `sla_due_at` lưu sẵn và index theo thứ tự sắp (mục 4.3) |
| D3 | Danh sách lead, phân trang và đếm | `OFFSET` cộng một `count(*)` đầy đủ mỗi lần tải (`leads.service.ts:853`); tab đếm chạy 6 lệnh đếm riêng (`leads.service.ts:959`); kanban chạy 2 lệnh cho mỗi cột trong 8 cột (`leads.service.ts:813`) | Số lệnh và số dòng phải đọc tăng theo cỡ GA, không theo cỡ trang | Phân trang keyset, đếm có giới hạn "hơn 10.000" (mục 4.3) |
| D4 | Tab tín hiệu của danh sách khách | `signalClause` đọc mọi hợp đồng khớp tín hiệu về tiến trình API, gom mã khách thành một mảng rồi lọc `client_code = ANY(...)` (`backend/src/modules/clients/clients.service.ts:366`); `counts` gọi nó 5 lần cho mỗi lần mở danh sách (`clients.service.ts:394`); tab mất hiệu lực còn quét `DISTINCT status` (`clients.service.ts:359`) | Với Chủ GA của một GA lớn, "Nợ phí" hay "Mất hiệu lực" có thể là hàng chục nghìn hợp đồng mỗi lần đếm. Cách này cũng là lý do danh sách không sắp được theo ngày đến hạn | Chưa có trong thiết kế. Đề xuất ở mục 5.2 |
| D5 | Tìm kiếm | `LIKE '%...%'` trên `name_norm` và `phone` dùng index trigram (`backend/src/migrations/1763136000000-clients.ts:64`, `1763049600000-leads.ts:157`), nhưng các index GIN này không có `tenant_id`; tìm mã khách theo đầu chuỗi (`clients.service.ts:434`) dựa vào index thường | Khi có nhiều GA, index trigram trả về ứng viên của mọi GA rồi mới lọc theo tenant. Tìm theo đầu chuỗi chỉ dùng được index thường khi database dùng collation `C` | Mục 4.3 nêu `text_pattern_ops` cho số điện thoại và mã khách |
| D6 | Đường truy cập qua RLS | Mỗi đơn vị công việc là một transaction có thêm lệnh `set_config` (`backend/src/core/tenancy/tenant-db.ts:27`); vài màn hình mở hơn một transaction cho một request, ví dụ "Hôm nay" gọi đếm lead rồi mới mở transaction của mình (`backend/src/modules/work/work.service.ts:375`) | Mỗi transaction thừa là thêm ba lượt đi về tới database (BEGIN, set_config, COMMIT). Nhỏ, nhưng nằm trên màn hình mở nhiều nhất trong ngày | Không |
| D7 | Báo cáo | Tính trực tiếp trên bảng chính mỗi lần mở; chưa có ảnh chụp theo đêm (RPT-7) và chưa có replica đọc | Chấp nhận được với GA vài trăm đại lý; cần đo trước khi quyết | RPT-7, mục 4.5 của thiết kế |
| D8 | Độ mới của dữ liệu Success | Phụ thuộc từng đại lý tự xuất Excel và tải lên; luồng dữ liệu từ DLVN (IMP-34) là việc tương lai | Đây là giới hạn lớn nhất của "truy xuất dữ liệu phục vụ kinh doanh": truy vấn nhanh tới đâu cũng chỉ trả về dữ liệu cũ bằng file | IMP-34 |
| D9 | "Hôm nay", phí đến hạn của FC | Lọc `policies.holder_client_code = ANY(...)` cùng khoảng 7 ngày đến hạn (`work.service.ts:451`), nhưng bảng `policies` không có index trên `holder_client_code` (chỉ có GIN trên `client_codes`, `1763136000000-clients.ts:112`) | PostgreSQL chỉ dùng được index ngày đến hạn: đọc mọi hợp đồng đến hạn trong 7 ngày của cả GA rồi lọc lấy khách của một FC, ở màn hình FC mở nhiều nhất | Không |

Điểm làm đúng, nên giữ: `app_tenant()` khai báo `STABLE` nên chính sách RLS không chặn việc dùng index; mọi index B-tree nghiệp vụ bắt đầu bằng `tenant_id` (TEN-4); mảng `visible_agent_codes`, `owner_agent_codes`, `current_agent_codes` có index GIN nên lọc theo phạm vi cây đại lý không cần join; phạm vi luôn tính ở server (SCOPE-2).

### 4.4 Che dữ liệu: chỗ đang đúng và chỗ cần Product Owner xem lại

| Quy tắc | Hiện trạng | Nhận xét từ góc người bán |
|---|---|---|
| Quản lý tuyến thấy số điện thoại lead bị che, không tìm theo số được (PDP-3) | Làm đúng (`leads.service.ts:178`, `leads.service.ts:701`) | Hợp với cách "kèm cặp chứ không sửa". Không đề xuất đổi |
| Chỉ người quản lý lead tìm lead theo số điện thoại (LEAD-35) | Làm đúng theo đặc tả | FC được giao lead thấy đủ số nhưng không tìm được theo số. Cho FC tìm theo số **trong các lead mình được giao** không lộ thêm gì. Cần Product Owner quyết vì khác chữ của LEAD-35 |
| Tạo lead trùng số trả `leadId` (LEAD-1) | Đang trả, đã ghi nhận là lỗi mức trung bình chờ quyết (`viec-con-lai.md` mục 1b) | Liên quan trực tiếp tới ô tìm chung: nếu làm tìm theo số thì phải chốt câu này trước |
| Marketing chỉ xem dữ liệu Success đã che (PDP-4) | Chưa có view nào; Marketing bị từ chối hoàn toàn (`clients.service.ts:108`) | An toàn, nhưng Marketing không làm được chiến dịch cho khách hiện hữu |
| Thông báo không chứa số điện thoại, push không kèm tên (NTF-4) | Thông báo trong app làm đúng | Giữ nguyên khi làm web push |

## 5. Đề xuất theo thứ tự ưu tiên

Cỡ việc ước lượng thô: **S** khoảng 1-2 ngày, **M** khoảng 3-5 ngày, **L** trên một tuần, tính cả schema, API, giao diện và test theo cách làm lát cắt dọc của dự án [Giả thuyết]. Cột "Cần quyết trước" cho biết có phải hỏi Product Owner (PO), DLVN hoặc Pháp chế DLVN trước khi làm không.

Thứ tự này đặt các việc giúp FC và quản lý bán hằng ngày lên trước lát 8b, 8c đang đứng đầu `viec-con-lai.md`. Đổi thứ tự hay không là quyết định của Product Owner; lát 8b (yêu cầu của chủ thể dữ liệu) vẫn là bắt buộc trước go-live.

### 5.1 Sản phẩm

| # | Việc | Phục vụ ai, nhu cầu gì | Bằng chứng | Hiện có | Khoảng trống | Cỡ | Cần quyết trước |
|---|---|---|---|---|---|---|---|
| P1 | **Danh sách "Giữ hợp đồng"** trên trang Khách hàng (hoặc tab riêng): hợp đồng đến hạn phí, đang trong gia hạn, mất hiệu lực còn khôi phục được; sắp theo ngày; hiện số ngày đã quá hạn, số ngày còn lại; chọn nhiều để tạo việc; bản theo đội cho quản lý | FC đầu ngày; quản lý giữa tháng | [N13][N14][N33][N37]; SIG-1, SIG-2, R7 | Tab tín hiệu đếm và lọc, sắp theo tên | Sắp theo ngày, số ngày, tạo việc hàng loạt, bản theo đội | M (sau T4) | **Có.** DLVN: "Ngày đến hạn đóng phí" trong 03_Policies là kỳ kế tiếp hay kỳ chưa đóng cũ nhất (câu 3). PO: hiện số ngày theo luật (60 ngày, 2 năm) có được không khi sản phẩm có thể khác [N15] |
| P2 | **Nhãn "Dữ liệu Success tính đến dd/mm/yyyy"** trên danh sách khách, trang khách, "Hôm nay", R7; lấy ngày snapshot của lần nhập gần nhất đã ghi vào bản ghi đó | Mọi người đọc dữ liệu Success | Mục 2 nguyên tắc 4; mục 16.2 của đặc tả đã đo "lần tải gần nhất" | Ngày snapshot chỉ ở lịch sử nhập | Hiện ở nơi đọc dữ liệu | S | Không |
| P3 | **Danh sách "Hồ sơ đang chờ"**: hồ sơ YCBH chưa phát hành và chưa hủy, theo tình trạng, số ngày đã chờ, lead liên kết; bản theo đội; tín hiệu khi chờ bổ sung thông tin | FC sau khi nộp; quản lý đẩy sản lượng tháng | CUS-13, mục 10.1; [N5] cho thấy Success cũng theo dõi tình trạng hồ sơ | Bảng `applications`, chỉ hiện trong trang từng khách | Danh sách, bộ lọc, đếm | M | Không cho danh sách. PO nếu muốn thông báo (sự kiện mới trong NTF-2) |
| P4 | **Báo lead mới ngay trên điện thoại và đo theo phút**: PWA cài được, web push "Bạn có 1 lead mới" (không kèm tên, NTF-4); thêm vào R1 thời gian trung vị từ phân công tới liên hệ đầu tiên (chỉ số của đặc tả 1.4, hiện R1 chỉ có "trong 24 giờ") | FC khi lead về; Marketing đo chất lượng chia lead | [N35][N36]; NTF-1, NTF-4, mục 1.4 | Thông báo trong app, hạn 48 giờ, cột "liên hệ trong 24 giờ" | Kênh ngoài app, số đo theo phút | M-L | Không cho push (đã có trong đặc tả). PO: có muốn hạn liên hệ ngắn hơn cho lead từ form (câu 10) |
| P5 | **Dùng một tay trên điện thoại**: thanh điều hướng dưới (Hôm nay, Lead, Khách hàng, Lịch, Thêm), bấm số để gọi, mở Zalo theo số, sau đó gợi ý ghi liên hệ; ghi nhanh từ "Hôm nay" | FC ngoài đường | Mục 16 (menu dưới), TASK-5; [N44]-[N47] (app là màn hình chính) | Giao diện responsive, chưa có các phần trên | Như cột Việc | M | Không |
| P6 | **Một ô tìm chung** cho lead và khách: tên không dấu, số điện thoại, mã khách, số HĐBH, số HSYCBH; luôn trong phạm vi người tìm | FC khi khách gọi tới; quản lý | [N51]; mục 17.8 (`GET /clients/search`), TEN-5 | Tìm riêng ở từng danh sách; FC không tìm lead của mình theo số | Ô tìm chung, tìm theo số hợp đồng, số hồ sơ | M (sau T5) | **Có.** PO: cho FC tìm theo số điện thoại trong lead mình được giao (khác chữ LEAD-35); chốt câu `leadId` khi trùng số (`viec-con-lai.md` 1b) |
| P7 | **Lọc sổ khách để bán thêm**: lọc theo nhóm quyền lợi còn thiếu, nhóm tuổi, hôn nhân, năm hiệu lực, mức phí, chưa dùng D-Connect; lưu bộ lọc cho khách (lead đã có); chọn nhiều để tạo việc | FC lên kế hoạch tuần; quản lý giao chiến dịch chăm sóc | [N37][N38][N52][N62]; COV-4, FAM, SIG | Lọc theo hạng và tín hiệu | Các bộ lọc trên, lưu bộ lọc | M | Không cho bộ lọc. **Pháp chế** trước khi dùng danh sách này để liên hệ bán hàng (câu 6) |
| P8 | **Ngày kỷ niệm hợp đồng và theo dõi hợp đồng mới**: tín hiệu kỷ niệm hợp đồng (từ `effective_date`); việc nhắc sau phát hành (bàn giao, hết thời gian cân nhắc) | FC chăm sóc; giảm hủy trong 21 ngày | [N12][N62]; mục 10.11 | Có sinh nhật, đáo hạn | Hai tín hiệu mới | S-M | **Có.** Tín hiệu mới là quy tắc nghiệp vụ mới (mục 10.11 là danh sách đóng). DLVN: Success không xuất ngày bàn giao (câu 11) |
| P9 | **Sản lượng từ hồ sơ YCBH** trong lúc chờ sheet 06, 10: số hồ sơ và APE nộp, phát hành theo đại lý, theo tháng, theo cây (R6 rút gọn) | Quản lý, Chủ GA, FC xem mình | R6, RPT-1; [N9] | R3, R5 có APE theo phễu | Báo cáo sản lượng | M | **Có.** PO / DLVN: tính theo ngày tạo, ngày nhận hay ngày phát hành; APE có đúng là số GA dùng để đo không (câu 4) |
| P10 | **Chỉ tiêu hoạt động do GA tự đặt** (tuần, theo đại lý hoặc cấp bậc) cho R4, dùng cho tới khi có sheet 09 | Quản lý kèm cặp | R4, IMP-33; [N44] (đặt chỉ tiêu có ở app của Manulife) | Không | Toàn bộ | M | **Có.** Đặc tả lấy chỉ tiêu từ 09_Activity_Targets (câu 5) |
| P11 | **Đồng ý liên hệ trong lúc làm việc**: nhãn "Chưa đồng ý liên hệ" nổi rõ trên lead và trong ô gọi; ghi nhận khách từ chối (rút đồng ý) kèm thời điểm; LEAD-26 cho chiến dịch telesales | FC, Marketing; giảm rủi ro phạt | [N22][N25][N26][N27][N28]; PDP-5, LEAD-26 | Có trường đồng ý, nguồn, thời điểm | Hiển thị khi gọi, rút đồng ý, LEAD-26 | S-M | **Có.** Pháp chế: phạm vi áp dụng Nghị định 91/2020 cho cuộc gọi của đại lý (câu 14) |
| P12 | **Xuất danh sách lead và khách** có audit, bản đã che cho Marketing | Chủ GA, Marketing | RPT-6, PDP-4, PDP-8 | Chỉ xuất báo cáo | Xuất danh sách | M | Không |
| P13 | **Danh mục khách hàng ẩn danh cho Marketing** (CUS-16) | Marketing chọn phân khúc | CUS-16, PDP-4; [N38] | Marketing không thấy gì về khách | Toàn bộ | L | **Có.** Đặc tả xếp "Sau này" (mục 1.7, M6) |
| P14 | **Lát 8b theo luật mới**: thời hạn trả lời yêu cầu theo Nghị định 356/2025, không theo 72 giờ của Nghị định 13/2023 | Chủ GA, pháp chế | [N21][N65]; PDP-6 | Chưa làm (việc 1 của `viec-con-lai.md`) | Thời hạn và trạng thái theo luật mới | M | **Có.** Pháp chế xác nhận thời hạn (câu 8) |

### 5.2 Truy xuất dữ liệu và hiệu năng

Mã T ở bảng này khác mã D của mục 4.3; cột "Vì sao" chỉ về khoảng trống tương ứng. Làm trước các việc sản phẩm cần chúng (P1 cần T4, P6 cần T5). T1 nên làm trước mọi việc khác trong bảng này, vì T2-T8 cần số đo của nó để chứng minh.

| # | Việc | Vì sao | Bằng chứng | Hiện có | Cỡ | Cần quyết trước |
|---|---|---|---|---|---|---|
| T1 | **Bộ dữ liệu cỡ đặc tả và cổng `EXPLAIN`**: một GA 200 nghìn lead, 500 nghìn hợp đồng, 500 đại lý trong database riêng; chạy `EXPLAIN (ANALYZE, BUFFERS)` cho danh sách lead, đếm tab, kanban, danh sách khách và tab tín hiệu, trang khách, "Hôm nay", R1-R8; ghi số đo; k6 theo `thiet-ke-he-thong.md` mục 12 | Mọi nhận định ở mục 4.3 chưa có số | Mục 22.1; `thiet-ke-he-thong.md` 4.3, 12 | Chưa có | M | Không |
| T2 | **Thứ tự mặc định của danh sách lead dùng được index**: cột lưu sẵn hạn liên hệ (`sla_due_at` theo thiết kế), index `(tenant_id, …)` theo đúng thứ tự sắp | Chủ GA, Marketing mở danh sách lead nhiều nhất | LEAD-38; `leads.service.ts:764` | Sắp theo biểu thức | M | Không |
| T3 | **Phân trang và đếm có giới hạn**: keyset cho danh sách lead; đếm tab trong một câu lệnh với `count(*) FILTER (WHERE …)`; đếm có trần "hơn 10.000"; kanban gộp đếm các cột | Số lệnh và số dòng đọc tăng theo cỡ GA | `leads.service.ts:813`, `:853`, `:959` | Offset, đếm đầy đủ, 6 lệnh đếm | M | PO: chấp nhận hiển thị "hơn 10.000" thay vì số chính xác |
| T4 | **Tín hiệu khách hàng tính trong database**: lưu trên `clients` các ngày và cờ suy từ hợp đồng mà khách là PO (ngày đến hạn gần nhất, có nợ phí / APL, ngày đáo hạn gần nhất, có hợp đồng không hiệu lực), cập nhật trong cùng transaction khi nhập Success, nhập tay hoặc sửa hợp đồng; index theo `(tenant_id, ngày)`; đếm năm tab trong một câu lệnh. Quy tắc theo ngày (30 ngày, 12 tháng) vẫn so lúc đọc nên không cần job chạy đêm | Hiện mỗi lần mở danh sách khách đọc mọi hợp đồng khớp tín hiệu về API, 5 lần cho 5 tab; không sắp được theo ngày đến hạn | SIG-1; `clients.service.ts:359`, `:366`, `:394` | Tính trong API | M | Không (quy tắc tín hiệu giữ nguyên mục 10.11) |
| T5 | **Index cho tìm kiếm**: cột tên đã chuẩn hóa sinh tự động (đã có `name_norm`); xem `btree_gin` để index trigram có `tenant_id`; index tìm theo đầu chuỗi (`text_pattern_ops`) cho mã khách, số HĐBH, số HSYCBH | Tìm theo số khi khách gọi tới phải tức thì; index trigram hiện không theo tenant | TEN-4, TEN-5; `thiet-ke-he-thong.md` 4.3 | Trigram trên `name_norm`, `phone` | S | Không |
| T6 | **Index `policies (tenant_id, holder_client_code)`** | "Hôm nay" của FC lọc theo cột này | `work.service.ts:451` | Không có | S | Không (đo bằng T1 trước) |
| T7 | **Một transaction cho một request** ở "Hôm nay" và các màn hình gọi nhiều service | Bớt lượt đi về database ở màn hình mở nhiều nhất | `work.service.ts:375`, `tenant-db.ts:27` (tham số `outer` đã có) | Hai transaction | S | Không |
| T8 | **Ảnh chụp báo cáo theo đêm hoặc replica đọc** (RPT-7) | Báo cáo tháng cho GA 500 đại lý dưới 2 giây | RPT-7, mục 22.1 | Tính trực tiếp | L | Chỉ làm nếu T1 cho thấy vượt mục tiêu |
| T9 | **Luồng dữ liệu từ DLVN** (SFTP hoặc API) dùng lại pipeline nhập (IMP-34) | Đòn bẩy lớn nhất cho độ mới dữ liệu chăm sóc khách | IMP-34; mục 1.1 của đặc tả | File Excel do từng đại lý tải | L | **Có.** DLVN (câu 2) |

## 6. Câu hỏi chỉ Product Owner, DLVN hoặc Pháp chế trả lời được

Chưa thêm vào `open-questions.md`; nếu Product Owner đồng ý hướng của tài liệu này thì chuyển các câu dưới sang đó.

| # | Câu hỏi | Vì sao cần | Ảnh hưởng | Hỏi ai |
|---|---|---|---|---|
| 1 | Hợp đồng tổng đại lý và hợp đồng đại lý của DLVN quy định ai sở hữu dữ liệu khách hàng và khách tiềm năng? GA có được giữ bản sao dữ liệu Success trên một nền tảng SaaS của bên thứ ba không, giữ bao lâu, và phải làm gì khi GA hoặc FC chấm dứt hợp đồng? | Hợp đồng của AIA ghi dữ liệu khách là tài sản duy nhất của công ty bảo hiểm [N7]; nhập Success là lõi của sản phẩm | Toàn bộ module khách hàng, TENANT-6, câu 1 của `open-questions.md` | DLVN, Pháp chế DLVN |
| 2 | DLVN có cấp luồng dữ liệu định kỳ (SFTP, API) cho GA không, và khi nào? | Độ mới của mọi dữ liệu chăm sóc khách phụ thuộc vào FC tự tải file (mục 4.3, D8) | T9, IMP-34, chỉ số "70% FC tải file mỗi tuần" | DLVN |
| 3 | Cột "Ngày đến hạn đóng phí" của 03_Policies là kỳ kế tiếp hay kỳ chưa đóng cũ nhất? Success có xuất được ngày mất hiệu lực, ngày bắt đầu gia hạn, số kỳ đã đóng không? | Cần để tính số ngày quá hạn, số ngày còn khôi phục mà không tự đặt quy tắc | P1 | DLVN |
| 4 | DLVN tính K2 / K2+, APE, FYP, IP, "đại lý hoạt động", "số hợp đồng" thế nào? GA đo sản lượng theo ngày nộp hay ngày phát hành? | Số trên CRM phải khớp số đại lý thấy trên Success, nếu không sẽ mất lòng tin | P9, R6, R4 | DLVN, PO |
| 5 | GA có được tự đặt chỉ tiêu hoạt động trên CRM trong lúc chưa có sheet 09_Activity_Targets không? | Đặc tả lấy chỉ tiêu từ sheet 09 (R4, IMP-33) | P10 | PO |
| 6 | Liên hệ khách hàng hiện hữu để bán thêm có phải "quảng cáo" theo Luật 91/2025 Điều 28 không? Nếu có, CRM cần trường đồng ý cho khách hàng (hiện chỉ lead có) và cơ chế từ chối | Khách nhập từ Success không có trường đồng ý | P7, P11, CUS-16 | Pháp chế DLVN |
| 7 | Từ 01/01/2026 lịch sử giao dịch bảo hiểm là dữ liệu nhạy cảm (Nghị định 356/2025). Ai là bên kiểm soát dữ liệu (GA, DLVN), ai là bên xử lý (nền tảng)? Ai nộp hồ sơ đánh giá tác động? | Đặc tả chưa tính tới Nghị định 356/2025 | PDP-10, mục 22.6, go-live | Pháp chế DLVN |
| 8 | Thời hạn trả lời từng loại yêu cầu của chủ thể dữ liệu theo Nghị định 356/2025 | Lát 8b đang thiết kế theo khung cũ | P14, PDP-6 | Pháp chế DLVN |
| 9 | Cho FC tìm lead **mình được giao** theo số điện thoại? Có trả `leadId` khi tạo lead trùng số? | LEAD-35 chỉ cho người quản lý lead tìm theo số; câu `leadId` đã chờ từ 17/11/2026 | P6 | PO |
| 10 | Lead từ form công khai và quảng cáo có cần hạn liên hệ tính bằng phút (khác 48 giờ của lead chia từ file) không? | Bằng chứng về tốc độ phản hồi lead [N35][N36] | P4, LEAD-29 | PO, Chủ GA thí điểm |
| 11 | Ngày khách nhận hợp đồng (ngày bắt đầu 21 ngày cân nhắc) có trong dữ liệu nào GA lấy được không? GA có muốn theo dõi giai đoạn cân nhắc không? | Hủy trong thời gian cân nhắc là thu hồi hoa hồng [N7][N8] | P8 | DLVN, PO |
| 12 | Trợ lý AI soạn tin nhắn cho khách có bị coi là đại lý "tự làm tài liệu bán hàng" không (Thông tư 67/2023)? | Lát 7b có trợ lý soạn tin | Lát 7 (AI) | Pháp chế DLVN |
| 13 | Khi FC nghỉ, ai quyết người phục vụ khách: DLVN đổi đại lý phục vụ trong Success (đến CRM qua lần nhập sau) hay Chủ GA phân công trên CRM? Hai cách đang cùng tồn tại (ASG-3, IMP-17) | Khách mồ côi là rủi ro hủy hợp đồng [N29] | ASG, nhắc người đã nghỉ | DLVN, PO |
| 14 | GA có telesales không? Nếu có, có dùng số đăng ký thương hiệu và kiểm tra danh sách DNC theo Nghị định 91/2020 không, và cuộc gọi của FC cho lead của GA có thuộc phạm vi đó không? | Giới hạn giờ gọi, số cuộc gọi, lưu đồng ý 1 năm [N27][N28] | P11, LEAD-26 | PO, Pháp chế DLVN |
| 15 | FC thực sự dùng những gì của Daiichi Success mỗi ngày, và việc nào họ đang làm ngoài Success (Excel, Zalo)? | Để CRM bổ sung Success thay vì làm trùng (mục 2, nguyên tắc 1). Cần phỏng vấn hoặc quan sát vài FC và quản lý của GA thí điểm | Mọi đề xuất P | PO, GA thí điểm |

## 7. Giới hạn của nghiên cứu

- Trang web được đọc qua công cụ tóm tắt; số liệu nên đối chiếu lại trên trang gốc trước khi dùng ra ngoài. Một số trang (thuvienphapluat.vn, pwc.com, mdrt.org, McKinsey, Bain) chặn công cụ đọc nên không dùng.
- Quy định nội bộ của DLVN (thang cấp bậc, ngưỡng thăng cấp, công thức K2, thu hồi hoa hồng, chia lead, xử lý khách mồ côi) không công khai. Mọi chỗ nói về các điểm này đều dùng hợp đồng của công ty khác làm tham chiếu.
- Chưa phỏng vấn người dùng thật. Bảng nhu cầu ở mục 3 suy từ đặc tả, nguồn công khai và các CRM khác.
- Đánh giá hiệu năng ở mục 4.3 là đọc mã, chưa đo.

## 8. Nguồn

Truy cập tháng 11/2026.

Tổng đại lý, DLVN, đại lý:

- [N1] Tin nhanh chứng khoán, bảo hiểm nhân thọ chuyển sang tổng đại lý: https://www.tinnhanhchungkhoan.vn/bao-hiem-nhan-tho-lai-nong-chuyen-tong-dai-ly-post123521.html
- [N2] Tin nhanh chứng khoán, quy định về tổng đại lý: https://www.tinnhanhchungkhoan.vn/tong-dai-ly-bao-hiem-nhan-tho-quy-dinh-can-chat-va-cu-the-post166077.html
- [N3] Luật Kinh doanh bảo hiểm 2022, chương 4 (Điều 127-129): https://hethongphapluat.com/luat-kinh-doanh-bao-hiem-2022/chuong-4
- [N4] Báo Đầu tư, kết quả kinh doanh 2025 của DLVN: https://baodautu.vn/dai-ichi-life-viet-nam-duy-tri-ket-qua-kinh-doanh-on-dinh-nam-2025-d574679.html
- [N5] DLVN ra mắt hệ thống Daiichi Success: https://daiichilife.com.vn/hoat-dong-kinh-doanh-15/daiichi-life-viet-nam-ra-mat-he-thong-daiichi-success-danh-cho-tu-van-tai-chinh-595
- [N6] App Store, Dai-ichi Success: https://apps.apple.com/us/app/dai-ichi-success/id1632581651
- [N7] AIA Việt Nam, điều khoản hợp đồng đại lý: https://www.aia.com.vn/content/dam/vn-wise/ve-aia-viet-nam/tuyen-dung/dieu-khoan-hop-dong-dai-ly.pdf
- [N8] Generali Việt Nam, quy tắc và điều khoản hợp đồng đại lý: https://generali.vn/page/thu-vien-thong-tin/tai-lieu-bieu-mau/quy-tac-va-dieu-khoan-cua-hop-dong-dai-ly-bao-hiem
- [N9] Topi, FYP trong bảo hiểm: https://topi.vn/fyp-trong-bao-hiem-la-gi.html
- [N10] Tin nhanh chứng khoán, tỷ lệ duy trì hợp đồng: https://www.tinnhanhchungkhoan.vn/bat-mi-ty-le-duy-tri-hop-dong-bao-hiem-post325439.html
- [N11] Báo Đầu tư, công bố tỷ lệ duy trì hợp đồng (2019): https://baodautu.vn/da-den-luc-buoc-cong-ty-bao-hiem-cong-bo-ty-le-duy-tri-hop-dong-d102157.html
- [N55] Doanh nhân (Báo Pháp luật), điều kiện tổ chức hoạt động đại lý: https://doanhnhan.baophapluat.vn/dieu-kien-to-chuc-hoat-dong-dai-ly-bao-hiem-52319.html
- [N57] Báo Đầu tư, văn phòng tổng đại lý DLVN tại TP.HCM: https://baodautu.vn/dai-ichi-life-viet-nam-khai-truong-van-phong-tong-dai-ly-thu-4-tai-tphcm-d183608.html
- [N58] Mô tả AD-Portal (trang thứ ba): https://mwm.ai/apps/ad-portal/1433468556
- [N59] Kinh tế đô thị, đội ngũ tư vấn tài chính DLVN: https://kinhtedothi.vn/dai-ichi-life-viet-nam-nang-tam-doi-ngu-tu-van-tai-chinh.html
- [N60] Bảo Việt Nhân thọ, điều khoản hợp đồng đại lý 2024: https://baovietnhantho.com.vn/storage/9b3b1d5f-4346-4458-a50c-cdf4fac2f27f/Dieu-khoan-HDDL-2024.pdf

Chu trình hợp đồng:

- [N12] Luật KDBH 2022 Điều 35: https://hethongphapluat.com/law-no-08-2022-qh15-dated-june-16-2022-on-insurance-business/dieu-35
- [N13] Luật KDBH 2022 Điều 37: https://hethongphapluat.com/law-no-08-2022-qh15-dated-june-16-2022-on-insurance-business/dieu-37
- [N14] DLVN, quy tắc điều khoản sản phẩm 2025: https://daiichilife.com.vn/storage/files/shares/Pdf-file/2025%20-%20QUY%20T%E1%BA%AEC%20%C4%90I%E1%BB%80U%20KHO%E1%BA%A2N%20S%E1%BA%A2N%20PH%E1%BA%A8M/QTDK%20ATSH%202025.pdf
- [N15] DLVN, "Khách hàng cần biết": https://daiichilife.com.vn/storage/files/1/Thong%20bao%20Dich%20vu/DLVN-Khach-hang-can-biet.pdf
- [N16] Thông tư 67/2023/TT-BTC: https://luatvietnam.vn/bao-hiem/thong-tu-67-2023-tt-btc-huong-dan-mot-so-dieu-luat-kinh-doanh-bao-hiem-275550-d1.html
- [N17] VnExpress, ghi âm khi tư vấn: https://vnexpress.net/tu-van-vien-ghi-am-nhung-gi-khi-tu-van-san-pham-bao-hiem-4826073.html
- [N18] Luật Việt Nam, điểm mới Luật KDBH sửa đổi 2025: https://luatvietnam.vn/bao-hiem/diem-moi-luat-kinh-doanh-bao-hiem-sua-doi-2025-563-106247-article.html
- [N19] Znews, từ 2026 đại lý nhân thọ không làm cho hai công ty: https://znews.vn/tu-2026-tu-van-vien-bao-hiem-nhan-tho-het-duoc-chay-2-chan-post1609935.html
- [N20] Thời báo Tài chính, Thông tư 96/2026/TT-BTC: https://thoibaotaichinhvietnam.vn/thong-tu-so-962026tt-btc-sua-nhieu-quy-dinh-ve-hoa-hong-dai-ly-co-so-tinh-phi-nhieu-loai-bao-hiem-200336.html
- [N61] Luật sư Việt Nam, điểm mới Thông tư 67/2023: https://lsvn.vn/nhung-diem-moi-cua-thong-tu-so-67-2023-tt-btc-ve-kinh-doanh-bao-hiem-1699872604-a137551.html
- [N62] Pacific Life, rà soát hợp đồng hằng năm: https://plpromise.pacificlife.com/home/insights/guide-to-conducting-annual-review.html
- [N52] LIMRA, purchase funnel (2017): https://limra.com/en/research/research-abstracts-public/2017/who-buys-what-and-why--the-purchase-funnel-series

Dữ liệu cá nhân, liên hệ khách:

- [N21] EY, Nghị định 356/2025/NĐ-CP: https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/nghi-dinh-so-356-2025-nd-cp-quy-dinh-chi-tiet-mot-so-dieu-va-bien-phap-thi-hanh-luat-bao-ve-du-lieu-ca-nhan
- [N22] Luật Bảo vệ dữ liệu cá nhân 2025, Điều 9: https://hethongphapluat.com/luat-bao-ve-du-lieu-ca-nhan-2025/dieu-9
- [N23] Tilleke & Gibbins, luật bảo vệ dữ liệu cá nhân mới: https://www.tilleke.com/insights/vietnams-new-personal-data-protection-law-a-closer-look/
- [N24] Luật Việt Nam, bảo vệ dữ liệu khách hàng trong bảo hiểm: https://luatvietnam.vn/bao-hiem/cong-ty-bao-hiem-phai-bao-ve-du-lieu-ca-nhan-cua-khach-hang-nhu-the-nao-563-103743-article.html
- [N25] Luật Việt Nam, dữ liệu cá nhân trong quảng cáo: https://luatvietnam.vn/linh-vuc-khac/su-dung-du-lieu-ca-nhan-trong-kinh-doanh-dich-vu-quang-cao-883-103715-article.html
- [N26] EY, Nghị định 330/2026 (xử phạt): https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-vn-decree-330-providing-sanctions-for-personal-data-protection.pdf
- [N27] Nghị định 91/2020/NĐ-CP, chương 2: https://hethongphapluat.com/nghi-dinh-91-2020-nd-cp-ve-chong-tin-nhan-rac-thu-dien-tu-rac-cuoc-goi-rac/chuong-2
- [N28] Nghị định 91/2020/NĐ-CP, chương 3: https://hethongphapluat.com/nghi-dinh-91-2020-nd-cp-ve-chong-tin-nhan-rac-thu-dien-tu-rac-cuoc-goi-rac/chuong-3
- [N64] Luật sư Việt Nam, thay đổi về xử lý dữ liệu cá nhân từ 01/01/2026: https://lsvn.vn/mot-so-thay-doi-can-luu-y-trong-xu-ly-du-lieu-ca-nhan-tu-01-01-2026-a167892.html
- [N65] Văn bản Nghị định 356/2025 (Bộ Tư pháp): https://vbpl.moj.gov.vn/TW/Lists/vbpq/Attachments/187276/ND.356.2025.doc

Lead, khách mồ côi, thị trường:

- [N29] VnExpress, mua bảo hiểm vì cả nể: https://vnexpress.net/mua-bao-hiem-vi-ca-ne-4592652.html
- [N30] Bảo Việt Nhân thọ, cẩm nang người tham gia 2023: https://www.baovietnhantho.com.vn/storage/99482879-fff2-4698-9c37-1f627b72f4ff/CamNangTGiaBH-2023.pdf
- [N31] VnEconomy, khai thác mới giảm: https://vneconomy.vn/doanh-thu-phi-bao-hiem-nhan-tho-khai-thac-moi-giam-tren-30-sau-4-thang-dau-nam.htm
- [N32] Doanh nhân (Báo Pháp luật), 9 tháng 2026: https://doanhnhan.baophapluat.vn/bao-hiem-nhan-tho-hon-11-2-trieu-hop-dong-con-hieu-luc-doanh-thu-khai-thac-moi-giam-10-6.html
- [N33] Tin nhanh chứng khoán, đại lý bảo hiểm đổi hướng: https://www.tinnhanhchungkhoan.vn/dai-ly-bao-hiem-to-chuc-ra-phanh-doi-huong-post395163.html
- [N34] VnEconomy, quy định mới chống ép mua bảo hiểm: https://vneconomy.vn/bo-sung-nhieu-quy-dinh-moi-nang-chat-ngan-tinh-trang-ep-khach-hang-mua-bao-hiem.htm
- [N53] Thời báo Tài chính, tuyển dụng đại lý 2026: https://thoibaotaichinhvietnam.vn/kho-khan-trong-tuyen-dung-dai-ly-thach-thuc-da-phuc-hoi-cua-thi-truong-bao-hiem-nhan-tho-202266.html
- [N63] VnEconomy, thị phần khai thác mới nửa đầu 2025: https://vneconomy.vn/cuoc-ruot-duoi-thi-phan-khai-thac-moi-tren-thi-truong-bao-hiem-nhan-tho.htm

Hiệu quả bán hàng, CRM khác:

- [N35] Lead Response Management Study: http://www.leadresponsemanagement.org/lrm_study
- [N36] SmartCompany, tóm tắt nghiên cứu HBR 2011: https://www.smartcompany.com.au/marketing/20110704-are-you-letting-online-leads-go-cold/
- [N37] Capgemini và LIMRA 2026: https://www.capgemini.com/us-en/news/press-releases/life-insurers-under-pressure-42-of-consumers-are-confused-and-unconvinced-by-policies/
- [N38] BCG 2019, kênh đại lý nhân thọ: https://www.bcg.com/publications/2019/reinventing-life-insurance-agency-distribution-globally.aspx
- [N39] AgencyBloc: https://agencybloc.com/who-we-serve/insurance-agencies/
- [N40] AgentCubed: https://agentcubed.com/explore
- [N41] VanillaSoft, chia lead: https://vanillasoft.com/platform/lead-management/routing-assignment
- [N42] HubSpot cho bảo hiểm: https://www.hubspot.com/crm-for-insurance
- [N43] Salesforce cho bảo hiểm nhân thọ: https://www.salesforce.com/financial-services/life-insurance-management-software/
- [N44] VIR, Manulife Việt Nam MaxX D: https://vir.com.vn/manulife-vietnam-launches-innovative-new-personal-virtual-assistant-for-agents-86005.html
- [N45] App Store, Generali GenLink: https://apps.apple.com/us/app/id1534083073
- [N46] App Store, MB Ageas M-Bro: https://apps.apple.com/th/app/m-bro/id6743780082
- [N47] Thanh tra, Sun Life SunSmart: https://thanhtra.com.vn/dau-tu-72A9E3223/sun-life-viet-nam-ra-mat-ung-dung-moi-sunsmart-203FC331.html
- [N48] MISA AMIS, quản lý khách hàng bằng Google Sheet: https://amis.misa.vn/45216/quan-ly-khach-hang-bang-google-sheet/
- [N49] MISA AMIS, bán hàng qua Zalo: https://amis.misa.vn/?p=294627
- [N50] HubSpot, sales workspace: https://knowledge.hubspot.com/prospecting/review-sales-activity-in-the-sales-workspace
- [N51] Zoho CRM, tìm bản ghi: https://help.zoho.com/portal/en/kb/crm/manage-crm-data/search-records/articles/search-records

Ghi chú đầy đủ của ba nhánh nghiên cứu (kể cả các mục chưa xác minh được) nằm ngoài repo, trong thư mục tạm của phiên làm việc, và có thể mất khi máy dọn dẹp.
