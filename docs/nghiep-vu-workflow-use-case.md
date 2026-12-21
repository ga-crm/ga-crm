# Phân tích nghiệp vụ: tác nhân, use case và workflow

**Cập nhật:** 22/12/2026. Tài liệu mô tả hệ thống **đang chạy** chứ không chép lại spec. Khi các nguồn khác nhau, thứ tự tin cậy là: code, rồi `docs/decisions.md` (mục ghi ngày muộn hơn thắng), rồi spec `requirement/` v2.1. Mã quy tắc (LEAD-12, USER-6...) và ngày quyết định ghi trong ngoặc để tra lại.

Sơ đồ viết bằng Mermaid, xem được trên GitHub, VS Code (bản xem trước Markdown) hoặc https://mermaid.live.

## Mục lục

1. [Tác nhân và phạm vi dữ liệu](#1-tác-nhân-và-phạm-vi-dữ-liệu)
2. [Bản đồ module](#2-bản-đồ-module)
3. [Use case theo tác nhân](#3-use-case-theo-tác-nhân)
4. [Workflow: mở GA và tài khoản](#4-workflow-mở-ga-và-tài-khoản)
5. [Workflow: cây đại lý](#5-workflow-cây-đại-lý)
6. [Workflow: lead](#6-workflow-lead)
7. [Workflow: chốt lead thành khách hàng](#7-workflow-chốt-lead-thành-khách-hàng)
8. [Workflow: khách hàng và hợp đồng](#8-workflow-khách-hàng-và-hợp-đồng)
9. [Workflow: nhập file](#9-workflow-nhập-file)
10. [Workflow: việc hằng ngày, nhắc việc, thông báo](#10-workflow-việc-hằng-ngày-nhắc-việc-thông-báo)
11. [Workflow: trợ lý AI](#11-workflow-trợ-lý-ai)
12. [Báo cáo](#12-báo-cáo)
13. [Điểm còn mở hoặc chưa làm](#13-điểm-còn-mở-hoặc-chưa-làm)

---

## 1. Tác nhân và phạm vi dữ liệu

| Tác nhân | Mã vai trò | Là ai | Phạm vi dữ liệu |
|---|---|---|---|
| Quản trị nền tảng | `PLATFORM_ADMIN` | Nhân sự DLVN, đứng ngoài mọi GA (ROLE-3) | Không đọc hay sửa dữ liệu nghiệp vụ của GA (TENANT-4); mọi lần đọc xuyên GA đều ghi audit `CROSS_TENANT_READ` |
| Giám đốc GA | `GAD` | Một người mỗi GA, có mọi quyền, đứng đầu cây (SUM) | Cả GA, thấy **mọi** liên hệ và ghi chú chăm sóc (09/12/2026) |
| Quản trị viên (thư ký GA) | `ADMIN` | Cấp AD ngay dưới Giám đốc; có mọi quyền trừ phần riêng của Giám đốc (04/12/2026) | Cả GA. Thấy liên hệ của **khách hàng**, không thấy liên hệ của **lead** và ghi chú chăm sóc (15/12/2026) |
| Trưởng ban | `BM` | Quản lý tuyến | Lead và khách của tuyến dưới, kèm liên hệ; ghi chú chăm sóc của khách bị che (15/12/2026) |
| Trưởng phòng | `UM` | Quản lý tuyến | Như BM |
| Tư vấn viên | `FC` | Đại lý bán hàng; SA là cấp Success ngang FC, không phải vai trò | Lead và khách của chính mình, cộng lead mình hỗ trợ (số bị che) |
| Khách vãng lai | (không đăng nhập) | Người điền form công khai của chiến dịch | Chỉ gửi form |
| Hệ thống | worker, vòng quét | Job nền (BullMQ), nhắc việc, trả lead về kho | Theo từng job |

Quy tắc chung:

- Mọi vai trò trong GA đều bán hàng dưới mã đại lý của mình (CLAUDE.md quy tắc 12).
- Quyền mở dữ liệu cả GA chỉ Giám đốc và Quản trị viên giữ, ma trận quyền không cấp được cho BM/UM/FC (`RUNNER_ONLY_PERMISSIONS`): `users.manage`, `leads.manage`, `reports.view_all`, `imports.*`, `agents.edit_tree`.
- BM/UM/FC mặc định chỉ có `imports.upload` và `ai.use`.
- Số bị che hiện `**********`; tìm theo số chỉ ra người mà người tìm được thấy số (03/12/2026).
- Bản ghi của GA khác trả 404 (TEN-3).

```mermaid
flowchart TB
    PA["Quản trị nền tảng<br/>(DLVN)"]
    subgraph GA["Một GA (tenant)"]
        GAD["Giám đốc GA · SUM"]
        AD["Quản trị viên · AD"]
        BM["BM"]
        UM["UM"]
        FC["FC / SA"]
        GAD --> AD
        GAD --> BM
        AD -.-> BM
        BM --> UM
        UM --> FC
        BM -.->|"nhảy cấp được"| FC
    end
    PA -->|"tạo GA, mời Giám đốc"| GAD
```

> Cấp trên cây: SUM 5 > AD 4 > BM 3 > UM 2 > FC = SA 1. Quản lý trực tiếp luôn cấp cao hơn đại lý, được nhảy cấp (`outranks`, 16-17/12/2026).

---

## 2. Bản đồ module

```mermaid
flowchart LR
    subgraph Nen["Nền tảng"]
        M1["M1 Tenant, cài đặt GA,<br/>gói dịch vụ"]
        M2["M2 Người dùng, lời mời,<br/>MFA, phân quyền"]
        M12["M12 Audit, PDP"]
    end
    subgraph Ban["Bán hàng"]
        M3["M3 Cây đại lý"]
        M4["M4 Pipeline lead,<br/>phân công, kho"]
        M5["M5 Ghi chú, góp ý,<br/>việc cần làm, lịch"]
        M8["M8 Chiến dịch,<br/>form công khai"]
    end
    subgraph KH["Khách hàng"]
        M6["M6 Khách hàng 360,<br/>hợp đồng, gia đình"]
        M7["M7 Nhập file Success"]
        SP["Danh mục sản phẩm,<br/>mã chờ duyệt"]
    end
    subgraph HT["Hỗ trợ"]
        M9["M9 Báo cáo, xuất file"]
        M10["M10 Trợ lý AI"]
        M11["M11 Thông báo, chat"]
    end
    M8 -->|"lead mới"| M4
    M7 -->|"lead, khách, HĐ, đại lý"| M4
    M7 --> M6
    M7 --> M3
    M7 -->|"mã mới"| SP
    M4 -->|"chốt"| M6
    M3 -->|"tuyến, phạm vi"| M4
    M3 --> M6
    M4 --> M5
    M6 --> M5
    M4 --> M9
    M6 --> M9
    M4 --> M11
    M5 --> M11
    M4 -.->|"ẩn danh"| M10
    M6 -.->|"ẩn danh"| M10
    M2 --> M12
    M4 --> M12
    M6 --> M12
```

---

## 3. Use case theo tác nhân

Mermaid không có sơ đồ use case riêng, nên dùng sơ đồ luồng: tác nhân bên trái, nhóm use case bên phải. Một tác nhân cấp trên làm được mọi use case của cấp dưới trong phạm vi của mình.

### 3.1 Quản trị nền tảng

```mermaid
flowchart LR
    PA(("Quản trị<br/>nền tảng"))
    subgraph UC["Console nền tảng"]
        U1(["Tạo GA và mời Giám đốc GA"])
        U2(["Sửa GA: tên, tạm ngưng, gói, hạn mức"])
        U3(["Xem tài khoản của GA, cấp lại lời mời"])
        U4(["Reset MFA"])
        U5(["Bật / tắt bắt buộc MFA toàn nền tảng"])
        U6(["Quản lý danh mục sản phẩm chung"])
        U7(["Giám sát hệ thống, chạy lại job lỗi"])
    end
    PA --- U1 & U2 & U3 & U4 & U5 & U6 & U7
```

### 3.2 Giám đốc GA và Quản trị viên

```mermaid
flowchart LR
    GAD(("Giám đốc GA"))
    AD(("Quản trị viên"))
    subgraph Rieng["Chỉ Giám đốc GA"]
        G1(["Sửa Cài đặt GA: hồ sơ, quy tắc lead, giờ yên lặng, MFA"])
        G2(["Cài đặt AI, khóa API"])
        G3(["Nhập loại sản phẩm vào danh mục"])
        G4(["Đọc góp ý cải thiện nền tảng"])
        G5(["Thấy mọi liên hệ và ghi chú chăm sóc"])
    end
    subgraph DieuHanh["Điều hành GA (cả hai)"]
        A1(["Mời, sửa, khóa, lưu trữ tài khoản, đổi mã đại lý"])
        A2(["Sửa ma trận quyền"])
        A3(["Thêm, sửa, chuyển, xóa đại lý trên cây"])
        A4(["Tạo lead GA, giao lead thẳng"])
        A5(["Kho lead chưa phân công"])
        A6(["Duyệt yêu cầu phân công"])
        A7(["Duyệt file nhập, xóa dữ liệu một lần nhập"])
        A8(["Duyệt mã sản phẩm mới"])
        A9(["Nhập file đại lý 01_Agents"])
        A10(["Xóa hẳn khách hàng"])
        A11(["Xem báo cáo cả GA, xuất file"])
        A12(["Quản lý chiến dịch, danh mục nguồn"])
        A13(["Xem nhật ký audit"])
    end
    GAD --- G1 & G2 & G3 & G4 & G5
    GAD --- A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 & A9 & A10 & A11 & A12 & A13
    AD --- A1 & A2 & A3 & A4 & A5 & A6 & A7 & A8 & A9 & A10 & A11 & A12 & A13
```

### 3.3 Quản lý tuyến (BM, UM)

```mermaid
flowchart LR
    M(("BM / UM"))
    subgraph Tuyen["Trong tuyến của mình"]
        L1(["Xem và sửa lead của tuyến, có liên hệ"])
        L2(["Xem khách của tuyến, ghi chú chăm sóc bị che, không sửa"])
        L3(["Góp ý trên lead, khách để kèm cặp"])
        L4(["Gửi yêu cầu phân công trong tuyến<br/>(khi được cấp leads.assign_line)"])
        L5(["Báo cáo lead, báo cáo theo tuyến"])
        L6(["Xem cây đại lý của mình"])
        L7(["Nhận thông báo hoạt động của tuyến dưới"])
    end
    M --- L1 & L2 & L3 & L4 & L5 & L6 & L7
```

### 3.4 Tư vấn viên (FC) và mọi người dùng

```mermaid
flowchart LR
    FC(("FC<br/>(mọi vai trò<br/>trong GA)"))
    subgraph Ban["Bán hàng"]
        F1(["Tạo lead tự khai thác, Thêm lead nhanh"])
        F2(["Ghi nhận chăm sóc: cách liên hệ, kết quả, hẹn lại"])
        F3(["Cập nhật giai đoạn, nhu cầu, kết quả chăm sóc"])
        F4(["Chốt lead thành khách"])
        F5(["Xin hỗ trợ / xin lead (yêu cầu phân công)"])
    end
    subgraph Khach["Khách hàng"]
        K1(["Thêm tay khách và hợp đồng"])
        K2(["Ghi chăm sóc khách, gia đình, giới thiệu"])
        K3(["Xem quyền lợi, khoảng trống, tín hiệu chăm sóc"])
    end
    subgraph File["Nhập file (gửi duyệt)"]
        I1(["Nhập lead của mình"])
        I2(["Nhập file khách Success / Nhập tất cả thông tin khách hàng"])
        I3(["Nhập hoạt động 07_Activities"])
    end
    subgraph Ngay["Hằng ngày"]
        D1(["Màn Hôm nay, việc cần làm, lịch"])
        D2(["Sổ tay của tôi"])
        D3(["Chat, thông báo"])
        D4(["Trợ lý AI"])
        D5(["Gửi góp ý cải thiện nền tảng"])
        D6(["Hồ sơ, giao diện, đổi mật khẩu, MFA"])
    end
    FC --- F1 & F2 & F3 & F4 & F5
    FC --- K1 & K2 & K3
    FC --- I1 & I2 & I3
    FC --- D1 & D2 & D3 & D4 & D5 & D6
```

### 3.5 Khách vãng lai và hệ thống

```mermaid
flowchart LR
    KV(("Khách vãng lai"))
    SYS(("Hệ thống"))
    P1(["Điền form công khai /:slug"])
    S1(["Nhắc việc mỗi phút: việc đến hạn, hẹn sắp tới, lead sắp quá hạn"])
    S2(["Vòng quét buổi sáng: việc quá hạn, tín hiệu khách, trả lead về kho"])
    S3(["Ghi file lớn theo lô"])
    S4(["Việc AI tự làm: bản tin sáng, tổng kết tuần..."])
    KV --- P1
    SYS --- S1 & S2 & S3 & S4
```

---

## 4. Workflow: mở GA và tài khoản

### 4.1 Mở một GA mới

```mermaid
sequenceDiagram
    actor PA as Quản trị nền tảng
    participant API as CRM
    actor GAD as Giám đốc GA
    PA->>API: Tạo GA (mã GA, tên, gói, email + mã đại lý Giám đốc)
    Note over API: Một giao dịch: tạo tenant, quyền mặc định,<br/>tài khoản Giám đốc INVITED, đưa lên cây ở SUM, audit
    API-->>PA: Link mời (hết hạn 7 ngày)
    PA->>GAD: Gửi link mời (ngoài hệ thống)
    GAD->>API: Mở /invites/:token, đặt mật khẩu
    API-->>GAD: Tài khoản ACTIVE
    GAD->>API: Đăng nhập
    API-->>GAD: Bắt buộc cài MFA (TOTP + 10 mã dự phòng)
    GAD->>API: Cài đặt GA, mời Quản trị viên và đại lý, nhập file 01_Agents
```

### 4.2 Vòng đời tài khoản (USER-9..15)

```mermaid
stateDiagram-v2
    [*] --> INVITED: Giám đốc / Quản trị viên mời<br/>(bắt buộc mã đại lý)
    INVITED --> ACTIVE: Nhận lời mời, đặt mật khẩu
    INVITED --> [*]: Thu hồi lời mời<br/>(chỉ khi chưa có lịch sử)
    ACTIVE --> DISABLED: Khóa tạm
    ACTIVE --> ARCHIVED: Nghỉ việc (trả lại mã đại lý)
    DISABLED --> INVITED: Kích hoạt lại (lời mời mới)
    ARCHIVED --> INVITED: Kích hoạt lại (lời mời mới)
    note right of DISABLED
        Khóa hoặc lưu trữ xóa ngay session, mật khẩu, MFA.
        Lead, khách vẫn đứng tên mã đại lý,
        Giám đốc được báo để giao lại.
    end note
```

Ghi chú:

- Không có tự đăng ký; email duy nhất toàn hệ thống; trong GA không ai tạo hay cấp được vai trò Giám đốc (`director_by_platform`).
- MFA bắt buộc với Giám đốc, Quản trị viên, Quản trị nền tảng, và mọi người khi GA bật `mfaForAll`.
- Đổi vai trò hay khóa có hiệu lực ngay ở request kế tiếp (USER-17).
- Đổi mã đại lý A sang B (13/12/2026): lead, khách, hợp đồng, việc và yêu cầu phân công chuyển sang B.

---

## 5. Workflow: cây đại lý

### 5.1 Thêm, chuyển, xóa đại lý

```mermaid
flowchart TD
    Start(["Giám đốc / Quản trị viên<br/>(agents.edit_tree)"]) --> Act{"Việc cần làm"}
    Act -->|"Thêm"| Add["Nhập mã, tên, cấp, quản lý trực tiếp"]
    Add --> Mgr{"Có quản lý?"}
    Mgr -->|"Không, và không phải Giám đốc<br/>hay cây đang trống"| E1["Từ chối: manager_required"]
    Mgr -->|"Có"| Rank{"Quản lý cấp cao hơn?"}
    Rank -->|"Không"| E2["Từ chối: manager_rank_too_low"]
    Rank -->|"Có"| OK1["Ghi + audit"]
    Act -->|"Chuyển quản lý<br/>(kéo thả cả nhóm)"| Move{"Kiểm tra"}
    Move -->|"Đại lý là Giám đốc"| E3["Từ chối: director_heads_tree"]
    Move -->|"Tạo vòng lặp"| E4["Từ chối: manager_cycle"]
    Move -->|"Sai cấp"| E2
    Move -->|"Hợp lệ"| OK2["Đổi quản lý, dựng lại tổ tiên, audit"]
    Act -->|"Xóa"| Prev["Xem trước: số lead, khách, HĐ, việc sẽ chuyển"]
    Prev --> Del{"Là Giám đốc / chính mình?"}
    Del -->|"Có"| E5["Từ chối"]
    Del -->|"Không"| OK3["Một giao dịch:<br/>lead, khách, HĐ, hồ sơ, việc mở → Giám đốc<br/>yêu cầu chờ bị hủy<br/>cấp dưới lên dưới quản lý của người bị xóa<br/>tài khoản bị khóa, hồ sơ đại lý bị ẩn"]
```

- Giám đốc luôn ở SUM và là người duy nhất không có quản lý (09/12/2026); Quản trị viên luôn ở AD.
- Liên kết sai cấp có từ trước được giữ, trang cây liệt kê để sửa tay (`rankIssues`).
- Nhập 01_Agents: chỉ Giám đốc / Quản trị viên. Dòng sai thứ bậc bị từ chối, dòng khác vẫn ghi; cảnh báo `director_rank_kept`, `admin_rank_kept`, `manager_missing_kept`...

---

## 6. Workflow: lead

### 6.1 Lead đi vào hệ thống

```mermaid
flowchart LR
    subgraph Nguon["Nguồn vào (origin)"]
        O1["GA: Giám đốc / Quản trị viên tạo"]
        O2["FC_OWN: đại lý tự tạo"]
        O3["IMPORT: file 13_Leads"]
        O4["PUBLIC_FORM: form chiến dịch"]
        O5["REFERRAL: người thân / khách giới thiệu"]
    end
    O1 & O2 & O3 & O5 --> Dup{"Số điện thoại<br/>đã có trong GA?"}
    O4 --> Dup2{"Số đã có?"}
    Dup -->|"Có"| R1["409 phone_exists<br/>(file: bản ghi mới hơn thắng,<br/>lead của FC khác: lead_of_other_agent)"]
    Dup -->|"Không"| New["Lead mới, giai đoạn Mới"]
    Dup2 -->|"Có"| ReReg["Ghi chú đăng ký lại,<br/>báo người giữ, nhóm kho<br/>Khách đăng ký lại"]
    Dup2 -->|"Không"| Pool["Lead chưa phân công"]
    New --> Who{"Ai giữ?"}
    Who -->|"FC_OWN, FC tự nhập"| Self["Chính người tạo"]
    Who -->|"GA tạo / file của Giám đốc"| Assign["Giao ngay hoặc vào kho<br/>(file chia theo cột tư vấn viên)"]
```

Bắt buộc khi tạo tay: họ tên, SĐT, nguồn, câu trả lời đồng ý liên hệ (LEAD-3). File lead của nhân viên phải gửi duyệt (mục 9).

### 6.2 Giai đoạn lead (stage)

```mermaid
stateDiagram-v2
    state "Mới (NEW)" as NEW
    state "Đã liên hệ (CONTACTED)" as CONTACTED
    state "Đã hẹn gặp (APPOINTMENT)" as APPOINTMENT
    state "Đã gặp (MET)" as MET
    state "Đã tư vấn / báo giá (PROPOSAL)" as PROPOSAL
    state "Đã nộp HSYCBH (SUBMITTED)" as SUBMITTED
    state "Đã phát hành HĐ (ISSUED)" as ISSUED
    state "Thất bại (LOST)" as LOST

    [*] --> NEW
    NEW --> CONTACTED: Ghi nhận liên hệ / phân loại nhu cầu
    NEW --> APPOINTMENT: Ghi nhận kết quả Hẹn gặp
    CONTACTED --> APPOINTMENT: Ghi nhận kết quả Hẹn gặp
    APPOINTMENT --> MET
    MET --> PROPOSAL
    PROPOSAL --> SUBMITTED: Đã chốt / chọn tay (cần số hồ sơ)
    SUBMITTED --> ISSUED: HĐ Đang hiệu lực / file Success
    CONTACTED --> LOST: Chốt xịt / Không quan tâm
    MET --> LOST
    PROPOSAL --> LOST
    LOST --> CONTACTED: Phân loại lại / giao lại
    ISSUED --> [*]
```

Quy tắc chuyển giai đoạn:

- Không chọn lại "Mới". Chỉ người quản lý lead đưa lead vào hoặc ra khỏi "Đã phát hành HĐ".
- Rời "Mới" sang giai đoạn khác "Thất bại" khi chưa có lần liên hệ nào: từ chối `contact_first` (20/12/2026).
- Chọn tay "Đã nộp HSYCBH" cần số hồ sơ 4-20 ký tự (`application_required`, 21/12/2026); "Đã chốt" cần số hồ sơ hoặc số HĐ 9 chữ số (LEAD-11).
- Chọn "Thất bại" kéo theo "Chốt xịt"; chọn "Đã nộp HSYCBH" kéo theo "Đã chốt".
- Mã nhu cầu do GA tự thêm không đổi giai đoạn (OPT-7).

### 6.3 Kết quả chăm sóc kéo theo giai đoạn

```mermaid
flowchart LR
    C0["Kết quả chăm sóc<br/>(careStatus)"] --> C1["Không quan tâm"] --> S1["→ Thất bại"]
    C0 --> C2["Tiềm năng thấp"] --> S2["giữ giai đoạn<br/>(Mới / Thất bại → Đã liên hệ)"]
    C0 --> C3["Tiềm năng cao"] --> S2
    C0 --> C4["Đã chốt"] --> S3["→ Đã nộp HSYCBH<br/>(đang Đã phát hành HĐ thì giữ)"]
    C0 --> C5["Chốt xịt<br/>(lý do bắt buộc trên form)"] --> S4["→ Thất bại,<br/>sáng hôm sau về kho"]
```

Nhu cầu (`interest`): Chưa nghe máy, Chưa xác định, Không quan tâm, Quan tâm nhân thọ, Quan tâm thẻ rời, cộng mã của GA. FC đổi nhu cầu lúc nào cũng được (khóa LEAD-14 đã bỏ, 20/12/2026).

### 6.4 Ghi nhận chăm sóc (17/12, sửa 20/12/2026)

```mermaid
flowchart TD
    A(["Người giữ lead / người hỗ trợ"]) --> B["Chọn cách liên hệ:<br/>Gọi điện, Zalo, Video call, Gặp mặt, Hội thảo"]
    B --> C{"Kết quả"}
    C -->|"Không nghe máy"| R1["Nhu cầu = Chưa nghe máy<br/>(nếu đang trống)"]
    C -->|"Đã nói chuyện"| R2["Không đổi gì"]
    C -->|"Hẹn gặp"| R3["Giai đoạn → Đã hẹn gặp<br/>(từ Mới / Đã liên hệ)"]
    C -->|"Từ chối"| R4["Nhu cầu = Không quan tâm,<br/>lead ở lại với FC"]
    R1 & R2 & R3 & R4 --> D["Hẹn lại: hôm nay, mai, 3 ngày, 1-2 tuần, ngày tự chọn<br/>(Chủ nhật dời sang thứ Hai, mặc định 08:00)"]
    D --> E["Tạo việc Liên hệ lại<br/>chấm Đúng hẹn / Trễ hẹn N ngày"]
    E --> F["Cập nhật cared_at, cột Tiến độ,<br/>thông báo hoạt động cho cấp trên"]
```

Ghi lùi tối đa 7 ngày, xóa trong 15 phút, sửa trong 24 giờ, tối đa 5 ảnh. Quản lý không ghi chăm sóc, mà để Góp ý.

### 6.5 Phân công, yêu cầu phân công và kho lead

```mermaid
flowchart TD
    Pool[("Kho Lead chưa phân công<br/>Mới · Chốt xịt · Quá hạn chăm sóc ·<br/>Không quan tâm · Khách đăng ký lại ·<br/>Của người đã nghỉ")]
    Pool -->|"Giám đốc / Quản trị viên<br/>giao thẳng (≤ 200 lead)"| Held["Lead có người giữ"]
    Req["Yêu cầu phân công<br/>(LEAD, CLIENT, SUPPORT, LEAVE_SUPPORT)"] -->|"Duyệt"| Held
    BMUM(["BM / UM có leads.assign_line,<br/>hoặc FC xin hỗ trợ"]) --> Req
    Held -->|"Khi giao"| T["Ghi lịch sử phân công,<br/>tạo việc Liên hệ trong N giờ (mặc định 48)"]
    Held -->|"Giao cho FC khác / giao lại lead Chốt xịt"| Restart["Chăm sóc lại từ đầu:<br/>kết quả trống, nhu cầu Chưa xác định,<br/>Thất bại → Đã liên hệ, nhãn Từng chốt xịt"]
    Held -->|"Vòng quét sáng: không chăm sóc<br/>quá abandonDays (mặc định 30)"| Pool
    Held -->|"Vòng quét sáng: Chốt xịt"| Pool
    Held -->|"Người giữ nghỉ"| Pool
```

```mermaid
stateDiagram-v2
    [*] --> PENDING: Gửi yêu cầu
    PENDING --> APPROVED: Giám đốc / Quản trị viên duyệt
    PENDING --> REJECTED: Từ chối
    PENDING --> CANCELLED: Người gửi hủy, hoặc mọi lead<br/>trong yêu cầu đã bị xóa / gộp
    APPROVED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

Lead FC tự khai thác không giao cho người khác được khi người tạo còn làm (`own_lead_locked`, LEAD-9), nhưng vẫn về kho khi Chốt xịt (20/12/2026).

---

## 7. Workflow: chốt lead thành khách hàng

```mermaid
sequenceDiagram
    actor FC as Người giữ lead
    participant L as Lead
    participant C as Khách hàng / Hợp đồng
    participant N as Thông báo
    FC->>L: Chốt lead (POST /leads/:id/convert)
    Note over FC,L: Bắt buộc: mã khách hàng 10 số, số HĐ 9 số,<br/>trạng thái HĐ: Đang hiệu lực hoặc Chờ phát hành
    alt Lead đã là khách
        L-->>FC: 409 lead_already_client
    else Hợp lệ
        L->>C: Một giao dịch: tạo / bổ sung khách và hợp đồng<br/>cho người giữ lead, liên kết lead ↔ khách (LEAD-32)
        alt Đang hiệu lực
            L->>L: Kết quả Đã chốt, giai đoạn → Đã phát hành HĐ
        else Chờ phát hành
            L->>L: Kết quả Đã chốt, giai đoạn → Đã nộp HSYCBH
        end
        L->>N: Hoạt động đội cho cấp trên, audit
    end
    Note over C: Lần nhập file Success sau khớp theo mã khách hàng<br/>và số HĐ, đẩy giai đoạn lead lên (LEAD-33)
```

Chỉ trạng thái thật sự mất (Mất hiệu lực, Hủy, Chấm dứt, Từ chối, Thanh lý) mới vào tab "Có HĐ mất hiệu lực" (21/12/2026).

---

## 8. Workflow: khách hàng và hợp đồng

### 8.1 Ba cách có khách hàng

```mermaid
flowchart LR
    W1["Thêm tay<br/>(khách + hợp đồng)"] --> K
    W2["Chốt lead"] --> K
    W3["Nhập file Success /<br/>Nhập tất cả thông tin khách hàng"] --> K
    K{"Khớp theo<br/>Mã khách hàng<br/>(10 số, duy nhất trong GA)"}
    K -->|"Chưa có"| N["Khách mới"]
    K -->|"Đã có"| U["Bổ sung ô còn trống /<br/>bản mới hơn thắng"]
    N & U --> Own["Sở hữu: người nhập / người giữ lead<br/>(hợp đồng ghi theo mã đại lý người nhập)"]
    Own --> V["Khách 360: hợp đồng, sản phẩm,<br/>gia đình, quyền lợi, tín hiệu, chăm sóc"]
```

- Mã khách hàng bắt buộc với Bên mua BH thêm tay; trùng mã thì `client_code_exists`; đã có mã thì không xóa được (07/12/2026).
- UM/BM xem khách của tuyến nhưng không sửa (`client_not_yours`). Xóa hẳn khách chỉ Giám đốc và Quản trị viên, có xem trước.
- Mỗi lần mở trang khách ghi audit `VIEW_CLIENT` (CUS-9).

### 8.2 Mô hình dữ liệu khách hàng

```mermaid
erDiagram
    CLIENT ||--o{ POLICY_ROLE : "đóng vai trò"
    POLICY ||--|{ POLICY_ROLE : "có"
    POLICY ||--|{ PRODUCT_LINE : "gồm"
    PRODUCT_LINE }o--|| PRODUCT : "mã sản phẩm"
    CLIENT ||--o{ FAMILY_LINK : "quan hệ"
    CLIENT ||--o{ CARE_RECORD : "chăm sóc"
    CLIENT ||--o{ APPLICATION : "hồ sơ YCBH"
    CLIENT }o--o{ AGENT : "phụ trách / xem"
    LEAD |o--o| CLIENT : "chốt thành"
    CLIENT {
        string success_code "Mã KH 10 số"
        string tier "Thân thiết, Bạc, Vàng, Kim Cương"
        text care_info "riêng tư"
    }
    POLICY {
        string policy_no "9 số, duy nhất trong GA"
        string status "chữ Success"
    }
    POLICY_ROLE {
        string role "PO, LI, BEN"
    }
    PRODUCT_LINE {
        int stt "STT SP"
        string type "BH chính, Song hành, Bổ sung"
    }
    CARE_RECORD {
        string kind "Bồi thường, Hội thảo, Khám SK, Quà, Thăm..."
    }
```

Tín hiệu chăm sóc (mục 10.11): đến hạn phí, chưa đóng phí, APL, đáo hạn, không hiệu lực, mất hiệu lực, sinh nhật, khoảng trống quyền lợi (thiếu sức khỏe, bệnh hiểm nghèo hoặc tai nạn), người nhà chưa có bảo hiểm.

---

## 9. Workflow: nhập file

### 9.1 Các màn hình nhập

| Màn hình | Sheet / file | Ai nhập |
|---|---|---|
| `/leads/import` | 13_Leads | Mọi người (nhân viên gửi duyệt) |
| `/clients/import` | 02_Clients, 03_Policies, 04_Policy_Products, 05_Applications; file Success 1 sheet; "Danh sách khách hàng" | Mọi người (nhân viên gửi duyệt) |
| `/clients/import-all` | File 3 sheet: Khách hàng, Sản phẩm, Loại sản phẩm (một lần nhập) | Mọi người (nhân viên gửi duyệt) |
| `/products/import` | Sản phẩm (ghép vào HĐ đã có); Loại sản phẩm (ghi thẳng danh mục) | Giám đốc / Quản trị viên; loại sản phẩm chỉ Giám đốc |
| `/agents/import` | 01_Agents | Giám đốc / Quản trị viên |
| `/activities/import` | 07_Activities | Theo quyền nhập |

### 9.2 Trạng thái một lần nhập

```mermaid
stateDiagram-v2
    state "Đang đọc (PARSING)" as PARSING
    state "Đã kiểm tra (VALIDATED)" as VALIDATED
    state "Chờ duyệt (PENDING_REVIEW)" as PENDING_REVIEW
    state "Bị từ chối (REJECTED)" as REJECTED
    state "Đang ghi theo lô (COMMITTING)" as COMMITTING
    state "Đã ghi (COMMITTED)" as COMMITTED
    state "Lỗi (FAILED)" as FAILED
    state "Đã xóa dữ liệu (REVERTED)" as REVERTED

    [*] --> PARSING: Trình duyệt đọc file, gửi các dòng
    PARSING --> VALIDATED: Lập kế hoạch: lỗi, cảnh báo theo dòng
    VALIDATED --> PENDING_REVIEW: Nhân viên Gửi duyệt<br/>(file lead, file khách)
    PENDING_REVIEW --> REJECTED: Từ chối kèm ghi chú
    PENDING_REVIEW --> COMMITTED: Duyệt (người duyệt sửa ô / bỏ dòng được)
    VALIDATED --> COMMITTED: Giám đốc / Quản trị viên Xác nhận ghi<br/>(dưới 2.000 dòng, một giao dịch)
    VALIDATED --> COMMITTING: Từ 2.000 dòng: worker ghi lô 500
    PENDING_REVIEW --> COMMITTING
    COMMITTING --> COMMITTED
    COMMITTING --> FAILED: Lô lỗi / đứng 10 phút (import_interrupted)
    COMMITTED --> REVERTED: Xóa dữ liệu của lần nhập<br/>(bắt buộc ghi chú, không hoàn tác)
    VALIDATED --> [*]: Hủy
    REJECTED --> [*]
```

```mermaid
flowchart LR
    F["File Excel"] -->|"đọc theo tiêu đề cột,<br/>giữ số 0 đầu"| B["Trình duyệt<br/>(file chỉ ở IndexedDB)"]
    B -->|"chỉ cột của mẫu"| P["Kế hoạch nhập<br/>(cùng hàm cho xem trước và ghi)"]
    P --> Pre["Xem trước: mới / cập nhật / bỏ qua,<br/>lỗi + cảnh báo, báo cáo lỗi .xlsx"]
    Pre --> W["Ghi + audit IMPORT"]
    W --> Q["Mã sản phẩm lạ → hàng Mã sản phẩm chờ duyệt"]
    W --> L["Lead / khách khớp, đẩy giai đoạn lead"]
```

PDP: không lưu số CCCD, số tài khoản ngân hàng, dữ liệu sức khỏe từ file Success (CLAUDE.md quy tắc 5).

### 9.3 Mã sản phẩm chờ duyệt (10/12/2026)

```mermaid
flowchart LR
    I["Lần nhập đã ghi"] --> T{"Mã sản phẩm<br/>so với danh mục"}
    T -->|"Chưa có"| NEW["Yêu cầu NEW"]
    T -->|"Khác tên / loại / vai trò"| DIFF["Yêu cầu DIFFERENT"]
    NEW & DIFF --> NTF["Thông báo PRODUCT_CODES_PENDING<br/>cho Giám đốc, Quản trị viên"]
    NTF --> R(["Người có products.review"])
    R -->|"Thêm (chỉ NEW)"| A["ADDED: vào danh mục ở trạng thái Nháp"]
    R -->|"Gộp (chỉ NEW)"| M["MERGED: thành mã phụ alias_of"]
    R -->|"Bỏ qua"| S["SKIPPED: danh mục giữ nguyên"]
```

Mã chưa có không chặn file; hợp đồng giữ mã ghi trong file.

---

## 10. Workflow: việc hằng ngày, nhắc việc, thông báo

### 10.1 Một ngày của tư vấn viên

```mermaid
flowchart TD
    S(["Đăng nhập"]) --> H["Màn Hôm nay:<br/>việc hôm nay + quá hạn, lead mới,<br/>khách đến hạn phí 7 ngày, sinh nhật"]
    H --> L["Mở lead / khách từ việc"]
    L --> G["Ghi nhận chăm sóc → việc Liên hệ lại"]
    G --> U["Cập nhật trạng thái / chốt"]
    H --> C["Lịch tuần / tháng, feed ICS"]
    H --> AI["Hỏi trợ lý AI: hôm nay làm gì,<br/>soạn tin nhắn, xử lý từ chối"]
    H --> CM["Đọc góp ý mới của quản lý"]
```

### 10.2 Nhắc việc và vòng quét (`reminders.job.ts`)

```mermaid
flowchart LR
    subgraph Phut["Mỗi phút"]
        P1["TASK_DUE: việc đến hạn"]
        P2["APPOINTMENT_SOON: hẹn trong 15 phút"]
        P3["LEAD_DEADLINE_SOON: sắp quá hạn liên hệ"]
    end
    subgraph Sang["Mỗi sáng"]
        S1["TASKS_OVERDUE: việc quá hạn"]
        S2["TEAM_OVERDUE: việc quá hạn của tuyến"]
        S3["CLIENT_SIGNALS: tín hiệu chăm sóc khách"]
        S4["Trả lead không chăm sóc quá hạn về kho"]
        S5["Trả mọi lead Chốt xịt về kho"]
    end
```

### 10.3 Thông báo hoạt động của đội (16/12/2026)

```mermaid
flowchart LR
    E["FC: ghi nhận liên hệ, lead mới,<br/>đổi giai đoạn, chốt xịt, khách mới"] --> R{"Người nhận"}
    R --> R1["Mọi cấp trên trên cây"]
    R --> R2["Giám đốc GA"]
    R --> R3["Quản trị viên"]
    R1 & R2 & R3 --> G["Gộp theo người, loại, ngày khi chưa đọc,<br/>ghi tối đa 3 tên khách, không bao giờ có SĐT"]
    G --> O["Bấm mở danh sách lọc ?notice="]
    X["Nhập file, form công khai,<br/>vòng quét tự động"] -.->|"không báo"| R
```

- Góp ý trên lead / khách báo quản lý trực tiếp, Giám đốc, Quản trị viên (`TEAM_COMMENT`, luôn bật).
- Kênh hiện chỉ trong app; người dùng bật / tắt từng loại (NTF-3), lưu 180 ngày.
- Chat 1:1 và nhóm trong một GA (Socket.IO), có tệp, nhãn dán, nhắc tên.

---

## 11. Workflow: trợ lý AI

```mermaid
sequenceDiagram
    actor U as Người dùng (ai.use)
    participant AI as Trợ lý AI
    participant CRM as Dữ liệu CRM
    participant PS as Bộ ẩn danh
    participant LLM as Nhà cung cấp mô hình
    U->>AI: Câu hỏi theo màn hình đang xem
    AI->>CRM: Công cụ đọc: my_day, list_leads, get_lead,<br/>list_clients, get_client (trong phạm vi người hỏi)
    Note over CRM: RLS vai trò crm_ai, ghi chú chăm sóc chỉ khi<br/>người hỏi phụ trách khách hoặc là Giám đốc, audit AI_READ
    CRM-->>PS: Dữ liệu
    PS->>PS: Tên, số HĐ → token, xóa SĐT, email, địa chỉ,<br/>dãy số dài, bỏ câu về sức khỏe, không gửi mã KH
    PS->>LLM: Dữ liệu ẩn danh (DeepSeek không bao giờ nhận dữ liệu CRM)
    LLM-->>AI: Trả lời
    AI-->>U: Trả lời (token đổi lại thành tên) + tối đa 3 câu hỏi gợi ý
```

- Khóa API riêng của GA (mã hóa AES-256-GCM) hoặc khóa nền tảng; ngân sách token hằng tháng theo gói.
- Việc tự làm (mặc định tắt): bản tin sáng, chào lead mới được giao, lời chúc khách, tổng kết tuần. AI chỉ soạn nháp và gửi thông báo, không tự ghi dữ liệu.
- Bộ nhớ AI chỉ về chính người dùng, tối đa 50 điều; hội thoại riêng tư (AI-7).

---

## 12. Báo cáo

| Báo cáo | Đường dẫn | Nội dung |
|---|---|---|
| Báo cáo lead | `/leads/report` | Tổng, mới trong ngày / tuần / tháng, đã liên hệ, chưa liên hệ sau 12 giờ, theo nhu cầu, kết quả chăm sóc, nguồn; lọc ngày nhận và kết quả chăm sóc; bấm số mở đúng các lead. Không cho FC |
| R1 Chuyển đổi | `/reports/conversion` | Lead → khách, có cột Tiềm năng cao / thấp |
| R2 Hoạt động đại lý | `/reports/activities` | Liên hệ, góp ý, tiến độ; biểu đồ, heatmap |
| R3 Phễu nguồn / chiến dịch | `/reports/funnel` | Theo nguồn và chiến dịch |
| R5 Pipeline theo đội | `/reports/pipeline` | Theo cây đại lý |
| R7 Khối lượng chăm sóc | `/reports/care` | Chăm sóc khách |
| R8 Bàn giao lead | `/reports/handovers` | Các lần giao lại |
| Trang chủ | `/reports/dashboard` | Số tổng quan |

Phạm vi (RPT-3): FC thấy số của mình, BM/UM thấy tuyến, Giám đốc và Quản trị viên thấy cả GA. Mọi lần xuất file ghi audit `EXPORT`, liên hệ trong file che theo quyền người xem.

---

## 13. Điểm còn mở hoặc chưa làm

| Điểm | Trạng thái |
|---|---|
| Tự chia lead từ form công khai (LEAD-27) | Chưa làm |
| Thông báo qua web push / email (NTF-1) | Chưa làm, hiện chỉ trong app |
| Báo cáo R4, R6; xuất báo cáo phía máy chủ (RPT-6) | Chưa làm |
| Xuất dữ liệu rồi xóa GA khi rời nền tảng (TENANT-6) | Chưa làm |
| Chạy tiếp lần nhập lớn bị ngắt | Chưa làm (lần nhập bị đóng `import_interrupted`) |
| Khóa HMAC cho chuỗi hash audit | Còn mở |
| Kết quả "Không quan tâm" vẫn đưa lead sang Thất bại | Còn mở (mục 20/12/2026 trong `decisions.md`) |
| Lead / khách của người bị khóa: ai giao lại | Câu hỏi mở 12e |
| Dòng đại lý mới trong file không có quản lý | Câu hỏi mở M |
| Quản trị viên và việc AI tự làm: `readsCrm` cho đọc CRM, quyết định 7f ghi bị từ chối (`ai_agent_unavailable`) | Cần rà lại cho khớp |
