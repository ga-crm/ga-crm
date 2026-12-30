# Decisions

Where this repo differs from `requirement/` (spec v2.1 since 2026-11-09), and what is still to be built. Rule IDs and section numbers below follow v2.1; entries written earlier were renumbered on 2026-11-09.

## 2026-11-05: differences from the spec

The project owner asked for NestJS, React and MongoDB in Docker. The spec (section 2.2) describes a Next.js monorepo. These follow from that request:

| Spec | This repo | Why | Impact |
|---|---|---|---|
| Next.js route handlers and Server Components | NestJS API + React SPA (Vite) | Owner's request | No server rendering. First paint comes from the client. |
| Better Auth | Own session module: random token in an HTTP-only cookie, SHA-256 hash in `sessions` | Better Auth targets the Next.js setup in the spec | Same behaviour as USER-17. MFA, reset and SSO must be built here. |
| Zod schemas shared by client and server, `zod-to-openapi` | class-validator DTOs and `@nestjs/swagger` on the API; Zod in frontend forms | Standard NestJS approach that drives Swagger UI | Validation is written twice, which section 2.1 #3 wanted to avoid. A shared contract package can be added later. |
| pnpm + Turborepo, `apps/*`, `packages/*` | npm, `backend/` and `frontend/` | Owner asked for backend and frontend projects | Move when shared packages are needed. |
| shadcn/ui, TanStack Table | Small Tailwind components in `frontend/src/components/ui.tsx`, plain tables | Enough for this slice | Revisit with the leads list. |
| MongoDB Atlas, mongodb-memory-server in tests | Docker single-node replica set; e2e uses database `ga_crm_test` | Owner's request | Atlas Search and Vector Search are not available locally; revisit at the AI slice. |
| `/api/v1/openapi.json` requires login | Served with Swagger UI, without login, outside production only | Easier local use | Disabled in production. |
| `accounts.password` (Better Auth) | `users.passwordHash` with `select: false` | No Better Auth | None. |

## 2026-11-05: UI follows requirement/desigin/desigin.md

The project owner asked to refactor the UI to this design system. It replaces the visual rules of section 21.1 (Dai-ichi tokens, pill badges, eyebrow headers) and the bottom navigation of section 21.2. Tokens live in `frontend/src/index.css`.

| Design system | This repo | Why |
|---|---|---|
| Proprietary variable typeface | Inter Variable | The document names it as a substitute; it has the required weight below 400 |
| Vendor name and logo | Own "GA" mark, no vendor branding | Only the visual language is adopted |
| 450 px interior hero band | Compact hero on the home page only; list pages get a plain title | Work screens need the table above the fold |
| 20 px table headers over 14 px cells, hairline rules between all rows | 14 px / 500 headers, hairline under the header, lighter `band` rules between rows | Readable density in wide tables such as the permission matrix |
| Blue is the only colour | One acting colour (blue by default, the user can change it), plus alert red for errors and destructive actions | Section 21.1 keeps red for errors |
| Lavender band, sky panel, gradient promo strip, floating button, link-column footer | Not used | No screen needs them yet |

## 2026-11-05: Cá nhân hóa và đổi mật khẩu

Bổ sung theo yêu cầu của chủ dự án, đặc tả chưa có các mục này.

| Nội dung | Cách làm | Lý do |
|---|---|---|
| `POST /auth/password/change` | Kiểm tra mật khẩu hiện tại, đăng xuất mọi thiết bị khác, cấp session mới | Đặc tả mục 17.2 chỉ có quên và đặt lại mật khẩu qua email |
| `users.appearance` qua `PATCH /me` | Lưu theo tài khoản, dùng được trên mọi thiết bị; `localStorage` chỉ để tránh chớp màn hình khi tải | Yêu cầu là cài đặt của từng người dùng |
| 5 chủ đề + theo hệ thống | Mỗi chủ đề chỉ đổi biến màu trong `index.css`; có test chặn việc đổi bo góc, cỡ chữ hay khoảng cách | Yêu cầu chỉ cá nhân hóa màu, không đổi viền |
| Màu nhấn tùy chọn | Tự chỉnh sáng/tối để đạt WCAG AA trên mọi chủ đề | Tránh tạo ra giao diện không đọc được; khác nguyên tắc "chỉ màu xanh hành động" của design system |
| Màu nhấn đỏ vẫn chọn được | Chưa chặn | Có thể nhầm với màu báo lỗi; chờ Product Owner quyết định nếu cần |

## 2026-11-05: Sidebar, state trên URL, quản trị mật khẩu

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Sidebar thay hàng tab | Thanh trên + sidebar, thu gọn còn icon, dạng drawer dưới 1024px. Khác "two-storey chrome" của design system và thanh dưới đáy ở mục 21.2 | Yêu cầu của chủ dự án; các module sau sẽ nhiều mục, không vừa một hàng ngang |
| State màn hình trên URL | Trang, bộ lọc, tìm kiếm, dialog nhập liệu đang mở nằm trong query string (`lib/useUrlState.ts`) | Reload, nút Back và chia sẻ link giữ nguyên vị trí |
| Không đưa lên URL | Mật khẩu, nội dung form đang gõ, link chứa token, hộp thoại xác nhận thao tác nguy hiểm | Tránh lộ bí mật qua lịch sử trình duyệt, tránh mở lại thao tác nguy hiểm khi reload |
| Từ khóa tìm kiếm trên URL | `q` có thể chứa họ tên, email | Đánh đổi để giữ state; API cũng nhận `q` qua query string. Cần xem lại khi làm PDP cho lead và khách hàng |
| Thao tác phụ trong menu "⋯" | Native Popover API | Cột thao tác không tràn khi nội dung hẹp lại vì sidebar |
| Popover tài khoản, `/settings/appearance`, `/settings/password` | Cấu hình cá nhân mở từ avatar, không nằm trong sidebar | Yêu cầu của chủ dự án |
| `POST /users/:id/password` | Người có `users.manage` đặt mật khẩu trực tiếp, người dùng bị đăng xuất mọi thiết bị | Yêu cầu của chủ dự án, đặc tả không có. Chưa bắt đổi mật khẩu ở lần đăng nhập sau |
| `POST /users/:id/password-reset` + `/auth/password/reset` | Link dùng một lần, hiệu lực 1 giờ (USER-16). Quản trị viên sao chép link vì chưa có email | Lỗi dùng `invite_invalid` theo mục 17.2, màn hình hiện thông báo riêng |
| `GET /auth/password/reset/:token` | Thêm so với mục 17.2 | Màn hình cần hiện email và báo link hỏng trước khi nhập mật khẩu |

## 2026-11-05: Khung cố định theo màn hình, mật độ cho PC

Theo yêu cầu của chủ dự án. Khác design system ở các điểm sau.

| Design system | Dự án | Lý do |
|---|---|---|
| Trang cuộn, các dải nối tiếp, footer | Khung bằng đúng chiều cao màn hình, chỉ vùng nội dung cuộn, bỏ footer | Là ứng dụng làm việc: tiêu đề, bộ lọc, phân trang luôn trong tầm mắt |
| Cột nội dung căn giữa có giới hạn | Nội dung dùng hết chiều rộng cạnh sidebar | Bảng rộng tận dụng màn hình PC |
| Tiêu đề trang 32px, control 44px | Tiêu đề 24px; control 36px từ 768px trở lên, vẫn 44px trên điện thoại | Mật độ phù hợp PC. Dưới 768px vẫn cuộn cả trang như cũ |
| Không có viền ở bảng | Viền trên phân trang và dưới tiêu đề bảng | Phân biệt phần cố định với phần cuộn |

Form: mỗi ô nhập luôn chừa sẵn một dòng lỗi (`Field`), lỗi chung của form có ô riêng (`FormError`), nên báo lỗi không đổi chiều cao. Lỗi từ API như `email_taken` hiện ngay tại ô liên quan. Ô mã đại lý luôn hiển thị thay vì chỉ hiện khi chọn vai trò đại lý, để modal không đổi chiều cao khi chọn vai trò.

Tên GA nằm trên header, canh theo cột nội dung cạnh sidebar. Breadcrumb bắt đầu từ nhóm (`Quản trị › Người dùng`) và nằm phía trên tiêu đề trang.

Cài đặt cá nhân chuyển từ popover avatar vào sidebar; avatar chỉ còn thông tin tài khoản và đăng xuất.

## 2026-11-05: Nhật ký hiện người thực hiện

`GET /audit` trả thêm `actor` và `target` để hiện theo UI-3. Tên chỉ lấy trong GA đang xem. Nhân sự DLVN hiện là "Quản trị nền tảng" thay vì họ tên. Người đã bị thu hồi lời mời hiện "Người dùng đã xóa", vì nhật ký không lưu tên vào `meta`.

## 2026-11-05: Tăng cứng đăng nhập và chống spam

**Giữ session phía server, không dùng JWT.** USER-17 yêu cầu thu hồi ngay khi khóa người dùng, và Actor được dựng lại từ DB ở mỗi request. JWT sẽ cần thêm danh sách thu hồi tra DB ở mỗi request nên không đổi được gì mà còn phức tạp hơn. Cookie là `HttpOnly`, `SameSite=Lax`, `Secure` và có tiền tố `__Host-` ở production; DB chỉ lưu SHA-256 của token.

**Khóa theo tài khoản + IP, không theo riêng tài khoản.** Nếu khóa theo tài khoản, ai cũng có thể khóa GA_HEAD chỉ bằng cách gửi sai mật khẩu. Tấn công từ nhiều IP vẫn chịu chung giới hạn 5 lần sai/phút theo tài khoản. Tài khoản không tồn tại được xử lý y hệt nên không lộ email nào có thật.

**Giới hạn hàng đợi băm mật khẩu ở 64.** Scrypt dùng 64 MB và khoảng 50 ms CPU mỗi lần, nên hàng đợi không giới hạn sẽ khiến mọi người cùng chờ. Quá mức thì trả 503 `server_busy` kèm `Retry-After`. Đo ở 1000 request cùng lúc từ 1000 IP giả lập: 926 bị từ chối ngay, lâu nhất 3,6 giây, `/health` p95 74 ms.

**Giới hạn IP chung nâng lên 3000/phút, thêm 600/phút theo người dùng.** Mục 17.1 ghi 600/phút và cả văn phòng GA có thể dùng chung một IP, nên 600 áp theo người dùng đã đăng nhập.

**Route đăng nhập cho 60 lần/phút theo IP, thay vì 10 như mục 17.1 (PO quyết định ngày 05/11/2026).** Cả văn phòng GA có thể dùng chung một IP, nên 10 lần/phút có thể chặn cả người nhập đúng mật khẩu vào đầu giờ sáng. Việc dò mật khẩu vẫn bị chặn bởi giới hạn số lần sai: 5 lần/phút theo tài khoản, 50 lần/15 phút theo IP và khóa tạm theo tài khoản + IP.

**Không dùng CORS.** Frontend và API cùng origin qua proxy. Yêu cầu ghi có `Origin` lạ, `Origin: null` hoặc `Sec-Fetch-Site` khác cùng origin đều bị 403.

**`TRUST_PROXY_HOPS` phải đúng khi triển khai.** Thấp quá thì mọi người bị tính chung IP của proxy; cao quá thì client giả được IP bằng `X-Forwarded-For`.

**Link cũ mất hiệu lực khi đổi vai trò hoặc trạng thái (ROLE-4).** Nếu không, người giữ link mời hoặc link đặt lại tạo từ trước có thể chiếm tài khoản vừa được nâng thành GA_HEAD. Người giữ `users.manage` không phải GA_HEAD cũng không tự đổi được vai trò và mã đại lý của mình.

## 2026-11-05: Badge có thêm màu trạng thái, bảng phân trang cố định cột

Theo yêu cầu của người dùng, badge có thêm xanh lá, hổ phách và tím ngoài các màu của design system để nhật ký dễ quét. Xanh dương vẫn là màu duy nhất cho thao tác; các màu mới chỉ dùng để gắn nhãn trạng thái và nhãn chữ vẫn mang ý nghĩa chính.

Trong nhật ký: đăng nhập và tạo mới màu xanh lá, cập nhật xanh dương, đăng xuất xám, đăng nhập thất bại hổ phách, xóa đỏ, đổi phân quyền và truy cập của nền tảng màu tím. Đăng nhập thất bại không dùng đỏ vì thường chỉ là gõ sai, còn đỏ dành cho thao tác phá hủy.

Các bảng phân trang dùng `table-layout: fixed` để cột không nhảy khi chuyển trang. Nội dung dài bị cắt và xem đầy đủ khi rê chuột.

## 2026-11-05: Bộ lọc bảng dữ liệu

Nhật ký lọc được theo email, IP, vai trò, hành động và sắp xếp theo thời gian; Người dùng lọc theo từ khóa, vai trò, trạng thái và sắp xếp theo lần đăng nhập gần nhất; GA lọc theo từ khóa và trạng thái. Trạng thái bộ lọc nằm trên URL nên giữ được khi tải lại và gửi link.

Theo yêu cầu của người dùng, bộ lọc không hiện nhãn phía trên: placeholder và lựa chọn mặc định ("Tất cả vai trò") đã đủ rõ. Tên bộ lọc vẫn có cho trình đọc màn hình.

**Lọc vai trò trong nhật ký dùng vai trò hiện tại,** vì sự kiện không lưu vai trò tại thời điểm xảy ra. Người vừa đổi vai trò sẽ hiện theo vai trò mới.

**Email và IP nằm trên URL** nên có thể xuất hiện trong lịch sử trình duyệt và log của proxy. Đây là đánh đổi để giữ được trạng thái lọc theo yêu cầu.

**Không lọc được nhân sự DLVN.** Tìm theo email, vai trò hay IP đều không trả về sự kiện của họ, để GA không dò được thông tin vốn bị ẩn.

**Bảng GA chưa sắp xếp theo hoạt động gần nhất,** vì giá trị này được tính từ bảng người dùng cho từng trang, chưa sắp xếp được ở DB nếu không lưu thêm dữ liệu.

## 2026-11-06: Router dùng createBrowserRouter và lazy load

Có dùng `createBrowserRouter`: mỗi màn hình là một chunk riêng, tải khi mở lần đầu hoặc khi rê chuột vào sidebar. Thư viện đọc Excel nặng khoảng 360 kB chỉ tải ở màn hình Nhập dữ liệu. Màn hình tải lỗi (mạng rớt, vừa có bản mới) hiện thông báo kèm nút tải lại, sidebar vẫn giữ nguyên.

Sidebar chỉ hiện tính năng đã làm xong và người dùng có quyền. Quyền chưa có tính năng hiện nhãn "Sắp có" ở trang chủ, thay vì để link hỏng.

## 2026-11-06: Cây đại lý và nhập dữ liệu

**Nhập tay ngoài đặc tả.** Mục 17.6 chỉ có đổi quản lý. Theo yêu cầu của người dùng có thêm `POST /agents` và `PATCH /agents/{code}`, dùng quyền `agents.edit_tree`, với các trường giống file mẫu.

**Chưa có object storage nên không lưu file gốc.** Khác IMP-1, IMP-14 và `PUT /imports/{id}/file`: file chỉ được đọc trong trình duyệt và không được lưu ở đâu cả. Cột cấm vì vậy cũng không bao giờ rời trình duyệt.

**Thông báo lỗi từng dòng nằm ở backend,** khác quy tắc mọi chữ nằm trong `vi.json`, vì mục 18.6 lưu `messageVi` cùng lỗi và báo cáo Excel do server tạo.

**Hai thư viện Excel.** Trình duyệt đọc file bằng SheetJS theo IMP-1, cài từ CDN chính thức của SheetJS vì bản trên npm đã cũ và có lỗi bảo mật. Server tạo file mẫu và báo cáo bằng `exceljs` vì cần dropdown và ghi chú ô. `npm audit` báo mức trung bình ở `uuid` trong `exceljs`, lỗi này chỉ xảy ra khi truyền buffer vào `uuid`.

**Mã bổ sung ngoài mục 20:** `agent_exists`, `import_too_large`, `manager_change_ignored` (người không có quyền đổi quản lý), `manager_cycle_split` (cảnh báo vòng lặp). Thêm `POST /imports/{id}/cancel` để hủy lần nhập.

**Vòng lặp chỉ cảnh báo trên dòng có trong file.** Nếu báo cả đại lý ngoài file, người tải lên có thể thấy mã đại lý ngoài nhánh của mình.

**Chỉ sheet 01_Agents được nhập.** Các sheet 02-10 và 13 báo "Chưa hỗ trợ" cho tới lát cắt 3 và 4. Vì vậy Marketing có quyền `imports.upload` nhưng chưa nhập được gì.

## 2026-11-06: Lead

**Phạm vi lát cắt 3 theo mục 1.7:** tạo, danh sách, chi tiết, trạng thái, phân công, góp ý, ghi chú, việc cần làm, nhập file. Các mục ghi NEW hoặc thuộc lát cắt sau được liệt kê ở bảng cuối file.

**Chiến dịch mới ở mức tối thiểu.** Chỉ có tên, được tạo khi nhập file (IMP-28) và chọn được khi tạo lead. Màn hình quản lý chiến dịch thuộc lát cắt 5.

**Thời hạn liên hệ 48 giờ là hằng số** cho tới khi có màn hình Cài đặt GA (Cài đặt GA (mục 5.2)).

**`GET /leads/{id}` trả `interactions` thay vì `notes` và `contacts` riêng,** vì NOTE-1 yêu cầu một dòng thời gian chung.

**Quản trị nền tảng chưa xem được lead.** LEAD-6 cho phép xem xuyên GA có kiểm toán; tài khoản này hiện nhận 403 cho tới khi có màn hình tương ứng.

**Nhập file: dòng Đã chốt không bắt buộc số hồ sơ, dòng Chốt xịt không bắt buộc lý do (người dùng chốt ngày 06/11/2026).** Mục 19.7 không có cột số hồ sơ, số hợp đồng, và mục 20.5 không có mã lỗi dòng cho hai trường hợp này. Từ chối sẽ làm mất nhiều dòng trong file GA đang dùng. Khi sửa trên CRM thì hai điều kiện này vẫn bắt buộc (LEAD-11).

**Nhập file không đặt `firstContactAt`.** Theo LEAD-30, trạng thái từ file được tính là đã liên hệ nhưng không đưa vào tỷ lệ đúng giờ.

**Số điện thoại 9 chữ số trong file được thêm lại số 0 kèm cảnh báo `padded_key`,** vì Excel thường cắt số 0 ở đầu.

**Kiểm toán khi nhập file:** một sự kiện `IMPORT` kèm số đếm, còn từng lần phân công nằm trong lịch sử lead kèm mã lần nhập. Không ghi `ASSIGN` cho từng dòng để file lớn không phải khóa chuỗi băm hàng nghìn lần.

**Giới hạn mỗi ô trong API nhập tăng lên 4001 ký tự,** khác giới hạn 2000 của mục 17.10, vì mục 19.7 cho tiến độ tư vấn tới 4000 ký tự.

## 2026-11-06: Nút đóng mở sidebar hình tròn

Theo yêu cầu của người dùng, nút trên mép sidebar là hình tròn, khác quy tắc không bo tròn của design system. Nút nằm ở độ cao cố định, ngang nhóm Đại lý với tài khoản có đủ hai mục trong nhóm Lead, để không xê dịch khi nhóm đóng mở.

## 2026-11-06: Modal rộng và validate form

Theo yêu cầu của người dùng, form dài dùng modal rộng ba cột để giảm chiều cao, và nền sau modal chuyển từ xanh sang xám.

Ngoài đặc tả, ngày sinh không được sau hôm nay, mọi ngày phải có thật và từ năm 1900 trở đi, kiểm tra ở cả giao diện và API. Ngày chấm dứt của đại lý phải không trước ngày bắt đầu, hiện mới kiểm tra ở giao diện.

## 2026-11-06: Dữ liệu demo và mật khẩu demo chung

Theo yêu cầu của người dùng, mọi tài khoản demo dùng chung mật khẩu `Demo@2026`, ghi thẳng trong README, thay cho `SEED_PASSWORD` sinh ngẫu nhiên trong `.env`. Mật khẩu này chỉ được đặt qua lệnh seed, và lệnh seed từ chối chạy khi `NODE_ENV=production`. Mật khẩu của tài khoản Quản trị nền tảng trong môi trường thật vẫn lấy từ `PLATFORM_ADMIN_PASSWORD`.

Dữ liệu demo đi qua các service thật nên lịch sử, việc cần làm và nhật ký kiểm toán đúng như ứng dụng tự ghi; sau đó một số ngày được lùi lại để có lead quá hạn. Nhật ký kiểm toán vẫn mang thời điểm chạy seed.

`seedDemoData` giữ nguyên làm dữ liệu nền cho test; phần đầy đủ nằm trong `seedShowcase`, để thêm dữ liệu demo không làm thay đổi các test hiện có.

## 2026-11-06: Thanh tiến trình và toast

**Thanh tiến trình dùng NProgress, chạy cả khi màn hình mới đang tải dữ liệu lần đầu.** Chỉ theo việc tải code thì thanh biến mất trước khi dữ liệu về. Làm mới ngầm và tải trước không hiện thanh vì không có ai đang chờ. Thanh giữ tối thiểu 250 ms để vẫn nhìn thấy khi màn hình mở ngay từ cache.

**Toast có màu theo trạng thái, là ngoại lệ của quy tắc "chỉ dùng đỏ cho lỗi và thao tác nguy hiểm, xanh cho hành động" (chủ dự án yêu cầu ngày 06/11/2026).** Dùng các token `success`, `warning`, `alert`, `band-blue` có sẵn nên đổi theo chủ đề. Vẫn không có bóng đổ.

**Lỗi không hiện hai lần.** Lỗi trong form và dialog vẫn hiện ngay tại chỗ, vì người dùng cần sửa ở đó. Thao tác ở cấp trang như xác nhận nhập file, lưu phân quyền, đánh dấu việc xong thì báo bằng toast lỗi.

**Khóa tài khoản và tạm đình chỉ GA dùng toast cảnh báo, không phải thành công.** Thao tác đã chạy nhưng có hệ quả cần chú ý. Tương tự, nhập file có dòng bị từ chối dùng toast cảnh báo.

## 2026-11-09: Chuyển sang đặc tả v2.1

Chủ dự án quyết định dùng `spec-v2.1-vi` (06/11/2026) làm đặc tả chính.

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Vị trí đặc tả | 28 file v2.1 nằm ở `requirement/`; bản 2.0 chuyển vào `requirement/v2.0/` và không được trích dẫn nữa. `spec-v2.1-vi/` giữ nguyên làm bản gốc | Mọi skill, `CLAUDE.md` và `npm run docs:rules` vẫn đọc `requirement/` |
| Mã quy tắc trong code | Đánh số lại theo v2.1: LEAD-15..38 → 16..41 (không đều, LEAD-28 mới là Lịch sử phụ trách), USER-6..11 → 10/12, 8, 16, 17, 18, 7 theo nội dung, TENANT-5 → mục 5.2, PERM-3 → PERM-4. Số mục (Section 20.9 → 17.10...) và số kịch bản test (test 12 → 21...) cũng đổi | Mã quy tắc là hợp đồng giữa đặc tả, code và test |
| Miền quy tắc mới trong chỉ mục | OPT, PRG, MAN, POL, PRD, ASG | Có trong v2.1 |
| Stack | Vẫn NestJS + React như mục đầu file này. v2.1 vẫn ghi Next.js + Better Auth | Không đổi quyết định cũ |
| Phần đã làm chưa khớp v2.1 | Ghi ở bảng cuối file và `ROADMAP.md`, chưa sửa code | Đổi hành vi cần làm theo từng lát cắt có test |

## 2026-11-09: Khóa, lưu trữ, kích hoạt lại, đổi email (mục 6.3)

Làm theo USER-6 đến USER-15. Các điểm đặc tả chưa nói rõ hoặc làm khác:

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Khóa / lưu trữ người `INVITED` đã có lịch sử | Cho phép. `invite_pending` chỉ trả khi người đó chưa có lịch sử | Người được kích hoạt lại về `INVITED` nhưng không thu hồi được (`user_has_history`). Nếu cũng không được lưu trữ thì không còn cách nào cho họ nghỉ |
| Thế nào là "có lịch sử" (USER-14) | Đã từng đăng nhập (`lastLoginAt`) hoặc có sự kiện kiểm toán do chính người đó thực hiện | Mọi thao tác đều được kiểm toán (AUD-3) và không ai thao tác được khi chưa đăng nhập, nên không cần dò từng collection |
| Kích hoạt lại người đang hoạt động / đang chờ | `409 not_invited` / `409 invite_pending` | Mục 17.4 chỉ liệt kê `forbidden`, `agent_code_taken` |
| Khóa người đã khóa, khóa người đã lưu trữ, lưu trữ người đã lưu trữ | 204, không đổi gì, không ghi kiểm toán | Bấm lại không phải lỗi; lưu trữ người đã khóa thì vẫn chuyển sang lưu trữ |
| Đổi email | Hủy link mời và link đặt lại mật khẩu đang chờ, phiên đăng nhập giữ nguyên | Địa chỉ cũ có thể chính là chỗ sai cần sửa; mật khẩu vẫn dùng được theo USER-6 |
| Lý do lưu trữ | Lưu ở `users.archiveReason`, không đưa vào `meta` kiểm toán | USER-15 chỉ yêu cầu trạng thái trước / sau; lý do là chữ tự do, có thể chứa thông tin cá nhân |
| `PATCH /users/{id}` | Không nhận `status` nữa; khóa, lưu trữ, kích hoạt lại dùng route riêng như mục 17.4 | Theo API v2.1 |
| Index mã đại lý | Index mới `tenantId_agentCode_unarchived` chỉ tính người chưa lưu trữ (USER-13). Khi khởi động, `UsersService` tự xóa index cũ `tenantId_1_agentCode_1` một lần | Chưa có cơ chế migration. DB dev hiện vẫn còn index cũ cho tới lần chạy backend kế tiếp |
| Ô chọn người được giao lead | Không đổi: vẫn lấy theo cây đại lý. Đại lý của người đã lưu trữ vẫn chọn được nếu đại lý đó còn hoạt động trên cây | USER-9 nói ẩn người đã lưu trữ khỏi ô chọn, nhưng ô chọn lead là đại lý, có cả đại lý không có tài khoản. Khi đại lý nghỉ, cây đại lý (01_Agents) sẽ đánh dấu ngưng hoạt động |
| Xóa thông tin đăng nhập (USER-10) | Xóa mật khẩu, phiên, link đặt lại, lời mời và MFA (`MFA_FIELDS`) | SSO chưa có; khi làm phải thêm vào cùng chỗ (`deactivate`) |
| Chữ "Mở khóa" | Bỏ. Người bị khóa chỉ quay lại qua "Kích hoạt lại" và đặt mật khẩu mới | USER-11: mật khẩu đã bị xóa khi khóa |

## 2026-11-09: Danh mục lead (mục 5.3)

Làm theo OPT-1 đến OPT-13, LEAD-14, LEAD-15, DATA-9, PERM-3, màn hình 16.8 (chỉ thẻ Danh mục lead) và API 17.5 (`/lead-options`).

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Khởi tạo giá trị mặc định (TENANT-2, OPT-2) | Lần đầu một GA đọc danh mục, hệ thống tạo 9 giá trị hệ thống và lấy các nguồn mà lead của GA đang dùng. Ghi bằng upsert nên nhiều request cùng lúc không tạo trùng | GA mới và GA đã có dữ liệu dùng chung một đường, không cần script migration |
| Nguồn khi tạo / sửa lead bằng tay (OPT-13, OPEN) | Giao diện chỉ cho chọn nguồn đang hiện. API: nguồn đã có thì dùng đúng cách viết trong danh mục, nguồn đã ẩn trả `unknown_option`, nguồn mới được thêm vào danh mục như khi nhập file | Câu hỏi 12a chưa có trả lời; cách này không làm hỏng client cũ. Đổi sang bắt buộc chỉ cần sửa `resolveSource` |
| Nguồn trong file | So khớp không phân biệt hoa thường và dấu với danh mục, lưu theo cách viết trong danh mục (`facebook` → `Facebook`) | Tránh một nguồn thành nhiều giá trị chỉ vì cách gõ |
| Nhãn trong file (IMP-25) | Nhãn GA đặt được so trước, rồi mới tới từ đồng nghĩa của giá trị hệ thống. Giá trị đã ẩn bị từ chối với `invalid_list` | OPT-8: giá trị ẩn không được gán mới |
| Trạng thái GA thêm (OPT-7) | Không đổi giai đoạn, kể cả khi lead đang Thất bại hay Đã nộp. Vẫn đặt `firstContactAt` (LEAD-13) và vẫn tính là đã phân loại, nên không còn bị tính quá hạn | Đặc tả nói "chỉ là nhãn"; LEAD-13 nói đặt trạng thái lần đầu là đã liên hệ |
| Bộ lọc Nhu cầu / Trạng thái trên `GET /leads` | Nhận mọi mã; mã không có thì trả danh sách rỗng thay vì 400 | Mã do từng GA tự đặt nên API không còn danh sách cố định để kiểm tra |
| Ai xem màn hình Danh mục | Chủ GA sửa; Admin xem chỉ đọc (theo bảng 4.3) | PERM-3 |
| Đổi thứ tự | Hai lệnh `PATCH sortOrder` liên tiếp, không nằm trong một transaction | API 17.5 không có route sắp xếp; nếu lệnh thứ hai lỗi, màn hình tải lại thứ tự thật |
| `GET /leads/facets` | Vẫn trả `sources`, nhưng giao diện lấy nguồn từ danh mục | Giữ tương thích |
| Chương trình bảo hiểm (PRG) | Chưa làm; màn hình Danh mục mới có thẻ Danh mục lead | Thuộc lát cắt 4, cùng nhập tay hợp đồng |

## 2026-11-09: Lịch sử phụ trách và chọn lead theo bộ lọc

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Lịch sử phụ trách (LEAD-28) | Tính khi mở chi tiết lead, trả trong `handovers` của `GET /leads/{id}` như mục 17.7; không lưu bảng riêng | Đặc tả nói tính từ các dòng `assignee` và lượt liên hệ; tính lại luôn khớp với lịch sử |
| Số ngày giữ | Số ngày tròn (làm tròn xuống), tính tới hiện tại với người đang phụ trách | Đặc tả chỉ ghi "số ngày" |
| Lượt liên hệ được tính | Gọi điện, Zalo, gặp mặt do chính đại lý đó ghi, trong khoảng [ngày nhận, ngày bàn giao). Ghi chú thường không tính | NOTE-4: chỉ ba loại này là liên hệ |
| Khoảng không ai phụ trách | Không tạo dòng | Không có tư vấn viên để tô đỏ hay tính liên hệ |
| Tô đỏ | Dòng đã bàn giao mà 0 lần liên hệ; người đang phụ trách không tô dù chưa liên hệ | Đặc tả: "Người đã bàn giao mà số lần liên hệ bằng 0" |
| Chọn tất cả theo bộ lọc (LEAD-24) | Thêm `GET /leads/ids` (chỉ người quản lý lead), cùng bộ lọc và thứ tự với danh sách, trả tối đa 200 id kèm `total`. Nút hiện khi đã chọn cả trang và bộ lọc còn lead ở trang khác | Mục 17.7 không có route này; tải từng trang 50 dòng để gom id thì chậm và dễ lệch nếu dữ liệu đổi giữa chừng |
| Thanh phân công | Nằm ở chân vùng nội dung, chỉ hiện khi đã chọn lead, không đẩy bảng xuống | LEAD-24: "cố định ở chân màn hình" |
| Báo cáo R8 (lần bàn giao theo đại lý) | Xong | Lát cắt 6a, dùng lại `handoverHistory` |

## 2026-11-09: Cài đặt GA (mục 5.2)

Màn hình `/ga-settings` và API `GET/PUT /settings` (mục 17.4), chỉ Chủ GA.

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi lần này | Hồ sơ (tên hiển thị, địa chỉ), quy tắc lead (hạn liên hệ, ngưỡng liên hệ kịp thời), gói dịch vụ chỉ xem | Đây là các mục đã có chỗ dùng hoặc giá trị mặc định rõ ràng |
| Danh sách phụ (lý do chốt xịt, nhu cầu chi tiết, nguồn SĐT, khu vực, loại chiến dịch) | Chưa làm | Đặc tả nói "có giá trị mặc định" nhưng không nêu giá trị; không tự đặt (câu hỏi D). Các ô này trên lead hiện vẫn là chữ tự do |
| Logo | Chưa làm | Chưa có object storage, giống IMP-14 |
| Lịch làm việc, giờ yên lặng | Chưa có trên màn hình | Chỉ dùng cho nhắc việc và thông báo (lát cắt 6); `notifications.quietHours` vẫn giữ mặc định 21:00-07:30 |
| "Quản lý được phân công lại trong tuyến", "Bắt buộc đồng ý liên hệ cho telesales" | API nhận và lưu, màn hình chưa hiện | Mục đầu còn OPEN (câu hỏi 4); mục sau đi cùng chiến dịch telesales (LEAD-26). Hiện công tắc không có tác dụng sẽ gây hiểu nhầm |
| Tên hiển thị | Lưu ở `tenantSettings.profile.displayName`; `/me` trả tên này thay cho tên do nền tảng đặt. Để trống thì quay về tên nền tảng | Platform Admin vẫn giữ tên gốc của GA (TENANT-4) |
| Hạn liên hệ (LEAD-29) | Thay hằng số 48 giờ: dùng cho quá hạn, số đếm tab, sắp xếp, việc tự động "Liên hệ khách hàng trong n giờ", nhập file. Lead đã giao được tính lại quá hạn ngay theo hạn mới; việc nhắc đã tạo giữ hạn cũ | Quá hạn được tính lúc đọc, còn việc nhắc là bản ghi đã lưu |
| Ngưỡng liên hệ kịp thời (LEAD-30) | Lưu, chưa có chỗ dùng | Dùng cho báo cáo R1 (lát cắt 6) |
| Kiểm tra đồng thời | `version` riêng cho form cài đặt, tăng mỗi lần lưu; ghi có điều kiện `version` khớp, nếu không thì `409 stale_settings`. Lưu ma trận phân quyền không tăng `version` | Lưu phân quyền không nên làm form cài đặt đang mở bị từ chối |
| Form trên giao diện | Nhớ `version` lúc mở form; không tải lại đè lên phần đang sửa | Phát hiện khi thử: tải lại ngầm vừa xóa phần đang gõ, vừa gửi `version` mới nên lần lưu trễ đè được lần lưu của người khác |
| Số người dùng của gói | Không tính người đã lưu trữ | USER-13: người đã lưu trữ không còn dùng hệ thống |
| Giới hạn gói (số người dùng tối đa, token AI, dung lượng) | Chưa có | Do Platform Admin đặt, thuộc lát cắt 8; mô hình tính phí còn là câu hỏi mở 9 |

## 2026-11-10: Lát cắt 4a: nhập Success 02-05, danh sách và chi tiết khách hàng

Lát cắt 4 lớn nên chia 4 phần: **4a** nhập 02-05 + xem khách hàng (xong), **4b** nhập tay khách hàng / hợp đồng + danh mục chương trình, **4c** gia đình, quyền lợi, cơ hội chăm sóc, ghi chú, **4d** phân công khách hàng, nhập 07_Activities, tab Lịch sử.

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Khách hàng tạo gián tiếp (CUS-1) | Chỉ tạo cho bên mua bảo hiểm (PO) của hợp đồng và khách của hồ sơ YCBH khi file không có dòng 02_Clients; không tạo cho người được bảo hiểm | FAM-5: người được bảo hiểm thường không có bản ghi khách và không có trang khách hàng |
| Chủ GA khi nhập | Được coi như có `imports.tenant_wide` | Mục 12.2 ghi "(và không phải Chủ GA)" ở cột phạm vi hẹp |
| Người nhập không có mã đại lý (Marketing, Chủ GA không có mã) | 02_Clients không tạo liên kết `CLIENTS_SHEET_SCOPE` nào; khách vẫn thấy được qua hợp đồng / hồ sơ | Liên kết luôn cần một mã đại lý |
| Tỉ lệ chia để trống | File của FC: giữ tỉ lệ đã có. File GA một dòng: 100%. File GA nhiều dòng mà để trống: `split_total` | IMP-16 |
| Mã lỗi đại lý không có trên cây ở 03 / 05 | `agent_not_found` | Đặc tả chỉ nêu mã này cho file lead; dùng lại cho cùng tình huống |
| Đếm dòng 03_Policies | Mỗi dòng là phần của một đại lý, nên mọi dòng của một hợp đồng mới tính "mới", của hợp đồng đổi tính "cập nhật" | Số đếm khớp với số dòng trong file |
| "Khách hàng của" (CUS-14) | API nhận danh sách mã hoặc `ALL`; giao diện mới cho chọn một: của tôi, tất cả trong phạm vi, hoặc một đại lý theo cây | Đủ cho phần lớn nhu cầu; ô chọn nhiều để sau |
| Cột "HĐ hiệu lực" trên danh sách | Đếm hợp đồng "Đang hiệu lực" mà người xem thấy được (CUS-8). Số "còn / mất hiệu lực" của Success hiện ở trang chi tiết | Không để danh sách lộ hợp đồng ngoài phạm vi |
| "Hạn phí gần nhất" | Ngày đến hạn sớm nhất từ hôm nay, trên hợp đồng đang hiệu lực mà khách là bên mua | Người đóng phí là bên mua |
| Sắp xếp danh sách | Theo tên rồi mã | Đặc tả không nêu |
| `VIEW_CLIENT` | Ghi mỗi lần mở trang chi tiết (`GET /clients/{code}`) | CUS-9 |
| Mã khách hàng sai định dạng trên URL | 404 | Không có khách nào mang mã đó |
| Dữ liệu demo | Chưa có khách hàng trong `npm run seed` | Sẽ thêm khi có nhập tay (4b) |

## 2026-11-10: Lát cắt 4b: nhập tay khách hàng, hợp đồng, danh mục chương trình

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Mã lỗi mã khách hàng sai | `400 invalid_client_code` kèm `issues` chỉ vào ô | MAN-2 ghi `invalid_input` kèm gợi ý; mục 20.4 có mã riêng `invalid_client_code` (NEW). Dùng mã riêng để giao diện hiện đúng câu |
| Quyền mới `catalog.manage`, `clients.assign` | Thêm vào ma trận. `catalog.manage` mặc định cho Admin; `clients.assign` không cấp ai (dùng ở 4d). GA đã có được cấp `catalog.manage` cho Admin một lần khi backend khởi động (`permissionsVersion`); GA bỏ quyền sau đó thì không bị cấp lại | Test 11: "migration cấp quyền" |
| Ai mở màn hình Danh mục | Chủ GA, Admin, và người có `catalog.manage` (chỉ thấy thẻ Chương trình). **Từ 25/11/2026** thẻ Chương trình bị ẩn (dòng hợp đồng chọn sản phẩm của danh mục dùng chung), nên chỉ còn Chủ GA và Admin mở Danh mục; quyền `catalog.manage` còn trong ma trận nhưng chưa có màn hình nào dùng | Bảng 4.3 |
| Danh mục chương trình mặc định | Tạo ở lần đọc đầu tiên của mỗi GA, như Danh mục lead | GA mới và GA cũ dùng chung một đường |
| Đại lý khi FC thêm khách / hợp đồng | FC chỉ chọn được chính mình; quản lý chọn trong tuyến; Chủ GA chọn bất kỳ đại lý nào của GA | MAN-3, POL-2 |
| Đại lý mặc định của hợp đồng thêm sau | Người nhập (nếu có mã đại lý), nếu không thì đại lý của liên kết `MANUAL`, rồi đại lý sở hữu đầu tiên của khách | POL-2 "người nhập hoặc đại lý của khách" |
| Mã người được bảo hiểm trên dòng nhập tay | Dòng của người được bảo hiểm chính mang mã khách hàng của họ. Khi nhập 04_Policy_Products, ô "Mã NĐBH" để trống được coi là cùng người với dòng đó | PRD-3 ghi mã; file 04 để trống cho người được bảo hiểm chính. Không coi như nhau thì lần nhập sau tạo dòng trùng |
| Cùng chương trình cho hai người không phải khách hàng | Cho phép; cả hai dòng có `insuredCode` rỗng | PRD-4 cho phép; điều này lệch với "không trùng (productCode, insuredCode)" ở mục 18.5. Lần nhập file sau không biết khớp dòng nào nên sẽ thêm dòng mới |
| Sửa hợp đồng (POL-4) | API thay toàn bộ dòng chương trình khi gửi `products`. Trên giao diện, hợp đồng từ file Success chỉ sửa được các trường hợp đồng; dòng chương trình giữ nguyên | Dòng từ Success không phải chương trình trong danh mục nên form không biểu diễn được; buộc chọn lại sẽ làm sai dữ liệu |
| `PATCH` hợp đồng | Phải gửi đủ các trường bắt buộc như khi thêm | Mục 17.8 ghi body là "Policy trừ policyNo, agentCode" |
| Đổi tên khách | Tên bên mua bảo hiểm trên các hợp đồng của khách đổi theo | Tránh hai tên khác nhau trên cùng màn hình |
| Lịch sử thay đổi bằng tay | Ghi vào `recordChanges` không kèm `importId`; số điện thoại che như trong audit; dòng chương trình ghi gộp thành một trường `products` | Mục 18.5 (NEW); PDP-9 |
| Lỗi của hợp đồng trong form thêm khách | `issues[].path` dạng `policies.<n>.policyNo`, `policies.<n>.products.<m>.programCode` | UI-2: lỗi hiện dưới đúng ô |
| Xóa hợp đồng nhập tay sai (POL-7) | Xong 14/11/2026 (xem mục cùng tên) | Câu 12b đã trả lời: trong 7 ngày, chỉ hợp đồng nhập tay |
| Dữ liệu demo | `npm run seed` có 5 khách nhập tay mỗi GA (FC, FC2, và một khách Chủ GA thêm cho UM), có hợp đồng, có con được bảo hiểm | Để thử màn hình khách hàng ngay |

## 2026-11-10: Lát cắt 4c: gia đình, quyền lợi bảo hiểm, cơ hội chăm sóc, ghi chú khách hàng

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Nhóm quyền lợi (COV-3) | Chỉ theo tên sản phẩm (và vai trò Chính / Bổ trợ khi không khớp từ khóa) | Chưa có danh mục 11_Products nên chưa có `category` (câu hỏi mở 3, 12c). Khi có, `coverageGroup` đã nhận `category` trước tên |
| Người của một dòng sản phẩm (COV-1) | Có mã thì theo mã; dòng ghi tên khác người được bảo hiểm chính thì theo tên đó (khóa `name:<tên chuẩn hóa>`); còn lại là người được bảo hiểm chính | PRD-3: người không phải khách hàng chỉ có tên. Người thân FC thêm cùng tên được gộp vào cùng một dòng |
| Quyền lợi và tín hiệu | Luôn tính khi mở khách hàng, từ các hợp đồng người xem thấy; không lưu riêng | COV-5 "không lưu riêng"; người xem chỉ thấy phần hợp đồng trong phạm vi (CUS-8) |
| `already_client` (FAM-4) | Từ chối khi có khách cùng tên chuẩn hóa đang có trên hợp đồng của khách này, hoặc khách trong phạm vi cùng tên và cùng đủ ngày sinh | Đặc tả không nói cách nhận ra "thực ra là khách hàng"; chỉ so tên thì chặn nhầm người trùng tên |
| Người thân là khách ngoài phạm vi | Quan hệ do người khác gắn với một khách mà người xem không thấy, và người đó không có trên hợp đồng chung, thì ẩn | FAM-3, TEN-3: không lộ khách ngoài phạm vi |
| Người có bản ghi khách nhưng ngoài phạm vi | Hiện "Là khách hàng" nhưng không có link, không hiện giới tính và ngày sinh | Họ có trên hợp đồng người xem thấy; chi tiết cá nhân chỉ dành cho người được xem khách đó |
| Tạo lead từ người thân (FAM-6) | Dùng đúng luồng tạo lead: FC tạo thì lead `FC_OWN` của FC; Chủ GA / quản lý tạo thì lead giao cho đại lý sở hữu đầu tiên của khách. Nguồn "Giới thiệu" (tự thêm vào danh mục nếu GA chưa có). Số đã có lead mà người dùng xem được thì giao diện đề nghị liên kết lead đó | FAM-6 ghi "REFERRAL / FC_OWN"; giữ `FC_OWN` để lead vẫn được bảo vệ theo quy tắc lead tự tạo của FC |
| Liên kết lead đã có | API nhận `{leadId}` (404 nếu không xem được). Giao diện chỉ đề nghị khi trùng số điện thoại, chưa có ô tìm lead | Đủ cho trường hợp hay gặp; ô tìm lead làm sau nếu cần |
| `POST /clients/{code}/family/{id}/lead` | Luôn trả `200 {leadId}` (cả khi liên kết) | Mục 17.8 ghi "204 / {leadId}"; một dạng trả về cho giao diện đơn giản hơn |
| Tìm khách để gắn quan hệ (FAM-7) | Dùng `GET /clients?q=&agents=ALL&pageSize=10`, chưa làm `GET /clients/search` | Cùng phạm vi và cùng cách tìm như danh sách, tối đa 10 kết quả |
| Ghi chú và liên hệ trên khách hàng | Một dòng thời gian (`notes` gồm cả ghi chú và liên hệ, mới nhất trước), chưa tách `notes[]` và `activities[]` như mục 17.8 | Cùng cách hiển thị với lead (NOTE-3) |
| Tab tín hiệu trên danh sách (SIG-1) | `due`: là PO, hợp đồng hiệu lực, đến hạn phí trong 30 ngày; `debt`: là PO, phí chưa đóng hoặc nợ APL > 0; `maturity`: PO hoặc LI, hiệu lực, đáo hạn trong 12 tháng; `birthday`: tháng sinh là tháng này; `lapsed`: có hợp đồng không hiệu lực (người xem thấy) hoặc Success báo số HĐ mất hiệu lực > 0. Đếm theo cùng bộ lọc "Khách hàng của" | Cùng quy tắc với thẻ "Cơ hội chăm sóc" (mục 10.11), để số đếm khớp nhãn trên từng dòng |
| Sinh nhật khi Success chỉ có ngày sinh | Lấy ngày / tháng từ ngày sinh | `birthMonth` đã tính từ `dob` khi thiếu `birthDayMonth` |
| "Tạo việc" từ tín hiệu, báo tín hiệu mới (SIG-2) | Làm ở 6c và 6d | Xem hai mục đó |

## 2026-11-10: Lát cắt 4d: phân công khách hàng, nhập 07_Activities, tab Lịch sử

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ai phân công được (ASG-1, ASG-7) | Chủ GA, hoặc người có `clients.assign` và có sổ khách hàng (reach khác NONE). Marketing và Admin bị từ chối kể cả khi được cấp quyền | ASG-7 "không bao giờ"; câu hỏi mở 12d vẫn chờ |
| Người có `clients.assign` không phải Chủ GA | Chỉ phân công khách trong phạm vi của mình (ngoài phạm vi trả `404`) cho đại lý trong tuyến (ngoài tuyến trả `400 agent_not_found`) | ASG-1 nói "một đại lý của GA" vì mặc định chỉ Chủ GA có quyền; cho quản lý tuyến chuyển khách ngoài tuyến thì vượt CUS-5 |
| `agentCode` trong `POST /clients/assign` | Bắt buộc có trong body; `null` mới là bỏ phân công | Body thiếu trường không vô tình xóa phân công |
| Kết quả `{assigned}` | Số khách trong yêu cầu, kể cả khách đã thuộc đúng người đó | Mục 17.8 không nói rõ; audit ghi thêm `changed` là số khách thực sự đổi |
| Audit | Một bản ghi `ASSIGN client` cho cả lượt, `meta` gồm đại lý, số khách, số khách đổi và danh sách mã | ASG-6 "(đại lý, số khách)" |
| Lịch sử của phân công | Mỗi khách đổi người phụ trách ghi một dòng `recordChanges` trường `manualAgent` (cũ → mới, không có lần nhập) | Để tab Lịch sử thấy được ai đã chuyển khách |
| Tab Lịch sử (CUS-15) | Thay đổi của khách, của các hợp đồng và dòng sản phẩm người xem thấy (CUS-8), từ file và từ sửa tay, mới nhất trước, tối đa 200. Trả trong `GET /clients/{code}` (`history`) | Mục 17.8 liệt kê `history[]` trong chi tiết khách |
| 07_Activities: phạm vi ghi | Như sheet 03-05: đại lý của dòng phải có trong cây và trong phạm vi người tải; hoạt động đã có của đại lý ngoài phạm vi thì không ghi đè (`owned_by_other`) | Mục 19.6 ghi "chủ sở hữu: agent_code" |
| 07_Activities: `activity_type_id` | Nhận số 1-7, số kèm tên tiếng Anh ("2 Calls"), hoặc tên tiếng Anh ("Calls"). Số và tên mâu thuẫn ("4 Calls") thì từ chối, không đoán | IMP-31 |
| 07_Activities: `customer_phone` sai định dạng | Cảnh báo và bỏ ô đó, dòng vẫn được nhập | Cột tùy chọn (mới đề nghị); `phoneKey` lấy tiếp từ `call_phone_hash` hoặc `customer_id` |
| 07_Activities: lịch sử thay đổi | Không ghi `recordChanges` | Mục 18.5 chỉ liệt kê agent, client, policy, policy_product, application |
| Thông báo `too_long` khi nhập file | Không ghi cứng "500 ký tự" nữa mà chỉ sang ghi chú của cột trong file mẫu | Cột `activity_id` giới hạn 64, `content_note` 4000 |
| Thanh phân công trên điện thoại | Dính ở chân màn hình (`sticky`), cả ở danh sách lead | ASG-6, LEAD-24 "cố định ở chân màn hình"; trên điện thoại cả trang cuộn nên thanh từng nằm sau dòng cuối |

## 2026-11-10: Lát cắt 5a: liên kết lead - khách hàng, tự chuyển giai đoạn

Lát cắt 5 lớn nên chia 3 phần: **5a** liên kết lead - khách hàng và tự chuyển giai đoạn (LEAD-32 đến 34, xong), **5b** chiến dịch và hội thảo (CMP-1, 2, 3, 5), **5c** form lead công khai (CMP-4).

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Lead chưa tới giai đoạn liên kết | `409 lead_not_linkable` (mã mới) | LEAD-32 chỉ nói "FC mở" từ PROPOSAL / WON; API phải tự kiểm tra (PERM-4) mà mục 20 chưa có mã |
| Phạm vi gợi ý | Khách mà tư vấn viên được giao lead thấy, và người đang thao tác cũng thấy. Lead chưa giao: theo phạm vi người thao tác. Marketing / Admin không có sổ khách nên bị từ chối | LEAD-32 "không bao giờ hiện khách ngoài scope của FC" |
| Ứng viên gợi ý | Khi không tìm: chỉ khách trùng tên chuẩn hóa hoặc trùng số điện thoại, xếp theo điểm, tối đa 5. Khi tìm theo mã / tên / số: tối đa 10, vẫn có điểm. Khách đã liên kết lead khác không hiện | Không có tên hay số trùng thì điểm tối đa 0,4, quá yếu để gợi ý; quét cả sổ khách thì chậm |
| Liên kết lại sang khách khác | Thay liên kết cũ; audit `LINK` ghi `replaced` | Đặc tả không nói; bắt hủy trước rồi mới liên kết thì thừa một bước |
| Hủy liên kết | Giữ số hồ sơ / số hợp đồng trên lead; lý do ghi vào audit `UNLINK` và ghi chú của dòng lịch sử lead | Số hồ sơ có thể do FC nhập khi chốt (LEAD-19), không chỉ do liên kết |
| Người được giao lead thấy và sở hữu khách (CUS-4) | Liên kết `LEAD_LINK` được tính lại từ các lead đã liên kết, như liên kết từ hợp đồng: đổi người được giao (tay hoặc file lead) thì khách đi theo | Bảng CUS-4, mục 18.5 `recomputeClientScope` "sau ... liên kết / hủy liên kết lead, giao lại lead" |
| LEAD-33: hồ sơ nào được tính | Hồ sơ FC chọn khi liên kết; nếu không chọn thì hồ sơ của khách tạo từ ngày lead trở đi | Khách cũ có hồ sơ / hợp đồng từ trước khi thành lead không được làm lead nhảy giai đoạn |
| LEAD-33: khi nào là ISSUED | Hồ sơ trên có tình trạng "Đã phát hành hợp đồng" hoặc có ngày phát hành, hoặc khách là bên mua của một hợp đồng hiệu lực từ ngày lead trở đi | "hồ sơ Đã phát hành hoặc có hợp đồng đã phát hành" |
| LEAD-33: lead Thất bại | Không tự chuyển | "Không bao giờ lùi"; FC đã đánh dấu thất bại thì để người quyết định |
| LEAD-33: khi nào chạy | Sau mỗi lần nhập Success có sheet 02-05 (trong cùng transaction), cho mọi lead đã liên kết của GA. Không chạy ngay lúc liên kết | Đặc tả: "sau khi một lần nhập Success hoàn tất" |
| LEAD-33: dữ liệu ghi thêm | Đặt `careStatus = WON` nếu trống; điền số hồ sơ / số hợp đồng nếu lead chưa có | Để báo cáo chuyển đổi có số liệu |
| Trang khách: "Lead nguồn" (LEAD-34) | Tab chỉ hiện khi khách có lead liên kết; người xem khách thấy tên lead, giai đoạn, nguồn, chiến dịch, người được giao; chỉ có link mở lead khi người đó xem được lead | Mục 16 "+ Lead nguồn khi có liên kết"; TEN-3 |
| `DELETE /leads/{id}/link` | Gửi `{reason}` trong body | Mục 17.7 |
| Thanh tab trang lead / khách trên điện thoại | Cuộn ngang, không gãy chữ; tab đang chọn tự cuộn vào tầm nhìn | Trang lead và trang khách giờ có 4 tab |

## 2026-11-10: Lát cắt 5b: chiến dịch và hội thảo

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Mã lỗi mới | `409 campaign_exists` (trùng tên), `409 campaign_in_use` (xóa chiến dịch đã có lead / người tham dự), `409 campaign_not_seminar` (thêm người tham dự vào chiến dịch không phải hội thảo) | Mục 20 chỉ có `campaign_not_found` |
| Xóa chiến dịch | Có `DELETE /campaigns/{id}` cho chiến dịch tạo nhầm, chưa có lead hay người tham dự; còn lại chỉ kết thúc (status ENDED) | CMP-5, DATA-8. Mục 17.9 không có DELETE nhưng không có thì tên tạo nhầm bị giữ mãi |
| Trạng thái khi tạo | Mặc định `PLANNED` khi tạo trên màn hình; chiến dịch tự tạo khi nhập file lead vẫn là `ACTIVE`, loại `OTHER` | IMP-28 đã có từ lát cắt 3 |
| Số lead trên danh sách và trang chiến dịch | Đếm trên lead người xem thấy (LEAD-6) | CMP-3 "scope"; tránh lộ số lead của nhánh khác |
| Ngân sách và chi phí | Ngân sách hiện cho người có `campaigns.manage` hoặc `leads.manage`; chi phí mỗi lead / mỗi ca phát hành chỉ tính cho người có `leads.manage` (thấy mọi lead) | Chia ngân sách cho số lead đã lọc theo phạm vi sẽ ra con số sai |
| APE phát hành (CMP-3) | Tổng APE của các hồ sơ YCBH đã phát hành gắn với lead đã liên kết khách (số hồ sơ trên lead) | "APE phát hành từ hồ sơ liên kết" |
| Danh sách lead của chiến dịch | Nút "Xem lead của chiến dịch" mở danh sách lead với bộ lọc chiến dịch, không làm bảng lead thứ hai | Bộ lọc và cột của danh sách lead đã đủ (CMP-3 "lọc được") |
| `GET /campaigns/{id}` | Trả cả số liệu (CMP-3) và người tham dự; không làm route `/stats` riêng | Trang chiến dịch luôn cần cả hai |
| Người tham dự hội thảo | Chỉ chiến dịch loại Hội thảo. Người có `campaigns.manage` thêm (tối đa 200 lead họ thấy); người đó hoặc người được giao lead đổi trạng thái. FC chỉ thấy người tham dự là lead của mình | CMP-2, mục 17.9 |
| Đánh dấu Đã tham dự | Ghi một liên hệ `SEMINAR` trên lead (một lần, kể cả khi đánh dấu lại), thời điểm = ngày giờ hội thảo nếu đã qua, không thì lúc đánh dấu. Không đổi "liên hệ đầu / gần nhất" của lead | CMP-2 "tính vào báo cáo hoạt động"; LEAD-29 chỉ tính gọi, Zalo, gặp |
| Người phụ trách chiến dịch | Chọn trong người dùng đang hoạt động của GA (`GET /campaigns/owners`, cần `campaigns.manage`) | CMP-1 |

## 2026-11-10: Lát cắt 6a: khung báo cáo, R1, R2, R8, xuất Excel

Lát cắt 6 lớn nên chia: **6a** khung báo cáo dạng cây, R1 chuyển đổi, R2 hoạt động, R8 bàn giao, xuất Excel (xong); **6b** R3 phễu, R5 pipeline, R7 khối lượng chăm sóc; **6c** "Hôm nay", việc cần làm ngoài lead, lịch; **6d** thông báo. R4 và R6 chờ cột sheet 06 / 08-10 (IMP-33 OPEN).

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ai thấy cả GA (RPT-3) | Chủ GA, người có `reports.view_all`, và người có `leads.manage` | Mục 17.13 ghi R2 "leads.manage → tenant"; người quản lý lead đã thấy mọi lead ở màn hình Lead |
| Dòng "Chưa phân công" | Chỉ ở R1 (báo cáo lead) và chỉ với người thấy cả GA | RPT-3 |
| Nhãn nhóm | Theo cấp bậc của trưởng nhóm: BM → "Ban kinh doanh", UM và SUM → "Phòng kinh doanh", còn lại "Nhóm" | RPT-1, ROLE-6 |
| Liên hệ trong 24 giờ (R1) | Hiện "số liên hệ trong 24 giờ (số lead có giờ liên hệ trên CRM)" | LEAD-30: lead có trạng thái từ file nhưng không có giờ không được tính vào mẫu số |
| R2: gộp trùng | Gọi / Zalo / gặp mặt cùng số đã che, cùng ngày, cùng loại tính một lần; liên hệ CRM được tính trước nên dòng Success trùng không cộng vào "Từ Success". Số của liên hệ CRM là số của lead hoặc của khách | Mục 13.2 R2, test 33 |
| R2: "Lead chốt trong kỳ" | Lead có lịch sử chuyển trạng thái sang Đã chốt trong kỳ và hiện vẫn Đã chốt, tính cho người đang được giao | Mục 13.2 "theo người được giao hiện tại" |
| R8 | "Nhận": các đoạn phụ trách bắt đầu trong kỳ (kể cả lần giao đầu); "Bàn giao đi", "chưa liên hệ", "số ngày giữ": các đoạn kết thúc trong kỳ, tính từ `handoverHistory` | LEAD-28 |
| Kỳ báo cáo | Ngày Việt Nam, cả hai đầu được tính; API đổi sang nửa mở (đầu ngày đầu → đầu ngày sau ngày cuối). Tối đa 400 ngày | RPT-8, test 47; giới hạn để một yêu cầu không quét nhiều năm dữ liệu |
| Xuất Excel (RPT-6) | Trình duyệt dựng file từ bảng đang xem (mọi dòng mở); API `POST /reports/exports` cần `exports.data` và ghi audit `EXPORT` trước khi tải. Chưa làm job ở server và link ký 15 phút | Báo cáo R1/R2/R8 nhỏ; nhãn tiếng Việt nằm ở `vi.json` (UI-1). Job ở server làm khi có xuất danh sách lớn (lead, khách hàng) |
| Bấm số để xem danh sách (RPT-5) | R1: số lead, quá hạn, từng Nhu cầu, từng trạng thái của một đại lý (hoặc "Chưa phân công") mở danh sách lead đã lọc theo người được giao và ngày lead. Dòng nhóm chưa có link | Danh sách lead chưa lọc được theo cả nhóm |
| Ảnh chụp ban đêm `dailyAgentStats` (RPT-7) | Chưa làm; báo cáo tính trực tiếp bằng aggregation | Dữ liệu demo và GA hiện tại nhỏ |

## 2026-11-10: Lát cắt 6b: R3 phễu, R5 pipeline, R7 khối lượng chăm sóc

| Nội dung | Cách làm | Lý do |
|---|---|---|
| R3 phễu | Lead có ngày lead trong kỳ, nhóm theo nguồn, chiến dịch hoặc nguồn SĐT (một dòng "Chưa có" cho lead thiếu giá trị). Các bước: đã liên hệ, cơ hội, đã chốt, đã liên kết khách, phát hành; APE phát hành từ hồ sơ của lead đã liên kết (như CMP-3). Không xếp theo cây đại lý; phạm vi vẫn theo RPT-3 | Mục 13.2 R3 |
| R3 chi phí | Chỉ khi xem theo chiến dịch có ngân sách, và chỉ người có `leads.manage`; chia ngân sách cho số lead / ca phát hành **trong kỳ** | Như trang chiến dịch (5b); chia cho số lead đã lọc theo phạm vi sẽ sai |
| R5 pipeline | Ảnh chụp hiện tại, không theo kỳ. Chỉ lead ở các giai đoạn còn mở (Mới → Đã nộp HSYCBH); bỏ Đã phát hành và Thất bại. "APE dự kiến" = giá trị của lead (`valueVnd`). Số ngày ở giai đoạn tính từ lần đổi giai đoạn gần nhất, lead chưa đổi thì từ lúc tạo | Mục 13.2 R5; lead chưa có trường APE dự kiến riêng |
| R7 khối lượng chăm sóc | Khách hàng tư vấn viên **sở hữu** đang có từng tín hiệu (tính hôm nay, cùng quy tắc với tab trên danh sách khách, SIG-1), và liên hệ, ghi chú trên khách trong kỳ | Mục 13.2 R7; số khớp với danh sách khách khi bấm vào |
| R7 tổng nhóm | Khách có nhiều người sở hữu được đếm cho mỗi người; dòng nhóm cộng các dòng con nên có thể đếm một khách nhiều lần | Giữ quy tắc cộng dồn của RPT-1 |
| Bấm số (RPT-5) | R3: số lead mở danh sách lead theo nguồn / chiến dịch trong kỳ (nguồn SĐT chưa có bộ lọc). R5: số lead theo giai đoạn mở danh sách lead của người đó ở giai đoạn đó. R7: số khách mở danh sách khách của người đó với tab tín hiệu tương ứng | |

## 2026-11-11: Lát cắt 6c: "Hôm nay", việc cần làm, lịch, việc từ tín hiệu

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ba loại việc | Việc của lead, việc của khách hàng (`clientCode`), việc cá nhân (không gắn gì). Việc cá nhân chỉ người tạo thấy và sửa; quản lý không thấy việc cá nhân của tuyến | TASK-1; việc cá nhân là ghi nhớ riêng |
| `GET /tasks` | Mặc định: việc giao cho mã đại lý của mình và việc cá nhân mình tạo. `team=1` (chỉ người có phạm vi tuyến / cả GA): việc của mọi mã đại lý trong phạm vi. Tối đa 500 việc, xếp theo hạn | Mục 17.14; mục 9.3 "quản lý: của đội" |
| Quyền sửa việc | Việc lead: ai được làm việc trên lead đó. Việc khách: người sở hữu khách. Việc cá nhân: người tạo. Không xóa việc; "Hủy việc" đổi sang `CANCELLED` và mở lại được | API kiểm tra lại dù giao diện đã ẩn (PERM-4); giữ lịch sử |
| "Hôm nay" | Trên trang chủ, trên phần tài khoản: việc quá hạn và đến hạn hôm nay; số lead của tôi, mới được giao, có góp ý mới, quá hạn liên hệ (quản lý: của cả tuyến); người có `leads.manage` thêm lead chưa phân công và lead mới hôm nay; khách của mình có phí đến hạn trong 7 ngày và sinh nhật tuần này (thứ Hai đến Chủ nhật). Nút nhanh "Thêm lead", "Thêm việc", "Xem báo cáo" | TASK-5, mục 16.2. "Thêm ghi chú nhanh" chưa làm; ghi chú vẫn thêm ở trang lead / khách |
| Dữ liệu Success cũ | Chủ GA và người có `leads.manage` thấy lần nhập Success gần nhất của từng đại lý; quá 14 ngày (hoặc chưa nhập) là "Cũ" | Mục 16.2; đặc tả không nêu ngưỡng nên chọn 14 ngày (`STALE_UPLOAD_DAYS`) |
| Lịch | Một lần đọc tối đa 62 ngày; gồm việc và lead ở giai đoạn Hẹn gặp theo `nextActionAt`. Kéo việc sang ngày khác giữ nguyên giờ Việt Nam; chỉ việc đang mở và mình được sửa mới kéo được. Điện thoại hiện danh sách các ngày có việc thay lưới | TASK-6; lưới 7 cột không đọc được ở 375 px |
| Feed ICS | `POST /calendar/token` tạo link riêng; chỉ lưu băm SHA-256 trong `calendarTokens`, link chỉ hiện một lần. Tạo link mới thì link cũ hết hiệu lực. `GET /calendar.ics` là route công khai, tra token bằng `CROSS_TENANT` như tra lời mời; tài khoản không còn hoạt động trả 404. Feed không chứa số điện thoại | TASK-6 (token riêng, chỉ đọc); PDP |
| "Tạo việc" từ tín hiệu | Chỉ người sở hữu khách. Tên việc lấy từ nội dung tín hiệu; hạn 09:00 ngày của tín hiệu (phí đến hạn, đáo hạn) nếu còn ở tương lai, không thì 09:00 ngày mai. Việc có nguồn `SIGNAL` và lưu mã tín hiệu | SIG-2 |
| Chưa làm trong 6c | Nhắc việc (TASK-7) và báo tín hiệu mới ban đêm (SIG-2) chuyển sang 6d vì cần thông báo và bộ hẹn giờ. Thanh điều hướng dưới màn hình điện thoại chưa làm; sidebar dạng drawer vẫn dùng | Gom phần chạy nền vào một lát cắt |

## 2026-11-11: Lát cắt 6d: thông báo, nhắc việc, báo cơ hội chăm sóc

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Kênh (NTF-1) | Chỉ trong ứng dụng: chuông có số chưa đọc (tải lại mỗi phút và khi quay lại tab), bảng 8 thông báo mới nhất, trang `/notifications`. Web push và email tóm tắt chưa làm | Web push cần PWA và khóa VAPID; email cần chọn dịch vụ email |
| Lưu thông báo | `notifications` lưu `type`, `data` (chỉ số đếm và id), `link`, `readAt`; **không** lưu `title`, `body` như mục 18.7. Câu chữ lấy từ `vi.json`; tên lead / khách / việc / người dùng tra lúc đọc danh sách | Quy tắc 7 (mọi chữ giao diện ở `vi.json`) và NTF-4 / PDP: không chép tên, số điện thoại sang chỗ khác; lead bị xóa thì thông báo cũ không còn tên |
| Ai nhận (NTF-5) | Chỉ người dùng `ACTIVE` của cùng GA; người tự làm thao tác không nhận thông báo về chính thao tác đó (tự giao lead, tự góp ý) | NTF-5; tránh thông báo thừa |
| Tùy chọn (NTF-3) | `GET/PUT /notifications/prefs`, lưu `users.notificationPrefs` dạng `{TYPE: {inApp}}`; thiếu là bật. Có audit `UPDATE user` | Mục 17.1 ghi `PATCH /me {notificationPrefs}`; route riêng cho trang tùy chọn gọn hơn và để dành chỗ cho kênh push / email |
| Thêm `GET /notifications/unread` | Trả `{unread}` cho chuông | Không phải tải danh sách mỗi phút |
| Đọc thông báo không audit | Đánh dấu đã đọc và tạo thông báo không ghi `auditEvents`; thao tác gây ra thông báo đã được audit | Thông báo là tin hệ thống, không phải dữ liệu nghiệp vụ |
| Sự kiện tức thời (NTF-2) | Được giao lead (một lead có tên, nhiều lead "n lead"; cả khi nhập file), góp ý mới trên lead của tôi (CMT-5), được phân công khách (ASG), lời mời được chấp nhận (chỉ khi người mời cùng GA). Ghi trong cùng transaction với thao tác | Thao tác lỗi thì không có thông báo |
| Chưa gửi | Nhập file xong (người nhập đang xem kết quả ngay vì nhập chạy đồng bộ), ngân sách AI 80% / 100% (chưa có AI) | |
| Job nền | Chạy mỗi phút trong tiến trình API (`RemindersService`), không dùng BullMQ / Redis như mục 2.2. Một lease trong `jobLocks` để chỉ một instance chạy; `noticeKeys` (TTL 60 ngày) để mỗi nhắc nhở chỉ gửi một lần | Dự án chưa có Redis; đủ cho quy mô hiện tại. Chuyển sang hàng đợi khi chạy nhiều instance lớn |
| Nhắc việc (TASK-7) | Việc đang mở đến hạn: thông báo một lần (bỏ qua nếu đã quá hạn hơn 2 giờ khi server khởi động lại). Đổi hạn thì nhắc lại theo hạn mới. Lead ở giai đoạn Hẹn gặp: thông báo 15 phút trước `nextActionAt` | TASK-7 |
| Lead sắp quá hạn | 4 giờ trước hạn liên hệ (LEAD-29) của lead chưa liên hệ; gộp một thông báo cho mỗi đại lý mỗi lần chạy | Đặc tả không nêu thời điểm; 4 giờ đủ để gọi trong ngày |
| Giờ yên lặng (NTF-3) | Thông báo trong app vẫn tạo trong giờ yên lặng (không kêu, không hiện trên màn hình khóa). Vòng buổi sáng chạy một lần mỗi ngày ngay khi hết giờ yên lặng (mặc định 07:30): việc quá hạn, lead quá hạn của tuyến cho quản lý (người có phạm vi tuyến / cả GA hoặc `leads.manage`), cơ hội chăm sóc mới. Chủ GA sửa giờ yên lặng ở Cài đặt GA | Giờ yên lặng sẽ chặn push khi có push; "ban đêm" của SIG-2 hiểu là tính đêm, báo buổi sáng |
| Cơ hội chăm sóc mới (SIG-2) | Mỗi sáng, mỗi đại lý sở hữu khách (CUS-6) nhận một thông báo đếm khách có phí đến hạn trong 7 ngày (hợp đồng hiệu lực) và khách sinh nhật trong 3 ngày tới, chỉ những mục chưa báo trước đó | "Báo tín hiệu mới": không lặp lại cùng hạn phí, cùng sinh nhật mỗi ngày |
| Tóm tắt cho quản lý | "Tuyến của bạn có n lead quá hạn liên hệ", chỉ khi n > 0 | NTF-2 "tóm tắt hằng ngày (cho quản lý)" |

## 2026-11-11: Góp ý trên khách hàng và @nhắc tên (CMT-5)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ai góp ý trên khách | Ai thấy khách hàng (CUS-5): Chủ GA, quản lý tuyến, người sở hữu. Marketing và Admin không có sổ khách nên bị từ chối (403); GA khác 404. Khác với ghi chú (NOTE-5) chỉ người sở hữu viết | CMT-5 "quản lý góp ý được trên trang khách hàng của tuyến"; giống CMT-1 trên lead |
| Hiển thị | Thẻ "Góp ý" dưới "Ghi chú và liên hệ" trên tab Khách hàng & hợp đồng, cũ nhất ở trên như lead (CMT-1). `GET /clients/{code}` trả thêm `comments` | |
| Chưa có cờ "góp ý mới" trên khách | Người sở hữu được báo bằng thông báo `CLIENT_COMMENT`; chưa có nhãn / tab "Có góp ý mới" như CMT-3 của lead | Thông báo đủ để không bỏ sót; nhãn trên danh sách làm sau nếu cần |
| Cách nhắc tên | Gõ @ trong ô góp ý, chọn từ tối đa 8 người đang hoạt động thấy lead / khách đó (`GET .../mentionable?q=`), không có chính mình. Góp ý lưu `body` (chữ có "@Tên") và `mentions` (id). Xóa "@Tên" khỏi chữ trước khi gửi thì người đó không còn được nhắc | Đặc tả chỉ nêu `mentions?: userId[]`; lưu id để tên đổi sau vẫn đúng người |
| Kiểm tra trên server | Mỗi người được nhắc phải đang hoạt động, cùng GA và thấy lead / khách theo quyền của chính họ; nếu không trả `400 mention_not_visible` (mã mới). Tối đa 10 người một góp ý | Không để thông báo dẫn tới hồ sơ người nhận không được xem (PERM-4) |
| Thông báo | Người được nhắc nhận `MENTION`; người phụ trách (lead) hay người sở hữu (khách) nhận `LEAD_COMMENT` / `CLIENT_COMMENT`, trừ người viết và người đã được nhắc, để không ai nhận hai thông báo cho một góp ý | NTF-2 |
| Audit | `CREATE lead_comment` và `CREATE client_comment` ghi thêm số người được nhắc trong `meta` | CMT-6 |

## 2026-11-11: Lát cắt 7a: cài đặt AI, khóa nhà cung cấp

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Chia lát cắt 7 | 7a cài đặt và khóa; 7b trợ lý và trò chuyện; 7c kho kiến thức; 7d luyện tập và báo cáo sử dụng | Chương 14 lớn; 7a không cần thư viện LLM hay khóa thật |
| Nhà cung cấp | Gemini, DeepSeek, Qwen (endpoint quốc tế) như AI-14, gọi qua endpoint tương thích OpenAI bằng `fetch`, chưa dùng LangChain | Đủ cho đọc mô hình và kiểm tra khóa; thư viện chọn ở 7b |
| Khóa (AI-15) | Chủ GA nhập khóa trong ứng dụng; lưu AES-256-GCM, khóa dẫn xuất HKDF-SHA256 từ `AI_KEYS_SECRET`, AAD `tenantId:provider`, dạng `iv.ciphertext`. API chỉ trả `last4`, nguồn (`GA` / `PLATFORM` / không có), thời điểm, `keyUnreadable`. Audit `UPDATE ai_key` / `DELETE ai_key` chỉ có tên nhà cung cấp và `last4` | Đúng AI-15 |
| Khóa nền tảng | Biến môi trường `AI_PLATFORM_KEY_GEMINI`, `_DEEPSEEK`, `_QWEN` (để trống = không có); dùng khi GA không có khóa đọc được | AI-15. Ai trả chi phí khóa nền tảng vẫn là câu hỏi 8 |
| `AI_KEYS_SECRET` | Bắt buộc khi `NODE_ENV=production`; dev và test dùng secret cố định kèm cảnh báo, để `.env` cũ vẫn chạy | Không bắt người đang dev phải tạo lại `.env` |
| Mặc định | AI tắt cho tới khi Chủ GA bật; ba tầng và router mặc định dùng mô hình gợi ý của Gemini; hạn mức 0 (không giới hạn) | AI-13 không nói mặc định; tắt an toàn hơn vì chưa có khóa |
| Danh sách mô hình | `GET /ai/admin/settings` không gọi nhà cung cấp; giao diện gọi `GET /ai/admin/keys/{provider}/models` cho từng nhà cung cấp có khóa. Ô mô hình cho gõ tự do với gợi ý từ danh sách; mô hình không có trong danh sách hiện "có thể đã ngừng hỗ trợ" | Mục 17.13 ghi `providers[].models[]` trong cài đặt; tách ra để trang mở nhanh và một nhà cung cấp lỗi không chặn cả trang |
| Kiểm tra khóa (AI-16) | Gửi 5 token tới mô hình đầu tiên GA đang dùng với nhà cung cấp đó, không có thì mô hình gợi ý tầng Nhanh. Gemini báo khóa sai bằng 400 kèm câu về API key, nên 400 có chữ "API key" cũng đọc là `ai_key_invalid` | Thử thật với Gemini ngày 11/11/2026 |
| `usedThisMonth` | Luôn 0 cho tới 7b | Chưa có `aiMessages` |
| Màn hình | `/ai` trong nhóm Quản trị, chỉ `ai.manage`; hiện chỉ có phần Mô hình và hạn mức, các tab Trợ lý, Kho kiến thức, Sử dụng thêm ở 7b-7d. Ô nhập khóa là ô mật khẩu; URL chỉ giữ tên nhà cung cấp đang sửa (`?provider=`) | Quy tắc giao diện: không đưa chữ đang gõ vào URL |

## 2026-11-11: Lát cắt 3b: xóa và gộp lead

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ẩn lead đã xóa | Plugin Mongoose `softDeletePlugin` thêm `deletedAt: null` vào mọi truy vấn lead (find, count, update, aggregate) trừ khi truy vấn ghi `WITH_DELETED` hoặc tự nêu `deletedAt` | Như cách chặn thiếu tenant: không chỗ nào (báo cáo, chiến dịch, nhắc việc) quên lọc |
| Số điện thoại của lead đã xóa | Chuyển sang `deletedPhone`, `phone` thành `deleted:<id>` để lead mới được dùng số đó. Khôi phục khi số đã có lead khác thì báo `phone_exists` | LEAD-40 là xóa lead tạo nhầm; không để lead nhầm chặn lead đúng |
| Việc của lead bị xóa | Việc đang mở bị hủy và đánh dấu `suspendedByDelete`; khôi phục thì mở lại đúng các việc đó | Không còn nhắc việc cho lead đã xóa |
| Sau 30 ngày | Vòng buổi sáng xóa hẳn lead cùng ghi chú, liên hệ, góp ý, lịch sử, việc, thành viên chiến dịch; audit `DELETE lead` không có người thực hiện, `meta.purged` = số lead | LEAD-40 "khôi phục trong 30 ngày" |
| Liên kết khách hàng | Xóa, khôi phục, gộp đều tính lại liên kết `LEAD_LINK` của khách | CUS-4 |
| Xóa theo yêu cầu (PDP-6) | `mode: PDP`: xóa họ tên, số điện thoại, email, ngày sinh, tuổi, thông tin thêm, tiến độ tư vấn, link; nội dung ghi chú, kết quả liên hệ, góp ý; giá trị cũ / mới của các trường đó trong lịch sử; bỏ liên kết khách. Giữ giai đoạn, ngày, nguồn, chiến dịch, đại lý. Lead có `erasedAt`, không còn ở danh sách, chi tiết, đếm tab, nhưng vẫn được tính trong báo cáo. Không khôi phục được | PDP-6 "giữ thống kê ẩn danh". Chưa có phiếu yêu cầu chủ thể dữ liệu (`dsrRequests`, lát cắt 8); lý do xóa ghi trong audit |
| Gộp lead (LEAD-41) | Lead được giữ là lead đang mở; lead kia được chọn bằng ô tìm tên / số. Chuyển ghi chú, liên hệ, góp ý, lịch sử, việc (việc tự động liên hệ đang mở của lead kia bị hủy, việc khác chuyển cho người được giao lead giữ lại), thành viên chiến dịch (trùng chiến dịch thì giữ một). Lead giữ lại lấy các trường còn trống từ lead kia (email, ngày sinh, khu vực, tỉnh, thông tin thêm, sản phẩm), liên hệ đầu tiên sớm nhất, liên hệ gần nhất muộn nhất. Lịch sử thêm dòng "Gộp lead (số cũ)". Lead kia vào thùng rác với `mergedInto`, không khôi phục được (`lead_not_restorable`) | Đặc tả không nói trường nào thắng; giữ dữ liệu của lead được chọn giữ, chỉ lấp chỗ trống |
| Hai lead liên kết hai khách khác nhau | Không gộp, `409 lead_merge_conflict` | Tránh ghép nhầm hai khách |
| Quyền | Chỉ `leads.manage` (API kiểm tra lại, PERM-4) | LEAD-40, mục 17.7 |
| Trang "Lead đã xóa" | `/leads/deleted`, link từ trang Lead cho người quản lý lead; lead đã gộp hiện "Đã gộp, mở lead" thay nút Khôi phục | |

## 2026-11-11: Lát cắt 3c: kanban, sửa ghi chú, bộ lọc đã lưu

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Kanban (LEAD-19) | `GET /leads/board`: 8 cột theo giai đoạn, cùng bộ lọc với danh sách nhưng bỏ qua bộ lọc giai đoạn, mỗi cột có tổng và tối đa 50 thẻ theo thứ tự LEAD-38; thẻ có `canWork`. Kéo thả thẻ hoặc chọn từ menu "⋯" của thẻ (cho bàn phím và điện thoại). Mỗi lần chuyển mở hộp thoại: Thất bại cần lý do, Đã nộp HSYCBH cần số hồ sơ hoặc số hợp đồng, mọi lần đều có ghi chú tùy chọn | Mục 16 "kanban"; quy tắc chuyển giai đoạn dùng lại `PATCH /leads/{id}` sẵn có |
| Chuyển giai đoạn | Không kéo về Mới; Đã phát hành HĐ (đến hoặc đi) chỉ người quản lý lead; chỉ lead mình làm việc được (LEAD-7). Kéo sang Đã gặp không tự đặt "liên hệ đầu tiên", nên nhãn "Quá hạn 48 giờ" vẫn còn nếu chưa ghi liên hệ hay Nhu cầu / Trạng thái | LEAD-29 định nghĩa quá hạn theo liên hệ, không theo giai đoạn; không tự suy thêm quy tắc |
| Điện thoại | Kanban hiện một giai đoạn một lúc, chọn bằng tab (`?col=`) | Mục 16 "điện thoại: tab theo giai đoạn" |
| Sửa / xóa ghi chú (NOTE-8) | Chỉ tác giả, trong 24 giờ kể từ lúc viết, chỉ mục ghi trong ứng dụng (không mục nhập file). Sửa được nội dung và kết quả (với liên hệ); xóa chỉ ghi chú thường, không xóa liên hệ đã ghi nhận vì liên hệ được tính vào báo cáo và mốc liên hệ (NOTE-4). Bản cũ ghi vào lịch sử lead (`noteEdited`, `noteDeleted`); có audit. Người quản lý lead cũng không sửa ghi chú của người khác. Lỗi `note_not_editable` (403) | NOTE-8 "giữ bản gốc trong lịch sử" |
| Ghi chú khách hàng | Chưa có sửa / xóa trên trang khách hàng | Mục 17 chỉ liệt kê route cho lead |
| Bộ lọc đã lưu (LEAD-38) | Lưu nguyên tham số URL của trang Lead (tab, bộ lọc, ô tìm, cách xem), trừ trang, số dòng và hộp thoại đang mở. Riêng từng người, tối đa 20, tên không trùng (`filter_exists`, `filter_limit`). Route `/leads/filters` | Đặc tả không có API; đặt dưới `/leads` vì chỉ dùng cho danh sách lead |

## 2026-11-11: Lát cắt 5c: form lead công khai

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Cài đặt form | Trên trang chiến dịch, chỉ `campaigns.manage`: bật / tắt, trường thêm (email, tỉnh, nhu cầu; họ tên, số điện thoại, ô đồng ý luôn có), nội dung đồng ý, thông báo quyền riêng tư (có nội dung mẫu sẵn). `PUT /campaigns/{id}/form`, có audit | CMP-4, mục 16 |
| Link | `/f/<slug>`, slug 10 ký tự ngẫu nhiên, duy nhất toàn hệ thống, giữ nguyên khi sửa cài đặt để QR đã in vẫn dùng được. Form đóng khi tắt, chiến dịch đã kết thúc, quá ngày kết thúc, hoặc GA bị tạm ngưng (`form_unavailable`) | Mục 18 `publicForm.slug (U toàn hệ thống)` |
| Tra form theo slug | Đọc chiến dịch bằng `CROSS_TENANT` chỉ với slug, giống tra lời mời | TEN-6: slug là khóa duy nhất của khách chưa đăng nhập |
| Mã QR | Dựng trong trình duyệt bằng thư viện `qrcode` (npm), tải về dạng PNG | Không gửi link ra dịch vụ ngoài |
| Chống bot | Cloudflare Turnstile theo CMP-4, khóa ở `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY`. Không có khóa: dev và test bỏ qua kiểm tra (có cảnh báo), production đóng mọi form | Câu E (ai giữ khóa) còn mở; không để production chạy form không có chống bot |
| Giới hạn | 5 lần / phút theo IP (throttler, tắt khi `NODE_ENV=test` như mọi throttler), 3 lần / ngày theo số điện thoại mỗi GA (`formHits`, lưu băm số, tự xóa sau 2 ngày) → `429 rate_limited` | Mục 17.1 |
| Số mới | Lead `PUBLIC_FORM`, chưa phân công, thuộc chiến dịch; nguồn = kênh của chiến dịch theo danh mục (OPT-13), chiến dịch không có kênh thì "Form công khai"; nhu cầu ghi vào "Sản phẩm quan tâm"; đồng ý `PUBLIC_FORM` + thời điểm + băm IP (theo GA). Chỉ giữ trường form có hỏi. Audit `CREATE lead` không có người thực hiện | CMP-4 |
| Số đã có | Không sửa lead cũ; thêm ghi chú "Đăng ký lại qua form {chiến dịch}" (kèm nhu cầu), báo người được giao (thông báo mới `FORM_REREGISTERED`). Trả lời giống hệt số mới | CMP-4 "không bao giờ tiết lộ số đã tồn tại" |
| Hội thảo | Gửi form của chiến dịch loại SEMINAR thì lead thành thành viên `REGISTERED` | CMP-2 |
| Ghi chú không có tác giả | `interactions.createdBy` nay có thể trống (ghi chú do form viết); trang lead hiện "qua form công khai" | Không gán cho một người dùng không viết nó |
| Tự phân công (LEAD-27) | Chưa làm; lead từ form vào tab "Chưa phân công" | LEAD-27 mặc định tắt |

## 2026-11-11: Xác thực hai lớp (MFA, USER-16)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Thuật toán | TOTP theo RFC 6238 (HMAC-SHA1, 30 giây, 6 số), tự viết bằng `node:crypto`, kiểm bằng vector chuẩn của RFC. Chấp nhận lệch một bước (±30 giây), không nhận lại bước đã dùng | Đặc tả nói Better Auth (TOTP); repo không dùng Better Auth (xem quyết định đầu); không cần thêm thư viện |
| Lưu bí mật | AES-256-GCM, khóa dẫn xuất HKDF từ `MFA_KEYS_SECRET`, AAD là id người dùng. Bắt buộc trong production; dev / test dùng secret cố định kèm cảnh báo | Giống khóa AI (AI-15); lộ database không lộ bí mật |
| Mã dự phòng | 10 mã `xxxxx-xxxxx`, chỉ lưu băm, mỗi mã dùng một lần, chỉ hiện một lần lúc bật hoặc tạo lại | Cách làm phổ biến khi mất điện thoại |
| Đăng nhập | Đúng mật khẩu và đã bật MFA: `POST /auth/sign-in/email` trả `{mfaRequired: true}` thay vì thông tin người dùng, phiên có `mfaPending`; mọi API trả `401 mfa_required` trừ `POST /auth/mfa/verify` và đăng xuất. Nhập mã đúng thì phiên mở. Sai mã tính như sai mật khẩu (5 lần / phút, khóa tạm) | Mục 17.2 `POST /auth/mfa/verify` |
| Bắt buộc | GA_HEAD, ADMIN, PLATFORM_ADMIN luôn bắt buộc; Chủ GA bật "Bắt buộc cho mọi người" trong Cài đặt GA (`security.mfaForAll`). Tài khoản bắt buộc mà chưa cài chỉ gọi được `/me`, các route cài MFA và đăng xuất (`403 mfa_setup_required`); giao diện chuyển sang `/mfa/setup` | USER-16 "tùy chọn cho người khác (cài đặt tenant)" hiểu là GA chọn bắt buộc hay không |
| Tắt MFA | Người không bắt buộc tự tắt được, cần mã. Người bắt buộc không tắt được (`409 mfa_mandatory`) | |
| Mất điện thoại | Người có `users.manage` "Đặt lại xác thực hai lớp": xóa MFA, đăng xuất mọi nơi; người đó cài lại ở lần đăng nhập sau. Có audit `entity: mfa` | Không có email để tự khôi phục |
| `MFA_ENFORCE=false` | Tắt việc ép buộc cài MFA (người đã bật vẫn phải nhập mã). Bộ e2e đặt sẵn, riêng `test/mfa.e2e-spec.ts` bật | Để demo trên máy và các bộ test khác không phải cài MFA cho mọi tài khoản |
| Platform Admin | Bắt buộc như vai trò đặc quyền. Platform Admin đặt lại MFA cho người dùng của GA ở console (8a); đặt lại MFA cho một Platform Admin khác chưa có màn hình | Chưa có danh sách nhân sự nền tảng |

## 2026-11-11: Lát cắt 8a: gói dịch vụ và giới hạn

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Gói | Mỗi GA có tên gói (chuỗi tự do, mặc định `standard`) và `limits` `{maxUsers, aiTokensPerMonth, storageMb}`; trống / null là không giới hạn. Platform Admin sửa ở "Các GA" → "Gói"; GA chỉ xem ở Cài đặt GA. Chưa có danh mục gói định sẵn hay tính cước | Mục 5.2 nêu ba giới hạn; mô hình tính cước còn là câu hỏi 9 |
| Số người dùng | Đếm mọi tài khoản trừ người đã lưu trữ (USER-9), giống số hiện ở Cài đặt GA. Mời mới hoặc kích hoạt lại người đã lưu trữ khi đã đủ → `409 plan_user_limit`. Kích hoạt lại người bị khóa không cần chỗ mới (vẫn được đếm). Hạ giới hạn xuống dưới số hiện có không khóa ai, chỉ chặn thêm người | Không làm mất quyền truy cập của người đang dùng |
| Token AI | Khi gói có giới hạn, hạn mức tháng GA tự đặt phải từ 1 đến mức gói (`400 plan_ai_limit`); "0 = không giới hạn" không dùng được nữa. Chưa trừ token vì chưa có trợ lý (7b) | AI-13 + mục 5.2 |
| Dung lượng | Lưu và hiển thị; chưa chặn vì chưa có chỗ lưu file (IMP-14) | |
| Đếm trên console | Cột người dùng không tính người đã lưu trữ (trước đây tính) và hiện "n / tối đa"; `aiTokensThisMonth` luôn 0 tới 7b | Khớp cách chặn |
| Đặt lại MFA từ console | `POST /platform/tenants/{id}/users/{userId}/mfa/reset`: ghi `CROSS_TENANT_READ` rồi audit `entity: mfa` như đặt lại trong GA | TEN-6; trường hợp GA chỉ có một Chủ GA và người đó mất điện thoại |

## 2026-11-11: Hướng kiến trúc đích (đang thảo luận, chưa làm)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Dữ liệu production | Product Owner xác nhận chưa có GA nào dùng thật trên production (câu K) | Đổi database lúc này không phải chuyển dữ liệu |
| Database đích | PostgreSQL thay MongoDB, có Row-Level Security cho tenant, PgBouncer, TypeORM 1.x (Product Owner chọn thay Drizzle ngày 12/11/2026); chi tiết ở [thiet-ke-he-thong.md](thiet-ke-he-thong.md) | Dữ liệu CRM có quan hệ chặt; RLS chặn lộ dữ liệu tenant ngay trong database; `pg_trgm` cho tìm kiếm tiếng Việt |
| Hạ tầng bất đồng bộ | Redis (cache và queue tách riêng), BullMQ, worker riêng, outbox, WebSocket (Socket.IO) | Việc nặng ra khỏi request; thông báo và kanban cập nhật ngay |
| Phần kỹ thuật của đặc tả | `requirement/02` và `docs/kien-truc-backend.md` không còn là căn cứ kỹ thuật; quy tắc nghiệp vụ và `CLAUDE.md` giữ nguyên | Product Owner yêu cầu thiết kế lại phần kỹ thuật |
| Chưa làm | Code vẫn chạy trên MongoDB. Bắt đầu chuyển khi Product Owner đồng ý bắt đầu giai đoạn 1 (mục 13 của thiết kế) | Đây là thay đổi lớn, cần chốt lộ trình trước |

## 2026-11-12: Giai đoạn 1 kiến trúc mới: nền PostgreSQL (`apps/api`)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Cách chuyển | Ứng dụng mới `apps/api` (NestJS + TypeORM + PostgreSQL) chạy song song với `backend/` (MongoDB) và giữ nguyên hợp đồng HTTP (`/api/v1`, mã lỗi, payload), để frontend và các test e2e dùng lại được. Chuyển từng module kèm test; khi đủ thì đổi frontend sang `apps/api` và bỏ `backend/` | Không chạy hai database trong cùng một nghiệp vụ: audit phải nằm cùng transaction (AUD-3). User model đang được 14 module đọc thẳng, nên sửa tại chỗ từng module sẽ phải đụng gần hết code cùng lúc |
| Trong lúc chuyển | `backend/` chỉ sửa lỗi, không thêm tính năng; tính năng mới làm ở `apps/api` | Không phải làm một việc hai lần |
| Database | PostgreSQL 18 trong Docker, cổng 5433 (máy này đã có PostgreSQL khác ở 5432). Role: `crm_owner` chạy migration, `crm_app` (không bypass RLS) cho API, `crm_platform` (BYPASSRLS) cho đường xuyên tenant. Tạo ở `infra/postgres/init/01-roles.sh` | TEN-1, TEN-6 |
| Cô lập tenant | RLS `FORCE` trên mọi bảng nghiệp vụ, policy theo `app_tenant()`; `app_tenant()` báo lỗi khi chưa đặt tenant nên quên lọc là lỗi chứ không lộ dữ liệu. `TenantDb.run(scope, ...)` đặt tenant bằng `set_config(..., true)` trong transaction | TEN-1, TEN-3, an toàn với PgBouncer chế độ transaction |
| Quyền | Audit: API chỉ `SELECT, INSERT` (mục 22.4). Users: chỉ được xóa người INVITED chưa từng đăng nhập (USER-14), do policy RLS chặn chứ không chỉ code. Tenants: API chỉ đọc. Outbox: API chỉ `INSERT`, relay đọc bằng `crm_platform`. `login_attempts`: chỉ `crm_platform` | Quyền tối thiểu |
| Ràng buộc trong database | Email duy nhất (USER-2); mã đại lý duy nhất trong GA trừ người đã lưu trữ (ROLE-2, USER-13); chỉ Platform Admin không có GA (ROLE-3); `UNIQUE (tenant_id, id)` làm đích cho khóa ngoại ghép | Database là lớp kiểm tra cuối |
| Khóa chính | `uuid` mặc định `uuidv7()` (có sẵn từ PostgreSQL 18), sắp theo thời gian | Index chèn cuối, không phân mảnh |
| Chưa làm | Phân vùng `audit_events` theo tháng, workspaces `packages/`, job dọn session / lời mời / bộ đếm đăng nhập hết hạn (MongoDB dùng TTL, PostgreSQL cần job ở giai đoạn 3) | Chưa cần hoặc chờ worker |

## 2026-11-12: Chuyển nhóm identity sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển audit, tenants (cài đặt GA, ma trận quyền), users, auth (đăng nhập, phiên, lời mời, đặt lại mật khẩu, MFA, giới hạn đăng nhập sai), agents, platform (console GA, Platform Admin đầu tiên), seed demo. Hợp đồng HTTP giữ nguyên: frontend hiện tại đăng nhập và dùng được Người dùng, Cây đại lý với `apps/api` | Giai đoạn 1 |
| Kiểm tra phiên | Một câu SQL (session + user + tenant + cài đặt) thay cho 4-5 lần đọc của MongoDB | Điểm nghẽn B2 |
| Chuỗi hash audit | Giữ như cũ (AUD-1): mỗi GA một dòng `audit_chains`, khóa tới hết transaction; các lệnh ghi cùng GA xếp hàng chờ thay vì xung đột rồi chạy lại như MongoDB | Không đổi nghiệp vụ khi chưa có câu trả lời H |
| ROLE-5 | `SELECT ... FOR UPDATE` trên `tenant_settings` thay cho trường `headGuard` | Khóa dòng có sẵn trong PostgreSQL |
| `authVersion` | Tăng khi đổi vai trò / mã đại lý, khóa, lưu trữ, kích hoạt lại, đổi / đặt lại mật khẩu, đặt lại MFA | Chuẩn bị cache phiên ở Redis (giai đoạn 3) mà vẫn thu hồi ngay |
| Thông báo "lời mời đã được nhận" (NTF-2) | Ghi vào outbox (`notification.invite_accepted`); chưa hiện chuông tới khi module notifications chuyển sang | Module notifications chưa chuyển |
| Migration quyền theo phiên bản (`permissionsVersion`) | Không chạy lúc khởi động như `backend/`; GA mới đã có đủ quyền mặc định. Quyền thêm sau này đi bằng migration SQL | Không có dữ liệu cũ trên PostgreSQL |
| Id | UUID (v7). Đường dẫn có id sai định dạng trả `400`, như `MongoIdPipe` trước đây | Giữ hợp đồng |
| Test | 4 bộ e2e chép từ `backend/test` (auth, settings, mfa, plan-limits) chạy trên PostgreSQL; các câu kiểm tra database đi qua `test/support/collections.ts` (dịch bộ lọc kiểu MongoDB sang SQL). TEN-2 nay kiểm tra mọi bảng có `tenant_id` đều bật và ép RLS. 2 case để lại cho module leads và AI (`it.todo`) | Giữ nguyên ý nghĩa các test cũ |
| Module `access` | Chưa tách; `scopeCodes` vẫn ở AgentsService như `backend/`. Tách khi chuyển leads, là nơi đầu tiên dùng nó | Không làm module chưa có ai dùng |
| Cấu trúc thư mục | Giữ phẳng như `backend/` (`modules/<tên>/*.service.ts`), entity nằm trong `infrastructure/`. Chia lớp `api/application/domain` làm sau, khi module lớn | Chuyển và đổi cấu trúc cùng lúc thì khó so với bản cũ |

## 2026-11-12: Chuyển leads sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển: lead (tạo, danh sách, kanban, chi tiết, sửa, phân công, chọn theo bộ lọc, đếm tab, bộ lọc gợi ý), ghi chú và liên hệ, góp ý và @tên, việc của lead, bộ lọc đã lưu, danh mục lead, xóa / khôi phục / gộp / xóa vĩnh viễn (PDP), và module thông báo (chuông, danh sách, đánh dấu đã đọc, cài đặt) | Giai đoạn 2 |
| Chưa chuyển | Nhập lead từ file (module imports), form công khai (module campaigns), tên khách hàng liên kết trên lead (module clients: hiện trả `clientName: null`) | Đi cùng module của chúng |
| Bảng | `leads`, `lead_history`, `interactions`, `comments`, `tasks`, `saved_filters`, `lead_options`, `notifications`, `notice_keys`; `campaigns` và `campaign_members` mới có bảng. Mọi bảng có RLS. Ghi chú, góp ý, lịch sử, việc, thành viên chiến dịch gắn với lead bằng khóa ngoại ghép `(tenant_id, lead_id)` | Database chặn tham chiếu chéo GA |
| Xóa mềm | Không còn plugin tự lọc: mọi truy vấn lead đi qua `live()` (`deleted_at IS NULL AND erased_at IS NULL`). Xóa vĩnh viễn sau 30 ngày chỉ cần một `DELETE`, phần còn lại theo `ON DELETE CASCADE` | Rõ ràng hơn plugin |
| Phạm vi nhìn thấy | Module `access` mới (`leadAgentCodes`) là nơi duy nhất trả về đại lý mà một người được xem lead | Theo thiết kế: một chỗ cho quy tắc nhìn thấy |
| Tìm kiếm | Index trigram trên `name_norm` và `phone`, nên tìm theo một phần tên hoặc số vẫn dùng được index | Điểm nghẽn tìm kiếm trên MongoDB |
| Phân công | Khóa các lead được giao (`FOR UPDATE`) để hai người phân công cùng lúc không chen nhau | Thay cho xung đột ghi của MongoDB |
| Thông báo | Vẫn ghi trong cùng transaction như `backend/` (chưa có worker). Lời mời được nhận nay gửi thông báo thật, không qua outbox nữa | Worker và outbox relay là giai đoạn 3 |
| Test | Chép `leads`, `lead-board`, `lead-removal`, `lead-options` từ `backend/test`: 165 case tích hợp / e2e xanh; 3 case về nhập file để `todo`. `test/support/collections.ts` thêm `insertOne`, `insertMany`, `$or`, `$regex`, và đọc cột `date` thành chuỗi | Giữ nguyên ý nghĩa test cũ |

## 2026-11-12: Chuyển clients sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển: danh sách khách theo phạm vi và tab tín hiệu, trang 360° (có audit lần xem), thêm / sửa khách và hợp đồng nhập tay, phân công khách, gia đình, quyền lợi bảo hiểm, cơ hội chăm sóc, ghi chú và góp ý trên khách, danh mục chương trình bảo hiểm, liên kết lead với khách (gợi ý, liên kết, bỏ liên kết, khách đi theo người phụ trách lead) | Giai đoạn 2 |
| Chưa chuyển | Ghi dữ liệu file Success vào khách và hợp đồng (`applyImport`), và tên file nhập trong tab Lịch sử: đi cùng module imports. `advanceLinkedLeads` đã chuyển, chờ imports gọi | Cần kiểu dữ liệu và bước commit của imports |
| Hợp đồng | Đại lý, người trên hợp đồng và dòng sản phẩm giữ dạng mảng JSON như Success gửi (`agents`, `clients`, `products` kiểu `jsonb`). Truy vấn dùng cột mảng: `current_agent_codes` (code ghi) và `client_codes` (trigger tự tính từ `clients`), cùng index GIN; tìm hợp đồng theo chương trình dùng `products @> ...` | Chuyển đúng hành vi mà không phải viết lại phần đọc file Success; vẫn có index |
| Số tiền | Cột `bigint` cho VND, đọc ra số nhờ transformer | `bigint` của PostgreSQL trả về chuỗi |
| Truy vấn ghép | `core/persistence/fragment.ts`: dựng điều kiện SQL bằng `sql`, `and`, `or`, giá trị luôn là tham số | Bộ lọc khách hàng nhiều điều kiện tùy chọn, không ghép chuỗi tay |
| Lịch sử thay đổi | Bảng `record_changes`: API chỉ được thêm, không sửa / xóa | Mục 22.4 |
| Quyền thêm sau (test 11, PERM-2) | Khôi phục bước khởi động cấp `catalog.manage` cho ADMIN của GA cũ một lần (`TenantsService.onModuleInit`), chạy bằng SQL. Mục 2026-11-12 trước ghi bỏ bước này, nay không còn đúng | Test bắt buộc 11 cần hành vi này |
| Lead | Trang lead hiện tên khách liên kết; thông báo về khách hiện tên khách | Hết phần chờ ở mục chuyển leads |
| Test | Chép `client-care`, `manual-clients`, `comments`: 194 case tích hợp / e2e xanh; 1 case cần file Success để `todo`. `clients`, `client-assign`, `lead-link` tạo dữ liệu bằng file Success nên chuyển cùng imports; bản gốc vẫn chạy ở `backend/` | Giữ nguyên ý nghĩa test cũ |

## 2026-11-12: Chuyển imports sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển toàn bộ luồng nhập: tạo lần nhập, nhận dòng vào bảng tạm, xem trước, commit, hủy, danh sách, lỗi, báo cáo lỗi Excel, file mẫu, ghép cột và đại lý cho file lead. Ba loại dữ liệu: cây đại lý (01_Agents), Success (02-05, 07_Activities), lead. Các hàm thuần (đọc ô, lập kế hoạch từng sheet, file mẫu) chép nguyên | Giai đoạn 2 |
| Một transaction | Commit vẫn ghi cả file trong một transaction, như `backend/`. Lần nhập bị khóa dòng (`FOR UPDATE`) trong lúc commit, nên bấm hai lần không ghi hai lần | Giữ nghĩa "tất cả hoặc không có gì" tới khi Product Owner trả lời câu I (open-questions) |
| Ghi hàng loạt | `core/persistence/upsert.ts`: thêm mới theo lô 500 dòng; cập nhật theo khóa tự nhiên bằng một câu `UPDATE ... FROM jsonb_to_recordset`, chỉ ghi các cột dòng đó có, nên ô trống không xóa dữ liệu (IMP-5) | Không dùng `INSERT ... ON CONFLICT`: PostgreSQL kiểm tra NOT NULL trước khi xét trùng, nên dòng chỉ có vài cột của bản ghi cũ sẽ bị từ chối |
| Id tạo trong code | `newId()` tạo UUID v7 (theo thời gian, như mặc định của database) cho lead mới của file, vì lịch sử, ghi chú và việc cần làm phải trỏ tới lead trước khi chèn | Thứ tự lead giống khi database tạo id |
| Bảng mới | `imports`, `import_errors`, `import_rows` (bảng tạm, xóa khi commit hoặc hủy), `success_activities`. Lỗi và dòng tạm đi theo lần nhập qua khóa ngoại `ON DELETE CASCADE` | Bảng tạm cũ dùng TTL 7 ngày của MongoDB; trên PostgreSQL cần job dọn ở giai đoạn 3 |
| Tab Lịch sử của khách | Hiện tên file nhập của mỗi thay đổi | Hết phần chờ ở mục chuyển clients |
| Test | Chép `imports` và bật lại `clients`, `client-assign`, `lead-link`, phần file của `leads`, `lead-options`, `manual-clients`, case LEAD-29 của `settings`: 277 case tích hợp / e2e xanh. Còn 1 case `todo`: giới hạn token AI (module ai). Một chỗ sửa test: ngày kết thúc phần chia hợp đồng lưu trong JSON nên đọc ra là chuỗi ISO, không phải `Date` | Test kiểm tra dạng lưu bên trong, không phải hành vi |
| Giới hạn request | Khôi phục giới hạn 4 MB riêng cho `/api/v1/imports` (lô 500 dòng), đã lỡ bỏ khi chép `configure-app` | Mục 17.10 |

## 2026-11-12: Chuyển campaigns sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển chiến dịch và hội thảo (danh sách, tạo, sửa, xóa, trang số liệu, người tham dự, điểm danh) và form đăng ký công khai (cấu hình, trang `/f/:slug`, gửi đăng ký kèm Turnstile). Nhận lead từ form (`LeadsService.createFromForm`) chuyển cùng | Giai đoạn 2 |
| Tra form theo slug | Đọc chiến dịch, trạng thái GA và tên hiển thị qua `PlatformDb.run('public-form')`, vì slug là khóa duy nhất. Ghi lead và bộ đếm thì quay về `TenantDb` của GA đó | TEN-6: chỉ một lần đọc vượt tenant, có lý do ghi rõ |
| Bộ đếm theo số điện thoại | Bảng mới `form_hits` (RLS như mọi bảng nghiệp vụ). Mỗi lần gửi tăng bộ đếm bằng `INSERT ... ON CONFLICT DO UPDATE` rồi xóa các bộ đếm đã hết hạn của GA đó | MongoDB dùng TTL; PostgreSQL không có. Job dọn định kỳ để giai đoạn 3 |
| Số liệu chiến dịch | Chỉ đếm lead còn sống: lead trong thùng rác (LEAD-40) và lead đã xóa dữ liệu (PDP-6) không vào số lead, giai đoạn, người tham dự | `backend/` vô tình đếm cả lead trong thùng rác. Chiến dịch vẫn không xóa được khi còn lead trong thùng rác trỏ tới |
| Test | Chép `campaigns` và `public-form`: 288 case tích hợp / e2e xanh. `startApp` nhận thêm hàm thay provider (Turnstile giả) | |

## 2026-11-12: Chuyển work sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển việc cần làm (danh sách của tôi và của tuyến, thêm việc cá nhân và việc của khách, sửa, hoàn thành, mở lại, hủy), "Hôm nay", lịch, link lịch ICS riêng, và vòng nhắc việc (việc tới hạn, hẹn trong 15 phút, lead sắp quá hạn liên hệ, buổi sáng: việc quá hạn, lead quá hạn của tuyến, cơ hội chăm sóc, xóa hẳn lead trong thùng rác quá 30 ngày) | Giai đoạn 2 |
| Bảng mới | `calendar_tokens` (RLS như mọi bảng nghiệp vụ, chỉ lưu mã băm của token) và `job_locks` (khóa chạy vòng nhắc việc, không thuộc GA nào: bật FORCE RLS không kèm policy nên chỉ `crm_platform` đọc được, như `login_attempts`) | TASK-6, TASK-7 |
| Đọc feed ICS | Chỉ việc tra token đi qua `PlatformDb.run('calendar-feed')`; đọc người dùng, việc và cuộc hẹn chạy trong `TenantDb` của GA đó | TEN-6: token là khóa duy nhất, như link mời |
| Vòng nhắc việc | Vẫn chạy mỗi phút trong tiến trình API. Khóa `job_locks` (lý do `scheduler`) giữ cho một instance chạy; danh sách GA đang hoạt động đọc qua `PlatformDb`, còn mọi việc của từng GA chạy trong `TenantDb` của GA đó | Giai đoạn 3 chuyển sang worker BullMQ |
| Chỉ lead còn sống | "Hôm nay" (lead mới hôm nay), lịch hẹn, nhắc hẹn và nhắc lead sắp quá hạn bỏ qua lead trong thùng rác (LEAD-40) và lead đã xóa dữ liệu (PDP-6) | `backend/` vô tình đếm và nhắc cả những lead này |
| Sửa thêm | Ba chỗ chạy nhiều câu SQL song song trên cùng một transaction (tên trong thông báo, kiểm tra người được nhắc tên ở lead và khách hàng) nay chạy lần lượt | Một transaction là một kết nối; `pg` 9 sẽ báo lỗi thay vì cảnh báo |
| Test | Chép `work` và `notifications`: 305 case tích hợp / e2e xanh, còn 1 case `todo` (giới hạn token AI). Test TEN-2 thêm `job_locks` vào danh sách bảng không có `tenant_id` | |

## 2026-11-12: Chuyển seed showcase sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | `apps/api/src/seed/showcase.ts`: cùng dữ liệu demo như `backend/` (thêm đại lý và người dùng, một lời mời đang chờ, một tài khoản bị khóa, một người đã nghỉ, 3 chiến dịch, 44 lead mỗi GA đủ mọi tab và trạng thái, góp ý, việc cần làm, một lần nhập lead có lỗi, một lần nhập cây đại lý chờ xác nhận, 5 khách hàng có hợp đồng). `npm --prefix apps/api run seed` chạy lại an toàn: lần hai không thêm gì | Giai đoạn 2 |
| Qua service thật | Lead, việc, góp ý, nhập dữ liệu, khách hàng đều tạo qua service, nên lịch sử và nhật ký audit giống khi người dùng thao tác. Chỉ lùi ngày (lead, lịch sử, liên hệ đầu, việc tự tạo) và chèn chiến dịch, ghi giờ đăng nhập gần nhất bằng SQL trong `TenantDb` của GA | Lead quá hạn phải được giao từ nhiều ngày trước |
| Mật khẩu demo | `applyDemoPasswords` đặt `Demo@2026` cho mọi tài khoản demo không ở trạng thái mời, và xóa bộ đếm đăng nhập sai. Tài khoản bị khóa hay đã nghỉ vẫn giữ trạng thái nên vẫn không đăng nhập được | Như `backend/` |
| Chưa chuyển | Lệnh `seed:reset` (xóa database rồi tạo lại) chưa có ở `apps/api`; `npm run seed` ở thư mục gốc vẫn chạy seed của `backend/` (MongoDB) | Frontend mặc định vẫn gọi `backend/` |
| Test | Chép `seed`: 316 case tích hợp / e2e xanh, còn 1 case `todo` (giới hạn token AI). Mọi bộ test e2e của `backend/test` đã có ở `apps/api` trừ `reports` và `ai-settings` | |

## 2026-11-12: Chuyển reports sang `apps/api`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển R1 chuyển đổi, R2 hoạt động đại lý, R3 phễu theo nguồn / chiến dịch / nguồn SĐT, R5 pipeline theo đội, R7 khối lượng chăm sóc, R8 bàn giao lead, và ghi nhận xuất báo cáo (RPT-6). Hàm thuần dựng cây báo cáo, đếm hoạt động, kỳ báo cáo chép nguyên | Giai đoạn 2 |
| Tính bằng SQL | Đếm theo đại lý trong một câu `count(*) FILTER (...) GROUP BY`; R5 lấy ngày vào giai đoạn bằng truy vấn con trên `lead_history`; R7 dùng đúng điều kiện tín hiệu của danh sách khách hàng (`ClientsService.signalClause`) | Thay cho aggregate của MongoDB, cùng kết quả |
| Một transaction cho mỗi báo cáo | Phạm vi người xem (RPT-3) và mọi lần đọc của một báo cáo chạy trong cùng một transaction `TenantDb` | Các con số của một báo cáo khớp nhau |
| Lead trong thùng rác | Không tính, như `backend/` (plugin xóa mềm). Lead đã xóa dữ liệu (PDP-6) vẫn được đếm, vì chỉ mất thông tin cá nhân | Giữ nguyên nghĩa |
| Test | Chép `reports`: 326 case tích hợp / e2e xanh, còn 1 case `todo` (giới hạn token AI). Chỉ còn `ai-settings` của `backend/test` chưa chép | |

## 2026-11-12: Chuyển ai sang `apps/api`, xong giai đoạn 2

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Đã chuyển lát cắt 7a: cài đặt AI của GA (bật / tắt, model theo mức FAST / BALANCED / DEEP, model phân loại, hạn mức token tháng), khóa API theo nhà cung cấp (lưu, xóa, xem 4 ký tự cuối), đọc danh sách model và kiểm tra khóa. Client gọi nhà cung cấp và danh mục nhà cung cấp chép nguyên | Giai đoạn 2 |
| Bảng mới | `ai_settings` (một dòng mỗi GA, tạo với giá trị mặc định ở lần đọc đầu) và `ai_provider_keys`, đều có RLS. Hạn mức token là `bigint` | Mục 18.8 |
| Mã hóa khóa | Dùng `common/secret-box.ts` (AES-256-GCM, HKDF, dữ liệu gắn kèm "tenantId:provider") như bí mật MFA, mục đích `ai-provider-keys/v1`, khóa từ `AI_KEYS_SECRET`. Khóa đã lưu ở MongoDB không đọc được ở đây; GA nhập lại khóa | Một cách mã hóa cho cả dự án; chưa có dữ liệu thật |
| Biến môi trường | `apps/api` nhận `AI_KEYS_SECRET` (bắt buộc ở production) và `AI_PLATFORM_KEY_GEMINI / DEEPSEEK / QWEN`; dòng trống coi như chưa đặt | AI-15 |
| Gọi nhà cung cấp | Kiểm tra khóa và đọc model gọi ra ngoài sau khi transaction đã đóng | Nhà cung cấp chậm không giữ kết nối database |
| Test | Chép `ai-settings` và bật case giới hạn token của `plan-limits`: 335 case tích hợp / e2e xanh, không còn case `todo`. Mọi bộ test e2e của `backend/test` đã chạy trên `apps/api` | |

## 2026-11-12: Đổi mặc định sang `apps/api`, dừng `backend/`

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Mặc định | Proxy của frontend gọi cổng 4200. `npm run dev:api`, `seed`, `seed:reset`, `build`, `test`, `setup`, `db:up` ở thư mục gốc chạy `apps/api` và PostgreSQL; bỏ `dev:api2` | Product Owner đồng ý 12/11/2026 |
| `backend/` | Giữ nguyên thư mục để tra cứu, không chạy, không sửa, không nằm trong `npm test`. Container MongoDB và volume của nó vẫn còn; `npm run db:up` không bật MongoDB nữa | Chưa xóa vì là thao tác không đảo ngược được |
| Seed | `npm run seed` chạy migration rồi mới seed, nên máy mới chỉ cần `db:up` và `seed`. `npm run seed:reset` (`apps/api/src/seed/reset.ts`) xóa database của `DATABASE_OWNER_URL`, tạo lại từ migration rồi seed; từ chối khi `NODE_ENV=production` | Thay cho bản MongoDB |
| Chỉ mục quy tắc | `npm run docs:rules` quét `apps/api/src`, `apps/api/test` và `frontend/src` | Code đã chuyển |
| Dọn dẹp | Bỏ script `db:generate` (drizzle-kit) và thư mục `apps/api/drizzle` rỗng còn sót từ giai đoạn 1 | Dự án dùng TypeORM, không dùng Drizzle |
| Kiểm tra trên trình duyệt | Cấu hình `api-check` (cổng 4201) dùng database riêng `ga_crm_check`, nên kiểm tra giao diện không đụng dữ liệu dev | Skill `ga-crm-verify` |
| Hồ sơ | `CLAUDE.md`, `README.md`, các skill `ga-crm-*` viết lại theo `apps/api` | |

## 2026-11-13: Giao diện dùng shadcn/ui; chuyển nhanh tài khoản khi thử

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Bộ thành phần | `frontend/src/components/ui.tsx` dựng lại trên shadcn/ui (Radix), giữ nguyên tên và props nên mọi màn hình đổi theo. Button, Input, Textarea, Select (NativeSelect, vẫn dùng `register`), Field (Label), Dialog, ConfirmDialog (AlertDialog), RowMenu (DropdownMenu), Badge, Alert, Notice, ChipGroup (ToggleGroup), TabBar (Tabs, thay 9 hàng tab tự viết), toast (Sonner). Menu tài khoản dùng DropdownMenu, chuông thông báo dùng Popover, menu trên điện thoại dùng Sheet | Người dùng yêu cầu dùng shadcn/ui; Radix lo focus, bàn phím, ARIA |
| Giữ hệ thiết kế | Màu của shadcn ánh xạ vào token sẵn có (`@theme inline` trong `index.css`), nên 5 theme và màu nhấn vẫn đúng. Bỏ đổ bóng, lớp `dark:`, vòng focus của shadcn; `rounded-full` thành `rounded-sm`; chữ tiếng Anh trong component đưa vào `vi.json` | `desigin.md` và CLAUDE.md quy tắc 10 vẫn áp dụng |
| Khác bản cũ | Hộp thoại không đóng khi bấm ra ngoài (tránh mất dữ liệu đang gõ); ô văn bản cao theo `rows`, không tự giãn; tooltip của sidebar thu gọn giữ bản tự viết | Không để form đổi chiều cao hay mất nội dung |
| Toast | `lib/toast.ts` gọi Sonner, giữ API cũ và thời gian hiển thị (lỗi 8 giây, cảnh báo 7 giây, còn lại 4 giây). Sonner thông báo mọi toast ở mức lịch sự (`polite`), kể cả lỗi | Bản cũ dùng `role="alert"` cho lỗi; lỗi trong form và hộp thoại vẫn hiện tại chỗ với `role="alert"` |
| Chuyển nhanh tài khoản | `DEV_ACCOUNT_SWITCHER=true` trong `.env` bật `GET /api/v1/dev/accounts` (mọi tài khoản của mọi GA) và `POST /api/v1/dev/switch` (vào bằng tài khoản đó, không cần mật khẩu hay MFA, ghi kiểm toán LOGIN kèm `via: dev-switch`). Tắt thì cả hai trả 404. Giao diện: nút "Đổi tài khoản" trên thanh trên cùng và "Đăng nhập nhanh bằng tài khoản thử" ở trang đăng nhập, mở danh sách tìm nhanh (Command) nhóm theo GA | Thử nhanh các vai trò. Không có ở production: API từ chối khởi động khi `NODE_ENV=production` và cờ bật; bản build production không chứa component và không gọi API này. Đọc danh sách qua `PlatformDb` với lý do `dev-switcher` |
| Test | 1 unit test cấu hình môi trường, 3 case e2e khi bật cờ, 1 case khi tắt; test mặc định tắt cờ dù `.env` bật. `toast.test` viết lại theo Sonner | |

## 2026-11-14: Dọn tài liệu không còn dùng

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Đã xóa | `spec-v2.1-vi/` và `spec-v2.1-vi.zip` (bản sao giống hệt `requirement/`), `requirement/v2.0/` (đặc tả 2.0 đã được v2.1 thay), `nestjs_core_researching.md` ở thư mục gốc | Người dùng yêu cầu bỏ file không dùng. Các mục cũ bên dưới còn nhắc tới những file này là ghi chép lịch sử |
| Giữ lại | `docs/kien-truc-backend.md` (bản đánh giá kiến trúc MongoDB cũ, chỉ để tham khảo) | Người dùng chọn giữ |

## 2026-11-14: Đồng bộ các thành phần giao diện còn viết tay bằng shadcn/ui

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Thêm vào bộ kit | `Checkbox`, `RadioGroup` / `Radio` / `RadioCard`, `Segmented` (ToggleGroup một giá trị), `PickList` (Command), `IconButton` (kèm Tooltip), `Panel` (Card), đều trong `components/ui.tsx` trên nền shadcn/ui | Người dùng yêu cầu đồng bộ component bằng shadcn |
| Thay ở các màn hình | 18 ô đánh dấu thô (3 ô của React Hook Form chuyển sang `Controller`), radio ở hộp xóa lead và trang Giao diện, 4 nhóm nút đổi kiểu xem (Bảng / Kanban, Tháng / Tuần, kỳ báo cáo, loại liên hệ của ghi chú), 5 danh sách tìm rồi chọn (giao lead, giao khách, chọn quản lý, tìm người thân, chọn lead để gộp), 9 khung viền lặp lại, các nút chỉ có biểu tượng (phân trang, lịch, menu, xóa dòng) | Mỗi nơi trước đây viết một kiểu |
| Tooltip | Sidebar thu gọn và nút `…` của bảng dùng Tooltip của shadcn (`TooltipProvider` ở gốc, chờ 300 ms) thay cho tooltip tự viết và thuộc tính `title` | Một kiểu tooltip cho cả ứng dụng |
| Cố ý giữ viết tay | Bảng dữ liệu (`.data-table`), ô nhắc tên trong góp ý, dòng của cây đại lý và cây báo cáo (không gắn tooltip từng dòng vì cây có thể rất dài), ô ngày và ô chọn file của trình duyệt | Đã thống nhất bằng CSS chung, hoặc dùng thành phần của trình duyệt hợp hơn trên điện thoại |

## 2026-11-14: Realtime lát C0 (WebSocket, Valkey, chuông cập nhật ngay)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Phạm vi | Lát C0 của [thiet-ke-chat-realtime.md](thiet-ke-chat-realtime.md): Socket.IO trong tiến trình `apps/api`, chỉ transport `websocket`, path `/socket.io`. Chưa có chat và trạng thái trực tuyến (C1, C2) | Người dùng chọn làm realtime; câu J (thông báo chậm 60 giây hay realtime) coi như đã trả lời |
| Redis | Valkey 8.1 trong `docker-compose.yml` (`127.0.0.1:6380`, không lưu xuống đĩa, `allkeys-lru`), `npm run db:up` bật cùng PostgreSQL. `REDIS_URL` bật `@socket.io/redis-adapter` để sự kiện tới mọi bản API; để trống thì sự kiện chỉ trong một tiến trình (test chạy như vậy). Production bắt buộc có `REDIS_URL` | Mục 7 và 9.1 của thiết kế hệ thống. Valkey vì giấy phép BSD |
| Redis chết | API vẫn chạy: mỗi bản vẫn đẩy được tới socket của mình, lệnh publish chờ trong hàng đợi của ioredis (`maxRetriesPerRequest: null`) tới khi kết nối lại. Chuông quay về poll 60 giây khi mất socket | Redis cache được phép mất (mục 7); adapter không bắt lỗi publish, một promise bị từ chối sẽ làm dừng tiến trình |
| Xác thực socket | Cookie phiên như REST (`AuthService.authenticate`), từ chối khi chưa xong MFA. Origin lạ bị từ chối (`forbidden_origin`), không có Origin thì cho qua như `CsrfOriginGuard` (USER-18). Socket vào room `user:{id}` và `tenant:{id}` | Chống cross-site WebSocket hijacking; một nguồn sự thật cho phiên |
| Thu hồi socket | Ngắt ngay sau commit khi: đăng xuất, đăng xuất thiết bị khác, đổi / đặt lại mật khẩu, đặt lại MFA, khóa / lưu trữ người dùng, đổi trạng thái GA. Ngoài ra mỗi bản kiểm tra socket của mình mỗi 60 giây (một câu SQL cho mọi phiên). Trước khi ngắt gửi `session.ended`; trình duyệt hỏi lại `/me` và về trang đăng nhập nếu phiên đã hết | Phiên hết hạn hay bị xóa mà không có sự kiện vẫn bị ngắt trong tối đa 1 phút |
| Sau commit | `afterCommit(db, fn)` (`core/persistence/after-commit.ts`): `TenantDb` / `PlatformDb` chạy các hàm đã xếp sau khi transaction commit, bỏ khi rollback. Lỗi trong hàm chỉ ghi log | Không báo cho trình duyệt một thay đổi đã bị hoàn tác. Chưa cần outbox vì sự kiện chỉ mang id, mất thì trình duyệt tự đọc lại khi kết nối lại |
| Sự kiện | `notification.new` (NTF-1, tới người nhận), `notification.read` (các tab khác của cùng người), `session.ended`. Không chứa dữ liệu nghiệp vụ | Mục 9.2 |
| Frontend | `lib/realtime.ts` (`useRealtime` trong `AppShell`), `lib/realtimeStatus.ts`. Số trên chuông chỉ poll 60 giây khi không có socket; khi kết nối lại đọc lại thông báo một lần. Vite proxy `/socket.io` (ws) sang API | Bỏ poll mỗi phút của mọi tab |
| Production | Reverse proxy phải chuyển `/socket.io` (WebSocket, header `Upgrade`) tới API, cùng origin với ứng dụng để cookie đi kèm | Ghi lại để khi triển khai không quên |
| Test | 6 case e2e (`test/realtime.e2e-spec.ts`): từ chối không có phiên / token sai / origin lạ; thông báo chỉ tới người nhận, không tới GA khác, không gửi khi rollback; đã đọc tới tab khác; khóa người dùng ngắt ngay; đăng xuất chỉ ngắt phiên đó; vòng kiểm tra ngắt phiên hết hạn. 1 unit test `REDIS_URL`, 2 test frontend | |

## 2026-11-14: Realtime lát C1 (trạng thái trực tuyến, người dùng hoạt động bằng Redis bitmap)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Số thứ tự trong GA | Cột mới `users.member_no`, đánh số 1, 2, 3... theo từng GA, do trigger gán khi thêm người dùng (khóa advisory theo GA để không trùng số). Người dùng nền tảng không có số. Migration `Presence1763568000000` đánh số người cũ theo thứ tự tạo | Bitmap cần vị trí bit là số nhỏ, liền nhau; `uuid` không dùng được. Khác thiết kế (bộ đếm `tenants.member_seq`): `crm_app` không có quyền ghi bảng `tenants`. Chỉ lời mời chưa từng đăng nhập mới bị xóa hẳn (USER-12), nên một số có dùng lại cũng chưa từng có hoạt động |
| Trực tuyến | Mỗi tab gửi `presence.heartbeat {active}` mỗi 30 giây và ngay khi đổi trạng thái; API bật bit trong bitmap theo phút `t:{tenant}:on:<phút>` (và `act:` khi có thao tác trong 5 phút, tab đang hiện), TTL 3 phút. Trực tuyến = OR của phút này và phút trước; vắng mặt = có `on` mà không có `act`. Đóng tab cuối thì sau 5 giây xóa bit và báo ngay. Mỗi 15 giây một bản API (khóa theo vòng) so sánh với lần báo trước và gửi `presence.changed {online, idle, offline}` tới room của GA | Như thiết kế mục 6. Bản API chết thì người dùng của nó tự thành ngoại tuyến trong tối đa 2 phút |
| Vắng mặt | Chuyển sang vắng mặt khi không còn bit `act` trong 2 phút gần nhất, tức khoảng 5-7 phút sau thao tác cuối. Không xóa bit `act` khi một tab báo không thao tác | Người mở nhiều tab: tab ẩn không được làm người đó nhảy sang vắng mặt khi tab khác đang dùng |
| Người dùng hoạt động | Mỗi request REST và mỗi heartbeat bật bit trong `t:{tenant}:dau:<ngày VN>` (TTL 35 ngày), mỗi người một lần mỗi ngày mỗi bản API. WAU / MAU bằng `BITOP OR` rồi `BITCOUNT`. Màn hình mới `/users/activity` "Người dùng hoạt động" (quyền `users.manage`, nhóm Quản trị): đang trực tuyến, hôm nay, 7 ngày, 30 ngày, biểu đồ 30 ngày. Route `GET /presence`, `GET /presence/activity` | Thiết kế mục 6.3 |
| Lưu bền | Mỗi giờ một bản API gộp (OR) bitmap hôm nay và hôm qua vào bảng mới `activity_days` (`bytea`, RLS). Khi đọc báo cáo, ngày Redis đã mất được đặt lại từ PostgreSQL bằng `BITOP OR` (không mất bit vừa bật) | Redis cache dùng `allkeys-lru`, có thể xóa key. Nếu Redis mất key giữa ngày, người đã được đếm trên một bản API chỉ được tính lại từ bản lưu gần nhất (tối đa 1 giờ) |
| Chưa làm | Hash `seen` và cột `users.last_seen_at` ("Hoạt động 5 phút trước") | Chưa màn hình nào cần; làm cùng chat (C2) |
| Hiển thị | Chấm xanh (trực tuyến) hoặc vòng (vắng mặt) cạnh tên ở trang Người dùng (`PresenceDot` trong bộ kit, có tooltip và tên cho trình đọc màn hình). Biểu đồ dùng màu trung tính, không dùng màu primary | Quy tắc "blue acts" |
| Guard REST với WebSocket | Các guard toàn cục (origin, phiên, giới hạn theo người, quyền, throttler) bỏ qua ngữ cảnh không phải HTTP; socket đã được kiểm tra lúc bắt tay | Nest chạy guard toàn cục cả cho tin nhắn WebSocket, gây lỗi `request.get is not a function` |
| Test | Test tích hợp dùng Redis database 15 (`REDIS_URL` trong `vitest.config.int.ts`), không đụng database 0 của dev; cần `npm run db:up` để Valkey chạy. 7 case e2e `test/presence.e2e-spec.ts`, 5 unit test bitmap, 2 test frontend | |

## 2026-11-14: Chat 1:1 và chat nhóm (realtime lát C2, C3)

Chủ dự án trả lời câu K1, K3, K4 ngày 14/11/2026 (các câu K2, K5-K8 vẫn mở).

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ai nhắn cho ai (K1) | Mọi tài khoản đang hoạt động trong cùng GA. Không có chat giữa các GA; người của GA khác, hoặc người không phải thành viên, nhận 404 | Chủ dự án chọn |
| Chủ GA đọc chat (K3) | Màn hình `/chat/review` "Tra cứu trò chuyện" (chỉ GA_HEAD): danh sách mọi cuộc trò chuyện của GA (tên nhóm, thành viên, số tin), mở xem 100 tin gần nhất. Mỗi lần mở ghi audit `CHAT_READ` trong cùng transaction. Admin không có quyền này | Chủ dự án chọn: Chủ GA đọc được, có audit |
| Số nhạy cảm (K4) | Trình duyệt cảnh báo khi tin có dãy giống số CCCD (12 số) hoặc số tài khoản (9-16 số, bỏ qua số điện thoại); người gửi xác nhận mới gửi. API không chặn | Chủ dự án chọn: cảnh báo, vẫn cho gửi (mã hợp đồng, số điện thoại dễ bị nhận nhầm) |
| Bảng | `conversations` (DIRECT có `direct_key` duy nhất theo cặp, GROUP có `title`), `conversation_members` (vai trò OWNER / ADMIN / MEMBER, `joined_seq`, `last_read_seq`, `muted`, `pinned_at`, `left_at`), `messages` (khóa `(conversation_id, seq)`, `client_msg_id` chống gửi trùng). RLS trên cả ba. Migration `Chat1763654400000` | Thiết kế mục 3 |
| Đánh số tin | Gửi tin khóa dòng `conversations` rồi tăng `last_seq`, nên tin của một cuộc trò chuyện được đánh 1, 2, 3... không hụt; số chưa đọc = `last_seq - max(last_read_seq, joined_seq)` | Không cần một dòng cho mỗi lần xem; trình duyệt biết khi bị thiếu tin |
| Đẩy tin | `chat.message` (tin đầy đủ), `chat.updated`, `chat.read`, `chat.conversation`, `chat.typing` tới room `user:` của từng thành viên, sau commit. Trình duyệt ghép tin theo `seq`, thấy hụt thì tải lại; khi kết nối lại thì đọc lại mọi thứ | Thiết kế mục 5; `chat.message` mang cả nội dung vì mọi thành viên thấy như nhau |
| Nhóm (C3) | Người tạo là chủ nhóm; chủ nhóm và phó nhóm đổi tên, thêm người; chỉ xóa được người có vai trò thấp hơn; chỉ chủ nhóm đặt phó nhóm. Chủ nhóm rời thì giao cho phó nhóm vào sớm nhất, không có thì thành viên vào sớm nhất. Người vào sau không thấy tin trước đó. Nhóm tối đa 500 người. Tin hệ thống lưu tên người tại thời điểm đó | Thiết kế mục 4 |
| Sửa, thu hồi | Người gửi sửa trong 15 phút (`chat_edit_window_closed`), thu hồi bất kỳ lúc nào; thu hồi xóa hẳn nội dung, không chỉ ẩn | PDP: tin gửi nhầm số nhạy cảm có thể xóa thật |
| 1:1 với người đã nghỉ | Chỉ đọc (`chat_member_inactive` khi gửi) | |
| Audit | Ghi cho tạo cuộc trò chuyện, đổi tên, thêm / xóa / rời, đổi vai trò, Chủ GA đọc. **Không** ghi cho từng tin nhắn | Khác CLAUDE.md quy tắc 4 ("audit mọi thao tác tạo"): bảng `messages` đã là bản ghi; ghi audit từng tin sẽ làm chuỗi hash của GA (câu H) thành nút thắt |
| @nhắc tên | Chỉ trong nhóm, chỉ giữ người đang là thành viên; tô màu trong tin. Chưa gửi thông báo riêng cho người được nhắc | Làm cùng thông báo tin chưa đọc (C4) |
| Giao diện | `/chat` (nhóm Công việc) hai cột, trên điện thoại một cột; cuộc trò chuyện đang mở và hộp thoại nằm trên URL. Biểu tượng chat có số chưa đọc trên thanh trên cùng (bỏ cuộc trò chuyện đã tắt thông báo). Enter gửi, Shift+Enter xuống dòng, không gửi khi bộ gõ tiếng Việt đang ghép chữ. "Đã xem" (1:1) / "Đã xem bởi N người" (nhóm) dưới tin cuối của mình. Ghim, tắt thông báo theo từng người | |
| Chưa làm (C4) | Gửi file và ảnh (chờ S3), gửi thẻ lead / khách, tìm trong tin nhắn, thông báo / email khi chưa đọc sau vài phút, thời gian lưu tin (K3 phần thời hạn), trả lời một tin cụ thể | Chờ worker, S3 và câu K6, K8 |
| Test | 17 case e2e `test/chat.e2e-spec.ts` (TEN-7, không phải thành viên, đánh số khi gửi song song, gửi trùng, đã đọc, sửa / thu hồi, đang gõ, nhóm, chủ nhóm rời, tắt thông báo, Chủ GA đọc có audit); 5 unit test quy tắc; 5 test frontend (ghép tin, câu tin hệ thống, phát hiện số nhạy cảm, đang gõ) | |

## 2026-11-14: Chat lát C4 (file và ảnh, tìm kiếm, thông báo tin chưa đọc)

Chủ dự án trả lời câu K6, K8 và phần thời hạn của K3 ngày 14/11/2026.

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Kho file | Lưu theo chuẩn S3 (`@aws-sdk/client-s3`, `core/storage/object-storage.ts`). Dev chạy MinIO trong docker-compose (`127.0.0.1:9100`, bucket `ga-crm`; test dùng `ga-crm-test`, bộ chạy thử dùng `ga-crm-check`), `npm run db:up` bật cùng PostgreSQL và Valkey. Production dùng S3 thật qua cùng biến `S3_*`; API từ chối khởi động khi thiếu `S3_BUCKET` | Chủ dự án chọn MinIO. MinIO ngừng phát hành image từ 2025, nên dùng bản Bitnami cuối có gắn phiên bản (`bitnamilegacy/minio:2025.7.23-debian-12-r5`): không còn được cập nhật, chỉ dùng trên máy dev |
| Loại và cỡ file (K8) | Ảnh JPG, PNG, WebP, HEIC; PDF; Word, Excel, PowerPoint (cả định dạng cũ). Tối đa 10 MB mỗi file, 5 file mỗi tin. Loại file đọc từ các byte đầu, không tin tên hay `Content-Type` của trình duyệt; SVG và HTML luôn bị từ chối. HEIC hiện như file tải về vì đa số trình duyệt không xem được | Chủ dự án chọn; khớp mức 10 MB của NOTE-8 |
| Tải lên, xem | Tải lên qua API (`POST /chat/conversations/{id}/files`, multipart), API kiểm tra rồi ghi vào kho; gửi tin với `fileIds`. Xem / tải qua `GET /chat/files/{id}`: API kiểm tra quyền rồi truyền file về, kèm `Content-Security-Policy: sandbox`. Trình duyệt không bao giờ nhận địa chỉ bucket | Một chỗ kiểm tra quyền; không cần mở CORS cho bucket |
| Ai xem được file | Thành viên thấy được tin chứa file (người vào sau không thấy file cũ), người tải lên khi chưa gửi, và Chủ GA (K3) | Như quyền đọc tin |
| Hạn mức gói | Tổng dung lượng file chat của GA không vượt `tenants.storage_mb` (`plan_storage_limit`) | Mục 5.2, lát 8a đã có cột này |
| Thu hồi, dọn | Thu hồi tin xóa luôn file trong kho (PDP). File tải lên mà không gửi trong 1 ngày bị xóa trong vòng chạy mỗi phút | |
| Tên file tiếng Việt | multer đọc tên theo Latin-1, nên API đọc lại theo UTF-8; tải về dùng `filename*=UTF-8''` kèm tên không dấu | |
| Tìm kiếm | `GET /chat/search?q=` (từ 2 ký tự): tin trong các cuộc trò chuyện của mình, không phân biệt dấu và hoa thường (hàm `immutable_unaccent` + index trigram), không ra tin trước khi vào nhóm và tin đã thu hồi, 30 tin mới nhất. Ô tìm ở cột trái trang chat; bấm kết quả thì mở cuộc trò chuyện, tải các trang cũ tới khi có tin đó và làm nổi tin trong 2,5 giây | |
| Thông báo tin chưa đọc (K6) | Mỗi phút một bản API (lease `chat-notices` trong `job_locks`) tìm người có tin chờ quá 5 phút: một thông báo trong app `CHAT_UNREAD` mỗi cuộc trò chuyện ("3 tin nhắn chưa đọc từ Lan" / "trong nhóm X"), không gửi lại tới khi có tin mới sau lần báo đó (`conversation_members.notified_seq`). Không gửi khi cuộc trò chuyện tắt thông báo hoặc người nhận đang trực tuyến và đang thao tác. Người được @nhắc tên nhận `CHAT_MENTION` ngay, kể cả khi đã tắt thông báo nhóm; bấm vào thì nhảy tới đúng tin. Hai loại mới có công tắc ở Cài đặt thông báo | Chủ dự án chọn thông báo trong app sau 5 phút. Chưa có email vì chưa chọn dịch vụ email (câu C); web push để khi có PWA |
| Thời gian lưu (K3) | Giữ mãi, chưa có job tự xóa tin và file | Chủ dự án chọn; thêm job khi pháp chế DLVN chốt thời hạn |
| Chưa làm | Gửi thẻ lead / khách trong chat, trả lời một tin cụ thể, ảnh thu nhỏ (ảnh gốc tối đa 10 MB được tải nguyên), quét virus file tải lên | Chưa có yêu cầu; quét virus cần dịch vụ riêng |
| Test | 11 case e2e `test/chat-files.e2e-spec.ts` (loại / cỡ / số file, quyền xem, TEN-7, thu hồi xóa file trong kho, dọn file chưa gửi, hạn mức gói, tìm không dấu, người vào sau, thông báo 5 phút, tắt thông báo / đã đọc / đang trực tuyến, @nhắc tên); 5 unit test nhận diện file và tên file; 1 test frontend | |

## 2026-11-14: Trả lời các câu hỏi mở

Chủ dự án trả lời ngày 14/11/2026: câu A, D, F, I trả lời riêng; các câu còn lại đồng ý theo đề xuất. Việc phát sinh nằm ở ROADMAP mục "Việc phát sinh từ câu trả lời 14/11/2026".

| Câu | Quyết định | Ảnh hưởng |
|---|---|---|
| A | Giữ NestJS + React; MFA tự làm (không dùng Next.js + Better Auth như đặc tả mục 2.2) | Không đổi gì: đang chạy như vậy |
| D | Không có giá trị mặc định do hệ thống đặt cho các danh sách phụ trong Cài đặt GA (lý do chốt xịt, nhu cầu chi tiết, nguồn số điện thoại, khu vực, loại chiến dịch). Chủ GA tự tạo: nhập tay, hoặc gửi cả danh sách một lần | Nhập tay đã có ở `/catalog`. Cần thêm "Thêm nhiều giá trị" (dán danh sách hoặc tải file). Các giá trị mặc định mà đặc tả liệt kê rõ (OPT-2) vẫn giữ |
| F | "2.000 người dùng đồng thời" là 2.000 phiên đang mở, rải trên nhiều GA. Giờ cao điểm tạm giả định 8:00–11:30 và 13:30–17:00 giờ Việt Nam [Giả định], sẽ kiểm lại bằng số liệu người dùng hoạt động thật | Kịch bản tải ở `thiet-ke-he-thong.md` mục 12 tính theo số phiên, không theo số request cùng lúc |
| I | File dưới 2.000 dòng: tất cả hoặc không có gì (như hiện nay). File từ 2.000 dòng: nhập theo từng lô, lô lỗi không chặn lô khác, cuối cùng báo các dòng lỗi | Đã làm 14/11/2026, xem mục "Nhập file lớn theo lô" |
| K2 | Nhân viên nền tảng không chat với GA | Không làm |
| K5 | Người dùng không được ẩn trạng thái trực tuyến. Đồng nghiệp trong GA xem được ai đang trực tuyến từ lúc nào, ai đã ngoại tuyến bao lâu | Làm ngay (mục kế tiếp của tài liệu này) |
| K7 | Chấp nhận trạng thái ngoại tuyến chậm tới 2 phút khi mạng rớt hoặc máy chủ lỗi | Không đổi |
| 4 | Quản lý tuyến (GAD, BM, UM) được phân công lại lead trong tuyến của mình. Xem điểm luyện tập của FC để lại tới lát AI | Cần làm: hiện chỉ người có `leads.manage` phân công được |
| 5, 12f | Chưa tự xóa hay ẩn danh lead và người dùng đã lưu trữ; giữ tới khi pháp chế DLVN chốt thời hạn (câu 1) | Không đổi |
| 12e | Khi một người dùng bị lưu trữ, Chủ GA phân công lại lead và khách bằng tay (như hiện nay), có nhắc "còn N lead / khách của người đã nghỉ" | Cần làm: lời nhắc |
| 6 | "Hẹn liên hệ tiếp" vẫn tự tạo việc cần làm (LEAD-31) | Không đổi |
| 8 | GA tự nhập khóa AI (đã làm ở 7a); khóa của nền tảng là dự phòng. Ngân sách mặc định mỗi GA vẫn là "không giới hạn" tới khi có con số | Không đổi |
| 11 | Zalo OA để sau v2.1 | Không làm |
| 12a | Nguồn lead tạo tay chỉ chọn từ Danh mục; nguồn mới từ file nhập vào được tự thêm vào Danh mục | Không đổi. **Đã thay ngày 24/11/2026:** form cho gõ giá trị mới, xem mục "Một ô Nguồn gốc" |
| 12b | Cho xóa hợp đồng nhập tay trong 7 ngày sau khi nhập, chỉ hợp đồng nhập tay (không phải từ Success), có ghi audit | Cần làm |
| 12c | Danh mục chương trình bảo hiểm chỉ gợi ý từ 11_Products, GA tự chọn | Làm cùng lát 8c (nạp 11_Products) |
| 12d | Quyền "Phân công khách hàng" (`clients.assign`) không cấp mặc định cho vai trò nào ngoài Chủ GA; Chủ GA tự cấp khi cần | Không đổi |
| G | Hướng hạ tầng: PostgreSQL, Redis và S3 dạng dịch vụ có sẵn của nhà cung cấp cloud; region Việt Nam hoặc Singapore tùy câu 1 (lưu trú dữ liệu) | Chọn nhà cung cấp cụ thể vẫn mở |

## 2026-11-14: Trạng thái trực tuyến kèm thời gian (K5)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Hiển thị | Trực tuyến: "Trực tuyến từ 08:15" (hôm khác: "từ 13/11 08:15"); vắng mặt: "Vắng mặt · trực tuyến từ 08:15"; ngoại tuyến: "Vừa hoạt động", "Hoạt động 12 phút trước", "Hoạt động 3 giờ trước", "Hoạt động hôm qua lúc 17:40", "Hoạt động ngày 10/11". Ở trang Người dùng (dòng dưới email, và tooltip của chấm), đầu luồng chat 1:1, danh sách thành viên nhóm. Chữ tự cập nhật mỗi 30 giây và ngay khi trạng thái đổi | K5: chủ dự án muốn biết ai đã ngoại tuyến bao lâu, trực tuyến từ lúc nào; không cho ẩn |
| "Trực tuyến từ" | Hash Redis `t:{tenant}:since` (member_no → thời điểm): đặt khi một vòng presence thấy người đó trực tuyến lần đầu (HSETNX), xóa khi ngoại tuyến. Có trong `GET /presence` (`since`) và sự kiện `presence.changed` | Không cần thêm lệnh Redis ở mỗi heartbeat |
| "Hoạt động lần cuối" | Mỗi heartbeat và mỗi lần ngắt ghi vào hash `t:{tenant}:seen`. Chép sang cột mới `users.last_seen_at` khi người đó ngoại tuyến và khoảng 5 phút một lần (không bao giờ lùi). `GET /presence/last-seen?ids=` (tối đa 100) lấy giá trị mới hơn giữa Redis và PostgreSQL; lần đăng nhập (`last_login_at`) cũng tính là hoạt động. Sự kiện `presence.changed` mang `lastSeen` của người vừa ngoại tuyến | Redis là cache có thể mất (mục 7); người dùng cũ chưa có `last_seen_at` vẫn có thời điểm từ lần đăng nhập |
| Phạm vi | Mọi người trong cùng GA xem được của nhau; người của GA khác không tìm thấy (TEN-7) | K5, K1 |
| Test | 1 case e2e mới và thêm kiểm tra vào 2 case cũ của `test/presence.e2e-spec.ts` (thời điểm trực tuyến, thời điểm ngoại tuyến và bản trong PostgreSQL, đọc lại khi Redis mất, TEN-7); 3 test frontend (câu chữ, ghép sự kiện) | |

## 2026-11-14: Quản lý tuyến phân công lại lead trong tuyến (câu 4)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Quyền | Quyền mới `leads.assign_line` "Phân công lead trong tuyến", mặc định cấp cho GAD, BM, UM; Chủ GA bật / tắt trong Phân quyền như mọi quyền. GA đã có nhận quyền này một lần khi API khởi động (`PERMISSION_STEPS`, phiên bản quyền 2); GA tắt nó sau đó thì giữ lựa chọn của mình | Câu 4 (14/11/2026). Đặc tả LEAD-21 chỉ cho người có `leads.manage`; đây là phần mở rộng có chủ ý |
| Phạm vi | Người có quyền này và có mã đại lý cấp quản lý (phạm vi tuyến) chỉ: giao lead đang thuộc tuyến của mình (chính mình và tuyến dưới) cho đại lý trong tuyến. Lead ngoài tuyến hoặc chưa giao ai trả 404 (như LEAD-6); giao cho đại lý ngoài tuyến trả `403 agent_out_of_line`; bỏ phân công (trả lead về GA) trả 403. FC được cấp quyền này cũng không dùng được, vì không có tuyến dưới | Không để quản lý tuyến chạm lead hay đại lý ngoài tuyến |
| Giữ nguyên | LEAD-9 (lead tự khai thác của người còn làm việc không chuyển được), LEAD-22 (lịch sử, audit ASSIGN, việc "liên hệ trong 48 giờ", thông báo cho người nhận), giới hạn 200 lead mỗi lần | Cùng một luồng `assignMany` |
| Giao diện | Danh sách lead: quản lý tuyến có ô chọn, "Chọn tất cả theo bộ lọc" và thanh phân công. Ô chọn người chỉ có đại lý trong tuyến, không có "Bỏ phân công", kèm dòng giải thích. Trang chi tiết lead: nút "Phân công" theo `canAssign` (mới); Gộp / Xóa vẫn chỉ cho người quản lý lead | |
| Test | 9 case e2e `test/lead-line-assign.e2e-spec.ts` (giao trong tuyến, đại lý ngoài tuyến, lead ngoài tuyến / chưa giao, bỏ phân công, LEAD-9, ô chọn người, chọn theo bộ lọc, nút trên trang chi tiết, tắt quyền, nâng cấp quyền cho GA cũ) | |

## 2026-11-14: Danh sách phụ của GA và "Thêm nhiều" (câu D, mục 5.2)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Danh sách phụ | Ba danh sách mới trong Danh mục: Khu vực (`region`), Nguồn SĐT (`phone_source`), Lý do chốt xịt (`lost_reason`), cùng bảng `lead_options` với Nhu cầu, Trạng thái, Nguồn (migration `GaLists1763913600000`). Bắt đầu trống, không có giá trị mặc định; mã chính là nhãn (như Nguồn, OPT-3) | Câu D: GA tự tạo. Ba danh sách này ứng với ba cột có sẵn của lead |
| Cách dùng | Chỉ là gợi ý: ô Khu vực (thêm / sửa lead) và ô Lý do chốt xịt đưa ra các giá trị đang hiện của GA, vẫn gõ được giá trị khác; API không bắt giá trị phải nằm trong danh sách (khác OPT-8 của Nhu cầu, Trạng thái, Nguồn) | Lead cũ và file nhập đã mang giá trị tự do; bắt buộc sẽ làm hỏng dữ liệu có sẵn |
| Quy tắc giữ nguyên | Không trùng nhãn khi bỏ qua hoa thường và dấu (OPT-4); giá trị đang có lead dùng chỉ ẩn được, không xóa (OPT-5); chỉ Chủ GA sửa, Admin xem | Như Danh mục lead |
| Thêm nhiều | Nút "Thêm nhiều" ở mọi danh sách: dán (mỗi dòng một giá trị; dán từ Excel lấy ô đầu), hoặc chọn file Excel / CSV / TXT (cột đầu; bỏ dòng tiêu đề nếu là tên danh sách hoặc "Giá trị", "Tên", "Nhãn"). Xem trước số giá trị mới, giá trị bỏ qua vì đã có / lặp lại, giá trị dài quá 60 ký tự. `POST /lead-options/bulk` (tối đa 200 nhãn), mỗi giá trị thêm vào ghi audit `CREATE` như thêm từng cái | Câu D: "có thể tự gửi danh sách" |
| Chưa làm | Nhu cầu chi tiết (lead chưa có trường này), Loại chiến dịch (đang là danh sách cố định CMP điều khiển hành vi chiến dịch) | Cần thêm trường / đổi luật chiến dịch; hỏi lại khi cần |
| Kèm theo | Thanh tab (`TabBar`) tự cuộn tới tab đang chọn trên điện thoại | Trang Danh mục có 7 tab; mở từ URL thì tab đang chọn nằm ngoài màn hình |
| Test | 6 case e2e `test/ga-lists.e2e-spec.ts`; 4 test frontend (tách dòng, CSV, bỏ tiêu đề, xem trước) | |

## 2026-11-14: Xóa hợp đồng nhập tay sai (POL-7, câu 12b)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Điều kiện | Chỉ hợp đồng nhập tay (`origin = MANUAL`), chưa lần nhập Success nào ghi vào (`last_import_id` trống), và nhập chưa quá 7 ngày (`policyDeletable` trong `client-rules.ts`). Ngoài điều kiện → `409 policy_not_deletable` | Câu 12b (14/11/2026): 7 ngày, chỉ hợp đồng nhập tay. Khớp đề xuất của POL-7: hợp đồng đã được Success ghi vào là dữ liệu của DLVN |
| Ai xóa | Người sửa được khách hàng (đại lý sở hữu khách, Chủ GA), như sửa hợp đồng (POL-4); quản lý tuyến không sở hữu khách nhận `403 client_not_yours`; chỉ hợp đồng có tên khách đang mở; GA khác 404 | Cùng quyền với sửa |
| Thực hiện | `DELETE /clients/{code}/policies/{policyNo}`: xóa hợp đồng, tính lại liên kết của các khách trong hợp đồng, audit `DELETE policy` kèm khách, đại lý phục vụ, ngày nhập, số dòng chương trình (không giữ số tiền hay thông tin cá nhân) | AUD-3: audit trong cùng transaction |
| Giao diện | Trang khách hàng: thẻ hợp đồng có menu "⋯" → "Xóa hợp đồng" khi API trả `canDelete`; hộp xác nhận nói rõ không hoàn tác được. Hộp xác nhận không nằm trên URL (quy tắc với thao tác xóa) | |
| Test | 5 case e2e `test/policy-delete.e2e-spec.ts` (xóa và audit, quá 7 ngày, đã có lần nhập / từ Success, quản lý tuyến / Chủ GA / GA khác, hợp đồng của khách khác); 2 unit test quy tắc | |

## 2026-11-14: Nhắc lead và khách của người đã nghỉ (câu 12e)

| Nội dung | Cách làm | Lý do |
|---|---|---|
| Ai là "người đã nghỉ" | Mã đại lý mà một tài khoản đã khóa / lưu trữ từng giữ và không tài khoản đang hoạt động hay đang mời nào giữ nữa, hoặc đại lý "Ngưng hoạt động" (AGT-7). Định nghĩa dùng chung ở `modules/access/departed/departed-codes.queries.ts` | Cùng nghĩa "người tạo còn làm việc" của LEAD-9 |
| Đếm | Lead đang mở (trạng thái khác Đã chốt, Chốt xịt, Không quan tâm, như LEAD-23) và khách đứng tên (sở hữu) của từng người. `GET /leads/departed` (quyền `leads.manage`) | |
| Nhắc ở đâu | (1) Toast khi khóa / lưu trữ: "Còn N lead đang mở và M khách đứng tên người này". (2) Dải nhắc ở đầu trang Người dùng, từng người kèm lối tắt "Phân công lại lead" (`/leads?assignee=<mã>`) và "Xem khách hàng" (`/clients?agents=<mã>`). (3) Dải nhắc ở đầu danh sách Lead, nút "Xem để phân công lại" lọc `assignee=DEPARTED`; bộ lọc người được giao có thêm "Người đã nghỉ". (4) Thông báo `DEPARTED_WORK` cho các Chủ GA khác (người vừa khóa đã thấy toast), có công tắc ở Cài đặt thông báo | Câu 12e: Chủ GA phân công lại bằng tay, có nhắc và lối tắt |
| Không lặp | Chỉ báo khi người đó rời đi lần đầu (khóa hoặc lưu trữ từ đang hoạt động / đang mời); lưu trữ một người đã khóa không báo lại. Không báo khi người khác đang giữ mã đó | |
| Không tự chuyển | Lead và khách không tự chuyển cho ai; phân công lại dùng luồng có sẵn (LEAD-21, ASG) | Câu 12e |
| Test | 7 case e2e `test/departed-work.e2e-spec.ts` (chưa ai nghỉ, khóa thì liệt kê và bỏ lead đã đóng, thông báo cho Chủ GA, bộ lọc DEPARTED và phân công lại, lưu trữ sau không báo lại, đại lý ngưng hoạt động, quyền và TEN-7) | |

## 2026-11-14: Nhập file lớn theo lô (câu I)

| Điểm | Quyết định | Lý do |
|---|---|---|
| Ngưỡng | Tính theo tổng số dòng của file (cộng mọi sheet, kể cả dòng bị từ chối ở bước kiểm tra). Dưới 2.000 dòng: một transaction như cũ, lỗi thì không ghi gì. Từ 2.000 dòng: ghi theo lô | Chủ dự án chọn |
| Cách chạy | Bấm "Xác nhận ghi" thì API chỉ chuyển lần nhập sang `COMMITTING` rồi trả về ngay; phần ghi chạy nền trong chính tiến trình API. Kế hoạch ghi (plan) được tính lại một lần lúc bắt đầu, như trước | Chưa có hàng đợi (BullMQ ở giai đoạn 3). Yêu cầu HTTP có hạn 30 giây, file 20.000 dòng không ghi kịp trong một yêu cầu |
| Lô | 500 bản ghi mỗi lô, mỗi lô một transaction: lead; đại lý (rồi một bước dựng lại cây); khách hàng, khách suy ra từ hợp đồng, hợp đồng kèm sản phẩm, hồ sơ; hoạt động. Bước cuối của Success (lịch sử thay đổi IMP-21, tính lại liên kết CUS-4, chuyển lead LEAD-33) chạy một lần sau mọi lô. Thứ tự giữ như ghi một lần | Lô đại lý ở sau vẫn trỏ được quản lý ở lô trước vì cây được dựng lại sau cùng |
| Lô lỗi | Lô lỗi bị hủy, các lô khác vẫn ghi. Mỗi dòng của lô lỗi có một lỗi `batch_failed` (đúng sheet, dòng, mã bản ghi) để người dùng lọc và nhập lại; số đếm "Mới / Cập nhật" trừ đi các dòng đó và chúng được tính vào "Từ chối". Lịch sử thay đổi của bản ghi trong lô lỗi không được ghi | Chủ dự án chọn: báo dòng lỗi ở cuối |
| Tiến độ | Cột `imports.progress` `{done, total, failedBatches, failedRows}` cập nhật sau mỗi lô; sự kiện WebSocket `import.progress` tới người tải lên. Màn hình chi tiết lần nhập có thanh tiến độ và tự hỏi lại 3 giây một lần khi chưa có socket; khi xong thì báo (toast) ở bất kỳ trang nào đang mở | Người dùng có thể rời trang trong lúc ghi |
| Bị ngắt giữa chừng | Lần nhập ở `COMMITTING` mà 10 phút không nhúc nhích (máy chủ khởi động lại) được đóng: chuyển `COMMITTED`, phần đã ghi giữ nguyên, thêm lỗi `import_interrupted`, ghi audit IMPORT có `interrupted: true`. Mỗi bản API quét 5 phút một lần. Tắt API bình thường thì chờ các lô đang chạy ghi xong | Không có hàng đợi thì không chạy tiếp được; ít nhất người dùng biết phần nào chưa vào |
| Audit | Một sự kiện IMPORT ở cuối, như trước, thêm `batches`, `failedBatches`, `failedRows`. Mỗi lô ghi dữ liệu nghiệp vụ trong transaction riêng nên không có audit theo lô | AUD-3 cho lần nhập; từng bản ghi vẫn có `last_import_id` |
| Chưa làm | Chạy tiếp lần nhập bị ngắt; hàng đợi nhiều bản API (BullMQ); thông báo trong chuông khi nhập xong (NTF-2), hiện chỉ có toast | Giai đoạn 3 |
| Test | 6 case e2e `test/import-batches.e2e-spec.ts` (dưới ngưỡng vẫn tất cả hoặc không, trên ngưỡng ghi theo lô và báo đúng 500 dòng của lô lỗi, file Success lớn tính liên kết một lần, không xác nhận / hủy khi đang ghi, đóng lần nhập bị ngắt, TEN-7); IMP-13 2.000 dòng nay đi đường ghi theo lô | |

## 2026-11-14: Trang chủ có biểu đồ realtime (Highcharts)

| Điểm | Quyết định | Lý do |
|---|---|---|
| Thư viện | Highcharts 13.1.1 qua gói React chính thức `@highcharts/react` 5.4.0 (component JSX: `Chart`, `XAxis`, `BarSeries`...) | Chủ dự án chọn. Highcharts miễn phí chỉ cho dùng phi thương mại; GA CRM là phần mềm thương mại nên **cần mua giấy phép Highcharts trước go-live** (đã báo, chủ dự án quyết dùng) |
| Ai thấy gì | Số liệu lead theo đúng phạm vi báo cáo RPT-3: FC thấy lead của mình, quản lý tuyến thấy tuyến, Chủ GA / `reports.view_all` / `leads.manage` thấy toàn GA. Người không có phạm vi (không mã đại lý, không quyền xem báo cáo) thấy lời nhắc thay biểu đồ. Biểu đồ "Người dùng hoạt động" chỉ cho `users.manage`. Quản trị nền tảng thấy "Người dùng theo GA". Chỉ có số đếm và tổng, không có tên hay số điện thoại lead nên không cần che (quy tắc 3) | Một API `GET /reports/dashboard?days=7|30|90` dùng chung phạm vi với báo cáo |
| Thẻ số liệu | 5 thẻ lead + 1 thẻ trực tuyến, mỗi thẻ có sparkline và mũi tên xu hướng so với kỳ trước cùng độ dài (phần trăm; số tuyệt đối khi kỳ trước bằng 0). Lead mới / đã liên hệ / đã chốt tính theo ngày lead và ngày liên hệ lần đầu (giờ Việt Nam). Lead đang mở và giá trị pipeline theo từng ngày được dựng ngược từ hiện tại bằng các lần tạo lead và đổi giai đoạn trong `lead_history`; giá trị dùng giá trị hiện tại của lead, FC / tuyến tính trên các lead đang giữ | Không cần bảng chụp số liệu hằng đêm; một truy vấn gộp theo ngày |
| Realtime | Mỗi audit của `lead`, `lead_contact`, `import`, `agent`, `lead_option` (sau khi commit) gọi `RealtimeService.touchDashboard`: tối đa một sự kiện `dashboard.changed` mỗi 5 giây mỗi GA, lần thay đổi cuối luôn được báo. Trình duyệt chờ ngẫu nhiên tới 2 giây rồi đọc lại qua REST (chỉ trang đang mở biểu đồ). Không có socket thì hỏi lại mỗi phút | Chủ dự án chọn "đẩy khi dữ liệu đổi"; móc vào audit nên mọi đường ghi đều được tính |
| Sắp xếp trên URL | `stageSort`, `sourceSort`, `agentSort`, `gaSort` và `days`; chỉ ghi khi khác mặc định | Yêu cầu của chủ dự án; tải lại hoặc gửi link giữ nguyên |
| Màu | Token `--color-chart-1/2` trong mọi theme (cặp xanh / cam đã kiểm tra mù màu và tương phản ≥ 3:1 trên nền mỗi theme; test `theme.test.ts`). Màu trục, lưới, chú thích, tooltip lấy từ token của app và đặt trên từng component, vì mặc định của Highcharts theo chế độ sáng / tối của hệ điều hành chứ không theo theme của app | Màu dữ liệu không dùng cho nút |
| Bố cục | Bỏ dải "Xin chào" và "Truy cập nhanh" theo yêu cầu; giữ "Hôm nay" (TASK-5) và "Tài khoản và quyền" ở dưới biểu đồ | |
| Test | 6 case e2e `test/dashboard.e2e-spec.ts` (phạm vi GA / tuyến / FC, chuỗi ngày dựng lại khi đổi giai đoạn, kỳ 7/30/90, TEN-7, sự kiện realtime và giới hạn 5 giây); 5 test frontend sắp xếp / gộp "Khác" / xu hướng; test tương phản màu biểu đồ | |

## 2026-11-14: Một mục "Cài đặt" trong sidebar

| Điểm | Quyết định | Lý do |
|---|---|---|
| Sidebar | Bỏ nhóm "Cài đặt" có 4 dòng; thay bằng một mục "Cài đặt" ở cuối sidebar, mở trang `/settings` | Chủ dự án yêu cầu, sidebar gọn hơn |
| Trang `/settings` | Bốn thẻ: Giao diện, Đổi mật khẩu, Bảo mật, Thông báo (thẻ Thông báo chỉ cho người dùng trong GA, như trước). Mỗi thẻ có biểu tượng, tên và một dòng mô tả, bấm vào mở trang cài đặt tương ứng (đường dẫn cũ giữ nguyên) | Danh sách thẻ ở `SETTINGS_ITEMS` trong `lib/nav.ts` |
| Breadcrumb | Ở trang con hiện "Cài đặt › Giao diện", chữ "Cài đặt" là link về `/settings`; mục "Cài đặt" trong sidebar sáng khi đang ở bất kỳ trang cài đặt nào | |
| "Nhập dữ liệu" | Bỏ khỏi sidebar: trang "Cây đại lý" và "Lịch sử nhập" đã có nút mở `/imports/new`. Mục nav vẫn giữ (có `parent: '/agents'`) để sidebar sáng "Cây đại lý" khi đang nhập | Chủ dự án thấy trùng lối vào, không tốt cho UX |
| Breadcrumb | Dùng component Breadcrumb của shadcn/ui (`components/shadcn/breadcrumb.tsx`). Nhiều cấp: nhóm sidebar (chữ thường, không link) › màn hình cha có link › trang hiện tại. Ví dụ "Đại lý › Cây đại lý › Nhập dữ liệu", "Lead › Danh sách lead › Chi tiết lead", "Đại lý › Lịch sử nhập › Chi tiết lần nhập", "Cài đặt › Bảo mật". Logic ở `breadcrumbTrail` trong `lib/nav.ts` (màn hình con khai báo ở `CHILD_SCREENS`), có test `breadcrumb.test.ts` | Chủ dự án yêu cầu; trước đó breadcrumb viết tay và chỉ có 2 cấp |

## 2026-11-14: Tài khoản và thông báo mở thành panel bên phải

| Điểm | Quyết định | Lý do |
|---|---|---|
| Component | Drawer của shadcn/ui (`components/shadcn/drawer.tsx`, trên `vaul` 1.1.2), hướng phải, bọc trong `SidePanel`. Panel nổi cách mép màn hình 8 px, rộng 400 px (điện thoại: gần hết bề ngang), bo góc, viền `band`, nền phía sau tối 40 %. Header và footer là dải `chrome`, lề chữ 20 px; dòng trong danh sách thụt vào và bo góc khi rê chuột | Chủ dự án muốn kiểu Notification Center của macOS, gọn ở cả dark mode |
| Tài khoản | Thay DropdownMenu: tên, email, GA, vai trò, mã đại lý, phạm vi dữ liệu, lối vào "Cài đặt", nút "Đăng xuất" ở chân panel | |
| Thông báo | Thay Popover: 20 thông báo mới nhất (trước là 8), thông báo chưa đọc có nền nhạt và chấm xanh, "Đánh dấu đã đọc hết" ở header, "Xem tất cả thông báo" ở chân. Bấm một thông báo thì đóng panel và mở nơi nó trỏ tới | |
| Focus | Mở panel thì focus vào chính panel (không vào nút đầu tiên, để Enter không lỡ đánh dấu đã đọc hết); Esc đóng và trả focus về nút đã mở. Panel không có viền focus, các nút bên trong vẫn có | |

## 2026-11-14: Màu giai đoạn trên Kanban lead

| Điểm | Quyết định | Lý do |
|---|---|---|
| Màu | Mỗi giai đoạn một màu: Mới xám xanh, Đã liên hệ xanh dương, Đã hẹn gặp tím, Đã gặp xanh ngọc, Đã tư vấn / báo giá vàng, Đã nộp HSYCBH cam, Đã phát hành HĐ xanh lá, Thất bại đỏ. Token `--color-stage-*` có trong mọi theme (bản sáng và bản tối riêng), test bảo đảm tương phản ≥ 3:1 trên nền `canvas` và `chrome` | Chủ dự án muốn phân biệt giai đoạn bằng màu, nhạt, không đậm |
| Dùng thế nào | Cột: nền pha 9 % màu giai đoạn vào `chrome`, vạch 3 px phía trên, chấm màu trước tên, số đếm trên nền pha 16 %. Thẻ: vẫn nền `canvas`, chỉ có sọc trái 3 px pha 75 %. Chữ giữ màu chữ thường | Màu chỉ để nhận diện, tên giai đoạn vẫn là chữ; không dùng cho nút (xanh vẫn chỉ cho hành động) |
| Xem chi tiết từ Kanban | (Đổi ngày 22/12/2026: bấm một lần, xem mục "Góp ý và sang lead kế tiếp ngay trên Kanban".) Kéo thả chỉ để chuyển giai đoạn. Xem chi tiết bằng nhấp đúp vào thẻ, Enter khi thẻ đang được chọn, hoặc "Xem chi tiết" (mục cuối menu "⋯"). Chi tiết mở trong panel bên phải (`LeadPeek`): giai đoạn theo màu Kanban, trạng thái, nhu cầu, người được giao, nguồn, chiến dịch, các mốc liên hệ, 3 ghi chú gần nhất, nút "Mở trang chi tiết". Mã lead nằm trên URL (`peek`). Tên trên thẻ không còn là link, để nhấp đúp không chuyển trang | Chủ dự án yêu cầu tách kéo thả và xem |

## 2026-11-14: Trang đăng nhập: minh họa động, bỏ header

| Điểm | Quyết định | Lý do |
|---|---|---|
| Header | Các trang dùng `AuthLayout` (đăng nhập, nhận lời mời, đặt lại mật khẩu, cài xác thực hai lớp) không còn thanh header. Logo nằm trên panel xanh; dưới 1024 px panel ẩn thì logo nằm trên form | Chủ dự án yêu cầu |
| Minh họa | `LoginScene`: SVG gồm các nhóm `<g>` là các khối của CRM: pipeline có một thẻ đi qua ba giai đoạn, thẻ lead có chấm thông báo, biểu đồ cột lớn dần và đường xu hướng tự vẽ, cây đại lý sáng dần từng cấp, các đường nét đứt "dữ liệu chảy" nối các khối. Chuyển động bằng CSS (`crm-scene-*` trong `index.css`), không thêm thư viện | Chủ dự án cho chọn `<g>` hoặc GSAP; CSS đủ cho mức này và không tăng dung lượng tải |
| Trợ năng | Hình chỉ để trang trí (`aria-hidden`). Khi hệ điều hành bật "giảm chuyển động" thì hình đứng yên, vẫn vẽ đầy đủ | Quy tắc chuyển động của design system |
| Màu | Panel xanh giống nhau ở mọi theme, nên hình dùng trắng với vài độ trong và ba màu nhấn cố định (xanh nhạt, vàng, xanh lá) | |

### Bổ sung cùng ngày: panel 60 / 40, nền lục giác, minh họa nhiều lớp

| Điểm | Quyết định | Lý do |
|---|---|---|
| Tỉ lệ | Từ 1024 px, panel xanh chiếm 60% bề ngang, form 40% (`lg:grid-cols-[3fr_2fr]`). Ở 1024 px form còn rộng 362 px, vẫn đủ | Chủ dự án yêu cầu |
| Chữ trên panel | Bỏ tiêu đề "CRM cho Tổng Đại lý" và dòng mô tả; panel chỉ còn logo và hình. Hai khóa `auth.heroTitle`, `auth.heroBody` đã xóa khỏi `vi.json` | Chủ dự án yêu cầu để hình chiếm trọn panel |
| Nền lục giác | `HexBackdrop`: canvas phủ kín panel, vẽ lưới lục giác. Ô gần con trỏ sáng lên và mờ dần thành vệt; nhấn chuột tạo vòng lan; thỉnh thoảng một ô tự sáng và có một dải sáng mờ trôi chéo. Lưới và độ sáng tính ở `lib/hexGrid.ts` (có test). Không chạy khi panel ẩn (dưới 1024 px) | Chủ dự án yêu cầu nền "Hexagon Pattern" có tương tác |
| Minh họa | `LoginScene` vẽ lại: bảng điều khiển ở giữa (chỉ số có sparkline, đường xu hướng tự vẽ, phễu pipeline), quanh nó là các khối kính nổi ở nhiều độ sâu: thẻ lead, thông báo chốt deal, việc cần làm, vòng mục tiêu, Kanban có thẻ di chuyển, cây đại lý, khung chat đang gõ; hai quỹ đạo có điểm sáng chạy vòng. Các khối bay vào lần lượt khi mở trang; cả hình nghiêng theo con trỏ và khối gần hơn dịch nhiều hơn (biến CSS `--scene-x`, `--scene-y`). Vẫn là SVG và CSS, không thêm thư viện | Chủ dự án muốn hình "wow" hơn và rộng hết panel |
| Giảm chuyển động | Khi hệ điều hành bật "giảm chuyển động": lưới lục giác đứng yên, hình không nghiêng, không bay vào, mọi khối vẽ đầy đủ | Quy tắc chuyển động của design system |

## 2026-11-14: Dữ liệu demo theo 5 khu vực

| Điểm | Quyết định | Lý do |
|---|---|---|
| GA demo | Bỏ "Tổng đại lý Demo 1, 2"; seed tạo 5 GA: `GA-HN` Tổng đại lý khu vực Hà Nội, `GA-HCM` Hồ Chí Minh, `GA-MT` Miền Trung, `GA-MN` Miền Nam, `GA-MB` Miền Bắc. Mỗi GA có cây đại lý, người dùng và dữ liệu mẫu như trước | Chủ dự án yêu cầu dữ liệu giống thực tế hơn |
| Tài khoản, mã | Giữ cách đánh số: GA thứ N có email `<vai trò>@gaN.gacrm.local`, mã đại lý `00N000xx`, mật khẩu `Demo@2026`. GA 1 (Hà Nội) và GA 2 (Hồ Chí Minh) vẫn là cặp mà test so sánh (TEN-7) | Không phải đổi tài khoản quen dùng và test |
| Test | Mỗi bộ test tích hợp seed cả 5 GA nên chạy chậm hơn (toàn bộ khoảng 400 giây) | Đổi lại test chạy trên đúng dữ liệu seed thật |
| Trang chủ | Bỏ breadcrumb "Trang chủ" (trang chủ không có nơi để quay lại) và dòng "Tự cập nhật khi có thay đổi"; biểu đồ vẫn tự cập nhật | Chủ dự án yêu cầu |

## 2026-11-14: Sidebar dùng component Sidebar của shadcn/ui

| Điểm | Quyết định | Lý do |
|---|---|---|
| Component | `components/shadcn/sidebar.tsx` (bản Radix, kiểu new-york, vì dự án dùng `radix-ui`; trang tài liệu chủ dự án gửi là bản Base UI, cấu trúc giống nhau, chỉ khác `asChild` thay cho `render`), kèm `collapsible`, `separator`, `skeleton` và hook `hooks/use-mobile.ts`. Sidebar của app (`AppSidebar`) dựng từ `SidebarProvider`, `Sidebar collapsible="icon"`, `SidebarHeader/Content/Footer`, `SidebarGroup` + `Collapsible`, `SidebarMenuButton`, `SidebarRail`, `SidebarInset` | Chủ dự án yêu cầu |
| Khác bản gốc | Mốc chuyển sang ngăn kéo là 1024 px (mốc `lg` của app) thay cho 768 px; không dùng cookie `sidebar_state`, trạng thái thu gọn vẫn lưu trong localStorage như trước (`open` / `onOpenChange`); chữ cho trình đọc màn hình lấy từ `vi.json`; `SidebarInset` là `<div>` vì nội dung đã có `<main>`; không có viền cạnh phải (dải nền tách khối) | Giữ hành vi và design system đang có |
| Giữ nguyên | Rộng 224 px, thu gọn còn 56 px với tooltip từng dòng; dòng 36 px (44 px trên điện thoại); nhóm gập được và nhớ; mục đang chọn màu xanh; tải trước màn hình khi rê chuột; "Cài đặt" ở chân | |
| Mới | Logo nằm ở đầu sidebar (trên điện thoại vẫn ở header); phím tắt Ctrl/⌘ + B; bấm mép phải sidebar (rail) để thu gọn / mở rộng | Có sẵn trong component |
| Nút tròn ở mép | Thêm lại theo yêu cầu của chủ dự án (2026-11-14): nút tròn 28 px trên mép phải sidebar, nằm giữa chiều cao màn hình nên không xê dịch khi nhóm đóng mở; có tooltip "Thu gọn" / "Mở rộng"; chỉ hiện từ 1024 px. Sidebar nâng lên `z-20` để nút không bị ô dính của bảng che | Bản đầu của lần chuyển sang shadcn/ui đã bỏ nút này; chủ dự án muốn giữ |
| Màu | Token `--color-sidebar*` trỏ về token của app (`chrome`, `ink-nav`, `band`, `primary`) nên theo mọi theme | |

## 2026-11-16: Xóa bản cũ trên MongoDB

| Điểm | Quyết định | Lý do |
|---|---|---|
| `backend/` | Xóa khỏi thư mục dự án (chuyển vào Thùng rác của máy dev, tên `GA-CRM-backend-2026-11-16`). Không code nào của API mới hay `frontend` dùng tới nó | Chủ dự án yêu cầu; tránh nhầm khi gửi source cho khách |
| MongoDB | Bỏ dịch vụ `mongodb` và hai volume khỏi `docker-compose.yml`; bỏ các biến `MONGO_*`, `MONGODB_URI` và `PORT` (cổng của bản cũ) khỏi `.env` và `.env.example`; gỡ container `ga-crm-mongodb` và volume `ga-crm_mongodb_*` | Không còn gì dùng MongoDB |
| Còn giữ | Ghi chú lịch sử trong code ("như MongoDB từng làm"), `test/support/collections.ts` (lớp giả lập kiểu Mongo trên SQL cho test), `docs/kien-truc-backend.md` (đánh giá cũ) và các mục cũ trong tài liệu | Giải thích vì sao code như hiện nay |

## 2026-11-16: Đổi `apps/api` thành `backend/`

| Điểm | Quyết định | Lý do |
|---|---|---|
| Cấu trúc | API chuyển từ `apps/api` lên `backend/` ở thư mục gốc, bỏ thư mục `apps/`. Thư mục gốc: `backend/`, `frontend/`, `infra/`, `scripts/`, `docs/`, `requirement/` | Chủ dự án yêu cầu cấu trúc chuẩn; `apps/` chỉ có một ứng dụng |
| Đã sửa theo | Lệnh `npm --prefix backend` trong `package.json` gốc, `.claude/launch.json`, `scripts/build-rule-index.mjs`, hai đường dẫn tương đối trong code (`config/load-env.ts` đọc `.env` gốc, `common/errors.spec.ts` đọc `vi.json`), ghi chú trong `.env` / `.env.example`, `CLAUDE.md`, skill, README, HANDOFF, ROADMAP, tài liệu thiết kế | |
| Đọc tài liệu cũ | Các mục trước 16/11/2026 trong file này ghi `apps/api` là chính `backend/` hiện nay. Các mục ghi `backend/` (MongoDB) là bản cũ đã xóa (mục "Xóa bản cũ trên MongoDB") | Giữ nguyên nhật ký để không viết lại lịch sử |

## 2026-11-17: Sửa lỗi mức cao sau audit

Audit mã nguồn ngày 17/11/2026 tìm ra 3 lỗi mức cao; các lỗi còn lại ở [viec-con-lai.md](viec-con-lai.md), mục 1b.

| Điểm | Quyết định | Lý do |
|---|---|---|
| Người được bảo hiểm chính trên hợp đồng nhập tay (POL-2, CUS-4, CUS-6) | Mã người được bảo hiểm là khách đã có trong GA thì người nhập phải sở hữu khách đó (Chủ GA sở hữu mọi khách); nếu không, `403 insured_not_yours`, lỗi gắn vào ô `insuredClientCode` (`policies.<n>.insuredClientCode` khi thêm cùng khách hàng). Mã chưa có trong GA vẫn nhận, kèm tên. Khi sửa hợp đồng, giữ nguyên người được bảo hiểm cũ thì không kiểm tra lại. `insured_not_yours` là mã lỗi mới, không có trong mục 20 của đặc tả | Liên kết `POLICY_INSURED` cho đại lý phục vụ quyền sở hữu khách đó, nên trước đây một FC gõ mã khách của FC khác là chiếm được khách (xem, sửa) và đọc được tên. Đặc tả không nói người nhập phải sở hữu người được bảo hiểm; đây là cách hiểu chặt nhất của CUS-6 |
| Body 4 MB của `/api/v1/imports` | Chỉ đọc khi request có cookie phiên, và không giải nén (`inflate: false`, body nén trả 415). Không có cookie thì bộ đọc mặc định 100 KB của Nest xử lý và guard từ chối | Bộ đọc chạy trước guard phiên và giới hạn tần suất; trước đây 4 KB gzip của người lạ nở thành 4 MB JSON, chặn event loop khoảng 60 ms mỗi request. Frontend không gửi body nén |
| `multer` | Nâng từ 2.0.2 lên 2.5.0 | 9 lỗ hổng DoS (npm audit mức cao); route gửi file chat chạm tới được với mọi người đã đăng nhập |
| `uuid` trong `exceljs` | Chưa sửa (mức trung bình) | Chỉ sửa được bằng cách hạ `exceljs` xuống 3.4.0 (thay đổi gây vỡ). Lỗ hổng chỉ ở v3, v5, v6 khi truyền `buf`; `exceljs` chỉ gọi `v4()` không tham số nên không chạm tới |

## 2026-11-17: Sửa lỗi mức trung bình sau audit

| Điểm | Quyết định | Lý do |
|---|---|---|
| Cài MFA khi đã bật (USER-16) | `POST /auth/mfa/setup` và `/enable` trả `409 mfa_already_enabled` khi tài khoản đã bật MFA. Đổi điện thoại: tắt bằng mã rồi cài lại, hoặc quản trị viên đặt lại (khi MFA bắt buộc). Mã lỗi mới, không có trong mục 20 | Cài đặt không đòi mã, nên trước đây ai cầm một phiên đang mở gắn được ứng dụng xác thực của mình và lấy 10 mã khôi phục mới, vượt qua mã mà tắt MFA và tạo mã khôi phục đòi hỏi. Giao diện vốn chỉ cho cài khi chưa bật |
| IP khi đếm lần đăng nhập sai (mục 22.4) | Địa chỉ IPv6 tính theo cả /64; IPv4 viết dạng IPv6 (`::ffff:1.2.3.4`) là IPv4 (`common/ip-bucket.ts`) | Một máy IPv6 thường có cả /64, đổi địa chỉ là vượt mọi giới hạn theo IP |
| Khóa mã MFA theo tài khoản | Ngoài khóa theo tài khoản + IP, 10 lần sai mã MFA liên tiếp khóa bước nhập mã của tài khoản đó với mọi IP (15, 30, rồi 60 phút) | Ai tới bước này đã có mật khẩu; khóa họ không làm hại chủ tài khoản. Trước đây đổi IP là đoán tiếp được khoảng 7.200 mã mỗi ngày |
| `NODE_ENV` | Bắt buộc khai báo, không còn mặc định `development`; `.env.example` đã có dòng này | Cookie Secure, tắt Swagger, khóa bí mật thật, Turnstile và việc tắt bộ đổi tài khoản đều dựa vào biến này; quên đặt thì máy chủ âm thầm chạy như máy dev |
| `MFA_ENFORCE=false` | API từ chối khởi động với giá trị này khi `NODE_ENV=production` | Chỉ dùng cho demo và test |
| Bộ đổi tài khoản | Ngoài cờ `DEV_ACCOUNT_SWITCHER` và không phải production, còn phải gọi từ chính máy chạy API (địa chỉ socket 127.0.0.0/8 hoặc ::1, không đọc `X-Forwarded-For`) | Máy dev hay máy chủ cấu hình sai trong mạng chung không để người khác đăng nhập không mật khẩu. Proxy của Vite chạy trên cùng máy nên vẫn dùng được |
| Link lịch ICS (TENANT-3) | GA bị tạm ngưng thì link ICS trả 404; kích hoạt lại thì link cũ chạy lại | Trước đây link đã lưu trong ứng dụng lịch vẫn trả tên việc và tên lead |
| `permissions_version` của GA mới (PERM-2) | GA tạo mới ghi phiên bản quyền mới nhất. Lần cấp quyền mới lúc API khởi động ghi audit `PERMISSION_CHANGE` không có người thực hiện, `meta.added` liệt kê `VAI_TRÒ:quyền` | Trước đây GA mới nhận phiên bản 1, nên lần khởi động sau cấp lại `leads.assign_line` mà Chủ GA đã gỡ, không có audit |
| Dòng lịch sử gộp lead (LEAD-41, PDP-3) | Số điện thoại của lead bị gộp trên dòng `merge` được che như số của lead với người không làm việc trên lead | Trước đây quản lý tuyến đọc được số đầy đủ ở tab Lịch sử |
| Xóa theo PDP-6 | Ngoài tên, số, email, ngày sinh, ghi chú, còn xóa: số hồ sơ, số hợp đồng, dòng lịch sử `merge`, `noteEdited`, `noteDeleted`, `clientCode`, `applicationNo`, `policyNo`, ghi chú đổi giai đoạn và tên việc cần làm của lead. Giữ giai đoạn, ngày, nguồn, chiến dịch, đại lý, giới tính, tỉnh | Số hồ sơ, số hợp đồng trỏ thẳng về người đó trong dữ liệu Success như mã khách (đã xóa từ trước); các dòng lịch sử và tên việc là nội dung ghi chú do người gõ |
| Liên kết lead - khách với Marketing, Admin (CUS-5, PDP-4) | Chi tiết lead với người không có phạm vi đại lý (Marketing, Admin không kiêm vai trò đại lý) trả liên kết không có mã và tên khách; dòng lịch sử `clientCode` có giá trị rỗng. Giao diện ghi "Một khách hàng trong sổ của tư vấn viên…" và vẫn cho hủy liên kết | Hai vai trò này không xem trang khách hàng; trước đây chi tiết lead lộ mã và tên khách thật |
| Đăng xuất | Giao diện chỉ báo "Đã đăng xuất" khi API xác nhận (hoặc trả 401 vì phiên đã hết); lỗi khác báo "Chưa đăng xuất được" và giữ nguyên trang. Áp dụng cả ở trang bắt buộc cài MFA | Trước đây lỗi mạng vẫn chuyển về trang đăng nhập trong khi cookie còn hiệu lực; người sau trên máy dùng chung tải lại là vào tài khoản cũ |
| Trang đặt lại mật khẩu | Truy vấn `password-reset` vào `SESSION_FREE`, có test cho mọi truy vấn công khai | 401 của `/me` từng hủy truy vấn kiểm tra link, trang đứng ở vòng xoay |
| Đọc file Excel | Đọc ở chế độ dense của SheetJS, chỉ duyệt các dòng có ô; giữ tối đa 20.001 dòng dữ liệu mỗi sheet để API vẫn trả `import_too_large` (IMP-13) | File khai báo vùng `A1:XFD1048576` từng làm treo tab |
| Ô nhập ngày giờ | `toLocalInput` / `fromLocalInput` trong `lib/leadLabels.ts` luôn theo giờ Việt Nam (UTC+7), không theo múi giờ của máy; dùng cho việc cần làm, lịch hẹn của lead và ngày sự kiện của chiến dịch | Máy đặt múi giờ khác từng lưu lệch giờ so với giờ hiển thị (DATA-2) |

## 2026-11-17: Pipeline main → staging

| Điểm | Quyết định | Lý do |
|---|---|---|
| Nhánh `staging` | Do pipeline sinh ra từ `main`, không commit tay. Mỗi lần đồng bộ thêm một commit "Sync from main <sha>" lên trên lịch sử của `staging` | Chủ dự án muốn `staging` chỉ có code và file deploy, không có tài liệu nội bộ; làm tay bằng `git restore` dễ quên hoặc gõ sai |
| File được sang | Danh sách **cho phép** ở `deploy/staging-paths.txt`: `backend`, `frontend`, `deploy`, `infra`, `docker-compose.yml`, `.env.example`, `.gitignore`, `package.json`, `scripts/setup-env.mjs`. Đường dẫn không tồn tại trong danh sách làm script dừng | Danh sách loại trừ sẽ để lọt thư mục mới thêm vào `main` sau này (tài liệu, ghi chú) |
| Kích hoạt | Bằng tay: Actions > "Promote to staging" > Run workflow trên `main`. Push lên `main` không tự deploy | Chủ dự án chọn lúc đưa code sang staging; đổi sang tự động chỉ cần thêm `on: push` |
| Một workflow | `.github/workflows/staging.yml` chỉ có trên `main`, gồm ba job: `promote` (lọc và đẩy sang `staging`), `build` (kiểm tra và build đúng commit `staging` đó), `deploy`. `staging` không có workflow nào | Push bằng `GITHUB_TOKEN` không kích hoạt workflow khác, nên deploy phải nằm cùng lần chạy; cũng tránh deploy trùng |
| `deploy/` | Nằm trên `main` (trước đó chỉ có trên `staging`) | `main` là nguồn duy nhất; sửa script deploy không phải chuyển nhánh |
| Environment `staging` trên GitHub | "Deployment branches" đặt là `main` | Lần chạy xuất phát từ `main`; thiếu giới hạn này thì nhánh bất kỳ dùng được khóa SSH của VPS |
| `sync-staging.sh` | Dựng cây file bằng index tạm (`git read-tree`, `update-index`, `commit-tree`), không chuyển nhánh, không đụng thư mục làm việc; push thường, không ép | Chạy được trong CI lẫn trên máy khi server dev đang chạy; nếu ai đó vừa push lên `staging` thì bị từ chối thay vì ghi đè |

## 2026-11-18: Workflow staging không chạy test

| Điểm | Quyết định | Lý do |
|---|---|---|
| Test trong workflow "Promote to staging" | Bỏ typecheck riêng, lint, unit test và test tích hợp khỏi job build; job chỉ còn cài package, build (`nest build`, `tsc -b && vite build`, vẫn dừng khi lỗi kiểu) và đóng gói. Một lần chạy còn khoảng 3 đến 4 phút thay vì khoảng 15 | Chủ dự án yêu cầu: test chạy trên máy trước khi push `main` là đủ, cần deploy nhanh |
| File test trên `staging` | Không sang `staging`: `backend/test/**`, `backend/src/**/*.spec.ts`, hai file `vitest.config*.ts` của backend, `frontend/test/**` (dòng `!` trong `deploy/staging-paths.txt`; `sync-staging.sh` hiểu cú pháp glob của git và dừng nếu một dòng `!` không khớp gì) | Nhánh staging chỉ chứa thứ cần để chạy |
| Hệ quả | Trong ngày 18/11/2026 không có gì tự động chặn một commit làm vỡ test trước khi lên staging. Đã khắc phục cùng ngày bằng CI trên `main` và bước chờ CI trong Promote (mục "CI trên main, chặn Promote, hook pre-push") | Ghi lại để hiểu vì sao test nằm ở CI của `main` chứ không ở workflow deploy |

## 2026-11-18: CI trên main, chặn Promote, hook pre-push

Rà lại luồng làm việc cho thấy hai tài khoản push thẳng `main`, và sau khi gỡ test khỏi workflow staging thì không còn lớp kiểm tra tự động nào.

| Điểm | Quyết định | Lý do |
|---|---|---|
| CI | `.github/workflows/ci.yml`, chạy trên Pull Request vào `main` và push lên `main`. Hai job song song: `Checks` (typecheck, lint, unit test của backend và frontend, `docs:rules:check`) và `Integration tests` (PostgreSQL, Valkey, MinIO bằng `docker compose`, rồi `test:int`). Tên hai job là tên status check mà ruleset của `main` yêu cầu | Test tách khỏi workflow deploy nên deploy vẫn nhanh, nhưng mọi commit trên `main` đều được kiểm tra |
| Chặn Promote | Job `promote` của "Promote to staging" tìm lần chạy CI (sự kiện push) của đúng commit: đang chạy thì chờ tối đa 20 phút, đỏ hoặc không có thì dừng. Input `skip_ci` (ô đánh dấu) bỏ qua khi khẩn cấp và ghi cảnh báo kèm tên người bấm | Không commit nào lên staging khi chưa qua test, kể cả test cách ly tenant (mục 23.2); vẫn có lối thoát khi cần sửa gấp |
| Vào `main` | Qua Pull Request từ nhánh riêng; ruleset của `main` (chủ dự án đặt trên GitHub) yêu cầu PR và hai status check trên | Hai người cùng làm; tránh đè code và code hỏng vào `main` |
| Hook pre-push | `.githooks/pre-push` chạy `scripts/pre-push-check.sh` (kiểu, lint, unit test, chỉ mục quy tắc; khoảng 10 giây; không có test tích hợp). Bật bằng `npm run hooks:install` (cũng nằm trong `npm run setup`). Bỏ qua khi push nhánh `staging`, tag hoặc xóa nhánh | Bắt lỗi trước khi tốn một vòng CI; hook không tự bật khi clone nên mỗi người chạy lệnh một lần |
| Phiên bản action | `checkout@v7`, `setup-node@v7`, `upload-artifact@v7`, `download-artifact@v8` | Các bản v4 chạy trên Node 20 đã bị GitHub báo ngừng hỗ trợ |
| Không sang staging | `.github/`, `.githooks/`, `scripts/pre-push-check.sh` không có trong `deploy/staging-paths.txt` | Staging chỉ chứa thứ cần để chạy |
| PR `staging` → `main` | Không bao giờ merge: `staging` thiếu tài liệu, file test và workflow, merge sẽ xóa chúng khỏi `main`. PR #1 (mở ngày 16/11/2026) cần được đóng | `staging` là bản lọc một chiều của `main` |

## 2026-11-19: Bản build giữ thứ tự chạy module

| Điểm | Quyết định | Lý do |
|---|---|---|
| `frontend/vite.config.ts` | Bật `build.rolldownOptions.output.strictExecutionOrder` | Trên staging trang Tổng quan không hiển thị: Rolldown (Vite 8) tách Highcharts thành nhiều chunk và chạy sai thứ tự, loại biểu đồ `scatter` kế thừa `line` khi `line` chưa đăng ký. Chỉ xảy ra ở bản build, bản dev không tách chunk nên không lỗi. Tùy chọn này giữ đúng thứ tự của mã nguồn giữa các chunk; JS tăng khoảng 3% (2,88 MB lên 2,97 MB chưa nén) |
| Kiểm tra bản build | Thêm cấu hình preview `web-prod-preview` (`vite preview`, cổng 4173) vào `.claude/launch.json` | `vite build` thành công không chứng minh bản build chạy được; trước đó chưa lần nào mở bản build trên trình duyệt. Chưa có test tự động cho việc này (cần trình duyệt, xem Playwright ở lát 8d) |

## 2026-11-20: Platform Admin bỏ bắt buộc xác thực hai lớp (khác USER-16)

Chủ dự án yêu cầu ngày 20/11/2026: Platform Admin có công tắc để mọi người đăng nhập không bị buộc cài xác thực hai lớp. USER-16 ghi MFA bắt buộc với Chủ GA, Admin và Platform Admin; từ nay điều đó chỉ đúng khi công tắc đang bật (mặc định bật).

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Nơi lưu | Bảng `platform_settings` một dòng (`mfa_enforced`, mặc định `true`), không có `tenant_id`; RLS bắt buộc, không policy, chỉ `crm_platform` đọc / ghi | Là cài đặt của cả nền tảng, không phải dữ liệu của GA; đã thêm vào danh sách miễn trừ của test TEN-2 kèm lý do |
| API | `GET` / `PUT /platform/settings` `{mfaEnforced}`, chỉ `PLATFORM_ADMIN`; đổi giá trị ghi audit `SETTINGS_CHANGE`, `entity: platform_settings`, `meta: {before, after}` trong chuỗi audit của nền tảng; lưu lại giá trị cũ thì không ghi | PERM-4, AUD-3 |
| Khi tắt | Không ai bị giữ ở trang "Bật xác thực hai lớp", ở mọi GA, kể cả GA đã chọn "Bắt buộc cho mọi người" (`security.mfaForAll`). Người **đã bật** MFA vẫn phải nhập mã khi đăng nhập, và tự tắt được bằng mã (không còn `409 mfa_mandatory`) | Chủ dự án chọn phương án này thay vì bỏ hẳn bước nhập mã: tài khoản đã tự bảo vệ thì không bị hạ xuống chỉ còn mật khẩu |
| Hiệu lực | Ngay ở request kế tiếp của mọi phiên: `ACTOR_COLUMNS` đọc `mfa_enforced` cùng câu truy vấn dựng actor, không cache. Bật lại thì tài khoản thuộc diện bắt buộc mà chưa cài bị giữ lại ngay | Không cần đăng xuất ai |
| Platform Admin chưa cài MFA | Vẫn bị giữ ở trang cài đặt MFA khi công tắc đang bật, nên phải cài MFA một lần rồi mới vào được màn "Cài đặt nền tảng" để tắt | Không mở ngoại lệ cho endpoint này trong lúc bị giữ |
| `MFA_ENFORCE` | Giữ nguyên: `false` vẫn tắt ép buộc trên máy dev / test bất kể công tắc, và vẫn bị từ chối trong production. Trên staging / production chỉ còn công tắc này để bỏ ép buộc | Công tắc có kiểm toán và đổi được không cần khởi động lại |
| Giao diện | Màn `/platform/settings` "Cài đặt nền tảng" (nhóm "Nền tảng"); tắt thì hỏi xác nhận, bật thì lưu ngay | Tắt làm yếu mọi GA cùng lúc |
| Rủi ro | Khi tắt, tài khoản đặc quyền chưa cài MFA chỉ còn mật khẩu bảo vệ. Nên bật lại trước khi có dữ liệu thật | Cần quyết định của chủ dự án trước go-live |

## 2026-11-24: Một ô "Nguồn gốc" trên màn hình lead, ai tạo lead cũng thêm được giá trị mới

Chủ dự án yêu cầu ngày 24/11/2026: màn hình lead đang có hai ô "Nguồn" (danh mục của GA) và "Nguồn gốc" (`origin` do hệ thống ghi) gây nhầm là hai nguồn gốc; chỉ giữ một, và cho tự thêm giá trị. Thay quyết định 12a ngày 14/11/2026 và trả lời OPT-13.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Tên gọi | Cột `leads.source` (Danh mục Nguồn) nay hiện là **"Nguồn gốc"** ở mọi nơi: ô lọc, bảng, form, chi tiết, lịch sử, Danh mục, báo cáo, trang Tổng quan | Một khái niệm cho người dùng. Tên cột trong file Excel mẫu không đổi |
| `origin` (LEAD-2) | Vẫn lưu và vẫn do hệ thống ghi (`GA`, `IMPORT`, `FC_OWN`, `PUBLIC_FORM`, `REFERRAL`), nhưng không còn là ô lọc: bỏ tham số `origin` của `GET /leads` (gửi lên trả `400 invalid_input`) và ô lọc trên giao diện. Nhãn "Lead tự khai thác" giữ nguyên | LEAD-9 (khóa lead tự khai thác), nhập file và form công khai vẫn dựa vào cột này. Mất khả năng lọc theo Nhập từ file / Web form / Lead tự khai thác; chủ dự án đã chọn phương án này |
| Bộ lọc đã lưu | Migration `SingleLeadSource1764172800000` xóa khóa `origin` khỏi `saved_filters.query` | Không để lại điều kiện lọc không còn hiển thị |
| Tự thêm giá trị (OPT-13) | Form thêm lead và form sửa lead (người quản lý lead, LEAD-8) dùng ô nhập có gợi ý từ Danh mục: chọn giá trị đang hiện hoặc gõ giá trị mới; giá trị mới tự vào Danh mục của GA, có audit `lead_option`. Ai tạo được lead thì thêm được, kể cả tư vấn viên | API đã nhận nguồn mới từ trước; nay giao diện cho gõ. Danh sách có thể lộn xộn, Chủ GA đổi tên hoặc ẩn ở Danh mục |
| So khớp | Giá trị gõ tay khớp theo nhãn, nếu không thì theo mã (không phân biệt hoa thường và dấu) | Nguồn đã đổi tên giữ mã cũ (OPT-3); trước đây gửi mã cũ sẽ tạo trùng một giá trị mới |
| Độ dài | Giá trị mới gõ tay tối đa 60 ký tự (`400 invalid_input`, `issues[].path = source`); file nhập vẫn như cũ (IMP-25) | OPT-3 |
| Nguồn đã ẩn | Vẫn bị từ chối khi gõ lại (`unknown_option`, hiện ngay dưới ô). Form sửa chỉ gửi `source` khi người dùng đổi ô đó, nên lead đang mang nguồn đã ẩn vẫn sửa được các trường khác | OPT-8 |

## 2026-11-25: Gom lại nhóm trên sidebar theo chức năng

Chủ dự án yêu cầu ngày 25/11/2026 vì sidebar lộn xộn: nhóm "Quản trị" chứa 8 màn hình không liên quan, "Báo cáo" và "Khách hàng" là nhóm chỉ có một dòng, "Lịch sử nhập" nằm dưới "Đại lý" còn "Nhập lead từ Excel" nằm dưới "Lead". Chỉ đổi nhóm và thứ tự; đường dẫn, quyền xem từng dòng và tên dòng giữ nguyên.

| Nhóm | Dòng | Ý nghĩa |
|---|---|---|
| (không nhóm) | Trang chủ, Báo cáo | Nhìn tổng quan |
| Công việc | Việc cần làm, Lịch | Việc trong ngày của mỗi người |
| Kinh doanh | Danh sách lead, Chiến dịch, Danh sách khách hàng | Vòng bán hàng: lead, chiến dịch sinh ra lead, khách hàng |
| Trao đổi | Trò chuyện, Thông báo | Liên lạc và tin hệ thống báo |
| Đội ngũ | Cây đại lý, Người dùng, Người dùng hoạt động, Phân quyền | Con người và quyền của họ |
| Dữ liệu | Nhập lead từ Excel, Lịch sử nhập | Mọi việc nhập file. "Nhập dữ liệu" (`/imports/new`) vẫn mở từ nút, nay thuộc "Lịch sử nhập" trên breadcrumb |
| Giám sát | Nhật ký, Tra cứu trò chuyện | Xem lại việc đã xảy ra |
| Thiết lập | Danh mục, Trợ lý AI, Cài đặt GA | Cấu hình của GA |
| Nền tảng | Các GA, Cài đặt nền tảng | Chỉ Platform Admin |

Nhóm nào người dùng không có dòng nào thì không hiện. `frontend/test/nav.test.ts` cố định cấu trúc này cho Chủ GA, tư vấn viên và Platform Admin. Trạng thái đóng / mở nhóm lưu trong trình duyệt theo tên nhóm, nên các nhóm mới mặc định mở.

Thanh cuộn của sidebar được ẩn (lớp `scrollbar-none` trong `frontend/src/index.css`), theo yêu cầu của chủ dự án cùng ngày: danh sách vẫn cuộn bằng chuột, chạm và bàn phím khi dài hơn màn hình, chỉ không vẽ thanh. Đây là ngoại lệ duy nhất của quy tắc "thanh cuộn mảnh ở mọi nơi".

## 2026-11-25: Khách hàng định danh bằng id, người dùng làm việc bằng Mã hợp đồng (khác DATA-1, CUS-1, MAN-2, MAN-4, MAN-8, FAM-2, PRD-3, IMP-19, POL-2)

Chủ dự án yêu cầu ngày 25/11/2026: thay "Mã khách hàng" bằng **Mã hợp đồng**. Khách hàng phụ thuộc vào hợp đồng; cha mẹ, anh chị em có thể chung một mã hợp đồng, và tra mã hợp đồng phải biết ai đang tham gia. "Nếu mã không ảnh hưởng thì xóa luôn, đã có id định danh."

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Định danh | Khách hàng được nhận diện bằng `clients.id` (uuid) ở mọi bảng, URL (`/clients/<id>`), API và thông báo. Mọi cột mã (`policies.holder_client_code`, `insured_client_code`, `client_codes`, `applications`, `family_links`, `leads`, `interactions`, `comments`, `tasks`) thành cột id có **khóa ngoại thật** `(tenant_id, client_id) → clients (tenant_id, id)`; trước đây không có khóa ngoại nào. Migration `ClientId1764259200000` | Một khóa nội bộ không đổi, không phụ thuộc Dai-ichi |
| Mã khách Success | Giữ duy nhất ở `clients.success_code` (duy nhất trong GA khi có), **không API nào trả về, không màn hình nào hiện**. Chỉ bộ nhập Success đọc | Rà soát cho thấy file Success nhận diện người chỉ bằng mã này (sheet 02 không có số hợp đồng, sheet 04 không có tên người được BH). Bỏ hẳn thì lần nhập sau sinh khách trùng hoặc gộp nhầm người ở 8 tình huống (ví dụ cùng một người trên hợp đồng của hai tư vấn viên, hai người trùng tên). Chủ dự án chọn "giữ một tham chiếu ẩn" |
| Ai trên hợp đồng cũng là khách | Mọi người hợp đồng nêu tên bằng mã (bên mua, người được BH chính, người được BH của từng sản phẩm, người thụ hưởng) đều có dòng khách hàng; migration tạo dòng cho người chưa có (tên lấy từ hợp đồng) và lần nhập file sau cũng vậy | Khác FAM-5 ("con / vợ được BH không có bản ghi khách"): nay họ có trang khách hàng. Người chỉ có tên trên dòng sản phẩm (nhập tay, không là khách) vẫn là "chỉ có tên" như PRD-3 |
| Thêm khách hàng | Form hỏi **Mã hợp đồng** (9 chữ số) và **vai trò**: Bên mua BH (PO), Người được BH (LI), Người thụ hưởng (BEN). Số chưa có trong GA: tạo hợp đồng **chỉ với số** (các trường khác bổ sung sau hoặc từ Success). Số đã có và thuộc phạm vi người thêm: gắn người mới vào hợp đồng; người được BH đầu tiên là NĐBH chính, người sau là NĐBH của sản phẩm (nguồn PRODUCT); dòng sản phẩm từng ghi tên người đó được gắn với họ | Thay MAN-2 (mã 10 số bắt buộc), MAN-4 (`client_exists`) và MAN-5 (nhập kèm tối đa 10 hợp đồng: bỏ, thêm hợp đồng khác ở trang khách) |
| Chống trùng, chống "nhận" khách | Hợp đồng ngoài phạm vi: `403 policy_not_yours`, không lộ ai trên hợp đồng (thay tinh thần MAN-4). Mỗi hợp đồng một bên mua đang hiệu lực: `409 holder_exists`. Cùng tên chuẩn hóa và (khi cả hai có) cùng ngày sinh đã có trên hợp đồng: `409 person_on_policy`. Hết `client_exists`, `invalid_client_code`, `insured_not_yours` | Không còn mã để chặn trùng; trùng giữa hai hợp đồng khác nhau không chặn được (cùng một người ở hai hợp đồng nhập tay là hai khách). Cần chức năng gộp khách hàng nếu việc này xảy ra nhiều |
| Hợp đồng chỉ cần số (POL-2) | `status`, ngày hiệu lực / đáo hạn, định kỳ, phí, tên bên mua / NĐBH được để trống. Hợp đồng chưa có tình trạng không bị tính "không hiệu lực" (tín hiệu NOT_ACTIVE) và không đẩy giai đoạn lead | Tư vấn viên nhập nhanh, Success điền sau |
| Sửa hợp đồng | Người được BH khác bên mua chỉ còn là **tên** (không gõ mã của khách khác được nữa); sửa từ trang của người được BH / thụ hưởng giữ nguyên bên mua | Thay `insuredClientCode` của POL-2; giữ chặn chiếm khách của CUS-4 / CUS-6 |
| Tra mã hợp đồng | Ô tìm danh sách khách (và gợi ý liên kết lead) nhận tên, **mã hợp đồng** (từ 3 số đầu, ra mọi người trên hợp đồng trong phạm vi) hoặc số điện thoại; không tìm theo mã khách nữa. Danh sách hiện mã hợp đồng và vai trò dưới tên; thẻ hợp đồng có mục "Người tham gia" | Yêu cầu chính của chủ dự án |
| Nhập Success | Trong một file vẫn ghép các sheet bằng mã; trước khi ghi, mã đổi thành id qua `success_code`. Khách nhập tay chưa có mã được file **nhận mã** khi file ghi mã mới cho đúng vai trò (bên mua / NĐBH chính) của họ trên chính hợp đồng của họ; từ đó cập nhật như MAN-8. Lịch sử `record_changes` ghi theo id; không ghi thay đổi mã bên mua / NĐBH (tên của họ vẫn được ghi) | MAN-8 vẫn đúng nhưng qua hợp đồng thay vì gõ mã |
| Lịch sử cũ | Lịch sử khách và dòng sản phẩm đổi khóa sang id; trường `holderClientCode` / `insuredClientCode` thành `holderClient` / `insuredClient` mang **tên**; lịch sử lead `clientCode` thành `client` mang tên; thông báo và khóa nhắc sinh nhật đổi sang id. `audit_events` giữ nguyên (chỉ thêm, có chuỗi băm AUD-1) nên dòng cũ còn mã | Không sửa nhật ký kiểm toán |
| Không quay lại được | `down()` của migration báo lỗi: dòng khách tạo thêm và lịch sử đổi sang tên không tách ngược được. Phải sao lưu database trước khi deploy | Chạy trên staging (đang trống) không ảnh hưởng |
| Rủi ro | Tư vấn viên tạo trùng cùng một người ở hai hợp đồng; hai người trùng tên trùng ngày sinh trên một hợp đồng bị chặn nhầm | Theo dõi, cân nhắc chức năng gộp khách |

## 2026-11-25: Danh mục sản phẩm dùng chung (TENANT-5), hợp đồng và lead nối với sản phẩm (thay 12c, PRG-6, PRD-2)

Chủ dự án yêu cầu ngày 25/11/2026: tạo danh sách sản phẩm bảo hiểm để nối với dữ liệu. Đã chọn: dùng chung cho mọi GA, Platform Admin quản lý; nhập bằng form và file 11_Products; nối với hợp đồng của khách và "sản phẩm quan tâm" của lead; form hợp đồng chọn thẳng sản phẩm.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Bảng | `products` khóa `product_code` (định dạng `PRODUCT_KEY`), các cột của mục 19.9, `active`; không có `tenant_id`. RLS bắt buộc, policy `shared_read ... USING (true)`: mọi GA đọc được, chỉ `crm_platform` ghi. Migration `Products1764345600000`. Bảng đầu tiên mà người dùng GA đọc chung | Dữ liệu tham chiếu của DLVN, giống nhau cho mọi GA; đọc được trong giao dịch của GA nên nối được với hợp đồng và lead. Đã thêm vào danh sách miễn trừ của test TEN-2 |
| Không xóa | Sản phẩm chỉ ẩn / hiện (`PATCH /platform/products/:code`); sản phẩm ẩn không chọn được cho dòng mới nhưng dòng đã có vẫn giữ | Hợp đồng và lead giữ mã |
| Nhập | `POST /platform/products {rows}` 1-500 dòng, upsert theo mã, cho cả form và file (trình duyệt đọc Excel, gửi từng lô). Một mã lặp trong cùng lần gửi bị từ chối cả lô. Audit chuỗi nền tảng: `IMPORT products` khi từ file, `CREATE` / `UPDATE products` khi từ form | Đúng mục 17 của đặc tả |
| GA đọc gì | `GET /products` và `GET /products/:code` không trả `fit_rule`, `trigger_event`, `rule_status` | Quy tắc phù hợp còn là nháp (câu hỏi mở 3), chưa dùng để gợi ý |
| Trang sản phẩm | Liệt kê hợp đồng có sản phẩm trong phạm vi người xem (CUS-8, tối đa 200) với người tham gia; Marketing / Admin chỉ thấy thông tin sản phẩm (CUS-5); link sang danh sách lead lọc theo sản phẩm | "Link được tới các phần trong data" |
| Hợp đồng nhập tay | Mỗi dòng chọn **sản phẩm** (`productCode`) thay chương trình của GA; tên và vai trò Chính / Bổ trợ lấy từ sản phẩm; sản phẩm ẩn / không có: `400 unknown_product`. Dòng đã có trên hợp đồng giữ được mã cũ khi sửa (kể cả mã chương trình cũ không có trong danh mục). Thẻ "Chương trình bảo hiểm" ẩn khỏi Danh mục; API `/programs` giữ cho dữ liệu cũ | Thay quyết định 12c (danh mục chỉ để gợi ý), PRG-6 / PRD-2 (dòng lấy từ chương trình); PRG-9 không còn cần |
| Dòng hợp đồng từ file | Dòng 04 có mã trùng danh mục tự nối (tên danh mục hiện kèm, link sang trang sản phẩm) | Không cần nhập lại |
| Nhóm quyền lợi (COV-3) | `category` của danh mục quyết định nhóm trước tên sản phẩm, ở trang khách và thẻ quyền lợi | Trước đây không có nguồn `category` nên chỉ đoán theo tên |
| Lead | Cột `leads.product_code` (khóa ngoại tới `products`) bên cạnh chữ tự do `product_interest`. Form thêm / sửa lead chọn sản phẩm (tùy chọn), danh sách lead lọc `product=`, chi tiết hiện tên sản phẩm. File 13_Leads: ô "SẢN PHẨM" trùng mã hoặc tên sản phẩm (bỏ dấu, không phân biệt hoa thường) thì nối, không thì chỉ giữ chữ. Form công khai giữ ô chữ | Khách điền form không biết tên chính xác của sản phẩm |
| Dữ liệu mẫu | 3 mã của chương trình mặc định cũ (để dữ liệu cũ nối được) và 4 sản phẩm lấy tên từ ảnh chủ dự án gửi, **mã `DEMO-...` tự đặt**, không phải mã thật của DLVN | Cần danh mục thật từ DLVN (file 11_Products) trước go-live |

## 2026-11-25: Thẻ Hợp đồng và chi tiết hợp đồng, thêm trường hợp đồng và phí (khác mục 19.4, CUS-15)

Chủ dự án yêu cầu ngày 25/11/2026: phần hợp đồng của khách hàng hiện đủ các trường như màn hình hợp đồng của DLVN (ảnh "Chi tiết thông tin hợp đồng bảo hiểm" và "Thông tin Phí hợp đồng"). Đã chọn: lưu địa chỉ liên hệ nhưng che; số tiền bảo hiểm lấy từ sản phẩm chính; "Hình thức / Ngày phân công" là dữ liệu DLVN; làm trang riêng.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Trường mới trên `policies` | `contact_address`, `sum_assured_vnd`, `grace_end_date`, `assignment_type`, `assignment_date`, `advance_premium_vnd`, `total_paid_premium_vnd`, `basic_premium_vnd`, `top_up_premium_vnd`. Migration `PolicyDetails1764432000000` | Các trường DLVN hiện trên màn hình hợp đồng mà hệ thống chưa có |
| File 03_Policies | Thêm 9 cột không bắt buộc, tiêu đề đúng như nhãn trên màn hình DLVN ("Địa chỉ liên hệ", "Số tiền bảo hiểm", "Ngày kết thúc thời gian gia hạn đóng phí", "Hình thức phân công", "Ngày phân công", "Phí đóng trước cho kỳ tới", "Tổng phí bảo hiểm đã đóng", "Phí bảo hiểm cơ bản", "Phí bảo hiểm đóng thêm") | **Chưa đối chiếu với file Success thật**; nếu tiêu đề cột thật khác thì sửa `templates.ts` |
| Địa chỉ liên hệ | Dữ liệu cá nhân: không trả cùng hợp đồng (chỉ `hasContactAddress`); xem qua `GET /clients/:clientId/policies/:policyNo/contact-address`, cùng phạm vi như xem khách (CUS-5, CUS-8), mỗi lần xem ghi audit `VIEW_CLIENT` entity `policy`. Lịch sử thay đổi chỉ ghi `***`. Marketing / Admin không xem được (không có sổ khách). Form sửa hợp đồng không hiện địa chỉ đã lưu: để trống là giữ nguyên | Màn hình DLVN cũng che ô này; PDP |
| Số tiền bảo hiểm | Hiện STBH của dòng sản phẩm vai trò "Chính" (theo danh mục sản phẩm nếu có) của NĐBH chính (`mainSumAssuredVnd`); không có dòng đó thì dùng `sum_assured_vnd` từ file hoặc nhập tay | Nối với danh mục sản phẩm (TENANT-5) |
| Ngày kết thúc gia hạn đóng phí | Chỉ lấy từ file hoặc nhập tay, **không tự tính** từ ngày đến hạn | Không tự đặt quy tắc số ngày gia hạn |
| Hình thức / Ngày phân công | Dữ liệu DLVN giao đại lý phục vụ, chỉ từ file Success; không sửa tay | Khác ASG (phân công khách hàng trong CRM) |
| "Phí bảo hiểm cơ bản" | Lưu riêng với "Phí định kỳ/cơ bản định kỳ" | Đang hiểu là hai số khác nhau của DLVN; cần chủ dự án xác nhận, nếu là một thì bỏ cột |
| Giao diện | Trang khách hàng tách hai thẻ **"Khách hàng"** (hồ sơ, quyền lợi, cơ hội chăm sóc, ghi chú, góp ý) và **"Hợp đồng (n)"** (thẻ hợp đồng gọn: bên mua, NĐBH, STBH, ngày hiệu lực, phí, sản phẩm; và hồ sơ YCBH). Bấm một hợp đồng mở "Chi tiết hợp đồng" ngay trong thẻ Hợp đồng (`?tab=policies&no=<số HĐ>`, có nút quay lại danh sách): "Thông tin chi tiết hợp đồng", "Thông tin phí hợp đồng", sản phẩm, người tham gia, đại lý; sửa / xóa hợp đồng ngay ở đó. Nhãn phí đổi theo DLVN (ví dụ "Phí định kỳ/cơ bản định kỳ", "Phí cơ bản các kỳ trước chưa đóng") | CUS-15 trước đây hiện mọi trường trên thẻ |

## 2026-11-25: Một kiểu thanh tab cho cả danh sách và trang chi tiết

Chủ dự án yêu cầu ngày 25/11/2026: thanh tab của trang khách hàng phải giống thanh tab của danh sách lead. Trước đây trang chi tiết (khách hàng, lead) dùng tab gạch chân, danh sách dùng tab nền xanh nhạt. Nay mọi `TabBar` dùng một kiểu: tab đang chọn có nền `band-blue`, chữ `primary-deep`; kiểu gạch chân đã bỏ khỏi `components/ui.tsx`.

## 2026-11-25: File lead của GA có tiêu đề hai tầng (mở rộng IMP-23, mục 19.7)

Chủ dự án gửi file mẫu "Chia Lead" ngày 25/11/2026 để Dữ liệu > Nhập lead từ Excel đọc được. Các cột của file đều đã có trong mẫu 13_Leads và trong bảng `leads`; chỉ cách đặt tiêu đề làm bộ đọc chọn sai dòng tiêu đề.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Tiêu đề hai tầng | Ô gộp nhiều cột ở dòng tiêu đề ("XỬ LÝ SAU", "THÔNG TIN THÊM") là tên nhóm; tên từng cột lấy ở tối đa 2 dòng ngay dưới. Cột để trống tiêu đề cũng được đặt tên từ dòng dưới. Chỉ nhận chữ trùng một tiêu đề đã biết (tên hoặc tên gọi khác của mục 19.8), nên giá trị dữ liệu không bao giờ thành tiêu đề | File mẫu để tên cột phụ cùng dòng với lead đầu tiên; trước đây bộ đọc chọn dòng đó làm tiêu đề vì khớp nhiều tên hơn |
| Dòng chứa tên cột phụ | Ô tên cột bị bỏ khỏi dữ liệu; các ô khác của dòng vẫn là một lead | Lead đầu tiên của file mẫu nằm trên dòng đó |
| Chọn dòng tiêu đề | Tính số cột khớp của cả khối tiêu đề (dòng trên + tên bên dưới); chỉ dòng tự có ít nhất một tiêu đề đã biết mới ghép được tên bên dưới | Không ghép nhầm một dòng tiêu đề trang ("DANH SÁCH LEAD THÁNG 11") với tiêu đề thật bên dưới |
| Bắt buộc (khác mục 19.7) | Chủ dự án quyết định 25/11/2026: chỉ **TÊN KHÁCH HÀNG** và **SỐ ĐIỆN THOẠI**. "Nguồn" thành không bắt buộc: dòng để trống tạo lead mới với nguồn **"Chưa rõ nguồn"** (`UNKNOWN_SOURCE`, tự vào Danh mục Nguồn như mọi nguồn mới của file); lead đã có thì giữ nguồn cũ. Số điện thoại Excel mất số 0 đầu (9 chữ số) vẫn được thêm lại (IMP-6) | Cột `leads.source` không được trống, và báo cáo theo nguồn cần một giá trị |
| File mẫu tải về | Sheet 13_Leads xếp cột như file "Chia Lead": TÊN TVV, NGÀY CẬP NHẬT LEAD, TÊN KHÁCH HÀNG, SỐ ĐIỆN THOẠI, NGUỒN SĐT, KHU VỰC KHÁCH HÀNG, Nguồn, Tình Trạng TVV, Trạng Thái Hiện Tại TVV, Chiến Dịch, TIẾN ĐỘ TƯ VẤN TVV, TRẠNG THÁI GỬI TIN NHẮN, LÝ DO CHỐT XỊT/ DỪNG TÌM HIỂU; nhóm **XỬ LÝ SAU** (10 NGÀY, 15 NGÀY, 20 NGÀY, GHI CHÚ XỬ LÝ); nhóm **THÔNG TIN THÊM** (NGÀY ĐĂNG KÝ … CDYT - TRANG CÁ NHÂN); cuối cùng ĐỒNG Ý LIÊN HỆ và LEAD ID. Hai dòng tiêu đề: ô gộp tên nhóm ở dòng 1, tên cột ở dòng 2, cột ngoài nhóm gộp dọc hai dòng. Cột tư vấn viên đổi tên hiển thị thành "TÊN TVV" ("Mã đại lý" thành tên gọi khác). Tình Trạng / Trạng Thái Hiện Tại có danh sách gợi ý nhưng vẫn gõ được nhãn riêng của GA. Tải về rồi nhập lại không lỗi (test IMP-11) | Người dùng điền theo đúng bố cục quen thuộc |
| Cột mới của 13_Leads | Chủ dự án chọn **lưu** (25/11/2026): "XỬ LÝ SAU 10 NGÀY" (tên khác "10 NGÀY"), "XỬ LÝ SAU 15 NGÀY" ("15 NGÀY"), "XỬ LÝ SAU 20 NGÀY" ("20 NGÀY"), "GHI CHÚ XỬ LÝ" (≤ 4000 ký tự), "CDYT - THỐNG KÊ", "CDYT - TRANG CÁ NHÂN" (≤ 2000 ký tự), không bắt buộc. Cột `leads.follow_up_10d`, `follow_up_15d`, `follow_up_20d`, `handling_note`, `cdyt_stats`, `cdyt_profile` (migration `LeadFollowUps1764518400000`). Chỉ nhập từ file, hiện ở trang lead khi có giá trị, không sửa trên form; xóa theo PDP-6 thì xóa luôn | Chữ tự do do nhân viên ghi, có thể chứa thông tin cá nhân. Chưa rõ nghĩa của "CDYT" nên lưu nguyên chữ. Khung "ĐỊNH NGHĨA" là ghi chú hướng dẫn, không nhập |
| Cột tư vấn viên | Cột "Cột 1" (tên mặc định của bảng Google Sheets) chứa tên TVV không tự ghép; người nhập chọn nó cho ô "Mã đại lý" trên màn hình, rồi ghép tên với đại lý (IMP-24) | "Cột 1" không phải tên có nghĩa; đặt tiêu đề "TÊN TVV" thì tự ghép |

## 2026-11-26: Địa chỉ lead theo địa giới hành chính sau 1/7/2025 (Tỉnh → Xã/Phường → Địa chỉ cụ thể)

Chủ dự án yêu cầu ngày 26/11/2026: modal thêm Lead chọn được tỉnh, xã và địa chỉ cụ thể để lọc dữ liệu theo khu vực. Từ 1/7/2025 Việt Nam chỉ còn hai cấp (34 tỉnh / thành phố, 3.321 xã / phường / đặc khu), **không còn cấp huyện**, nên không có ô "Huyện".

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Nguồn dữ liệu | `ThangLeQuoc/vietnamese-provinces-database` bản v5.2.0 (nghị quyết mới nhất 388/NQ-UBTVQH16, sinh ngày 20/09/2026), giấy phép MIT, đọc từ danh mục của Cục Thống kê. Sinh thành `backend/src/modules/geo/units/vn-units.data.ts` (ghi rõ nguồn và giấy phép, không sửa tay) | Giấy phép rõ, còn cập nhật theo từng nghị quyết. Khi địa giới đổi: sinh lại file và thêm migration cập nhật hai bảng |
| Bảng | `provinces` (mã 2 số) và `wards` (mã 5 số, `province_code`), không có `tenant_id`, RLS bắt buộc với policy chỉ đọc `USING (true)` như bảng `products`; chỉ migration ghi. Migration `GeoUnits1764604800000`. Thêm vào danh sách miễn trừ của test TEN-2 | Dữ liệu tham chiếu chung mọi GA |
| Lead | Cột mới `province_code`, `ward_code` (khóa ngoại), `address_line` (≤ 300 ký tự). Xã phải thuộc tỉnh đã chọn, sai thì `400 unknown_place`. Đổi tỉnh thì xã cũ bị bỏ. Chọn tỉnh thì cột chữ `province` ghi theo tên tỉnh; lead cũ có chữ tỉnh không khớp tên mới (ví dụ tỉnh đã sáp nhập) giữ nguyên chữ và hiện "Tỉnh/TP (ghi tự do)" | Lọc và báo cáo theo mã, không phụ thuộc cách viết |
| Gắn mã tự động | Migration gắn mã cho lead cũ có chữ tỉnh trùng tên tỉnh mới (không dấu, không phân biệt hoa thường, bỏ "TP." / "Tỉnh"). Nhập file (ô TỈNH/TP) và form công khai cũng tự gắn. Nhận thêm cách viết HCM, TP HCM, Sài Gòn, HN. **Không đoán tỉnh cũ đã sáp nhập** (ví dụ Bình Dương) | Chưa có bảng chuyển 63 tỉnh cũ sang 34 tỉnh mới |
| Giao diện | Modal thêm / sửa lead: Tỉnh / thành phố, Xã / phường (tắt cho đến khi chọn tỉnh, luôn hiện để modal không đổi chiều cao), Địa chỉ cụ thể; không bắt buộc, tìm không dấu. Trang lead hiện "Địa chỉ" ghép địa chỉ, xã, tỉnh. Danh sách lead lọc `province=` và `ward=` (trong URL) | Lọc theo khu vực dễ và đúng hơn |
| API | `GET /geo/provinces`, `GET /geo/provinces/:code/wards` (mọi người đã đăng nhập; dữ liệu phục vụ từ bộ nhớ) | |
| PDP-6 | Xóa lead theo yêu cầu thì xóa `address_line` và `ward_code` (kèm lịch sử); giữ `province_code` cho thống kê, như Khu vực. Gộp lead chuyển cả bộ tỉnh / xã / địa chỉ khi lead giữ lại chưa có tỉnh | Địa chỉ và xã chỉ đến người cụ thể |

## 2026-11-26: Đồng ý liên hệ có thể để trống khi tạo lead (khác LEAD-3); ô Nguồn gốc dùng ô chọn của ứng dụng

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Đồng ý liên hệ | Chủ dự án yêu cầu 26/11/2026: khi thêm lead (modal "Thêm lead" và "Tạo lead" từ người thân của khách) câu trả lời đồng ý liên hệ **không bắt buộc**, có lựa chọn "Chưa hỏi, cập nhật sau". API nhận `consent` tùy chọn; để trống thì lead được lưu là **chưa đồng ý** (`consent_marketing = false`, không có thời điểm và nguồn đồng ý) cho đến khi sửa lead. Form đăng ký công khai vẫn bắt buộc đồng ý | LEAD-3 bắt buộc câu trả lời. Chưa có đồng ý thì xử lý như không đồng ý, đúng PDP-5 và LEAD-26 (không giao vào chiến dịch telesales) |
| Ô Nguồn gốc | Modal thêm / sửa lead chọn nguồn bằng ô chọn có tìm kiếm của ứng dụng (`OptionPicker`, cùng kiểu ô Tỉnh / thành phố); gõ giá trị chưa có thì hiện "Thêm mới: …" và giá trị vào Danh mục khi lưu (OPT-13 không đổi) | Ô gõ kèm danh sách gợi ý của trình duyệt (`datalist`) hiện mũi tên và bảng chọn theo hệ điều hành, lệch giao diện tối và các ô chọn khác. Ô **Khu vực** (thêm / sửa lead) và **Lý do chốt xịt** (cập nhật trạng thái) cũng đổi sang ô chọn này; giá trị gõ thêm ở hai ô đó hiện "Dùng: …" vì chỉ là gợi ý, không vào Danh mục (quyết định cũ không đổi). Component `ListSuggestions` đã bỏ |

## 2026-11-26: Báo cáo Hoạt động đại lý (R2) ghi rõ nguồn và cho xem từng hoạt động

Chủ dự án hỏi 26/11/2026: làm sao biết số liệu R2 đúng, ví dụ "Đăng MXH" kiểm ở đâu. CRM không tự kiểm chứng các hoạt động này: Gọi điện, Zalo, Gặp mặt đến từ liên hệ đại lý ghi trên CRM và từ Success; Hội thảo chỉ từ CRM; Đề xuất, Đăng MXH, Check-in, Kèm cặp, Khác **chỉ từ file 07_Activities của Success**, nơi đại lý nộp và trưởng nhóm duyệt hoạt động. Ghi nhận hoạt động có bằng chứng (check-in GPS, ảnh, link bài đăng) để dành cho app sau này.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Nguồn từng cột | Dưới tên mỗi cột loại hoạt động ghi "CRM + Success", "Chỉ CRM" hoặc "Chỉ Success"; dòng hướng dẫn nói rõ quy tắc gộp trùng và trạng thái không tính | Người xem biết phải đối chiếu ở đâu |
| Dữ liệu Success đến đâu | Báo cáo trả `successAsOf` (ngày hoạt động mới nhất và lần nhập cuối từ `success_activities`), hiện dưới dòng hướng dẫn; chưa nhập file 07 thì nói rõ các cột "Chỉ Success" bằng 0 | Số thấp có thể do chưa nhập file, không phải đại lý không làm |
| Xem từng hoạt động | Bấm số ở cột loại, Tổng, Từ CRM, Từ Success (dòng đại lý, dòng nhóm, dòng Tổng cộng) mở danh sách: thời điểm, đại lý, loại, nguồn, người liên quan (link sang lead / khách), nội dung, địa điểm, mã hoạt động và trạng thái duyệt trên Success, và **có được tính không** (trùng trong ngày; nháp / từ chối). `GET /reports/activities/details` (tối đa 500 dòng, mới nhất trước), cùng phạm vi RPT-3. Ô đang mở lưu trong URL (`cell=`) | Số liệu và danh sách cùng đi qua hàm `classifyActivities` nên luôn khớp |
| Marketing / Admin | Không thấy nội dung, địa điểm, tên khách của dòng Success và tên / ghi chú liên hệ trên khách hàng (CUS-16) | Họ không có sổ khách hàng |
| Trạng thái được tính | **Chưa đổi**: vẫn tính mọi trạng thái trừ nháp và từ chối, nên "đã nộp, chờ duyệt" và "bị trả lại" vẫn được cộng; danh sách chi tiết hiện trạng thái để đối chiếu. **Câu hỏi cho chủ dự án**: chỉ tính đã duyệt / đã khóa, hay tách cột "Chờ duyệt"? | Quy tắc nghiệp vụ, chưa có quyết định |

## 2026-11-26: Tab "Khách hàng" gồm ba phần; ghi nhận chăm sóc và giới thiệu (mở rộng CUS-15)

Chủ dự án yêu cầu ngày 26/11/2026: tab "Khách hàng" của trang khách hàng có ba phần (thông tin cơ bản vắn tắt; thông tin chi tiết chương trình; thông tin chăm sóc), làm nền cho hướng chăm sóc khách hàng sau này. Phần chăm sóc trả lời: khách đã yêu cầu bồi thường viện phí khi nào, ở đâu; đã dự hội thảo / khám sức khỏe tổng quát nào; đã nhận quà tặng, thăm hỏi gì; nhận gì khi ký hợp đồng (tách tiền / quà); đã giới thiệu bao nhiêu lượt, quan hệ thế nào, bao nhiêu lượt thành công, tổng phí là bao nhiêu.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| 1. Thông tin cơ bản | Thẻ gọn: điện thoại, hạng, ngày sinh / nhóm tuổi, giới tính, hôn nhân, số hợp đồng (đang hiệu lực / tổng), tư vấn viên. Các thông tin Success bổ sung (số hợp đồng theo Success, D-Connect, eKYC, Căn cước, điểm thưởng) chỉ hiện khi có giá trị | "Vắn tắt"; không mất dữ liệu |
| 2. Chi tiết chương trình | Một bảng mọi chương trình (dòng sản phẩm) trên các hợp đồng của khách: chương trình (link sang trang sản phẩm khi có trong danh mục), hợp đồng (mở chi tiết ở thẻ Hợp đồng), người được bảo hiểm, nhóm quyền lợi, số tiền BH, phí năm, ngày hiệu lực, tình trạng; hợp đồng đang hiệu lực trước; hợp đồng chưa có chi tiết sản phẩm vẫn có một dòng. Thẻ "Quyền lợi bảo hiểm" (COV-5) giữ ngay dưới | Lấy từ dữ liệu hợp đồng đã có, không nhập thêm |
| 3. Thông tin chăm sóc | Bảng `client_care_records` (nhập tay): `CLAIM` bồi thường viện phí (ngày, **nơi** bắt buộc, số tiền, hợp đồng), `SEMINAR` hội thảo, `HEALTH_CHECK` khám sức khỏe tổng quát, `GIFT` quà tặng (tên quà bắt buộc), `VISIT` thăm hỏi, `SIGNING_CASH` tiền khi ký (số tiền bắt buộc), `SIGNING_GIFT` quà khi ký (tên quà bắt buộc). Hiện thành 4 khối; khối quà khi ký có tổng tách **tiền** và **quà** (số món, trị giá). Bên phải vẫn là Cơ hội chăm sóc, Ghi chú và liên hệ, Góp ý | Đặc tả chưa có các dữ liệu này; Success không cung cấp nên GA tự ghi |
| Giới thiệu | Bảng `client_referrals` (nhập tay): người được giới thiệu, quan hệ với khách (Người thân, Bạn bè, Đồng nghiệp, Hàng xóm, Khác), ngày, kết quả (Đang theo / Thành công / Không thành công), **phí bảo hiểm của hợp đồng do giới thiệu** (chỉ khi thành công). Tổng hợp: số lượt, số thành công, "tổng phí bảo hiểm từ giới thiệu" | **Giả định cần chủ dự án xác nhận**: "tổng phí giới thiệu" hiểu là tổng phí bảo hiểm của các hợp đồng do giới thiệu thành công, không phải tiền thưởng trả cho người giới thiệu. Chưa nối lượt giới thiệu với lead (FAM-6 vẫn tạo lead từ người thân) |
| Bồi thường và PDP | Chỉ ghi **khi nào, ở đâu**, số tiền; không có ô chẩn đoán, ô ghi chú nhắc "không ghi chẩn đoán, bệnh án hay tình trạng sức khỏe". Marketing / Admin không có sổ khách hàng nên không thấy | PDP-1 / quy tắc 5 cấm lưu dữ liệu sức khỏe từ Success; đây là dữ liệu GA tự ghi theo yêu cầu chủ dự án, giữ ở mức tối thiểu. Khi làm 8b (yêu cầu của chủ thể dữ liệu) phải xuất / xóa cả hai bảng này |
| Quyền và audit | Ai thấy khách thì đọc (CUS-5); chỉ người phụ trách khách và Chủ GA thêm / sửa / xóa (CUS-6, như Gia đình FAM-8). Mỗi thay đổi ghi audit `CREATE` / `UPDATE` / `DELETE` với entity `client_care_record` hoặc `client_referral`. Hợp đồng ghi kèm phải là hợp đồng của khách trong phạm vi người nhập | Cùng quy tắc sở hữu của trang khách |
| API | `POST / PATCH / DELETE /clients/:clientId/care-records[/:id]`, `.../referrals[/:id]`; danh sách và tổng hợp (`careRecords`, `signingSummary`, `referrals`, `referralSummary`) trả cùng `GET /clients/:clientId`. Migration `ClientCareRecords1764691200000` | |
| Tab riêng cho chăm sóc | Chủ dự án yêu cầu thêm 26/11/2026: thẻ đầu đổi tên thành **"Thông tin khách hàng"** (phần 1 và 2); phần 3 thành thẻ riêng **"Thông tin chăm sóc"** đứng ngay cạnh (`?tab=care`), gồm các khối chăm sóc và Cơ hội chăm sóc, Ghi chú và liên hệ, Góp ý. Thông báo nhắc tên trong góp ý của khách và các dòng chăm sóc ở Trang chủ (đến hạn phí, sinh nhật) mở thẳng thẻ này | Trang khách dài; tách để vào thẳng phần chăm sóc |
| Ẩn tạm 3 ô trên form khách | Form thêm / sửa khách hàng ẩn Điểm thưởng, D-Connect, Đã cập nhật Căn cước (`SHOW_SUCCESS_FLAGS` trong `ClientForms.tsx`); form không gửi 3 trường này nên giá trị từ Success giữ nguyên | Chủ dự án yêu cầu ẩn tạm 26/11/2026 |

## 2026-11-26: Huy hiệu hạng khách hàng có biểu tượng và màu riêng

Chủ dự án yêu cầu ngày 26/11/2026: các bậc hạng khách hàng phải dễ phân biệt. Mỗi hạng (CUS-2) có một biểu tượng và một màu riêng, hiện ở tiêu đề trang khách, thẻ Thông tin cơ bản và danh sách khách hàng (`frontend/src/components/TierBadge.tsx`).

| Hạng | Biểu tượng | Màu (token) |
|---|---|---|
| Thân thiết | Trái tim | Hồng đỏ (`tier-member`) |
| Bạc | Huy chương | Xám bạc (`tier-silver`) |
| Vàng | Vương miện | Vàng (`tier-gold`) |
| Kim Cương | Viên đá quý | Xanh ngọc (`tier-diamond`) |

Màu là token riêng (`tier-*` và `tier-*-band` trong `index.css`, định nghĩa ở cả 5 giao diện), không dùng lại màu trạng thái (thành công, cảnh báo) để hạng "Vàng" không bị đọc nhầm là cảnh báo. Chữ trên nền của từng hạng đạt tương phản WCAG AA ở mọi giao diện (test `theme.test.ts`). Hạng viết khác bốn giá trị trên hiện huy hiệu trung tính.

## 2026-11-26: "Người hỗ trợ" của lead: thấy lead nhưng không thấy số điện thoại (mở rộng LEAD-6, LEAD-7, PDP-3)

Chủ dự án yêu cầu ngày 26/11/2026: trang lead có phần "nhân viên được phân công" hỗ trợ; người được hỗ trợ **không thấy số điện thoại** khách, thấy các trường còn lại; phải che ở backend theo quyền, không chỉ ẩn trên giao diện. Tên gọi tắt chọn: **"Người hỗ trợ"**.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Dữ liệu | Bảng `lead_supporters` (lead, người dùng, người thêm, thời điểm), duy nhất theo (lead, người dùng). Người hỗ trợ là **người dùng** đang hoạt động của GA (có hoặc không có mã đại lý), không phải người được giao của lead. Migration `LeadSupporters1764777600000` | Một lead vẫn chỉ có một người được giao (LEAD-7); người hỗ trợ là quan hệ thêm |
| Thấy lead (LEAD-6) | `LeadsService.visible` (điểm duy nhất giới hạn lead mỗi người thấy) nhận thêm lead mà người xem là người hỗ trợ: danh sách, bảng kanban, đếm, chi tiết, @nhắc tên đều theo | Không phải sửa từng API |
| Che số điện thoại (PDP-3) | Không đổi quy tắc: ai **không làm việc được** trên lead (LEAD-7) thì API trả số đã che `0912***678`. Người hỗ trợ không làm việc được trên lead nên số luôn được che ở chi tiết, danh sách, kanban và lịch sử đổi số; tìm theo số điện thoại vốn chỉ dành cho người quản lý lead | Che ở backend, đúng yêu cầu; test `lead-supporters.e2e-spec.ts` kiểm tra số thật không xuất hiện trong mọi phản hồi |
| Người hỗ trợ làm được gì | Chủ dự án làm rõ 26/11/2026: người được giao và người hỗ trợ **cùng làm việc trên một lead**, thêm người hỗ trợ không thay người được giao (ví dụ: anh B được giao liên hệ khách A, anh C làm mentor hỗ trợ anh B tư vấn). Người hỗ trợ: xem mọi trường trừ số điện thoại, ~~**ghi chú**~~ (bỏ từ 29/11/2026), **tạo / sửa / hoàn thành việc cần làm** của lead (việc vẫn đứng tên người được giao), **góp ý** (CMT-1), tự rời. Không làm: sửa thông tin lead, cập nhật Nhu cầu / Trạng thái / Giai đoạn, **ghi liên hệ** (gọi, Zalo, gặp), liên kết khách hàng, thêm / bỏ người hỗ trợ khác. API trả `canContribute` (ghi chú, việc) bên cạnh `canWork` | Ghi liên hệ chuyển lead sang "Đã liên hệ" và đóng việc "liên hệ trong 48 giờ" của người được giao (LEAD-18, LEAD-29), nên vẫn là việc của người được giao. Chủ dự án xác nhận ngày 26/11/2026: giữ như vậy, người hỗ trợ không ghi liên hệ |
| Ai thêm / bỏ | ~~Người làm việc được trên lead (người được giao, người quản lý lead) và quản lý tuyến có `leads.assign_line` với lead trong tuyến mình.~~ Từ 29/11/2026 chỉ Giám đốc GA và Quản trị viên, xem mục "Người hỗ trợ qua yêu cầu". Thêm thì báo cho người được thêm (thông báo `LEAD_SUPPORT`), ghi lịch sử lead ("Thêm người hỗ trợ" / "Bỏ người hỗ trợ" kèm tên, không phải giá trị cũ đổi thành mới) và audit `CREATE` / `DELETE` `lead_supporter` | |
| Phân công | Lead chỉ thấy vì hỗ trợ không phải của mình để phân công: `canAssign` chỉ đúng với lead trong tuyến; "Chọn tất cả theo bộ lọc" (LEAD-24) không lấy các lead này; trên danh sách dòng đó có nhãn "Hỗ trợ" và không chọn được | Trước đây coi mọi lead quản lý tuyến thấy là lead trong tuyến |
| Giao diện | Trang lead có thẻ "Người hỗ trợ (n)": danh sách, ô chọn người và nút thêm, bỏ / rời. Người hỗ trợ thấy dòng nhắc số điện thoại được che | |
| API | `GET /leads/:id` trả thêm `supporters`, `supporting`, `canSupport`; `GET /leads/:id/supporters/candidates`, `POST /leads/:id/supporters {userId}`, `DELETE /leads/:id/supporters/:userId` | |
| Chưa làm | Người hỗ trợ không tự động thấy khách hàng liên kết của lead (sổ khách hàng theo CUS-5); khi gộp lead, người hỗ trợ của lead bị gộp không chuyển sang lead giữ lại | Ngoài yêu cầu |

## 2026-11-26: Bỏ "Khu vực" của lead (khác LEAD-8, mục 5.2, mục 19.7)

Chủ dự án yêu cầu ngày 26/11/2026: bỏ ô "Khu vực" (ví dụ "Miền Bắc") ở cả backend và frontend. Từ khi lead có Tỉnh / thành phố, Xã / phường và địa chỉ cụ thể (quyết định cùng ngày), khu vực gõ tay trùng ý và khó lọc.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Dữ liệu | Migration `DropLeadRegion` xóa cột `leads.region`, xóa danh sách "Khu vực" (`lead_options` loại `region`) và bỏ loại này khỏi ràng buộc. Trước khi xóa, lead chưa có tỉnh mà khu vực ghi đúng tên một tỉnh hiện nay (ví dụ "Hà Nội") được chuyển sang tỉnh và nối với danh mục tỉnh | Khu vực kiểu "Miền Bắc" mất hẳn; `down` chỉ tạo lại cột và loại danh sách, không lấy lại dữ liệu. **Sao lưu database staging trước khi "Promote to staging"** |
| API | `POST /leads` và `PATCH /leads/:id` không còn nhận `region` (gửi lên thì `400 invalid_input`); danh sách và chi tiết lead không trả `region`; `POST /lead-options/bulk` không nhận loại `region` | Lịch sử lead vẫn giữ các lần đổi khu vực cũ, hiện nhãn "Khu vực" |
| Nhập file 13_Leads | Bỏ cột "KHU VỰC KHÁCH HÀNG" khỏi file mẫu tải về. File của GA còn cột này ("KHU VỰC KHÁCH HÀNG" hoặc "KHU VỰC") thì cột được đọc vào **Tỉnh/TP** | File "Chia Lead" mẫu ghi tên tỉnh ở cột này. Nếu file có cả hai cột, cột đứng trước được dùng (quy tắc chung khi một cột lặp lại) |
| Giao diện | Bỏ ô Khu vực ở modal thêm lead, form sửa lead và phần thông tin trang lead; Danh mục không còn danh sách "Khu vực" | |
| Chưa làm | LEAD-27 (tự phân công theo khu vực) khi làm sẽ dựa vào tỉnh thay cho khu vực | Ngoài yêu cầu |

## 2026-11-26: Tài khoản đại lý tạo tay được thêm vào Cây đại lý (khác AGT-2, USER-7)

Chủ dự án báo ngày 26/11/2026: tạo tài khoản tư vấn viên bằng tay xong, ô "Khách hàng sẽ thuộc tư vấn viên" không có người đó; chỉ đại lý nhập từ Excel mới hiện. Nguyên nhân: mọi ô chọn đại lý (AGT-9), quyền sở hữu khách / lead và nhánh của quản lý (SCOPE-1) đều đọc **Cây đại lý** (bảng `agents`), còn tạo tài khoản chỉ ghi mã đại lý vào tài khoản. Đặc tả coi cây là dữ liệu từ file 01_Agents và chỉ yêu cầu cảnh báo khi mã chưa có trong cây (USER-7).

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Khi nào thêm vào cây | Mời hoặc sửa tài khoản có vai trò đại lý (FC, UM, BM, GAD) mà mã đại lý **chưa có trong cây**: thêm đại lý vào cây trong cùng giao dịch với tài khoản, ghi audit `CREATE agent` (`meta.from = 'user'`) | Một lần lưu là người đó chọn được ở mọi ô tư vấn viên, nhận được khách / lead và nằm trong nhánh quản lý |
| Hạng, tên, trạng thái | Hạng theo vai trò đại lý cao nhất: GAD → SUM, BM → BM, UM → UM, FC → FC. Tên lấy theo tài khoản, trạng thái "Đang hoạt động" | Sau này nhập 01_Agents có mã này thì đại lý được cập nhật như mọi đại lý khác |
| Quản lý trực tiếp | Form tài khoản có ô "Quản lý trực tiếp" (chọn trong cây, chỉ những người cấp cao hơn vai trò của tài khoản). Mặc định là người đang tạo tài khoản nếu họ có mã đại lý trong cây và cấp cao hơn; chọn tay thì giữ. **Bắt buộc** (chủ dự án yêu cầu 27/11/2026: không có lựa chọn "đứng đầu một nhánh"): API trả `400 manager_required` nếu thiếu, trừ khi trong cây chưa có ai cấp cao hơn. Mã quản lý không có trong GA → `400 manager_not_found`, không lưu gì | |
| Mã đã có trong cây | Không đổi gì trên cây (tên, hạng, quản lý giữ như cây); ô quản lý bị khóa và hiện tên đại lý trong cây | Đổi quản lý vẫn làm ở trang Cây đại lý (AGT-5) |
| Quyền | Chỉ thêm vào cây khi người lưu có `agents.edit_tree` (mặc định Chủ GA, Admin). Không có quyền thì như trước: chỉ tạo tài khoản, danh sách người dùng cảnh báo mã chưa có trong cây | Không vượt quyền sửa cây |
| API | `POST /users/invite` và `PATCH /users/:id` nhận thêm `managerCode`, trả thêm `addedToTree` | |
| Ô chọn đại lý | Ô chọn đại lý (thêm khách hàng, lọc khách theo người phụ trách, quản lý trực tiếp) xếp **theo thứ tự cây** và thụt lề bằng khoảng trắng không ngắt | Trước đây xếp theo mã: đại lý thêm sau có mã lớn hơn nằm cuối danh sách dưới sai người; thụt lề bằng dấu cách thường bị trình duyệt gộp mất |
| Tài khoản đã tạo trước đây | Không tự thêm vào cây. Mở tài khoản ở Người dùng, bấm Sửa, chọn quản lý trực tiếp rồi Lưu là người đó vào cây | Tránh đưa vào cây một mã gõ nhầm |

## 2026-11-27: Vai trò là nhân viên kinh doanh; số điện thoại khách chỉ người phụ trách thấy (thay mục 4, SCOPE-1..3, CUS-5, PDP-3, ASG)

Chủ dự án yêu cầu ngày 26-27/11/2026, trả lời các câu hỏi làm rõ cùng ngày. Đang triển khai theo 4 phần; mục "Trạng thái" ghi phần nào đã xong.

| Điểm | Quyết định |
|---|---|
| Dữ liệu mẫu | Mỗi GA mẫu có một Giám đốc (`head@gaN`), có mã đại lý `00N00001` hạng SUM đứng đầu cây, thấy mọi khách và có khách riêng; bỏ tài khoản `gad`. Thêm người vào hợp đồng đã có: lấy tư vấn viên đang phục vụ hợp đồng trước, rồi mới đến mã của người thêm |
| Giám đốc GA chỉ một người | Chủ dự án yêu cầu 27/11/2026: Giám đốc GA do Quản trị viên nền tảng tạo cùng GA (TENANT-2). Form mời / sửa người dùng không còn vai trò Giám đốc GA; API trả `403 director_by_platform` khi mời hoặc cấp vai trò này trong GA. Tài khoản đã là Giám đốc vẫn giữ vai trò khi được sửa |
| Giám đốc GA đứng đầu cây đại lý | 29/11/2026: khi Quản trị viên nền tảng tạo GA (TENANT-2) và nhập mã đại lý cho Giám đốc, Giám đốc vào cây đại lý ngay với hạng SUM, không có cấp trên, nên người đầu tiên được mời đã có quản lý trực tiếp là Giám đốc. Trước đó chỉ dữ liệu mẫu làm việc này. Migration `DirectorOnTree` thêm Giám đốc của các GA đã tạo trước mà chưa có trên cây |
| Vai trò | Giám đốc GA → Quản trị viên → Trưởng ban → Trưởng nhóm → Tư vấn viên. **Bỏ Marketing** (Quản trị viên nhận việc của Marketing). **Gộp Chủ GA vào Giám đốc GA** (mã `GAD`): quyền cao nhất. Quản trị viên nền tảng giữ nguyên |
| Mọi vai trò là nhân viên kinh doanh | Ai cũng có thể có khách riêng (lead, khách có hợp đồng) theo mã đại lý của mình, kể cả Quản trị viên |
| Thấy khách | Giám đốc: tất cả. Quản trị viên: tất cả nhưng chỉ phần mô tả. Trưởng ban, Trưởng nhóm, Tư vấn viên: **chỉ khách của mình**; quản lý tuyến xem số liệu báo cáo của tuyến, không xem khách của tuyến dưới |
| Số điện thoại khách | Chỉ **người phụ trách khách** và **Giám đốc** thấy; mọi người khác (kể cả Quản trị viên, người hỗ trợ) nhận số đã che từ API. Từ 29/11/2026 số bị che **không còn chữ số nào** (`**********`, cùng độ dài cho mọi số), thay cho cách cũ để lộ 4 số đầu và 3 số cuối (`0912***678`); áp dụng cho trang lead, trang khách, lịch sử đổi số và nhật ký. Dạng `0912***678` chỉ còn làm khóa ghép khách giữa CRM và file Success (IMP-32), không bao giờ trả ra ngoài |
| Bỏ khách | Lead 30 ngày không được chăm sóc (Giám đốc đổi số ngày trong Cài đặt GA), hoặc được đánh dấu Chốt xịt / Không quan tâm, rời người phụ trách về **kho chờ phân công**. Giám đốc và Quản trị viên thấy kho |
| Phân công | Giám đốc phân công có hiệu lực ngay. Quản trị viên, Trưởng ban, Trưởng nhóm phân công thành **yêu cầu chờ Giám đốc duyệt**; trong lúc chờ, khách vẫn ở chỗ cũ. Người nhận khách thấy số điện thoại từ khi phân công có hiệu lực |
| Quản trị viên bị hạn chế | Không sửa Cài đặt GA, Ma trận phân quyền, Cài đặt trợ lý AI; không xem Nhật ký, Tra cứu trò chuyện; không duyệt phân công |
| Phần 1 (xong 27/11/2026) | Migration `DropMarketingRole`: tài khoản Marketing thành Quản trị viên, quyền của Marketing trong ma trận gộp vào Quản trị viên. Migration `GaDirector`: tài khoản Chủ GA (`GA_HEAD`) thành Giám đốc GA (`GAD`); Giám đốc GA luôn có mọi quyền, thấy toàn GA, không còn trong ma trận; mã đại lý lúc đó không bắt buộc với Giám đốc GA (từ 29/11/2026 thì bắt buộc với mọi người, xem dòng "Mã đại lý bắt buộc với mọi người"); có mã thì nằm trong cây hạng SUM. Mã lỗi `last_ga_head` giữ tên, nghĩa là "GA phải còn ít nhất một Giám đốc GA đang hoạt động". Tài khoản Marketing cũ giờ là Quản trị viên nên phải cài xác thực hai lớp (USER-16) |
| Phần 2 (xong 27/11/2026) | Lead: Giám đốc và người có `leads.manage` (Quản trị viên) thấy mọi lead; người khác chỉ lead của mình (`AccessService.leadAgentCodes`). Khách hàng: Giám đốc và Quản trị viên thấy mọi khách; người khác chỉ khách mình phụ trách (`ClientsService.reach`). Số điện thoại lead và khách, lịch sử đổi số, và địa chỉ liên hệ của hợp đồng chỉ trả cho người phụ trách và Giám đốc (`seesPhoneOf`); tìm theo số chỉ ra khách mà người tìm thấy được số. Danh sách việc "của đội" chỉ còn cho Giám đốc. Chỉ Giám đốc thêm khách cho đại lý khác; người khác thêm cho chính mình. Báo cáo của quản lý tuyến vẫn tính cả tuyến (số liệu, không có khách) |
| Phần 3 (xong 27/11/2026) | Lead được đánh dấu Chốt xịt (`careStatus` DROPPED), Không quan tâm (`careStatus` hoặc `interest` NOT_INTERESTED), hoặc quá số ngày không liên hệ (`leadRules.abandonDays`, mặc định 30, tính từ lần liên hệ gần nhất hoặc lúc được giao; Giám đốc đổi trong Cài đặt GA) thì về **kho chờ phân công**: bỏ người phụ trách, ghi `released_at`, `released_from`, `release_reason` (migration `LeadRelease`), hủy mọi việc đang mở của lead, ghi lịch sử ("Về kho chờ phân công", người thay đổi để trống = "Hệ thống" khi do vòng quét hằng ngày) và audit `ASSIGN`. Vòng quét chạy cùng vòng thông báo buổi sáng (`RemindersService.morning`). Danh sách lead có tab "Khách bị bỏ" cho Giám đốc và Quản trị viên; trang lead ghi ngày, người phụ trách cũ và lý do. Giao lại thì xóa dấu "bị bỏ" và người mới thấy số điện thoại |
| Ngoại lệ phần 3 | Lead tự khai thác của tư vấn viên còn làm việc không về kho, kể cả khi bị đánh dấu Chốt xịt hay quá hạn chăm sóc (LEAD-9) | Chủ dự án xác nhận ngày 27/11/2026 |
| Chưa làm (phần 3) | Dòng của file 13_Leads đặt Chốt xịt / Không quan tâm chưa đưa lead về kho (chỉ thao tác trên ứng dụng và vòng quét); chưa có thông báo khi lead về kho | |
| Phần 4 (xong 27/11/2026) | Bảng `assignment_requests` (migration `AssignmentRequests`). Giám đốc phân công lead (`POST /leads/assign`) hay khách (`POST /clients/assign`) thì có hiệu lực ngay. Người khác có quyền phân công (Quản trị viên với `leads.manage`, quản lý tuyến với `leads.assign_line`, ai được cấp `clients.assign`) thì API tạo **yêu cầu chờ duyệt** (trả `{ assigned: 0, requested, requestId }`), khách ở nguyên chỗ cũ, Giám đốc nhận thông báo `ASSIGN_REQUESTED`. Không ai yêu cầu chuyển khách mình không thấy (quản lý tuyến chỉ chuyển được lead của chính mình). Trang "Duyệt phân công" (`/assignment-requests`): Giám đốc thấy mọi yêu cầu, Duyệt (áp dụng như Giám đốc tự giao: lịch sử, audit, thông báo người nhận) hoặc Từ chối kèm ghi chú; người gửi thấy yêu cầu của mình, rút được yêu cầu còn chờ, nhận thông báo `ASSIGN_DECIDED`. Trang không trả số điện thoại khách. Audit `assignment_request` khi gửi và khi xử lý |
| Rà soát 29/11/2026 | Quản trị viên được tính là có "sổ khách" ở mọi nơi (`hasClientBook` trong `common/rbac.ts`), khớp với danh sách khách: trang lead hiện khách hàng mà lead đã trở thành, trang sản phẩm hiện hợp đồng, Quản trị viên được nhắc tên (@) trong bình luận về khách, báo cáo "chi tiết hoạt động" hiện tên khách và nội dung Success. Số điện thoại vẫn bị che |
| Quản trị viên trên Cây đại lý | Chủ dự án quyết định 29/11/2026: Quản trị viên có mã đại lý nằm trên cây **hạng FC, ngay dưới Giám đốc GA** (quản lý chọn trên form bị bỏ qua; Giám đốc chưa có trên cây thì Quản trị viên đứng đầu nhánh). Nhờ vậy Quản trị viên tự thêm khách cho mình, được Giám đốc giao lead và khách, thấy số điện thoại khách của mình. Migration `AdminOnTree` đưa các Quản trị viên đã có mã lên cây |
| Mã đại lý bắt buộc với mọi người | Chủ dự án quyết định 29/11/2026 (mở rộng ROLE-2): **mọi vai trò trong GA** (Giám đốc GA, Quản trị viên, Trưởng ban, Trưởng nhóm, Tư vấn viên) phải có mã đại lý → `400 agent_code_required`. Mã đại lý là **mã kinh doanh** định danh nhân viên. Tạo GA ở trang nền tảng cũng bắt buộc mã cho Giám đốc. Tài khoản tạo trước chưa có mã vẫn dùng được, đến lần sửa tài khoản thì phải nhập mã |
| Khách và lead không phụ thuộc tài khoản | Lead và khách gắn với **mã đại lý**, không gắn với tài khoản người dùng. Nhân viên nghỉ thì tài khoản được lưu trữ (USER-9), không xóa; lead và khách vẫn còn nguyên dưới mã của họ, hiện ở "Người đã nghỉ" để Giám đốc giao lại. Chỉ lời mời chưa chấp nhận và chưa có lịch sử mới bị xóa hẳn (USER-14). Lưu ý USER-13: lưu trữ trả lại mã, người mới nhận lại mã đó sẽ nhận luôn khách còn đứng tên mã |
| Trợ lý AI | Chủ dự án quyết định 29/11/2026: Quản trị viên được dùng trợ lý AI mặc định (`ai.use`), như Trưởng ban, Trưởng nhóm, Tư vấn viên. Migration `AdminAiUse` thêm quyền này cho Quản trị viên trong ma trận phân quyền của các GA đã có; Giám đốc vẫn bỏ được ở Ma trận phân quyền. Cài đặt trợ lý AI vẫn chỉ Giám đốc |
| Ngoại lệ phần 4 | Tạo lead có chọn người phụ trách và file 13_Leads có cột TÊN TVV vẫn giao ngay, không qua duyệt: đây là việc chia lead mới hằng ngày của Quản trị viên. Chỉ việc chuyển lead hoặc khách đã có người phụ trách sang người khác mới chờ Giám đốc duyệt | Chủ dự án quyết định ngày 27/11/2026 |

## 2026-11-27: Nhóm "Dữ liệu" tách theo loại dữ liệu: Nhập lead, Nhập khách hàng, Nhập đại lý

Chủ dự án yêu cầu ngày 27/11/2026: thêm nhập khách hàng bằng Excel, định nghĩa rõ các chỗ nhập dữ liệu, và có nút nhập Excel ở danh sách khách hàng.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Thanh bên, nhóm Dữ liệu | **Nhập lead** (`/leads/import`, sheet 13_Leads), **Nhập khách hàng** (`/clients/import`), **Nhập đại lý** (`/agents/import`), **Lịch sử nhập** | Trước đây một màn "Nhập dữ liệu" nhận cả file Success, người dùng không biết đưa khách hàng vào đâu |
| Nhập khách hàng | Sheet 02_Clients, 03_Policies, 04_Policy_Products, 05_Applications của file Success. File mẫu `templates/CLIENTS.xlsx` chỉ có các sheet này | Cùng bộ máy nhập và kiểm tra như trước (xem trước rồi mới ghi, IMP-3); sheet khác trong file bị bỏ qua, không file nào sai sheet được ghi nhầm |
| Nhập đại lý | Sheet 01_Agents và 07_Activities (hoạt động của đại lý). File mẫu `templates/AGENTS.xlsx` | Nút "Nhập" ở Cây đại lý mở màn này |
| Danh sách khách hàng | Nút **"Nhập từ Excel"** cạnh "Thêm khách hàng", cho người có `imports.upload` | |
| File Success đủ sheet | Màn `/imports/new` vẫn còn, mở từ nút ở Lịch sử nhập | Một file Success đầy đủ vẫn nhập được một lần |

## 2026-11-27: Bỏ "Nhóm tuổi" của khách hàng (khác MAN-2, mục 19.3)

Chủ dự án yêu cầu ngày 27/11/2026: bỏ ô "Nhóm tuổi" ở cả backend và frontend.

| Điểm | Quyết định | Lý do / hệ quả |
|---|---|---|
| Dữ liệu | Migration `DropClientAgeBand` xóa cột `clients.age_band` | Không lấy lại được; `down` chỉ tạo lại cột trống. Sao lưu database staging trước khi "Promote to staging" |
| API và giao diện | Form thêm / sửa khách không còn ô Nhóm tuổi (gửi `ageBand` thì `400 invalid_input`); danh sách, trang khách, gợi ý liên kết lead, ô chọn người trong gia đình không còn hiện nhóm tuổi. Trang khách ghi "Ngày sinh" (ngày sinh đầy đủ, hoặc ngày-tháng khi chỉ có vậy) | Lịch sử thay đổi cũ vẫn hiện nhãn "Nhóm tuổi" |
| File Success 02_Clients | Bỏ cột `age_band` khỏi file mẫu và khỏi danh mục giá trị; file thật còn cột này thì cột bị bỏ qua | |
| Gợi ý lead thành khách (LEAD-32) | Điểm "cùng tuổi" (0,1) chỉ còn khi khách có ngày sinh đầy đủ (lệch không quá 3 tuổi); trước đây khách chỉ có nhóm tuổi cũng được tính | Gợi ý cho khách nhập từ Success (thường chỉ có ngày-tháng sinh) bớt một tiêu chí |

## 2026-11-29: Ô nhập liệu theo kiểu Ant Design; một mẫu chung cho mọi hộp thoại

Chủ dự án chọn 29/11/2026, sau khi xem các mẫu đặt cạnh nhau (trang xem thử, đã xóa).

| Điểm | Quyết định |
|---|---|
| Ô nhập (`Input`, `Textarea`, `Select`) | Theo ô nhập của Ant Design, dùng màu của app: viền xám nhạt, rê chuột viền xanh, khi chọn viền xanh và quầng xanh nhạt 2px, chữ gợi ý rất nhạt và không đổi khi chọn, ô bị khóa nền xám nhạt. Chiều cao giữ 36px (44px trên điện thoại) và góc bo 8px theo design hiện tại, khác 32px / 6px của Ant Design |
| Phần kèm trong ô | `Input` có thêm biểu tượng phía trước, chữ phía sau, nút xóa nhanh (hiện khi có chữ), đếm ký tự; ô mật khẩu tự có nút hiện / ẩn. Ô tìm kiếm của các danh sách dùng biểu tượng kính lúp và nút xóa nhanh này |
| Ô chọn đang ở lựa chọn trống | Chữ nhạt như chữ gợi ý ("Chọn ...", "Tất cả ...") |
| Bố cục và màu | Chủ dự án yêu cầu 29/11/2026, theo bố cục của Ant Design: header và thanh bên (sider) nền trắng, ngăn với nội dung bằng đường kẻ mảnh; vùng nội dung nền xám nhạt, mỗi khối của trang là một khung trắng bo góc (bộ lọc, danh sách, thông tin). Thay cho cách cũ: header, thanh bên và dải bộ lọc cùng màu xám, nội dung nền trắng. Thanh bên rộng 240px, mỗi dòng cao 44px |
| Bảng dữ liệu | Chủ dự án chọn 29/11/2026 kiểu bảng có khung của Ant Design: khung bo góc nhạt bao quanh bảng, tiêu đề nền xám rất nhạt, đường kẻ giữa mọi cột và mọi dòng, dòng cao hơn (cách trên dưới 12px), rê chuột thì dòng xám nhạt, dòng được tích chọn (danh sách lead, khách hàng) nền xanh nhạt. Bảng của một danh sách cuộn bên trong khung, và dải phân trang nằm trong cùng khung đó, ngay dưới các dòng, nền xám như hàng tiêu đề |
| Hộp thoại | Mọi hộp thoại dùng một mẫu: phần đầu (tiêu đề, mô tả), phần thân cuộn được, phần chân cố định; 4 cỡ sm / md / lg / xl. Form trong hộp thoại dùng `DialogForm` (một dòng lỗi giữ chỗ, nút Hủy rồi nút chính). Nút Hủy cùng một kiểu ở mọi hộp thoại |

## 2026-11-29: Nguồn gốc lead chỉ Giám đốc GA thêm (thay OPT-13 ngày 24/11/2026)

Chủ dự án yêu cầu 29/11/2026.

| Điểm | Quyết định |
|---|---|
| Form thêm / sửa lead | Ô "Nguồn gốc" chỉ chọn trong danh sách của GA; gõ chỉ để tìm, không thêm giá trị mới. API từ chối nguồn gốc không có trong danh sách hoặc đã ẩn (`400 unknown_option`), kể cả với Giám đốc |
| Ai thêm nguồn gốc | Chỉ Giám đốc GA, ở mục mới **"Nguồn gốc lead"** trên thanh bên (nhóm Thiết lập, `/lead-sources`); Quản trị viên xem. Trang "Danh mục" bỏ tab Nguồn gốc |
| Vẫn tự thêm | File lead (IMP-25) và form đăng ký công khai (CMP-4) vẫn ghi nguồn gốc mới vào danh sách như trước |
| GA mới | Danh sách nguồn gốc trống cho đến khi Giám đốc thêm; form lead báo "Giám đốc GA thêm nguồn gốc ở mục Nguồn gốc lead". Dữ liệu mẫu có sẵn 5 nguồn gốc (Facebook, Zalo, Giới thiệu, Hội thảo, Website) |

## 2026-11-29: Ẩn ô "Đồng ý liên hệ" trên ứng dụng

Chủ dự án yêu cầu 29/11/2026: form thêm lead, form sửa lead, trang lead và form tạo lead cho người thân không còn ô / dòng "Đồng ý liên hệ". Lead tạo trên ứng dụng lưu là chưa hỏi; sửa lead không đổi giá trị đã lưu. Form đăng ký công khai và file lead vẫn ghi giá trị này; lịch sử thay đổi cũ vẫn hiện.

## 2026-11-29: Bỏ code seed; dữ liệu demo chỉ nằm trong database Docker

Chủ dự án yêu cầu 29/11/2026: xóa các file seed khỏi source code (`backend/src/seed/`, lệnh `npm run seed`, `npm run seed:reset`, test `seed`). Dữ liệu demo chỉ còn trong database Docker của máy dev: GA `GA-TEST` với đủ vai trò, 44 lead, 60 khách hàng trên 45 hợp đồng, người thân, lịch sử chăm sóc, khách giới thiệu (nạp một lần ngày 29/11/2026 qua chính các dịch vụ của ứng dụng). Database mới chỉ có Quản trị nền tảng. Dữ liệu cố định của test tích hợp chuyển sang `backend/test/support/demo-data.ts` (chỉ test dùng).

## 2026-11-29: Người hỗ trợ qua yêu cầu, Giám đốc GA duyệt

Chủ dự án yêu cầu 29/11/2026: nhân viên không tự thêm người hỗ trợ và không tự rời hỗ trợ; mọi thay đổi đi qua trang **"Duyệt yêu cầu"** (trước là "Duyệt phân công"). Thay cho dòng "Ai thêm / bỏ" của mục "Người hỗ trợ" ngày 26/11/2026.

| Điểm | Quyết định |
|---|---|
| Ai thêm / bỏ | Chỉ **Giám đốc GA** và **Quản trị viên** thêm hoặc bỏ người hỗ trợ (`managesSupport`). Người được giao, người quản lý lead, quản lý tuyến không còn nút thêm; gọi API thì `403` |
| Yêu cầu người hỗ trợ | Người làm việc được trên lead bấm **"Yêu cầu hỗ trợ"**, ghi cần hỗ trợ gì (không bắt buộc, tối đa 500 ký tự) → yêu cầu `SUPPORT` báo cho Giám đốc GA và Quản trị viên. Họ bấm "Chọn người hỗ trợ" trên trang Duyệt yêu cầu, hoặc thêm thẳng ở trang lead; thêm người hỗ trợ là trả lời mọi yêu cầu đang chờ của lead đó (Đã duyệt, báo người gửi). Có thể từ chối kèm ghi chú. Một lead chỉ có một yêu cầu đang chờ: gửi lại trả về yêu cầu cũ; người gửi rút được |
| Xin rời hỗ trợ | Người hỗ trợ bấm **"Xin rời hỗ trợ"** → yêu cầu `LEAVE_SUPPORT` chỉ Giám đốc GA duyệt (Quản trị viên không duyệt loại này). Trong lúc chờ vẫn là người hỗ trợ như cũ; duyệt thì rời, lead hết hiện với người đó. Giám đốc GA tự rời được ngay |
| Dữ liệu | Bảng `assignment_requests` nhận thêm hai loại `SUPPORT`, `LEAVE_SUPPORT` và cột `reason`. Migration `LeaveSupportRequests1765641600000`. Audit `CREATE` / `UPDATE` `assignment_request` như yêu cầu phân công |
| API | `POST /leads/:id/support-requests {reason?}`; `DELETE /leads/:id/supporters/:userId` trả `200 {requested, requestId}` (trước là `204`); `POST /assignment-requests/:id/approve {userId}` với yêu cầu `SUPPORT`. `GET /leads/:id` trả thêm `canRequestSupport`, `supportRequest`, `leaveRequestId` |

## 2026-11-29: Góp ý của lead thành tab riêng, không nhắc tên (@)

Chủ dự án yêu cầu 29/11/2026: lead là khách của người được giao, nên phần "Góp ý" tách khỏi tab Thông tin thành tab **"Góp ý (n)"** trên trang lead, và ô góp ý **không còn nhắc tên (@)** cùng dòng hướng dẫn. Góp ý vẫn đến những người đang xem được lead và người được giao vẫn thấy nhãn "Góp ý mới" (CMT-1, CMT-3). Thông báo góp ý mở thẳng tab này (`/leads/:id?tab=comments`). Góp ý ở trang khách hàng giữ nguyên nhắc tên. API vẫn nhận `mentions` cho lead, nhưng chỉ nhận người xem được lead như trước.

## 2026-11-29: Tab "Đang hỗ trợ" trong danh sách lead

Chủ dự án báo 29/11/2026: được thêm làm người hỗ trợ nhưng lead không hiện trong danh sách của mình, chỉ mở được qua thông báo. Lý do: tab "Lead của tôi" chỉ lấy lead **được giao** cho mình, còn Tư vấn viên không có tab "Tất cả". Danh sách lead có thêm tab **"Đang hỗ trợ (n)"** cho mọi người (`GET /leads?supporting=1`, `GET /leads/counts` trả thêm `supporting`). "Lead của tôi" giữ nghĩa cũ.

## 2026-11-29: Bỏ "Bộ lọc đã lưu" (khác LEAD-38)

Chủ dự án yêu cầu 29/11/2026: bỏ hẳn phần lưu bộ lọc có tên của danh sách lead, cả giao diện lẫn API. Đã xóa `GET/POST /leads/filters`, `DELETE /leads/filters/:id`, mã lỗi `filter_exists`, `filter_limit` và bảng `saved_filters` (migration `DropSavedFilters1765728000000`, xóa luôn các bộ lọc đã lưu). Bộ lọc đang dùng vẫn nằm trên địa chỉ trang như trước, nên tải lại trang hay gửi đường dẫn vẫn giữ được.

## 2026-11-29: Dải bộ lọc của danh sách lead gọn lại

Chủ dự án yêu cầu 29/11/2026: trên dải lọc chỉ còn ô tìm tên / số điện thoại và Trạng thái; các bộ lọc còn lại (Nhu cầu, Giai đoạn, Nguồn gốc, Chiến dịch, Sản phẩm, Tỉnh / thành, Xã / phường, Người được giao, Từ ngày, Đến ngày) nằm trong nút **"Bộ lọc"**, nút ghi số bộ lọc đang bật. Thành phần dùng chung `MoreFilters` trong `components/ui.tsx`.

## 2026-11-29: Thanh tab kiểu gạch chân, trang lead sắp lại

Chủ dự án yêu cầu 29/11/2026, theo Ant Design:
- **Thanh tab** (mọi màn hình): một đường kẻ mảnh dưới cả thanh; tab đang chọn chữ xanh, có vạch xanh 2px dưới chữ; thay cho nền xanh nhạt quanh tab.
- **Trang lead**: nút **"Sửa thông tin lead"** nằm trên đầu trang, ngang tên lead và cạnh nút "Phân công" (Tư vấn viên chỉ thấy nút sửa). Tiêu đề từng phần ("Thông tin", "Cập nhật trạng thái", "Góp ý") nằm ngoài khung, khung chỉ chứa nội dung.

## 2026-11-29: Ghi chú là của riêng người phụ trách lead; tách khỏi Góp ý

Chủ dự án quyết định 29/11/2026: "Ghi chú" và "Góp ý" là hai nghiệp vụ khác nhau.
- **Ghi chú cá nhân** (ghi chú và ghi liên hệ Gọi điện / Zalo / Gặp mặt, NOTE-1..4): **chỉ người phụ trách lead** (người được giao) viết → người khác gọi API nhận `403 lead_not_yours`. **Chỉ người phụ trách, Giám đốc GA và Quản trị viên đọc**; người hỗ trợ và quản lý tuyến không nhận ghi chú từ API (`interactions` rỗng, lịch sử sửa / xóa ghi chú cũng ẩn). `GET /leads/:id` trả thêm `canNote`, `seesNotes`. Thay cho quyết định 26/11/2026 cho người hỗ trợ viết ghi chú.
- **Góp ý** (CMT) là kênh trao đổi của mọi người xem được lead, ở tab riêng.
- Giao diện: phần "Ghi chú cá nhân (n)" dạng sổ ghi chú (ô viết trên cùng, ghi chú mới nhất trước, mỗi mục ghi thời gian và loại liên hệ, chỉ ghi tên người viết khi khác người phụ trách). Giám đốc và Quản trị viên thấy dòng nhắc dùng tab Góp ý; người khác không thấy phần này.
- Báo cáo "chi tiết hoạt động" (R2): nội dung ghi chú liên hệ trên lead chỉ hiện với Giám đốc GA, Quản trị viên và chính tư vấn viên ghi nó; quản lý tuyến vẫn thấy dòng hoạt động (loại, thời gian, lead) nhưng không thấy nội dung.

## 2026-11-29: Tag kiểu Ant Design, có icon

Chủ dự án chọn 29/11/2026 (mẫu B trong các mẫu xem thử): mọi tag trạng thái có nền nhạt, viền cùng màu và icon trước chữ. Tag xám đậm hơn nền nội dung một bậc để thấy rõ trên nền xám. Icon theo nghĩa: Quá hạn (đồng hồ báo), Mới được giao (người +), Hỗ trợ (bắt tay), Góp ý mới (tin nhắn), Lead tự khai thác (người), giai đoạn (lá cờ), trạng thái chăm sóc và nhu cầu theo từng giá trị (giá trị GA tự thêm dùng chấm tròn), tín hiệu khách hàng (lịch, ví, đồng hồ cát, bánh sinh nhật, vòng tròn gạch), hạng khách hàng giữ icon riêng. Tag không nêu icon thì dùng icon theo màu (thông tin, đạt, cảnh báo, lỗi, nổi bật, trống).

## 2026-11-29: Bỏ D-Connect (khác CUS-2, MAN-2, tín hiệu NO_DCONNECT)

Chủ dự án quyết định 29/11/2026: ứng dụng độc lập, không lưu hay liên kết dữ liệu của ứng dụng bên ngoài. Bỏ hẳn "Sử dụng D-Connect" và "Thời gian đăng nhập D-Connect gần nhất": cột trong bảng `clients` (migration `DropDconnect1765814400000`, dữ liệu cũ xóa luôn), trường của API khách hàng (`usesDconnect`, `dconnectLastLoginAt`), hai cột của mẫu `02_Clients` (file Success còn hai cột này thì bị bỏ qua, không báo lỗi), dòng "D-Connect" ở trang khách hàng và tín hiệu chăm sóc `NO_DCONNECT`. Việc cần làm đã tạo từ tín hiệu này trước đây vẫn giữ nhãn.

## 2026-11-29: Đầu trang khách hàng: hạng cạnh tên, dấu đã đủ thông tin

Chủ dự án yêu cầu 29/11/2026: tag hạng nằm cùng hàng với tên khách. Khi khách đủ thông tin cơ bản (số điện thoại, ngày sinh hoặc ngày-tháng sinh, giới tính, tình trạng hôn nhân, hạng, có tư vấn viên phụ trách) thì cạnh tên có dấu tích xanh; rê chuột hoặc tab tới để xem tooltip liệt kê các thông tin đã đủ. Thiếu một mục thì không có dấu.

## 2026-11-29: Tag "Nhập tay" mất khi file Success đã ghi vào

Chủ dự án quyết định 29/11/2026: khách hàng và hợp đồng chỉ mang tag "Nhập tay" (và dòng "Do tư vấn viên nhập tay, chưa có trong file Success") khi được nhập tay **và chưa từng được file Success ghi vào**. Khi một lần nhập Success đã cập nhật bản ghi (`last_import_id`), API trả `manual: false`. Nguồn tạo (`origin = MANUAL`) vẫn giữ nguyên để xét quyền xóa hợp đồng (POL-7).

## 2026-11-29: Giám đốc GA và Quản trị viên mở danh sách khách là thấy tất cả

Chủ dự án báo 29/11/2026: Giám đốc không thấy khách của Tư vấn viên trong danh sách. Lý do: từ khi Giám đốc có mã đại lý (27/11/2026), bộ lọc "Khách hàng của" mặc định là "Khách hàng của tôi". Nay với Giám đốc GA và Quản trị viên (người thấy mọi khách), mặc định là **"Tất cả khách hàng"**; muốn xem khách của riêng mình thì chọn "Khách hàng của tôi" (`agents=MINE`). Người khác vẫn chỉ thấy khách của mình. Thay cho dòng "the director's own list is theirs" của quyết định 27/11/2026 (CUS-7).

## 2026-11-29: Biểu tượng cho giá trị danh mục lead

Chủ dự án yêu cầu 29/11/2026: mỗi giá trị trong danh mục lead (nguồn gốc, nhu cầu, trạng thái…) có thể gắn một biểu tượng chọn từ bộ cố định 24 biểu tượng, hiện cạnh tên. API **chỉ lưu tên biểu tượng** (cột `lead_options.icon`, ví dụ `share-2`), kiểm tra theo danh sách `OPTION_ICONS`; giao diện tự vẽ hình (`frontend/src/lib/optionIcons.tsx`, hai danh sách phải giữ giống nhau). Chỉ Giám đốc GA đổi được (`PATCH /lead-options/:id {icon}`, `null` để bỏ), có audit. Biểu tượng nguồn gốc hiện ở danh sách lead, trang lead, xem nhanh lead và trong ô chọn nguồn gốc. Migration `LeadOptionIcons1765900800000`.

## 2026-11-30: Bảng báo cáo theo mẫu bảng danh sách

Chủ dự án yêu cầu 30/11/2026: bảng báo cáo dùng cùng mẫu với các bảng danh sách. Dòng giải thích của báo cáo nằm **trên khung bảng**, không nằm trong khung. Dòng "Tổng cộng" chuyển thành chân bảng (`tfoot`), nền xám giống tiêu đề bảng và thanh phân trang, luôn hiện ở đáy khung khi cuộn các dòng; thanh cuộn dọc chạy giữa hàng tiêu đề và dòng tổng, khoảng trống cạnh thanh cuộn và dải thanh cuộn ngang dưới dòng tổng được tô cùng màu xám với hai hàng đó; hai hàng này đứng yên, không nhích 1 px khi bắt đầu hoặc hết cuộn; thanh cuộn ngang bắt đầu sau cột tên (cột đứng yên khi cuộn ngang), không chạy dưới chữ "Tổng cộng". Tên đại lý và tên cột hiện đầy đủ, không cắt "...": tên dài xuống dòng; mỗi cột tự rộng ra theo tên của nó để tên cột luôn nằm trên một dòng.

## 2026-11-30: Mọi bảng dùng Table của Ant Design

Chủ dự án quyết định 30/11/2026: thay toàn bộ bảng của ứng dụng bằng Table của Ant Design (antd 6.7.0), thay cho bảng tự viết (`.data-table`). Đây là ngoại lệ của quy tắc "dùng shadcn trước": các phần khác vẫn dùng shadcn/Radix.

- Mọi bảng đi qua một khung chung `DataTable` (`frontend/src/components/DataTable.tsx`): có viền, tiêu đề nền xám, kẻ giữa mọi cột và dòng. Cột tên cố định bên trái, cột thao tác cố định bên phải. Dòng "Tổng cộng" của báo cáo là dòng tổng của antd, luôn ở đáy bảng.
- Màu lấy từ token của giao diện đang chọn (`AntdTheme` trong `main.tsx`) và đổi theo khi người dùng đổi giao diện hoặc màu nhấn trong Cài đặt. Antd hiển thị tiếng Việt.
- Bảng danh sách vẫn lấp đầy khung, chỉ các dòng cuộn dưới hàng tiêu đề cố định. Thanh phân trang vẫn là `Pagination` của ứng dụng, nằm ngay dưới bảng. Bảng trong tab, mục chi tiết hay hộp thoại cao theo số dòng.
- Sắp xếp giữ cách cũ (không → giảm dần → tăng dần, lưu trong URL); chọn nhiều dòng dùng ô chọn của antd.
- Gói tải lớn thêm vì có antd; `CLAUDE.md` và skill `ga-crm-ui` đã cập nhật quy tắc.
- Danh sách khách hàng: cột "Khách hàng" và hàng tiêu đề cố định khi cuộn. Dấu xác minh (đủ thông tin cơ bản: số điện thoại, ngày sinh, giới tính, tình trạng hôn nhân, hạng, tư vấn viên phụ trách) hiện cạnh tên ngay trong danh sách, như trên trang khách hàng. API danh sách trả thêm `verified`, tính theo `hasBasicFacts` (`client-rules.ts`).

## 2026-11-30: Trang Sản phẩm dạng bảng

Chủ dự án yêu cầu 30/11/2026: trang Sản phẩm của GA đổi từ danh sách dòng sang bảng (`DataTable`). Các cột: tên sản phẩm (cố định bên trái, mở trang sản phẩm), mã, vai trò (Chính / Bổ trợ), nhóm quyền lợi, tuổi tham gia, bảo vệ đến tuổi, giới tính, thời gian chờ. Ngoài ô tìm kiếm có thêm bộ lọc theo vai trò và nhóm quyền lợi, lưu trong URL; vẫn lọc ngay trên trình duyệt vì danh mục nhỏ (TENANT-5).

## 2026-11-30: Giám đốc GA quản lý danh mục sản phẩm

Chủ dự án quyết định 30/11/2026: Giám đốc GA có cùng quyền với Quản trị nền tảng trên danh mục sản phẩm dùng chung: thêm, sửa, ẩn / hiện sản phẩm và nạp file 11_Products. Khác TENANT-5 (chỉ Platform Admin nạp).

- Danh mục vẫn dùng chung mọi GA, nên thay đổi của Giám đốc một GA hiện ra ở mọi GA.
- API: `/platform/products` nhận cả `GAD`; nhật ký kiểm toán ghi `tenant_id` của GA người sửa (Platform Admin vẫn là `null`).
- Giao diện: trang Sản phẩm có nút "Quản lý danh mục" cho Giám đốc, mở màn hình quản lý danh mục tại `/products/manage` (cùng màn hình của Quản trị nền tảng).
- Chủ dự án yêu cầu 03/12/2026: các nút thao tác chuyển từ góc tiêu đề trang xuống cuối thanh tìm kiếm, để người dùng thấy ngay. Trên điện thoại các nút xếp dọc, rộng hết dải.
- Chủ dự án quyết định 03/12/2026: màn hình quản lý danh mục tách khỏi trang Sản phẩm, thành mục "Danh mục sản phẩm" riêng trong nhóm "Thiết lập" của thanh bên, tại `/product-catalog`, chỉ Giám đốc GA thấy. Ở đó có "Nạp file 11_Products" và "Thêm sản phẩm", cùng sửa và ẩn / hiện. Đường dẫn cũ `/products/manage` chuyển sang địa chỉ mới. Trang Sản phẩm (dành cho kinh doanh) bỏ nút "Quản lý danh mục", chỉ giữ "Thêm sản phẩm" cho Giám đốc, mở form ngay tại trang. Danh mục vẫn dùng chung mọi GA; Quản trị nền tảng vẫn dùng `/platform/products`.
- Chủ dự án yêu cầu 03/12/2026: ô tìm kiếm trên thanh đầu trang (Ctrl K) có thêm nhóm "Thêm nhanh": thêm lead, khách hàng, việc cần làm, chiến dịch, đại lý, sản phẩm và danh mục sản phẩm. Mỗi người chỉ thấy thao tác mình được làm; chọn một thao tác thì mở màn hình đó với form thêm đã mở sẵn (`?create=1`), và màn hình vẫn tự kiểm tra quyền.

## 2026-11-30: Bố cục trang Nguồn gốc lead và Danh mục

Chủ dự án yêu cầu 30/11/2026: thiết kế lại trang Nguồn gốc lead (dùng chung bố cục với trang Danh mục).

- Ô thêm giá trị mới nằm trong dải công cụ phía trên bảng; bên phải dải ghi số giá trị và số đang hiện. Lỗi khi thêm hiện cùng dòng, không làm dải cao lên. Nút "Thêm nhiều" lên góc phải tiêu đề trang.
- Bảng: cột số thứ tự; biểu tượng đứng trước tên hiển thị trong cùng một cột; "Hiện trong ô chọn", "Tính là cơ hội", "Khóa sau khi chọn" dùng công tắc bật / tắt (shadcn Switch, thêm vào bộ component) thay ô tích; giá trị đã ẩn có chữ xám; nút xóa là biểu tượng thùng rác ở cột thao tác cố định bên phải.
- Trang Nguồn gốc lead bỏ đoạn giải thích thứ hai (trùng với mô tả dưới tiêu đề); trang Danh mục giữ lời giải thích của từng thẻ, đặt ngay trên bảng.

## 2026-11-30: Khoảng cách 12 px và nút của Ant Design

Chủ dự án yêu cầu 30/11/2026:

- Các khối của một trang (tiêu đề, thanh tab, dải bộ lọc, dòng ghi chú, thông báo, bảng) cách nhau đều 12 px. Thanh tab tự có 12 px bên dưới; thông báo "người nghỉ việc" không chiếm chỗ khi không có gì để báo; Trang chủ cũng dùng 12 px giữa các khối và giữa các thẻ.
- Mọi nút dùng Button của Ant Design (`Button` và `LinkButton` trong `ui.tsx`), một chiều cao cố định: 36 px từ 768 px, 44 px trên điện thoại (vùng chạm tối thiểu). Các loại nút cũ ánh xạ sang antd: chính → primary, phụ → default, nét đứt → dashed, ghost → nút chữ xanh, xóa → danger. Nút chỉ có biểu tượng là hình vuông. Liên kết trông như nút (nhập file, tải mẫu, mở trang) dùng `LinkButton`, vẫn mở được trong thẻ mới. Không đổ bóng.

## 2026-11-30: Thanh tìm kiếm chung trên header

Chủ dự án yêu cầu 30/11/2026: một ô tìm kiếm trên header (bấm vào hoặc Ctrl / ⌘ + K) tìm cùng lúc **chức năng** (các màn hình người đó được mở, so khớp không dấu) và **khách hàng / lead** (theo tên không dấu, số điện thoại, mã hợp đồng), kết quả hiện ngay khi gõ (chờ 150 ms sau phím cuối, từ 2 ký tự). Mỗi nhóm hiện tối đa 5 kết quả, có dòng "Xem tất cả" mở danh sách đã lọc; bấm hoặc Enter vào khách hàng / lead mở trang chi tiết. Không dùng Elasticsearch: tìm qua API danh sách sẵn có (`GET /clients?q=`, `GET /leads?q=`), nên phạm vi xem (CUS-8) và che số điện thoại (quy tắc 3) giữ nguyên.

## 2026-11-30: Panel chào mừng trên Trang chủ

Chủ dự án yêu cầu 30/11/2026: Trang chủ mở đầu bằng một panel chào người dùng trước phần Tổng quan: ngày hôm nay (giờ Việt Nam), lời chào theo buổi (sáng 4-11h, trưa 11-13h, chiều 13-18h, tối) kèm tên, một câu tóm tắt việc và lead mới hôm nay, và 4 ô số bấm được: việc hôm nay, việc quá hạn, lead mới, sinh nhật khách hôm nay (lấy từ `GET /today`, cùng dữ liệu với phần "Hôm nay"). Nền là màu `hero` của giao diện, không đổ bóng. Quản trị nền tảng chỉ thấy lời chào.

## 2026-11-30: Nhập dữ liệu: mỗi màn hình một việc, khớp với form nhập tay

Chủ dự án yêu cầu 30/11/2026: kiểm tra các file nhập có khớp với form nhập tay không, tách mỗi phần nhập một nhiệm vụ không trùng nhau, kiểm tra nghiệp vụ và chạy test kỹ. Thay cho dòng "File Success đủ sheet" của quyết định 27/11/2026.

| Mục | Quyết định |
|---|---|
| Màn hình | **Nhập lead** (`/leads/import`, chỉ một sheet 13_Leads; sheet tên 01_..07_ của Success không chọn được), **Nhập khách hàng** (`/clients/import`: 02_Clients, 03_Policies, 04_Policy_Products, 05_Applications), **Nhập đại lý** (`/agents/import`: chỉ 01_Agents), **Nhập hoạt động** (`/activities/import`, mới: chỉ 07_Activities). Bỏ màn nhập gộp `/imports/new` (chuyển về Lịch sử nhập) và mẫu `SUCCESS.xlsx`; có mẫu riêng `ACTIVITIES.xlsx` |
| API giữ ranh giới | `POST /imports` kiểu SUCCESS bắt buộc `scope` (`CLIENTS`, `AGENTS`, `ACTIVITIES`). Sheet thuộc phần khác trong cùng file được báo "không thuộc lần nhập này" (`other_scope`) và không bao giờ ghi. Cột `imports.scope` (migration `ImportScope1765987200000`); Lịch sử nhập có cột "Loại dữ liệu" |
| Thứ tự nhập | Vì đại lý và hợp đồng không còn đi cùng một lần nhập, cần nhập đại lý trước; hợp đồng nêu đại lý chưa có trên cây báo `agent_not_found` |
| Giới hạn khớp form | Độ dài tối đa trong file bằng form nhập tay: tên lead 200, email 254, giới tính 50, tên chiến dịch 200; tên khách 200; tình trạng hợp đồng 100, tên người được BH 200; tình trạng dòng sản phẩm 100; tên đại lý 200, SĐT 30, giới tính 50, mã văn phòng 50. Test so trực tiếp với `@MaxLength` của DTO (`templates.spec.ts`) |
| Ngày và số | Ngày sinh trong file (01_Agents, 02_Clients) theo cùng quy tắc form: từ 01/01/1900 tới hôm nay (`invalid_birth_date`). TUỔI của lead 0-120 (`invalid_age`). Ngày nghỉ của đại lý không trước ngày vào, ở cả form (API kiểm tra theo ngày đã lưu, lỗi `end_before_start`) và file |
| Dữ liệu khách hàng | Giới tính trong 02_Clients được chuẩn hóa (NAM, nu, Male… → Nam / Nữ); form sửa không gửi lại giá trị lạ không đổi. File có ngày sinh thì tự có ngày/tháng sinh (nhắc sinh nhật), như nhập tay |
| File sản phẩm 11_Products | Cột không có trong file thì giữ nguyên dữ liệu cũ (IMP-5); ô trống trong cột có mặt vẫn xóa giá trị |
| Lead từ file | Giao lead bằng file xóa dấu "bị trả về kho" như giao tay; đổi tỉnh thì bỏ xã cũ, tỉnh / sản phẩm không khớp thì bỏ mã cũ; file không còn đưa lead Chốt xịt trở lại (OPT-7) khi nhu cầu / trạng thái không đổi; ghi chú từ file mang mã tư vấn viên đang phụ trách; lựa chọn người phụ trách cho tên gõ trên Mac (NFD) được giữ |
| Lead gắn khách | Nhập khách hàng chuyển giai đoạn lead đã gắn (bỏ qua lead đã xóa) và ghi nhật ký UPDATE cho từng lead, cùng transaction |
| Bảo mật (quy tắc 3) | Lỗi và báo cáo lỗi của lần nhập lead che số điện thoại (`**********`) với người không phải người nhập hay Giám đốc GA (ví dụ Admin) |
| Lỗi đã sửa | Lô nhập lỗi không còn ghi lịch sử dòng sản phẩm; dòng 03 bị từ chối (ngoài phạm vi, sai đại lý, vượt 100%) không còn gán mã Success cho khách nhập tay của người khác, và chỉ dòng đại lý đầu tiên của hợp đồng được dùng (IMP-18) |

## 2026-11-30: Toast theo kiểu thông báo của Ant Design

Chủ dự án yêu cầu 30/11/2026: biểu tượng và nút đóng cố định, chữ dài không làm lệch. Toast nay là thẻ nền trắng (`canvas`), viền mảnh, một vạch 3 px màu theo loại (xanh lá thành công, xanh dương thông tin, vàng cảnh báo, đỏ lỗi) ở cạnh trái, biểu tượng cùng màu trong cột 20 px, chữ ở cột giữa tự xuống dòng (cả chuỗi không có dấu cách), nút đóng cố định ở góc trên bên phải. Không đổ bóng. Quy tắc bố cục nằm ở `frontend/src/lib/toastStyles.ts`, có test `frontend/test/toast-layout.test.ts`.

## 2026-11-30: Nền "đang chọn" theo màu nhấn

Chủ dự án báo 30/11/2026: đổi màu nhấn (ví dụ xanh lá) nhưng nền của tab đang chọn vẫn xanh dương. Nền nhạt của mục đang chọn (`band-blue`: tab đang chọn, nút phân đoạn đang bật, mục sidebar đang mở, dòng được chọn, toast thông tin…) nay là một sắc nhạt của màu nhấn trên nền trang (8% ở giao diện sáng, 16% ở giao diện tối), đặt cùng lúc với các màu nhấn khác trong `applyAppearance` (`lib/theme.ts`). Màu chữ nhấn được chỉnh để vẫn đạt tương phản 4.5 (7 với giao diện tương phản cao) trên nền này; `theme.test.ts` kiểm tra với mọi màu nhấn. Màu nhấn mặc định giữ nguyên màu đã thiết kế cho từng giao diện.

## 2026-11-30: Trợ lý AI cá nhân: bộ nhớ, gợi ý câu hỏi, tự động hóa

Chủ dự án yêu cầu 30/11/2026: trợ lý AI cá nhân trên LangChain, nhớ ngữ cảnh câu hỏi, gợi ý câu hỏi, tự học, tự động hóa, mỗi người có context riêng, quyền truy cập dữ liệu theo role. Thiết kế ở [research/tro-ly-ai-ca-nhan-langchain.md](research/tro-ly-ai-ca-nhan-langchain.md). Chưa có code; làm từ lát 7b.

| Mục | Quyết định |
|---|---|
| Bộ nhớ dài hạn (tự học) | Chỉ nhớ về **chính người dùng** (giọng văn, thói quen, mục tiêu), không nhớ dữ liệu khách / lead; điều về khách thì AI đề nghị ghi chú vào lead. Lưu trong bảng có RLS theo GA và theo người |
| Ai xem ký ức | Chỉ người dùng; Giám đốc GA không xem (như AI-7) |
| Đổi role | Không tự xóa ký ức. Người dùng tự xóa lịch sử chat và ký ức. AI luôn đọc dữ liệu theo role hiện tại; quy tắc cố định và system prompt nghiệp vụ giữ nguyên, ký ức không đổi quy tắc hay quyền |
| Gợi ý câu hỏi | Sau mỗi câu trả lời gợi ý tối đa 3 câu hỏi tiếp; bật mặc định, người dùng tắt được. Mới so với đặc tả (AI-1 chỉ có câu hỏi nhanh cố định) |
| Tự động hóa | Bản đầu có 4 việc: bản tin sáng, lead mới được giao, sinh nhật / kỷ niệm hợp đồng, tổng kết tuần. Mặc định tắt, từng người tự bật. Chạy với quyền của chính người đó; AI chỉ tạo thông báo và bản nháp, không tự ghi dữ liệu |
| DeepSeek | Không gửi dữ liệu CRM (lưu ở Trung Quốc, có thể dùng để huấn luyện); chỉ cho việc không có dữ liệu khách |
| Nơi xử lý dữ liệu | Chưa bắt buộc ở Việt Nam: làm trước với Gemini và Qwen (đã ẩn danh); hỏi GreenNode bằng văn bản, có cam kết thì thêm |
| Thu phí | Giai đoạn đầu trợ lý AI **miễn phí** cho nhân viên; khi nhiều nhân viên dùng mới làm thu phí và thanh toán ([viec-con-lai.md](viec-con-lai.md) mục 3b). Vẫn đo mức dùng và chi phí từ đầu |
| Quản trị viên | Có `ai.use`, chỉ công cụ hướng dẫn dùng app và kho kiến thức; không đọc lead / khách. Khác bảng 4.2 (Quản trị viên không có `ai.use`) |
| Thư viện | LangChain / LangGraph JS như AI-14, AI-25, ghim phiên bản. Không dùng `PostgresSaver` / `PostgresStore` của LangGraph (không có `tenant_id`, không chạy dưới RLS) và không dùng LangSmith (gửi dữ liệu ra nước ngoài) |

## 2026-11-30: Lát 7b-1: LangChain và tích hợp nhà cung cấp AI

Chủ dự án duyệt làm 7b-1 ngày 30/11/2026, theo thiết kế ở [research/tro-ly-ai-ca-nhan-langchain.md](research/tro-ly-ai-ca-nhan-langchain.md).

| Mục | Quyết định |
|---|---|
| Gói | `@langchain/core` 1.5.1, `@langchain/openai` 1.8.5, `@langchain/deepseek` 1.1.26, `@langchain/google` 0.2.17, ghim đúng phiên bản (các gói ra bản mới nhanh, bản vá có lúc đổi hành vi). `langchain` và `@langchain/langgraph` thêm ở 7b-2 khi dùng tới |
| Tích hợp từng nhà cung cấp | Gemini qua `ChatGoogle` (API gốc của Gemini, không qua endpoint tương thích OpenAI: API gốc trả đủ token cache và token suy luận, giữ "thought signature" giữa các vòng công cụ). DeepSeek qua `ChatDeepSeek`. Qwen qua `ChatOpenAI` với base URL tương thích (LangChain JS chưa có lớp Qwen chính thức). Mỗi lần gọi tạo mô hình mới, khóa của GA không sống lâu hơn request |
| Suy luận | Tầng FAST tắt suy luận (DeepSeek `thinking: disabled`, Qwen `enable_thinking: false`) hoặc để mức thấp nhất (Gemini 3 trở lên không tắt được, dùng `minimal`), vì token suy luận tính như token ra |
| Số token | Chuẩn hóa về `{vào, đọc cache, ghi cache, ra, suy luận}` (`ai-usage.ts`). Khi stream, đọc từ đúng chunk mang số token (`StreamUsage`), vì nối chunk bằng `concat` cộng dồn số token thô và làm DeepSeek đếm cache hai lần. Stream bị dừng trước chunk số token thì trả "không có", để bước sau ước tính và đánh dấu. Không bật cờ `streaming: true` của ChatOpenAI: khi đó nó tự ước tính token bằng bảng tiktoken tải từ internet |
| Tên mô hình gợi ý (AI-17) | Gemini `gemini-3.5-flash-lite` / `gemini-3.8-flash` / `gemini-3.1-pro-preview`; DeepSeek `deepseek-flash` / `deepseek-flash` / `deepseek-v4-pro` (`deepseek-v4-flash` đã bỏ); Qwen `qwen3.8-flash` / `qwen3.7-plus` / `qwen4-max`. GA đã lưu tên cũ thì giữ nguyên (màn hình đánh dấu ⚠ nếu nhà cung cấp không còn liệt kê) |
| Danh sách mô hình Qwen | Qwen không công bố `/models` trên endpoint tương thích; khi gặp 404 thì trả danh sách mô hình đã biết trong registry |
| Kiểm tra khóa (AI-16) | Đi qua đúng tích hợp LangChain mà trợ lý sẽ dùng, vẫn 5 token. Hết tiền (402 của DeepSeek / Gemini) báo `ai_key_invalid` ("không hợp lệ hoặc đã hết hạn") vì GA phải xử lý ở phía nhà cung cấp |
| DeepSeek | Registry đánh dấu `crmData: false` (quyết định 30/11/2026): không dữ liệu CRM, không công cụ CRM. Việc chặn thực hiện ở 7b-3 |
| Kiểm thử | `ai-chat-models.spec.ts` chạy từng tích hợp với một máy chủ giả trên máy, response theo tài liệu nhà cung cấp ngày 30/11/2026. **Cần thay bằng response thật** khi có khóa API thật |

## 2026-12-01: Thêm nhà cung cấp Anthropic Claude

Chủ dự án yêu cầu ngày 01/12/2026 để thử trợ lý bằng khóa API Claude của mình.

| Mục | Quyết định |
|---|---|
| Tích hợp | `@langchain/anthropic` 1.6.6 (ghim đúng phiên bản), bên dưới là SDK chính thức `@anthropic-ai/sdk` 1.14.0, gọi thẳng Messages API của Anthropic, không qua endpoint tương thích OpenAI. Biến `AI_PLATFORM_KEY_ANTHROPIC` cho khóa của nền tảng |
| Tên mô hình gợi ý (AI-17) | Nhanh `claude-haiku-5-5`, Cân bằng `claude-sonnet-5-5`, Chuyên sâu `claude-opus-5-5`. Danh sách sống đọc từ `/v1/models` của Anthropic (tiêu đề khóa riêng `x-api-key`, một trang tới 1000 mô hình) |
| Suy luận | Không gửi `temperature` / `top_p` (phiên bản API hiện hành từ chối) và không cấu hình `thinking` (Opus 5.5 không tắt được suy luận). Tầng Nhanh hạ `effort` xuống `low`, chỉ với mô hình nhận tham số này (Opus 4.5, mọi mô hình từ 4.6 và dòng 5); mô hình cũ hơn như Haiku 4.5 thì không gửi |
| Vòng công cụ | Claude từ chối lịch sử có lời gọi công cụ nếu request không khai báo công cụ, nên vòng cuối (bắt buộc trả lời, AI-23) giữ công cụ với `tool_choice: none` thay vì bỏ công cụ như nhà cung cấp khác |
| Từ chối | Claude có thể từ chối trả lời (lý do dừng `refusal`) mà không có chữ nào; khi đó báo lỗi `ai_provider_error` như nhà cung cấp gặp lỗi, không lưu câu trả lời rỗng. Chưa dùng tham số `fallbacks` (chuyển sang mô hình khác khi bị từ chối) vì LangChain 1.6.6 chưa đọc được khối `fallback` trong response |
| Lỗi (AI-16) | Hết tiền (400 "credit balance is too low") báo `ai_key_invalid`; 529 (Anthropic quá tải) báo `ai_rate_limited` |
| Dữ liệu CRM | `crmData: true` như Gemini và Qwen: dữ liệu khách vẫn chỉ đi dưới dạng đã ẩn danh (AI-19); API của Anthropic mặc định không dùng dữ liệu gửi qua API để huấn luyện. **Cần Product Owner xác nhận** trước khi dùng thật |
| Kiểm thử | `ai-chat-models.spec.ts` có máy chủ giả theo định dạng stream của Anthropic (sự kiện có tên, số token ở `message_start` và `message_delta`). Chưa chạy với khóa thật |

## 2026-11-30: Lát 7b-2: hội thoại với trợ lý AI

Chủ dự án duyệt làm 7b-2 ngày 30/11/2026.

| Mục | Quyết định |
|---|---|
| Bảng | `ai_conversations`, `ai_messages`, `ai_usage` (migration `AiConversations1766073600000`). Hội thoại và tin nhắn có RLS theo GA **và** một chính sách RESTRICTIVE theo người (`user_id = app_user()`, hàm mới đọc `app.user_id` của transaction): câu truy vấn quên lọc theo người vẫn không ra hội thoại của ai khác, Giám đốc GA cũng vậy (AI-7). Vai trò `crm_platform` không được cấp quyền trên hai bảng này. `ai_usage` chỉ có số token, không có nội dung, RLS theo GA để màn hình Sử dụng (AI-37) đọc được |
| Xóa | Xóa một hội thoại hoặc **toàn bộ lịch sử** của mình (route mới `DELETE /ai/conversations`, theo trả lời Q-M3) xóa hẳn nội dung tin nhắn; số token giữ trong `ai_usage` (AI-36). Có audit, không ghi nội dung |
| Trợ lý và màn hình | Chưa có bảng `ai_agents` (làm cùng màn hình quản trị trợ lý): `GET /ai/agents` trả trợ lý mặc định `ASSISTANT`. Hội thoại chỉ ở ngữ cảnh `GENERAL`; các ngữ cảnh lead / khách (AI-4) mở ở 7b-3 cùng công cụ đọc CRM, vì phải chứng minh người dùng thấy bản ghi đó (AI-5). Trợ lý / ngữ cảnh khác báo `ai_agent_unavailable` |
| Mô hình | Chưa có router (AI-10): mọi câu hỏi dùng tầng Cân bằng. Gửi kèm tối đa 20 lượt trước; tóm tắt hội thoại dài làm ở 7b-3 |
| Prompt | Quy tắc cố định 14.5 (tiếng Anh), một đoạn theo role (Giám đốc, BM, UM, FC, Quản trị viên) chỉ để AI cư xử đúng, không quyết định quyền, rồi ngày hôm nay giờ Việt Nam |
| Ẩn danh | `ai-pseudonymizer.ts`: token theo hội thoại (K, L, N, A, P) ổn định qua các lượt; câu người dùng gõ được thay tên đã biết (họ tên đầy đủ và hai chữ cuối), email → `[email]`, số điện thoại → `[sđt]`, dãy từ 9 chữ số → `[số]` trước khi gửi; tin nhắn lưu như người dùng gõ (AI-20). `stripHealth` bỏ câu nói về sức khỏe trong ghi chú, giữ tên sản phẩm (dùng ở 7b-3) |
| Stream | `POST /ai/conversations/{id}/messages` trả `text/event-stream` (`meta`, `delta`, `done`, `error`). Lỗi trước stream (404, `ai_disabled`) trả JSON. Người dùng bấm dừng hoặc đóng ngăn kéo thì hủy lời gọi nhà cung cấp; phần đã trả lời vẫn được lưu cùng số token (ước tính khi nhà cung cấp chưa kịp gửi số) |
| Hạn mức | `usedThisMonth` ở cài đặt AI nay đếm token vào + ra của tháng (giờ Việt Nam). Chặn khi vượt hạn mức (`ai_budget_exceeded`) làm ở 7b-3 |
| Giao diện | Chủ dự án yêu cầu 30/11/2026: **bong bóng chat tròn cố định ở góc dưới bên phải**, hiện trên mọi trang cho người có `ai.use` (đúng AI-3). Nền màu chính, viền màu nền, không bóng đổ (khác AI-8 "bóng đổ rõ" vì design system không dùng bóng đổ); hình tròn theo yêu cầu, khác quy tắc không bo tròn. Bong bóng đặt cao 80 px so với đáy để không che nút phân trang của các danh sách, ẩn khi ngăn kéo mở. Ngăn kéo bên phải (toàn màn hình trên điện thoại), mở trên URL `?ai=new` / `?ai=<id>`; câu trả lời hiện markdown ngắn (`react-markdown`, không link, không ảnh, không HTML), token đổi thành tên (AI-20) |

## 2026-11-30: Lát 7b-3: trợ lý đọc CRM theo role

Chủ dự án duyệt làm 7b-3 ngày 30/11/2026.

| Mục | Quyết định |
|---|---|
| Router (AI-10) | Mô hình router của GA trả **một từ** (CHAT, LOOKUP, KNOWLEDGE, ANALYSIS, PLANNING, CREATIVE) thay cho output cấu trúc, vì nhà cung cấp nào cũng làm được (DeepSeek không có json_schema). Lỗi, không có khóa hoặc trả từ khác thì dùng quy tắc từ khóa tiếng Việt bỏ dấu; câu không khớp quy tắc nào coi là PLANNING. Nút câu hỏi nhanh gửi kèm loại việc thì bỏ qua router. Loại việc chọn tầng theo bảng AI-9; CHAT không có công cụ |
| Công cụ (AI-23) | `my_day`, `list_leads`, `get_lead`, `list_clients`, `get_client`, chỉ đọc, gọi đúng service của màn hình với Actor của người hỏi (phạm vi, che số điện thoại như màn hình). Kết quả dựng từng trường: người và hợp đồng thành token, không bao giờ có số điện thoại, email, địa chỉ, ngày sinh (thay bằng tuổi); ghi chú và góp ý qua bộ ẩn danh và bỏ câu về sức khỏe. Chỉ Giám đốc GA, BM, UM, FC có công cụ; công cụ khách hàng chỉ cho người có sổ khách. Tối đa 4 vòng công cụ, vòng sau phải trả lời. Input sai (Zod) hay token lạ trả lỗi cho mô hình, không cho người dùng (AI-24). `create_task_draft` để lát 7f (bản nháp) |
| Đọc chi tiết | `LeadsService.detail` có tùy chọn không đánh dấu "đã xem" (AI đọc không phải người phụ trách mở lead); `ClientsService.detail` có tùy chọn không ghi `VIEW_CLIENT` vì AI ghi `AI_READ` thay |
| AI_READ (AI-6) | Hành động audit mới `AI_READ`, ghi trong cùng transaction với câu trả lời: một sự kiện cho mỗi lead / khách được đọc chi tiết (kèm id), một sự kiện cho mỗi lần đọc danh sách (kèm loại danh sách và số dòng). `meta` có id hội thoại và trợ lý, không có nội dung. Trang Nhật ký có nhãn "Trợ lý AI đọc dữ liệu" |
| Ngữ cảnh màn hình (AI-4, AI-5) | Bong bóng mở trợ lý theo trang đang xem: chi tiết lead → `LEAD`, chi tiết khách → `CLIENT`, danh sách lead / khách → `LEAD_LIST` / `CLIENT_LIST`, chỗ khác → `GENERAL`. Hội thoại lead / khách chỉ tạo được và chỉ hỏi tiếp được khi người dùng còn thấy bản ghi (404 nếu lead đã chuyển cho người khác). Dữ liệu của lead / khách đang mở được đọc lại mỗi lượt và đặt trong system prompt. "Trò chuyện trước" lọc theo đúng màn hình. Quản trị viên luôn ở `GENERAL` |
| Hạn mức (AI-13) | Hỏi khi GA đã dùng hết hạn mức tháng (của GA, không vượt mức gói) bị từ chối `429 ai_budget_exceeded` trước khi stream. Mỗi lần gọi mô hình (router, từng vòng trả lời, tóm tắt) ghi một dòng `ai_usage` |
| Hội thoại dài | Gửi nguyên văn 10 lượt gần nhất; phần cũ hơn được tóm tắt (tầng Nhanh, tối đa 200 chữ, giữ token) vào `ai_conversations.summary` mỗi khi có thêm 10 tin nhắn rời khỏi cửa sổ (migration `AiSummaries1766160000000`) |
| DeepSeek | Gateway không gửi dữ liệu CRM và không gắn công cụ khi mô hình của tầng thuộc nhà cung cấp `crmData: false`; prompt nói rõ không có dữ liệu CRM |
| Giao diện | Dòng "Trợ lý đang xem: …", dòng trạng thái khi AI dùng công cụ ("Đang xem danh sách lead…"), dòng phụ "{loại việc} · {mô hình}" dưới câu trả lời (AI-8) |

## 2026-11-30: Lát 7b-4: câu hỏi nhanh, gợi ý câu hỏi tiếp theo, 👍 / 👎

Chủ dự án duyệt làm 7b-4 ngày 30/11/2026.

| Mục | Quyết định |
|---|---|
| Câu hỏi nhanh (AI-1) | Trước câu hỏi đầu của một cuộc trò chuyện, ngăn kéo hiện 2-3 câu hỏi mặc định theo màn hình (lead, khách, danh sách) và, ở màn hình chung, theo role (Giám đốc GA, quản lý tuyến, tư vấn viên, Quản trị viên). Mỗi câu mang sẵn loại việc nên bỏ qua router. Câu hỏi nằm trong `vi.json` (`assistant.quick.*`), bảng ở `frontend/src/lib/aiQuickPrompts.ts`. Khi có màn hình quản trị trợ lý, câu hỏi nhanh do Giám đốc GA viết sẽ thay bộ mặc định |
| Gợi ý câu hỏi tiếp theo | Sau mỗi câu trả lời (trừ loại Trò chuyện), mô hình tầng Nhanh đọc câu hỏi và câu trả lời vừa rồi (đã ẩn danh) và gợi ý tối đa 3 câu hỏi kèm loại việc, gửi về bằng sự kiện SSE `suggestions`. Mô hình trả JSON dạng chữ (không dùng output cấu trúc, vì không phải nhà cung cấp nào cũng có); trả sai thì không gợi ý. Mỗi lần gọi ghi một dòng `ai_usage` loại `SUGGESTIONS`. Nếu mô hình tầng Nhanh thuộc nhà cung cấp không được nhận dữ liệu CRM (DeepSeek) và câu trả lời có dữ liệu CRM thì không gợi ý. Gợi ý chỉ hiện ngay sau câu trả lời, không lưu |
| Bật / tắt gợi ý | Mặc định bật; mỗi người tắt ở "Trò chuyện trước" trong ngăn kéo. Lưu trong bảng `ai_preferences` (RLS theo GA và theo người), route `GET / PUT /ai/preferences`, có audit |
| 👍 / 👎 | Dưới mỗi câu trả lời đã lưu. 👎 hỏi lý do từ danh sách cố định (Sai thông tin, Không hữu ích, Dài quá, Lý do khác), **không có ô nhập tự do** để không lọt dữ liệu cá nhân. Bấm lại để bỏ. Lưu ở `ai_messages.feedback`, `feedback_reason` (migration `AiFeedback1766246400000`), route `PUT /ai/conversations/{id}/messages/{messageId}/feedback`, có audit. Chỉ người sở hữu cuộc trò chuyện đánh giá được. Dùng cho bộ câu hỏi đánh giá (AI-39) và việc tự học ở lát 7e |

## 2026-11-30: Lát 7b-5: database tự giữ AI trong phạm vi người hỏi

Chủ dự án duyệt làm 7b-5 ngày 30/11/2026 (lớp 3 trong [research/ai-va-goi-thue-bao.md](research/ai-va-goi-thue-bao.md), mục 3.4.c).

| Mục | Quyết định |
|---|---|
| Role `crm_ai` | Không đăng nhập, không BYPASSRLS. `crm_app` được chuyển sang nó (`GRANT ... WITH INHERIT FALSE, SET TRUE`): **không kế thừa**, vì chính sách gắn cho một role áp cho mọi role kế thừa nó; lần thử đầu kế thừa làm chính sách của AI chặn cả việc tạo lead của API (đã sửa trước khi commit). Migration `AiReaderRole1766332800000` tạo role nếu cụm chưa có; `infra/postgres/init/01-roles.sh` tạo cho volume mới. Trên database được quản lý, tài khoản chạy migration cần quyền tạo role |
| Cột được đọc | `crm_ai` chỉ được SELECT các cột quyết định phạm vi: `leads (id, tenant_id, assigned_agent_code, deleted_at, erased_at)`, `lead_supporters (tenant_id, lead_id, user_id)`, `clients (id, tenant_id, visible_agent_codes)`. Không đọc được tên, số điện thoại, email, ngày sinh, địa chỉ, không đọc được hội thoại AI, không ghi được gì (giao dịch chỉ đọc, không có quyền ghi) |
| Phạm vi | Chính sách RESTRICTIVE chỉ cho `crm_ai`, cộng với chính sách theo GA: lead trong phạm vi người hỏi (Giám đốc GA hoặc `leads.manage`: cả GA; còn lại: mã đại lý của mình) hoặc lead họ hỗ trợ, bỏ lead đã xóa; khách họ phụ trách (Giám đốc GA: cả GA; quản lý tuyến không thấy khách của tuyến). Phạm vi do API đặt vào giao dịch (`app.ai_*`) từ phiên, như `app.tenant_id` |
| Cách dùng | `AiDb` (`backend/src/modules/ai/ai-db.ts`): mọi lead / khách mà công cụ AI sắp đọc đi qua `AiDb.leads` / `AiDb.clients` trước; danh sách được lọc lại theo kết quả đó. Nếu service có lỗi lọc, AI vẫn chỉ thấy bản ghi trong phạm vi (có test giả lập lỗi này). Dữ liệu chi tiết vẫn đọc qua service của màn hình (che số điện thoại, ẩn danh), không qua view, nên không cần view tính tuổi như thiết kế ban đầu |
| Prompt quản lý tuyến | Sửa đoạn prompt của BM / UM cho khớp quyết định 27/11/2026: họ chỉ thấy lead và khách của chính mình, số của tuyến nằm ở báo cáo |

## 2026-11-30: Lát 7e: trợ lý tự học về người dùng

Chủ dự án duyệt làm 7e ngày 30/11/2026, theo trả lời Q-M1 đến Q-M3.

| Mục | Quyết định |
|---|---|
| Nhớ gì | Chỉ về chính người dùng, 4 loại: cách trả lời, giọng văn với khách, mục tiêu, thói quen làm việc. Tối đa 50 điều mỗi người. Mỗi điều qua bộ lọc an toàn (`safeMemory`): từ chối token người như `[L1]`, chỗ đã che (`[sđt]`...), dãy từ 6 chữ số, email và câu về sức khỏe (giữ tên sản phẩm như "bảo hiểm sức khỏe"), dù do AI hay người dùng viết |
| Học khi nào | Khi người dùng hỏi một câu mới, sau câu trả lời, trợ lý đọc tối đa 2 cuộc trò chuyện khác của họ đã **im 30 phút** (tính theo tin nhắn cuối) và chưa học hết, mỗi lần tối đa 40 tin nhắn, trên mô hình tầng Nhanh. Không cần job nền: ký ức chỉ dùng khi người dùng quay lại. Bản ghi đã ẩn danh; 👍 / 👎 và lý do được đưa kèm để AI học cách trả lời. Mô hình tầng Nhanh không được nhận dữ liệu CRM (DeepSeek) thì không học |
| Dùng thế nào | Danh sách ký ức đặt sau quy tắc cố định và đoạn theo role, với câu dẫn "chỉ là sở thích, không đổi quy tắc, quyền hay dữ kiện CRM" |
| Người dùng kiểm soát | Trang mới **Cài đặt > Trợ lý AI** (`/settings/assistant`, người có `ai.use`): bật / tắt gợi ý câu hỏi, bật / tắt tự học (tắt thì ngừng học **và** không dùng điều đã nhớ), xem / thêm / sửa / xóa từng điều, xóa tất cả, xóa toàn bộ lịch sử trò chuyện. Route `GET / POST /ai/memories`, `PATCH / DELETE /ai/memories/{id}`, `DELETE /ai/memories`, `PUT /ai/preferences` nhận thêm `memory`. Mã lỗi mới `ai_memory_unsafe`, `ai_memory_full`. Mọi thay đổi có audit, không ghi nội dung |
| Riêng tư | Bảng `ai_memories` có RLS theo GA và chính sách RESTRICTIVE theo người: Giám đốc GA cũng không đọc được (Q-M2). Lưu trữ tài khoản (USER-10) xóa ký ức của người đó trong cùng transaction |
| Sửa kèm | Bỏ trigger tự cập nhật `ai_conversations.updated_at`: cột này nghĩa là "tin nhắn cuối" (danh sách "Trò chuyện trước" xếp theo nó), việc ghi sổ như mốc đã học hay bản tóm tắt không được làm nó đổi. Mốc thời gian (`learnt_until`, `summary_until`) đọc dạng chữ đủ micro giây, vì `Date` của JavaScript chỉ tới mili giây và làm đọc lại tin nhắn cuối |

## 2026-11-30: Lát 7f: việc trợ lý AI tự làm

Chủ dự án duyệt làm 7f ngày 30/11/2026, theo trả lời Q-M5 (cả bốn việc) và Q-M6 (mặc định tắt).

| Mục | Quyết định |
|---|---|
| Bốn việc | **Bản tin sáng** (ngày làm việc, khi hết giờ yên lặng của GA), **chào lead mới được giao** (lead giao trong 2 giờ gần nhất; bật công tắc không làm lại lead cũ), **lời chúc khách** (sinh nhật hôm nay, ngày kỷ niệm hợp đồng mà người đó đang phục vụ), **tổng kết tuần** (thứ Sáu từ 17:00). Không chạy trong giờ yên lặng (NTF-3) |
| Ai dùng | Mỗi người tự bật ở Cài đặt > Trợ lý AI (bảng `ai_automations`, route `GET / PUT /ai/automations`, có audit). Chỉ Giám đốc GA, BM, UM, FC; Quản trị viên bị từ chối `ai_agent_unavailable` vì trợ lý của họ không đọc dữ liệu CRM. Chỉ người đang hoạt động, có `ai.use`, GA đang bật AI và còn hạn mức |
| Cách chạy | Vòng mỗi phút trong tiến trình API (`AiAutomationService`, có khóa `job_locks` riêng như vòng nhắc việc; tắt khi test, test gọi `tick(now)`). Mỗi lần chạy là một **cuộc trò chuyện bình thường của chính người đó**, hỏi bằng câu cố định có sẵn loại việc (không qua router), với quyền của họ, ở đúng ngữ cảnh (lead / khách / chung): vẫn ẩn danh, `AI_READ`, đếm token, riêng tư như mọi hội thoại. Mỗi lần chạy được "giữ chỗ" một lần (`notice_keys`), nên vòng sau hay máy thứ hai không chạy lại. Tối đa 5 lần mỗi loại mỗi người mỗi vòng |
| AI không tự ghi | Trợ lý chỉ soạn sẵn; không gửi tin, không sửa dữ liệu. Xong thì gửi thông báo loại mới `AI_AUTOMATION` (tắt được ở Cài đặt > Thông báo), bấm vào mở đúng trang kèm cuộc trò chuyện (`?ai=`) |
| Nhà cung cấp | Việc cần dữ liệu CRM không chạy khi mô hình của tầng tương ứng thuộc nhà cung cấp không được nhận dữ liệu CRM (DeepSeek) |
| Chưa có | Tổng kết tuần của quản lý tuyến chỉ có số của chính họ, vì trợ lý chưa có công cụ đọc báo cáo của tuyến; bản nháp việc cần làm (`create_task_draft`) chưa làm. Khi có BullMQ (hạ tầng giai đoạn 3) nên chuyển vòng này sang worker |

## 2026-11-30: Giao diện khung chat trợ lý AI

Chủ dự án yêu cầu làm lại giao diện khung chat ngày 30/11/2026 (`frontend/src/components/AiAssistant.tsx`). Chỉ đổi giao diện; URL `?ai=`, ngữ cảnh màn hình, stream, 👍 / 👎 và các API giữ nguyên.

| Mục | Quyết định |
|---|---|
| Khung | Trên màn hình từ 640 px, khung chat là **cửa sổ nổi ở góc dưới bên phải**, cách mép phải và mép dưới 16 px, bo góc, có viền như khung thông báo (`SidePanel`), rộng 480 px, **cao tối đa 720 px** (màn hình thấp hơn thì cách mép trên 16 px), không chạy hết chiều cao màn hình (chủ dự án yêu cầu 01/12/2026); đầu khung trên dải xám. Điện thoại vẫn toàn màn hình. Mở / đóng 200 ms |
| Đầu khung | Dải màu thương hiệu (`hero`, đổi theo màu nhấn) với hai vòng tròn mờ như khung chào ở trang chủ; biểu tượng trợ lý, "Trợ lý AI" và tên cuộc trò chuyện đang mở; các nút Lịch sử / Cuộc trò chuyện mới / Đóng màu chữ trên dải (chủ dự án yêu cầu "đầy đặn hơn" 01/12/2026) |
| Lúc chưa hỏi | Dải màu thương hiệu kéo dài xuống với lời chào "Tôi có thể giúp gì cho bạn?" và câu giới thiệu; các câu hỏi nhanh nằm trong một thẻ trắng đè lên mép dưới của dải, mỗi câu có ô biểu tượng theo loại việc (tra cứu, phân tích, lên kế hoạch, soạn nội dung, kiến thức), tên loại việc và mũi tên |
| Tin nhắn | Nền khung chat màu xám nền (`chrome`). Câu hỏi của người dùng là bong bóng màu thương hiệu bên phải; câu trả lời nằm trong thẻ trắng có viền, biểu tượng trợ lý tròn bên trái; 👍 / 👎 và dòng "{loại việc} · {mô hình}" chung một hàng dưới thẻ. Gợi ý câu hỏi tiếp theo là nút nền trắng, không hiện ở cuộc trò chuyện mới. "Trò chuyện trước": công tắc gợi ý và danh sách hội thoại đều trong thẻ trắng |
| Ô nhập | Như ô nhập của các app chat khác: một khung bo góc **nền xám khi nghỉ, chuyển nền trắng với viền màu nhấn khi đang gõ**; bấm vào bất cứ đâu trong khung là gõ được. Gợi ý ngắn "Hỏi trợ lý bất cứ điều gì…"; cách gửi (Enter, Shift + Enter xuống dòng) nằm trong chú thích của nút gửi và cho trình đọc màn hình, không in thành chữ. Ô chữ bắt đầu một dòng và cao dần tới khoảng 6 dòng. Hàng dưới trong khung: ngữ cảnh (biểu tượng con mắt + tên màn hình, đọc đủ "Trợ lý đang xem: …" cho trình đọc màn hình), bộ đếm ký tự chỉ hiện khi gần giới hạn 4000, rồi nút gửi / dừng. Trên máy tính có chuột, mở khung chat là con trỏ vào ngay ô nhập; trên điện thoại không, để bàn phím không tự bật (chủ dự án yêu cầu 01/12/2026) |
| Câu hỏi nhanh theo nghiệp vụ | Chủ dự án yêu cầu 01/12/2026: câu hỏi nhanh mặc định (khi GA chưa tự viết, AI-1, tối đa 8) thêm các câu bán hàng: FC "Lead nào có cơ hội chốt đơn cao nhất?", "Khách nào cần được quan tâm nhiều hơn?", "Khách nào có nhiều cơ hội chăm sóc nhất?"; BM / UM "Lead nào trong tuyến có cơ hội chốt cao nhất?", "Ai trong tuyến cần tôi hỗ trợ chốt đơn?" (câu về khách chỉ là sổ khách của chính họ, vì quản lý tuyến không xem khách của tuyến); Giám đốc GA "Lead nào của GA có cơ hội chốt cao nhất?" và hai câu về khách; trang lead "Lead này có cơ hội chốt đơn cao không?"; trang khách "Lên kế hoạch chăm sóc khách này tháng này"; danh sách khách thêm "Khách nào có thể tư vấn thêm hợp đồng mới?". Mỗi màn hình 3 đến 6 câu (`frontend/src/lib/aiQuickPrompts.ts`). Quản trị viên giữ hai câu hướng dẫn vì trợ lý của họ không đọc dữ liệu CRM. "Cơ hội chốt" là AI tự đánh giá từ dữ liệu lead nó đọc được, chưa có điểm số nào trong hệ thống |
| Khác AI-8 | **Bỏ chân trang** (ghi chú quyền riêng tư và câu "AI có thể sai. Kiểm tra lại trước khi tư vấn cho khách hàng.") và bỏ dòng chữ "Trợ lý đang xem: …" phía trên ô nhập, theo yêu cầu của chủ dự án. Ngữ cảnh vẫn hiện bằng nhãn trong ô nhập; "chỉ mình bạn xem được" vẫn có trong lời chào lúc chưa hỏi. Câu cảnh báo "AI có thể sai" hiện không còn hiện ở đâu; khóa `assistant.footer` trong `vi.json` vẫn giữ để dùng lại nếu cần |

## 2026-12-01: Bố cục trang cài đặt Trợ lý AI (`/ai`)

Chủ dự án yêu cầu làm lại bố cục trang "Trợ lý AI" (Thiết lập) ngày 01/12/2026 (`frontend/src/pages/AiAdminPage.tsx`). Chỉ đổi giao diện; dữ liệu, form, nút Lưu và các API giữ nguyên.

| Mục | Quyết định |
|---|---|
| Khung trang | Bỏ một thẻ dài duy nhất (thẻ cũ còn lồng hai lớp lề). Mỗi phần là một khung trắng riêng (`Panel`) trên nền xám, cách nhau 12 px. Từ 1280 px chia hai cột: cột chính "Nhà cung cấp và khóa API" rồi "Mô hình theo tầng"; cột phụ 352 px "Trạng thái" rồi "Hạn mức". Dưới 1280 px các khung xếp chồng, cột phụ lên trước |
| Nhà cung cấp | Mỗi nhà cung cấp một thẻ trong lưới tự chia cột (mỗi thẻ rộng ít nhất 256 px), nên nhà cung cấp thứ tư (Anthropic Claude) hay thứ năm từ API chỉ thêm một thẻ. Thẻ có ô chữ cái đầu của tên (không dùng logo), tên, nhãn trạng thái khóa, dòng ghi chú, và hàng nút Nhập / Đổi khóa, Kiểm tra, Xóa khóa. Nút "Nhập khóa" là nút phụ để chỉ nút Lưu là nút chính của trang |
| Mô hình theo tầng | Mỗi tầng (Nhanh, Cân bằng, Chuyên sâu, Bộ định tuyến) một hàng: biểu tượng, tên và mô tả tầng, rồi hai ô "Nhà cung cấp" và "Mô hình". Cột co theo **chiều rộng của chính khung** (container query), không theo cửa sổ, và được phép co về 0, nên tên mô hình hay gợi ý dài không còn tràn ra ngoài khung ở 1280 px. Khung rộng thì tên tầng nằm cột trái; khung hẹp thì tên tầng ở trên, hai ô cạnh nhau; điện thoại thì xếp chồng |
| Trạng thái | Công tắc (thay ô tích) "Bật trợ lý AI cho GA" trong một khung viền, dưới là số nhà cung cấp sẵn sàng ("1/4") và thời điểm lưu lần cuối |
| Hạn mức | Số token đã dùng tháng này cỡ chữ lớn; nếu có hạn mức thì thêm thanh đã dùng / hạn mức và dòng "x% hạn mức y token" (thanh đỏ khi hết hạn mức), hạn mức 0 thì ghi "Không giới hạn". Ghi chú về hạn mức đặt trên ô nhập, đọc được trọn vẹn, vì cột phụ hẹp sẽ cắt ghi chú một dòng dưới ô |

## 2026-12-01: Làm lại thiết kế kiến trúc backend

Chủ dự án yêu cầu: bỏ thiết kế cũ, tách các file service lớn, định nghĩa rõ từng loại file, mỗi module có thư mục nghiệp vụ và thư mục test riêng, nhất quán để bảo trì lâu dài.

| Nội dung | Quyết định | Ghi chú |
|---|---|---|
| Tài liệu | [kien-truc-backend.md](kien-truc-backend.md) là định nghĩa duy nhất về cấu trúc code của `backend/` | Thay bản đánh giá thời MongoDB cùng tên (còn trong lịch sử git), sơ đồ backend ở mục 10 của `thiet-ke-he-thong.md`, và dòng "Cấu trúc thư mục: giữ phẳng" ngày 12/11/2026 |
| Kiểu kiến trúc | Giữ một ứng dụng NestJS chia module theo vùng nghiệp vụ; không làm Hexagonal / DDD đầy đủ. Trong module chia thư mục theo nghiệp vụ; mỗi loại việc một loại file (`.controller`, `.service`, `.queries`, `.rules`, `.access`, `.view`, `.job`...); `adapters/` chỉ cho hệ thống ngoài | Bảo mật nằm trong SQL và transaction (RLS, phạm vi, audit) nên không đặt lớp trừu tượng trước database |
| Ranh giới | Module khác chỉ đi qua `<module>.api.ts`; mỗi bảng một module sở hữu; không phụ thuộc vòng; `core/` và `common/` không có nghiệp vụ | Mục 6 và 11 của tài liệu |
| Test | Mỗi module có `test/unit` và `test/e2e`; `backend/test/` chỉ giữ phần dùng chung và các bộ xuyên module | Mục 7 |
| Kích thước | File: trần 400 dòng; hàm: trần 100 dòng | Chờ chủ dự án xác nhận (câu C1) |
| Trạng thái | Bước G0 xong ngày 02/12/2026: test kiến trúc ở `backend/test/architecture` (chạy cùng unit test), danh sách nợ của code cũ ở `debt/`, cấu hình test nhận `test/` của từng module, skill `ga-crm-feature` và `CLAUDE.md` đã theo tài liệu. Code mới phải theo khuôn; **code cũ chưa chuyển** (G1 trở đi) | Lộ trình G0-G7 ở mục 12 của tài liệu |
| Công cụ kiểm | Test tự viết đọc mã nguồn (cây cú pháp TypeScript), không thêm thư viện; không dùng dependency-cruiser hay luật oxlint vì cần danh sách nợ cho code cũ | File và hàm đã vượt trần không được dài thêm |
| Bước G1 (02/12/2026) | Cả 21 module có `<module>.api.ts`; quy tắc phân quyền (`DEFAULT_GRANTS`, `resolveReach`, `seesPhoneOf`...) sang `modules/access`, `common/rbac.ts` chỉ còn từ vựng; danh sách entity ở `src/app.entities.ts`, `core/` không import module. Import giữa hai module cùng nằm trên một vòng phụ thuộc **giữ nguyên đường dẫn trực tiếp** (99 chỗ) | Qua mặt tiền thì NestJS lỗi lúc khởi động; cắt vòng ở G3, G4 (mục 12.1 của tài liệu) |
| Bước G2 (02/12/2026) | Module `ai` đúng khuôn: 8 thư mục nghiệp vụ (`settings`, `chat`, `suggestions`, `crm-context`, `privacy`, `memory`, `automation`, `usage`) cộng `shared`, `adapters`, `test`; SQL chỉ trong `.queries.ts`; file lớn nhất 349 dòng; 45 mục nợ của `ai` đã gỡ. Không đổi route, dữ liệu trả về hay bảng. Không viết `.port.ts`: lớp adapter là token tiêm của NestJS, test thay bằng bản giả. Hai truy vấn chọn việc tự động đọc `leads`, `policies` bằng kết nối của GA, đặt ở `ai/crm-context` | `crm_ai` không được đọc các cột đó; chi tiết ở mục 8 của tài liệu |
| Bước G3 (02/12/2026) | `leads`, `clients`, `imports` đúng khuôn (mục 9.1 đến 9.3, kết quả ở 12.2 của tài liệu). Giữ service mặt tiền (`LeadsService`, `ClientsService`, `ClientEditorService`) để module chưa chuyển không phải sửa; kế hoạch nhập về module sở hữu dữ liệu; trang sản phẩm lấy hợp đồng qua hook để `products` không import `clients`; `imports` ra khỏi vòng phụ thuộc. Không đổi route, dữ liệu trả về hay bảng; nợ 394 → 357 sau bước cuối (497 lúc lập) | Mỗi module do một agent làm, phiên điều phối kiểm lại bằng danh sách nợ, `npm run check` và cả bộ test tích hợp |
| Bước G4 (02/12/2026) | 17 module còn lại đúng khuôn trong 6 đợt (mục 9.5 đến 9.21, kết quả ở 12.3 của tài liệu). Ba vòng phụ thuộc cắt bằng **điểm móc**: `realtime` khai báo cái cổng socket cần và `auth`, `chat`, `presence` đăng ký; `assignments` khai báo việc áp dụng yêu cầu được duyệt và `leads`, `clients` đăng ký; `users` khai báo lời mời, link đặt lại, đăng xuất và `auth` đăng ký. Hằng số sản phẩm về `products`, quy tắc giờ yên lặng về `tenants`. Mọi import giữa module đi qua `api.ts`. Bộ e2e tách theo thư mục nghiệp vụ (53 → 83 file, vẫn 510 test, không đổi kỳ vọng). Không đổi route, dữ liệu trả về hay bảng; nợ 357 → 70 | Cắt vòng bằng điểm móc giữ được hướng phụ thuộc tầng dưới → tầng trên mà không đổi hành vi; mỗi đợt do một agent làm, phiên điều phối kiểm lại bằng danh sách nợ, `npm run check`, test tích hợp và so tài liệu OpenAPI |
| Bước G5 (02/12/2026) | 7 hàm trên 100 dòng ở `leads` và `clients` tách thành các bước có tên; `success-plan.rules.ts` chia theo sheet (595 → 258 dòng). Chỉ tách, không sửa logic: giữ thứ tự câu lệnh, SQL, transaction, audit và lỗi; nợ 70 → 62, danh sách nợ bố cục rỗng (mục 12.4 của `kien-truc-backend.md`) | Hàm ngắn đọc và sửa được theo từng bước nghiệp vụ; làm sau khi file đã đúng chỗ để mỗi thay đổi nhỏ và kiểm được bằng bộ test sẵn có |
| Bước G6 (03/12/2026) | Chủ dự án chọn cách **kết hợp**: chỉ module sở hữu được ghi bảng; module khác tra cứu đơn giản qua hàm trong `api.ts` của module sở hữu; JOIN để lọc / sắp xếp / phân trang được đọc **cột công khai** của `users` (id, tenant_id, name, status, agent_code, archived_at), `tenants` (id, status, name, ga_code), `agents` (tenant_id, agent_code, name, status, end_date), không có email, số điện thoại hay bí mật. Ba câu SQL chạy nóng hoặc ở màn hình danh sách giữ nguyên một câu trong file đọc chéo có tên, chỉ đọc: tải người dùng của mỗi request (cần `users.email`), danh sách người tham dự hội thảo, gợi ý liên kết lead - khách. Entity khai ở module sở hữu bảng, module khác chỉ `import type`. Bỏ các service mặt tiền và danh sách nợ: test kiến trúc hỏng ở bất kỳ vi phạm nào (mục 6.3, 12.5 của `kien-truc-backend.md`) | Giữ tốc độ: tách các câu này thành nhiều truy vấn đo được chậm hơn 20% đến gấp đôi; tải người dùng từ 0,45 ms lên 0,9-1,1 ms mỗi request. Ngoại lệ có tên, mỗi file một câu, dễ thấy và dễ kiểm hơn là công khai thêm cột |
| Bước G7, bước 1-2 (03/12/2026) | Chủ dự án chọn làm G7 **đầy đủ theo thiết kế** (thiet-ke-he-thong.md mục 2, 5.4, 8, 9). Đã làm: tiến trình `worker` (BullMQ 6.7.7, Valkey riêng `valkey-queue` cổng 6381 với `noeviction`), bốn vòng chạy nền thành lịch BullMQ theo giờ Việt Nam và API thôi tự chạy; thông báo do một thao tác của người dùng sinh ra ghi vào `outbox` trong cùng transaction, worker chuyển tiếp mỗi giây và tạo thông báo (chậm 1-2 giây so với trước). Các vòng hẹn giờ trong worker vẫn gửi thẳng. Một topic chung `notification.requested`; `jobId` dùng `outbox-<id>` vì BullMQ 6 không nhận dấu `:`. Ở máy dev cần chạy `npm run dev:worker` thì mới có việc nền và thông báo | Việc nền không làm chậm request và chạy đúng một lần dù nhiều worker; thông báo không mất khi thao tác rollback. Niêm phong audit để riêng vì đổi cách hiểu AUD-1, cần Product Owner và pháp chế đồng ý |
| Bước G7, bước 3-5 (03/12/2026) | (3) File nhập từ 2.000 dòng do tiến trình `worker-heavy` ghi (`worker.js --queues=imports`), có điểm dừng mỗi lô (bảng `import_checkpoints`); khởi động lại giữa chừng thì ghi tiếp từ lô kế. (4) Ở production socket của trình duyệt do tiến trình `realtime` giữ (`REALTIME_IN_API=false`); máy dev vẫn để API giữ socket. (5) Job hỏng ở lần thử cuối ghi một dòng `job_failures` (không có dữ liệu cá nhân); lần nhập lớn có job hỏng hẳn được đóng ngay thay vì chờ 10 phút. Queue `maintenance` dọn thông báo quá 180 ngày (đặc tả 18.7), khóa chống trùng quá 60 ngày (quyết định 11/11/2026), thùng rác lead quá 30 ngày (lúc 03:15 thay vì vòng buổi sáng) và chép DAU mỗi giờ. **Không có queue `signals`**: tín hiệu chăm sóc vẫn báo trong vòng buổi sáng sau giờ yên lặng của từng GA. Chưa làm: màn hình Platform Admin chạy lại job hỏng, thời gian giữ `job_failures` (chờ chủ dự án) | Giữ đúng giờ nhận thông báo đã chốt ngày 11/11/2026; dọn dẹp xóa theo tuổi, từng lô 5.000 dòng nên chạy lại không sao. Thông báo cũ hơn 180 ngày không còn hiện (trước đây giữ mãi) |
| Màn hình job hỏng (03/12/2026, sau G7 bước 5) | Trang **Nền tảng > Job nền hỏng** chỉ cho Platform Admin. Chạy lại một job: request ghi một dòng `outbox`, worker gọi `retry` của BullMQ, job về hàng đợi **với dữ liệu cũ và đủ lại số lần thử** của queue, kết quả (Đã về hàng đợi / Không còn job / Hỏng lại) hiện trên trang. Không chạy lại: lượt của lịch định kỳ (lượt sau tự chạy), lần hỏng quá 7 ngày (Redis không còn giữ), job không thuộc GA nào, job ghi file nhập (hàng đợi `imports`: lần nhập đã đóng khi job hỏng hẳn, nên chạy lại chỉ hỏng lại); mỗi job chỉ một yêu cầu chạy lại tại một lúc. Mỗi lần đọc danh sách ghi audit `CROSS_TENANT_READ`, mỗi lần chạy lại ghi audit `UPDATE`. Chưa làm: "đánh dấu đã xử lý"; thời gian giữ `job_failures` vẫn chờ chủ dự án | API không nói chuyện với Redis hàng đợi (giữ như G7 bước 1-3), nên trang không biết chắc job còn trong Redis; worker ghi lại nếu không còn. Chạy lại job ghi file lớn thường vô ích vì lần nhập đã bị đóng khi job hỏng hẳn: job hỏng lại ngay mà không ghi gì (thiet-ke-he-thong.md mục 13.1, bổ sung bước 5) |
| Còn chờ | C1 trần kích thước, C2 module sở hữu `interactions` và `comments`, C3 thứ tự so với tính năng, C4 tên thư mục nghiệp vụ | Mục 14 |

## 2026-12-03: Bảng Lead và bảng Khách hàng theo hai file mẫu khách chốt

Chủ dự án chốt ngày 03/12/2026 hai file Excel làm mẫu dữ liệu chuẩn: `Mẫu danh sách lead.xlsx` (11 cột, mỗi dòng một lead) và báo cáo "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" của Success (28 cột, mỗi dòng một hợp đồng kèm thông tin bên mua; tiêu đề cột ở dòng 6, bốn dòng đầu là tiêu đề, "Ngày báo cáo", "FC: mã - tên", "Tổng số sản phẩm"). Mỗi file dùng cho cả ba việc: bảng trên web, file tải lên, file tải về. Nhánh `feature/lead-client-excel`.

| Mục | Quyết định |
|---|---|
| **Ai thấy thông tin liên hệ (đổi PDP-3, CUS-3, CLAUDE.md quy tắc 3)** | **Chỉ FC phụ trách** lead / khách mới thấy số điện thoại, email, điện thoại nhà, địa chỉ. Giám đốc GA, BM, UM, Admin và FC khác đều thấy `**********`, trên bảng, trang chi tiết, file tải về, lịch sử thay đổi, lỗi nhập file (chỉ người nhập thấy) và tìm theo số (số chỉ tìm ra lead / khách của chính mình). Lý do: mọi người trong CRM đều là sales, không thấy data của nhau. Thay quyết định 27/11/2026 (Giám đốc GA thấy số). Giám đốc GA vẫn xem và phân công được mọi lead / khách, chỉ không thấy liên hệ |
| **Mã Khách Hàng (đổi quyết định 25/11/2026, CLAUDE.md quy tắc 6)** | Mã khách của Success (`clients.success_code`) nay **hiện trên bảng, trang khách và file tải về**; ai xem được khách đều thấy. Tìm ở bảng hợp đồng theo mã được |
| **D-Connect (đổi quyết định 29/11/2026)** | Hai cột "Sử dụng D-Connect" và "Thời gian đăng nhập D-Connect gần nhất" được lưu lại vì file mẫu có (`clients.uses_dconnect`, `dconnect_last_login_at`). Tín hiệu `NO_DCONNECT` không khôi phục |
| Lead: file mẫu | File mẫu tải về (`GA_CRM_Mau_Nhap_Lead.xlsx`) còn **đúng 11 cột của mẫu, đúng chữ và thứ tự**, tiêu đề một dòng: Tên FC, NGÀY CẬP NHẬT LEAD, TÊN KHÁCH HÀNG, SỐ ĐIỆN THOẠI, NGUỒN SĐT, KHU VỰC KHÁCH HÀNG, Nguồn, Tình Trạng TVV, Trạng Thái Hiện Tại TVV, Chiến Dịch, TIẾN ĐỘ TƯ VẤN TVV. 19 cột của bố cục "Chia Lead" cũ (xử lý sau 10 / 15 / 20 ngày, lý do chốt xịt...) vẫn đọc được khi file có (`uploadOnly`), không còn ghi trong mẫu. "Tên FC" thêm vào tên cột FC nên tự ghép; "KHU VỰC KHÁCH HÀNG" là Tỉnh / TP của lead (trường Khu vực riêng đã bỏ 26/11) |
| Lead: kiểm tra khi tải lên | Giữ các luật IMP-6 đến IMP-9, IMP-24 đến IMP-29. Thêm: giá trị "NGUỒN SĐT" mới được thêm vào danh sách Nguồn SĐT của GA (lead vẫn giữ chữ như file ghi) |
| Lead: bảng trên web | 11 cột mẫu đứng đầu đúng thứ tự (ba cột đầu cố định bên trái trên màn hình rộng), sau đó là Trạng thái (tín hiệu), Ngày nhận lead, Liên hệ gần nhất, Hẹn liên hệ tiếp. "NGÀY CẬP NHẬT LEAD" trên bảng và file tải về là ngày lead thay đổi lần gần nhất. Thêm bộ lọc Nguồn SĐT. Trang lead sửa được Nguồn SĐT và Tiến độ tư vấn (có lịch sử) |
| Lead: tải về | Nút "Tải về" trên trang Lead, `GET /leads/export.xlsx` theo đúng bộ lọc và thứ tự danh sách, file 11 cột như mẫu, mọi ô là chữ (giữ số 0 đầu). Cần quyền `exports.data`; ghi audit `EXPORT` cùng transaction (tên các bộ lọc, số dòng; không ghi nội dung); tối đa 20.000 dòng, hơn thì báo `export_too_large` chứ không cắt bớt. Số điện thoại che trừ lead của chính người tải |
| Khách: dữ liệu mới | `clients` thêm `email`, `home_phone`, `address`, `care_info` ("thông tin chăm sóc", ghi chú tự do) và hai cột D-Connect (migration `ClientsFileFields1766851200000`). Sửa tay được trên trang khách. `care_info` có thể có thông tin sức khỏe nên **không bao giờ gửi cho AI** (vai trò `crm_ai` không được cấp các cột này) |
| Khách: file điền liên hệ (đổi CUS-3) | File **chỉ điền** số điện thoại, email, điện thoại nhà, địa chỉ khi khách **chưa có**; không ghi đè giá trị đã có (GA sửa tay thì giữ). Các cột khác vẫn theo luật cũ: cột nào có trong file thì ghi đè, ô trống không xóa. Lịch sử thay đổi của bốn trường này không ghi giá trị rõ |
| Khách: nhập file danh sách hợp đồng | Màn hình "Nhập khách hàng" nhận thẳng file của Success: tự tìm dòng tiêu đề trong 10 dòng đầu, đọc "Ngày báo cáo" làm ngày chốt dữ liệu và "FC: mã - tên" làm FC của mọi hợp đồng trong file (file không có cột Mã đại lý). Trình duyệt tách mỗi dòng thành phần hợp đồng (cột 1-12, gửi như sheet `03_Policies`) và phần bên mua (cột 13-28, gửi như sheet `02_Clients`, mỗi mã khách một lần), nên dùng lại toàn bộ kiểm tra, xem trước, xác nhận và báo cáo lỗi của nhập Success; số dòng lỗi là số dòng của file gốc. "Mã Khách Hàng" là mã của bên mua; NĐBH chính không có mã nên chỉ lưu tên. "Thời gian đăng ký eKYC" nhận cả ô chỉ có ngày. File Success nhiều sheet (02-05) vẫn nhập được như cũ |
| Khách: tỉ lệ chia trong file danh sách hợp đồng (IMP-16) | File danh sách hợp đồng luôn là file của **một FC**, nên "Tỉ lệ chia" chỉ là phần của FC đó (hợp đồng chia hoa hồng ghi 50%, phần còn lại nằm trong file của FC kia). Phiên nhập lưu mã FC của file (`imports.agent_file`, migration `ImportAgentFile1766937600000`) và IMP-16 kiểm tra như file FC tự nhập, **dù người nhập là Giám đốc GA hay Admin**: không được vượt 100%, không bắt đủ 100%, và không gỡ FC khác khỏi hợp đồng (IMP-17 chỉ gỡ khi file có đủ bộ FC). File Success nhiều sheet của GA vẫn phải đủ 100% như cũ |
| Khách: bảng trên web | Trang Khách hàng mở ở dạng **mỗi dòng một hợp đồng**, 28 cột theo thứ tự mẫu (`GET /clients/contracts`; ba cột đầu cố định bên trái; bấm tên bên mua mở trang khách), lọc theo tên / số HĐBH / mã khách, nhóm khách hàng, FC. "Tỉ lệ chia" là phần của FC đang lọc, hoặc của người xem nếu là FC, hoặc của FC phục vụ. **Giữ thêm nút chuyển sang "Theo khách hàng"** (bảng cũ) vì tab tín hiệu chăm sóc và phân công khách làm việc trên khách chứ không trên hợp đồng |
| Khách: tải về | Nút "Tải về" ở bảng hợp đồng, `GET /clients/contracts/export.xlsx`, đúng bố cục file Success (tiêu đề gộp A1:K1, ngày báo cáo = ngày tải, "FC: mã - tên" hoặc "FC: Tất cả", tổng số sản phẩm, tiêu đề cột ở dòng 6), tải lên lại được. Cần `exports.data`, audit `EXPORT`, tối đa 20.000 dòng, liên hệ che theo quy tắc trên. File mẫu của màn hình nhập là chính bố cục này (`GET /clients/contracts/template.xlsx`) |
| Liên hệ của khách: đóng 5 chỗ hở (04/12/2026) | Chủ dự án nhắc lại: liên hệ của khách là thông tin riêng của người phụ trách; không ai thấy số điện thoại khách của người khác, để cạnh tranh công bằng. Rà toàn bộ API và sửa: (1) trang lead che cả **email và địa chỉ** (trước chỉ che số); (2) lịch sử thay đổi của lead che giá trị cũ / mới của email và địa chỉ; (3) **thùng rác lead** che số của lead không phải của mình; (4) ô tìm khách khi liên kết lead: Giám đốc GA gõ số chỉ ra khách **mình phụ trách**, như mọi người; (5) báo trùng số (`phone_exists`) chỉ kèm mã lead cho **FC phụ trách lead đó**: Giám đốc GA, Admin, Marketing nhận lỗi không có mã, nên không dò được số thuộc khách của ai. Form sửa lead: số, email, địa chỉ đang bị che thì chỉ đọc và không gửi lại, nên chuỗi `**********` không bao giờ ghi đè dữ liệu thật (trước đây form gửi lại số bị che nên người không phụ trách không lưu được). Vẫn còn (chấp nhận): lỗi "số đã có" cho biết số đó đã là lead của ai đó (LEAD-1, mỗi số một lead), gợi ý liên kết báo "trùng số" mà không hiện số, cảnh báo khi nhập file lead | Test `sales-privacy.e2e-spec.ts` |
| Bảng lead và bảng hợp đồng (04/12/2026) | Chủ dự án yêu cầu: bảng lead cố định một cột **Tên khách hàng** ở đầu, Tên FC và Ngày cập nhật lead đứng sau (file tải về giữ thứ tự mẫu); bảng hợp đồng chỉ cố định **STT** và **Bên mua BH**, bỏ cột dấu +, bấm "n hợp đồng" để mở. Cột số điện thoại hiện số trơn (bỏ chữ "SĐT:"), không bị cắt, có nút sao chép khi được xem số. Chữ dài bị cắt hiện đủ trong tooltip khi rê chuột (`TruncatedText`) |
| Xem các cột của file mẫu (04/12/2026) | Chủ dự án yêu cầu: xem trước file mẫu Excel có những cột nào. Cạnh nút "Tải file mẫu" của bốn màn hình nhập (lead, khách hàng, đại lý, hoạt động) có nút **"Xem các cột"**: hộp thoại liệt kê từng cột (chữ cột A, B..., tên cột, giá trị ví dụ của dòng mẫu), mỗi sheet dữ liệu một thẻ. Trình duyệt đọc **chính file mẫu** mà nút tải về trả ra (không thêm API), nên danh sách không lệch với file. Dòng tiêu đề là dòng đầy nhất trong 10 dòng đầu (file danh sách hợp đồng có khối tiêu đề, tên cột ở dòng 6); bỏ qua sheet 00_README, 12_Lookups và sheet ẩn. Hộp thoại nằm trong URL (`?columns=1`) |
| Cột cố định chỉ trên desktop (04/12/2026) | Chủ dự án yêu cầu: cột cố định (bên trái hoặc cột Thao tác bên phải) chỉ đứng yên khi màn hình từ 1024 px (desktop, cùng mốc sidebar chuyển sang ngăn kéo); nhỏ hơn thì mọi cột cuộn cùng bảng. Áp dụng chung cho mọi bảng qua `DataTable`, kể cả cột chọn dòng và cột mở dòng |
| Lead: form Thêm lead bỏ Xã / phường (04/12/2026) | Chủ dự án yêu cầu: form "Thêm lead" chỉ hỏi Tỉnh / thành phố và Địa chỉ cụ thể. Xã / phường vẫn có ở form sửa lead và trang lead; API, database, file nhập lead không đổi (`wardCode` vốn không bắt buộc khi tạo lead) |
| Khách: gom theo bên mua (04/12/2026) | Chủ dự án yêu cầu: khách có nhiều hợp đồng thì thông tin khách và số hợp đồng đang sở hữu hiện theo tên bên mua. Bảng "Theo hợp đồng" nay **mỗi dòng một bên mua**, xếp theo tên: STT, Bên mua BH, **Số HĐ sở hữu** (số hợp đồng bên mua đó có trong danh sách, theo bộ lọc FC / nhóm khách), rồi các cột 13-28 của file (thông tin bên mua, hiện một lần). Bấm dấu + hoặc "n hợp đồng" mở bảng các hợp đồng (cột 1-12) ngay dưới dòng. Phân trang theo bên mua, nên hợp đồng của một người không bị tách sang hai trang. Tìm theo tên (bên mua hoặc NĐBH), số HĐBH hoặc mã khách ra bên mua có hợp đồng khớp, **kèm mọi hợp đồng của họ**. Gom theo người (bản ghi khách của bên mua), không theo chữ: hai người trùng tên là hai dòng; hợp đồng chưa có bản ghi bên mua đứng riêng một dòng. File tải về vẫn mỗi dòng một hợp đồng như mẫu Success (để tải lên lại được) | `GET /clients/contracts` đổi kiểu trả về: `{ key, holderClientId, holderName, policyCount, holder, policies[] }`, `total` là số bên mua |
| Chưa làm | Bảng hợp đồng trên điện thoại vẫn là bảng cuộn ngang (chưa có dạng thẻ). File danh sách hợp đồng không có ngày đến hạn đóng phí nên hợp đồng mới từ file này chưa có hạn phí |

## 2026-12-04: Test tích hợp chạy song song

Job `Integration tests` mất khoảng 19 phút (90 file chạy lần lượt). Mỗi file tốn khoảng 10 giây cố định, phần lớn là băm mật khẩu cho 25 tài khoản mẫu bằng scrypt N=2^16.

| Điểm | Quyết định | Lý do |
|---|---|---|
| Băm mật khẩu trong test | `vitest.config.int.ts` đặt `PASSWORD_HASH_FAST=true`; `common/crypto.ts` chỉ hạ N xuống 2^10 khi đồng thời `NODE_ENV=test`. Production giữ 2^16 | Mã băm lưu kèm N của nó nên kiểm tra mật khẩu không phụ thuộc cờ này |
| Chạy song song | 4 worker (`INT_WORKERS` đổi được); worker N dùng database `ga_crm_wN_test`, Redis database `16 - N`, bucket `ga-crm-test-wN` (`test/support/load-env.ts`) | Mỗi suite tự xóa và tạo lại database, xóa Redis của nó, nên không được dùng chung |
| Kênh Socket.IO | Adapter Redis đặt tiền tố kênh theo số database của `REDIS_URL`: database 0 giữ `socket.io` như cũ, database khác là `socket.io-dbN` | Pub/sub của Redis bỏ qua số database; không tách thì `fetchSockets` của worker này chờ app của worker khác |
| CI trên `main` sau khi merge | Lần chạy CI (push) trên `main` tìm artifact `tested-tree-<mã cây>` mà CI của PR tải lên khi hai job xanh. Cây của merge commit trùng cây PR đã test (`main` không đổi giữa chừng) thì bỏ qua hai job test nhưng lần chạy vẫn xanh, nên "Promote to staging" không phải sửa. `main` đã đổi, push thẳng, hoặc tra cứu lỗi thì chạy đủ | Trước đây mỗi lần merge chạy lại đúng bộ test vừa chạy ở PR. Kiểm tra trên PR 13, 14, 15: cây của merge commit trùng cây PR đã test |

## 2026-12-04: Quản trị viên có quyền như Giám đốc GA, phân lead không qua duyệt (thay quyết định 27/11/2026 về duyệt phân công và câu hỏi mở 4)

Chủ dự án yêu cầu ngày 04/12/2026: quyền phân lead thuộc Giám đốc GA và Quản trị viên; Quản trị viên phân cho nhân viên không cần Giám đốc duyệt; quyền của Quản trị viên bằng Giám đốc; một số thiết lập chỉ Giám đốc làm.

| Điểm | Quyết định |
|---|---|
| Quyền của Quản trị viên | Có mọi quyền như Giám đốc trừ phần thiết lập riêng của Giám đốc. Quản trị viên **rời ma trận phân quyền** như Giám đốc đã rời ngày 27/11 (migration `AdminRunsGa1767024000000` bỏ dòng `ADMIN` trong `tenant_settings.grants`); ma trận chỉ còn Trưởng ban, Trưởng nhóm, Tư vấn viên. Quyền tính ở `resolvePermissions` (`access/permissions/permissions.rules.ts`), quy tắc dùng chung `runsGa` (backend) / `runsGa(me)` (frontend `auth/access.ts`) |
| Phạm vi xem | Quản trị viên thấy cả GA như Giám đốc (`reach` = `TENANT`): mọi lead, khách hàng, cây đại lý, báo cáo, việc cần làm của đội, xem lại trò chuyện. **Liên hệ của khách vẫn chỉ người phụ trách thấy** (quy tắc 3, PDP-3), với cả Giám đốc và Quản trị viên |
| Chỉ Giám đốc | Danh mục sản phẩm (`/product-catalog`), Trợ lý AI (`/ai`, quyền `ai.manage`), Cài đặt GA (`/ga-settings`); cùng các quy tắc danh tính của vai trò Giám đốc (chỉ Giám đốc cấp vai trò Giám đốc, không gỡ Giám đốc cuối cùng). Quản trị viên vẫn sửa Danh mục và Nguồn gốc lead, ma trận phân quyền |
| Phân lead, phân khách | Giám đốc và Quản trị viên phân **ngay**, không tạo yêu cầu duyệt (`assignsOutright`). Yêu cầu (người hỗ trợ, rời hỗ trợ, yêu cầu cũ) do cả hai duyệt và báo cho cả hai (`decides`, `decidersOf`) |
| Quản lý tuyến | Trưởng ban / Trưởng nhóm **không phân lead nữa**: bỏ `leads.assign_line` khỏi quyền mặc định và khỏi các GA đang có (cùng migration). Quyền vẫn còn trong ma trận; nếu Giám đốc / Quản trị viên cấp lại thì việc phân vẫn đi qua duyệt như trước |
| Trợ lý AI của Quản trị viên | Đọc dữ liệu CRM theo phạm vi như Giám đốc (thay quyết định 30/11/2026 Q-M9 "trợ lý của Quản trị viên chỉ hướng dẫn dùng app"); câu hỏi nhanh như Giám đốc. Thông tin liên hệ vẫn không bao giờ gửi cho AI |
| Không quay lại được hoàn toàn | `down()` trả lại dòng `ADMIN` với quyền mặc định cũ và `leads.assign_line` cho Trưởng ban / Trưởng nhóm; lựa chọn riêng của từng GA trước đó không khôi phục |

## 2026-12-06: Xem file khách hàng dạng bảng tính trước khi nhập (thay cho liên kết Google Sheets)

Chủ dự án hỏi liên kết Google Sheets hoặc một trang giống sheet. Đã chọn: trang kiểu sheet ngay trong web, ở màn hình Nhập khách hàng, hiện **file vừa tải lên**, chỉ xem, lọc, sao chép.

| Điểm | Quyết định |
|---|---|
| Không dùng Google Sheets | Đồng bộ sang Google đưa dữ liệu khách ra ngoài hệ thống: ai có link là thấy, mất quy tắc chỉ người phụ trách thấy liên hệ, và nơi lưu dữ liệu còn chờ pháp chế (câu hỏi mở 1) |
| Mở ở đâu | Chọn file "Danh sách hợp đồng còn hiệu lực cá nhân" ở Nhập khách hàng → nút **"Xem dạng bảng tính"** chuyển sang trang `/clients/import/sheet/<khóa>` ngay trong tab đang dùng (chủ dự án đổi ngày 06/12/2026, trước đó mở tab mới); nút "Về màn hình nhập" quay lại với file vẫn được chọn. Sau "Kiểm tra file", trang kết quả cũng có nút này |
| File ở đâu | File **chỉ nằm trên máy người nhập**: lưu trong IndexedDB của trình duyệt (`lib/stagedFiles.ts`) để khi chuyển trang và tải lại vẫn đọc được; tối đa 1 ngày, xóa khi lần nhập đã ghi xong. Trình duyệt không cho lưu (cửa sổ ẩn danh) thì báo và vẫn nhập bình thường. Không thêm API |
| Bảng | Đủ các cột của file theo thứ tự, tiêu đề có chữ cột Excel (A, B, …). Cột Dòng (số dòng trong file), Bên mua BH, **Số HĐ** đứng đầu và cố định trên desktop. Hợp đồng của một bên mua nằm liền nhau; tên bên mua, Số HĐ và các cột thông tin bên mua **gộp ô** qua các hợp đồng đó. Bên mua là Mã Khách Hàng; dòng không có mã thì cùng tên và cùng ngày sinh là một người (như khi thêm khách trên hợp đồng). Bảng ảo, chịu được 20.000 dòng |
| Lọc, sắp xếp, sao chép | Ô tìm chung, lọc và sắp xếp từng cột (giữ bên mua liền nhau), tất cả lưu trên URL. "Sao chép" chép các dòng đang hiện kèm dòng tiêu đề, dán thẳng vào Excel / Google Sheets |
| Lỗi | Sau "Kiểm tra file", ô bị từ chối viền đỏ, ô cảnh báo nền vàng, rê chuột thấy thông báo; lỗi không gắn được với cột (ví dụ mã FC của file) tô ở cột Dòng. Lấy từ `GET /imports/:id/errors`, cột của 02_Clients / 03_Policies đổi về tiêu đề file (`problemsByCell`). Có bộ lọc "Chỉ dòng có lỗi hoặc cảnh báo" |
| Chưa làm | Chỉ cho file danh sách hợp đồng (Nhập khách hàng); file Success nhiều sheet, file lead, đại lý chưa có |

## 2026-12-06: Ai nhập dữ liệu khách hàng thì đó là dữ liệu của người đó (quy tắc cốt lõi; thay CUS-4 phần nguồn nhập và quyết định 03/12/2026 về FC của file)

Chủ dự án yêu cầu ngày 06/12/2026, coi là **quy tắc cốt lõi của nền tảng**: ai nhập dữ liệu khách hàng thì đó là dữ liệu của người đó; chỉ người có dữ liệu thấy số điện thoại; các vai trò khác không thấy. Giám đốc GA và Quản trị viên có hai mục "Data khách hàng của tôi" và "Tổng data" (gom dữ liệu mọi nhân viên nhập).

| Điểm | Quyết định |
|---|---|
| Hợp đồng | Mọi hợp đồng trong file nhập khách hàng được ghi theo **mã đại lý của người nhập**, bỏ qua dòng "FC: ..." của file và cột "Mã đại lý" (`SuccessPlanningService.plan`, trình duyệt cũng điền mã người nhập khi đọc file). Hết lỗi "Không tìm thấy tư vấn viên" khi FC trong file chưa có trong cây đại lý. File luôn là "file của một người": không bắt tổng tỉ lệ chia đủ 100%, không gỡ đại lý khác khỏi hợp đồng |
| Khách hàng | Khách trong file có liên kết **sở hữu** (`CLIENTS_SHEET`) với người nhập, kể cả Giám đốc GA, Quản trị viên, quản lý tuyến (trước đây họ chỉ được "thấy", `CLIENTS_SHEET_SCOPE`) |
| Trùng khách | Khách đã thuộc nhân viên khác **không bị từ chối** nữa (bỏ lỗi `client_out_of_scope`): **cả hai cùng sở hữu**, cùng thấy số điện thoại. Rủi ro đã nêu với chủ dự án: ai có Mã Khách Hàng trong file của mình là nhận được khách đó |
| Hợp đồng đã thuộc nhân viên khác | Chủ dự án chọn ngày 06/12/2026 (cách b): người nhập có mã đại lý **không nhận được hợp đồng mà nhân viên khác đang giữ**. Dòng đó bị từ chối với lỗi `policy_of_other_agent` ("Hợp đồng này đã thuộc nhân viên khác…"), hợp đồng giữ nguyên người đang giữ và không đổi Mã Khách Hàng của ai. Hợp đồng mà mọi đại lý cũ đã rời thì ai nhập cũng nhận được. Lý do: trước đây chỉ cần có số hợp đồng là chen vào hợp đồng của người khác và thấy số điện thoại của khách. Trùng **khách** (cùng Mã Khách Hàng trong sheet khách hàng) vẫn cùng sở hữu như dòng trên. File GA của người không có mã đại lý vẫn quản lý đại lý của mọi hợp đồng như cũ |
| Tỉ lệ chia | Tổng không vượt 100% giờ **cộng cả tỉ lệ của các đại lý đang có trên hợp đồng mà file không nhắc tới** (IMP-16). Ví dụ hợp đồng đang 60% UM + 40% FC, file của FC ghi 50% thì bị từ chối `split_total`; ghi 30% thì nhận. File GA đủ bộ (đủ 100%) không cộng, vì nó thay cả bộ |
| Liên hệ | Không đổi: số điện thoại, email, điện thoại nhà, địa chỉ chỉ người sở hữu thấy; vai trò khác thấy `**********` (quy tắc 3) |
| Hai mục cho Giám đốc / Quản trị viên | Trang Khách hàng có nút chọn **"Data khách hàng của tôi"** (mặc định: khách mình sở hữu, hợp đồng ghi theo mã mình) và **"Tổng data của GA"** (mọi khách của GA, lọc được theo FC). Phạm vi là GA của họ, GA khác vẫn tách biệt |
| File định dạng mới của Success | File "HDBH_con_hieu_luc_ca_nhan" 17 cột (tiêu đề ở dòng 6) đọc được: thêm cột "Phí cơ bản các kỳ trước chưa đóng", "Nợ APL(Vay đóng phí + Lãi)" vào hợp đồng; "Phường/ Xã" + "Tỉnh/ Thành phố" ghép thành Địa chỉ của bên mua khi file không có cột Địa Chỉ; cột không có thì để trống. File này không có số điện thoại, ngày sinh… của bên mua |
| Chưa làm | Ghép cột tự động cho mọi định dạng lạ (màn hình chọn cột như nhập lead) chờ thêm file mẫu |

## 2026-12-06: Ngày dữ liệu của lần nhập là ngày nhập, máy chủ tự đặt

Chủ dự án quyết định ngày 06/12/2026: người dùng không chọn ngày dữ liệu nữa. Máy chủ ghi `imports.snapshot_date` là ngày tạo lần nhập theo giờ Việt Nam (`todayInVietnam` ở `common/validators.ts`). Trường `snapshotDate` gửi lên vẫn được nhận cho client cũ nhưng bị bỏ qua. Màn hình Nhập khách hàng, Nhập lead và các màn hình nhập khác bỏ ô "Ngày dữ liệu"; file danh sách hợp đồng không còn lấy "Ngày báo cáo" làm ngày dữ liệu. Danh sách lần nhập gọi cột này là "Ngày nhập". Ngày dữ liệu chỉ để hiển thị, không quy tắc nào dựa vào nó.

## 2026-12-06: "Thông tin chăm sóc" riêng tư như số điện thoại; Trợ lý AI đọc cho người phụ trách

Chủ dự án yêu cầu ngày 06/12/2026: ai quản lý khách thì mới đọc được "Thông tin chăm sóc" của khách đó, như số điện thoại; Trợ lý AI cũng đọc được ô này cho người đó.

| Chỗ | Quyết định |
|---|---|
| API (trang khách, bảng hợp đồng, file tải về) | `careInfo` che `**********` với người không phụ trách khách, kể cả Giám đốc GA và Quản trị viên (`ClientAccess.contactOf`, `CLIENT_PRIVATE_FIELDS` ở `client.constants.ts`) |
| Lịch sử thay đổi | Sửa tay và nhập file chỉ ghi là đã đổi, không ghi nội dung (`HIDDEN_FIELDS`). Dòng lịch sử ghi trước ngày này cũng bị che khi đọc ra (`historyViews`) |
| Nhập file | Không đổi: file mới hơn vẫn thay "Thông tin chăm sóc" (khác số điện thoại, chỉ điền khi trống) |
| Trợ lý AI | `get_client` và màn hình khách đưa `careNote` cho AI **chỉ khi người hỏi phụ trách khách**; qua bộ ẩn danh như ghi chú lead: tên thành token, số điện thoại / email bị xóa, câu có thông tin sức khỏe bị bỏ (AI-4, PDP-1). Trước đây AI không đọc ô này |
| Giao diện | Trang khách hiện "Chỉ FC phụ trách khách xem và sửa được." thay cho nội dung; form sửa để ô này chỉ đọc khi bị che và không gửi lại giá trị che. Gợi ý của ô ghi rõ AI của FC phụ trách đọc được |


## 2026-12-07: Mã khách hàng định danh khách, mã hợp đồng định danh sản phẩm bảo hiểm (đưa lại MAN-2, sửa quyết định 25/11/2026)

Chủ dự án yêu cầu ngày 07/12/2026: **Mã khách hàng** (mã khách của Success, `clients.success_code`) định danh thông tin khách hàng; **Mã hợp đồng** (số HĐBH) định danh hợp đồng và các sản phẩm bảo hiểm trên đó. Form "Thêm khách hàng" có lại ô Mã khách hàng ở hàng đầu, cạnh Mã hợp đồng và Vai trò. Quyết định 25/11/2026 đã bỏ ô này khi chuyển sang thêm khách theo mã hợp đồng.

| Mục | Quyết định | Lý do |
|---|---|---|
| Định danh | Một Mã khách hàng là một khách trong GA (duy nhất trong từng GA, đúng 10 chữ số, lưu dạng chữ giữ số 0 đầu). Một mã hợp đồng là một hợp đồng trong GA; sản phẩm chính và bổ trợ nằm dưới hợp đồng đó. Bên trong hệ thống khách vẫn đi theo id (đường dẫn, liên kết), mã là khóa nghiệp vụ | Yêu cầu của chủ dự án. Đổi đường dẫn sang mã là tái cấu trúc lớn, không cần cho yêu cầu này |
| Bắt buộc | **Bắt buộc với Bên mua BH** nhập tay (`400 invalid_client_code`, lỗi gắn vào ô). Người được BH và người thụ hưởng để trống được | Chủ dự án chọn: file danh sách hợp đồng của Success chỉ có mã của bên mua; NĐBH chính chỉ có tên |
| Trùng mã | Mã đã thuộc khách khác trong cùng GA: **từ chối** `409 client_code_exists`, không nói khách đó của ai; không gộp, không cùng sở hữu. GA khác dùng cùng mã được | Chủ dự án chọn. Gõ mã mà nhận được khách thì ai biết mã cũng mở được khách (và số điện thoại) của người khác |
| Sửa | "Sửa thông tin" đổi được mã, có ghi lịch sử ("Mã khách hàng", không che vì ai xem được khách đều thấy mã). **Khách đã có mã thì không xóa được mã** (`invalid_client_code`) | Mã là định danh |
| Khách cũ chưa có mã | Khách nhập tay trước 07/12/2026 và NĐBH chỉ có tên vẫn giữ nguyên, sửa được; ô mã để trống cho đến khi có người điền. File Success vẫn gán mã cho họ qua vai trò trên chính hợp đồng của họ như trước | Chủ dự án chọn "giữ, bổ sung sau" |
| Nhập file | File Success / danh sách hợp đồng khớp khách theo mã (MAN-8): khách nhập tay có mã được cập nhật, không sinh khách trùng | Mục đích chính của mã |
| Trợ lý AI | Không nhận mã khách hàng (PDP: AI không nhận định danh thật) | Không đổi |
| Còn lại (chấp nhận) | Gõ nhầm mã của một khách chưa có trong CRM thì lần nhập file của nhân viên khác có mã đó sẽ cùng sở hữu khách này (luật trùng khách khi nhập file, 06/12/2026) | Chủ dự án đã chấp nhận rủi ro này với file |

## 2026-12-07: File khách hàng 24 cột

Chủ dự án chốt ngày 07/12/2026 danh sách cột của file "DANH SÁCH HỢP ĐỒNG CÒN HIỆU LỰC CÁ NHÂN" (thay 28 cột của quyết định 03/12/2026), dùng chung cho file mẫu, file tải lên, file tải về và bảng "Theo hợp đồng": STT, Số HĐBH, Mã khách hàng, Bên mua BH, Tỉnh/ Thành Phố, Người được BH chính, Tình Trạng, Ngày hiệu lực, Ngày đáo hạn, Tỉ lệ chia, Định kỳ đóng phí, Phí dự tính định kỳ, Phí định kỳ/cơ bản định kỳ, Phí cơ bản các kỳ trước chưa đóng, Nợ APL(Vay đóng phí + Lãi), Đã có người thụ hưởng, Nhóm khách hàng, Tuổi, Ngày sinh, SĐT, Tình Trạng Hôn Nhân, Sử dụng D-Connect, Đăng ký eKYC, Thời gian đăng ký eKYC.

| Mục | Quyết định | Lý do |
|---|---|---|
| Đọc file | Cột 1-16 là phần hợp đồng (ghi vào hợp đồng theo Số HĐBH), cột Mã khách hàng và 17-24 là phần bên mua (ghi vào khách theo Mã khách hàng, mỗi mã một lần). "Tuổi" **không nhập**: tuổi tính từ ngày sinh. Tên cột không phân biệt hoa thường; "Đăng ký eKYC (có/chưa)" và "Thời gian đăng ký eKYC (23/9/26 08:11)" cũng nhận | Mã khách hàng định danh khách, mã hợp đồng định danh hợp đồng và sản phẩm (mục 07/12 ở trên) |
| Ô trống | Ô trống **để trống**: không xóa giá trị đã có, không tự điền. Các trường file không còn (giới tính, email, điện thoại nhà, địa chỉ, thông tin chăm sóc, tổng HĐ còn / mất hiệu lực, lần đăng nhập D-Connect) người dùng nhập tay ở trang khách | Yêu cầu của chủ dự án |
| Tỉnh/ Thành Phố | Trường mới của khách (`clients.province`, migration `ClientProvince1767110400000`), lưu như file ghi, sửa tay được ("Tỉnh/ Thành phố" cạnh Địa chỉ, có lịch sử). Không phải thông tin liên hệ nên không che; Trợ lý AI không đọc | File có cột này; trước đây ghép vào Địa chỉ |
| Thời gian đăng ký eKYC | Nhận `d/m/yy hh:mm` (ví dụ 23/9/26 08:11, năm 20yy), `dd/mm/yyyy hh:mm` và chỉ ngày. File tải về ghi `dd/mm/yyyy hh:mm` | Định dạng chủ dự án đưa |
| Đăng ký eKYC | Có / Chưa (file tải về ghi "Chưa" khi chưa đăng ký) | Theo ghi chú "(có/chưa)" |
| File cũ | File 28 cột (03/12/2026) vẫn đọc được: "NĐBH chính", "Điện thoại di động", Email, Địa Chỉ, thông tin chăm sóc... vẫn nhận khi có | Không bắt tải lại file đã có |
| Bảng "Theo hợp đồng" | Hiện **đủ 24 cột cùng lúc**, mỗi dòng một hợp đồng; STT, Bên mua BH, Số HĐ sở hữu và các cột của bên mua **gộp ô** qua các hợp đồng của họ (như báo cáo Success). Vẫn phân trang theo bên mua; bỏ việc bấm "n hợp đồng" để mở. STT, Bên mua BH, Số HĐ sở hữu cố định bên trái trên desktop | Chủ dự án: bảng phải cho thấy tổng quan mọi phần của file (thay cách mở dòng của 04/12/2026) |
| Ô trống ở cột hợp đồng (sửa luật mục 19.4) | Tình trạng, Người được BH chính, Ngày hiệu lực, Ngày đáo hạn, Định kỳ đóng phí, Phí định kỳ/cơ bản định kỳ để trống thì **không còn bị từ chối cả dòng**: hợp đồng vẫn nhập, ô đó để trống (hoặc giữ giá trị đã có). Vẫn bắt buộc: Số HĐBH, Mã khách hàng, Bên mua BH | Yêu cầu "ô trống để trống chờ cập nhật tay"; hợp đồng nhập tay vốn cũng chỉ cần số (POL-2, 25/11/2026) |
| SĐT bị Excel bỏ số 0 | Ô số điện thoại lưu dạng số (912345678) được đọc lại thành 0912345678; trước đây bị bỏ qua kèm cảnh báo | Lỗi tìm thấy khi audit |

**Audit dữ liệu nhập ngày 07/12/2026** (file thật `HDBH_con_hieu_luc_ca_nhan_20261204_152829.xlsx`, 89 hợp đồng, 85 bên mua, đọc trên máy, không ghi vào DB): 89/89 hợp đồng và 85/85 bên mua qua hết luật kiểm tra ô, không lỗi, không cảnh báo. Đối chiếu với DB dev sau lần nhập trước: cả 89 hợp đồng khớp từng ô (mã khách, tên, NĐBH chính, tình trạng, hai ngày, định kỳ, ba loại phí, nợ APL, thụ hưởng, tỉ lệ chia). "Tỉnh/ Thành phố" chưa có trong DB vì cột mới thêm; nhập lại file sẽ điền. Còn mở, chờ chủ dự án:
- File thật này chỉ có 17 cột (không có Nhóm khách hàng, Ngày sinh, SĐT, Hôn nhân, D-Connect, eKYC). Các cột đó nằm ở file "Danh sách khách hàng" của Success; **đã làm** (mục dưới).
- File không có dòng "FC: mã - tên" (như file 04/12) do người không có mã đại lý (Admin) nhập thì mọi hợp đồng bị từ chối vì thiếu mã đại lý; người có mã đại lý nhập thì không sao.
- Cột "Phường/ Xã" của file không được lưu (không có trong 24 cột).
- Tên tỉnh ghi không thống nhất giữa các file ("Thành phố Hà Nội", "TP. Hà Nội"); hệ thống lưu đúng như file ghi.

## 2026-12-07: Nhập file "Danh sách khách hàng" của Success

Chủ dự án đồng ý ngày 07/12/2026: màn hình Nhập khách hàng đọc thêm file "Danh sách khách hàng" tải từ Success (một sheet, tiêu đề cột trong 10 dòng đầu, có "Mã Khách Hàng" và "Bên Mua BH" nhưng không có "Số HĐBH"). File này bổ sung thông tin bên mua mà file danh sách hợp đồng không có.

| Mục | Quyết định | Lý do |
|---|---|---|
| Đọc gì | Mỗi Mã khách hàng một dòng (dòng đầu khi mã lặp), gửi như sheet `02_Clients`: tên, Tỉnh/ Thành phố (của địa chỉ 1, không có thì địa chỉ 2), nhóm khách hàng, tổng HĐ còn / mất hiệu lực, ngày sinh, SĐT (nếu file có), hôn nhân, D-Connect và lần đăng nhập gần nhất, đã cập nhật căn cước (chỉ Có / Chưa, PDP-1), đăng ký eKYC và thời gian. Ô trống giữ nguyên giá trị đang có | Mã khách hàng định danh khách |
| Không đọc | Phường/ Xã 1 và 2, Biệt danh, Điểm Thưởng | Không có trong 24 cột; Điểm Thưởng có số lẻ (0,7) trong khi hệ thống lưu số nguyên, và đang ẩn trên màn hình |
| Sở hữu | Như mọi lần nhập khách (06/12/2026): người nhập có mã đại lý thành người phụ trách các khách trong file | Quy tắc cốt lõi "ai nhập là của người đó" |
| Tình trạng hôn nhân | Thêm "Ly thân" và "Góa" vào danh sách (cả form). Trước đây hai giá trị này làm cả dòng khách bị từ chối | File thật có cả hai |
| File Success nhiều sheet | File có sheet tên 01_ đến 07_ vẫn nhập như cũ, không bao giờ bị đọc nhầm thành danh sách khách hàng | Sheet 02_Clients của nó có cùng tên cột |
| Xem dạng bảng tính | File này cũng mở được ở "Xem dạng bảng tính", mỗi dòng một khách, không có cột "Số HĐ" | Như file danh sách hợp đồng |

Kiểm tra trên file thật `Danh_sach_khach_hang_20261204_153139.xlsx` (đọc trên máy, không ghi vào DB): 80 khách, 80/80 qua luật kiểm tra ô sau khi thêm "Ly thân" / "Góa" (trước đó 2 dòng bị từ chối). File này không có ngày sinh và số điện thoại (cột Ngày Sinh trống ở mọi dòng), nên hai trường đó vẫn chờ nhập tay.


## 2026-12-07: File sản phẩm bảo hiểm của Success, ghép với danh sách khách hàng

Chủ dự án yêu cầu ngày 07/12/2026: nhập file sản phẩm (`SanPhamBH.xlsx`, một sheet, tiêu đề cột ở dòng 2, 12 cột), ghép với danh sách khách hàng, hiện ở chi tiết khách hàng và trang Sản phẩm, không lưu trùng trường đã có ở file khách hàng.

| Mục | Quyết định | Lý do |
|---|---|---|
| Định danh | **Số HĐBH + STT SP** là một sản phẩm trên hợp đồng. Nhập lại file thì cập nhật, không sinh dòng mới. Nếu STT đổi, hoặc sản phẩm đã có từ nhập tay / sheet 04 (cùng tên, cùng loại, cùng người được BH), dòng cũ được nhận lại. Không có mã sản phẩm nên `productCode` của dòng nay không bắt buộc (khác mục 19.5) | File thật: STT từ 1 trong mỗi hợp đồng, không trùng; cùng sản phẩm cùng người có thể lặp trên một hợp đồng nên không dùng tên làm khóa |
| Trường trùng với file khách hàng | Mã khách hàng, Bên mua, NĐBH chính **không lưu lần hai**: chỉ đối chiếu, lệch thì cảnh báo (`product_holder_differs`, `product_insured_differs`) và giữ dữ liệu CRM. Điện thoại chỉ điền khi khách chưa có (CUS-3) và chỉ khi mã khách khớp; vẫn che theo PDP-3 | Yêu cầu tránh trùng trường |
| Trường của sản phẩm | STT SP, Loại sản phẩm (giữ đúng chữ: BẢO HIỂM CHÍNH, SONG HÀNH BẢO VỆ, BẢO HIỂM BỔ SUNG), Tên, Người được BH, Số tiền bảo hiểm, **Phí định kỳ của riêng sản phẩm** (`premiumVnd`, khác phí của hợp đồng), Tình trạng sản phẩm. Chỉ "BẢO HIỂM CHÍNH" có vai trò Chính (PRD-6). Nằm trong `policies.products`, không cần migration | Phí các sản phẩm đang hiệu lực cộng lại đúng bằng phí hợp đồng ở 89/89 hợp đồng của file thật |
| "Chi tiết theo điều khoản Hợp đồng" | Ô Số tiền bảo hiểm ghi câu này (214/427 dòng) được nhận và lưu nguyên chữ, hiện "Theo điều khoản". Chữ khác vẫn báo lỗi | File thật |
| Tên sản phẩm chưa có trong danh mục | **Giữ tên như file**, không tự thêm vào danh mục dùng chung; trùng tên (bỏ dấu, hoa thường) thì tự nối | Chủ dự án chọn |
| Hợp đồng chưa có trong CRM | **Báo lỗi dòng** (`product_policy_missing`): nhập file khách hàng trước. Hợp đồng nhân viên khác đang giữ: `policy_of_other_agent` như file hợp đồng (06/12/2026) | Chủ dự án chọn |
| Người được BH của sản phẩm | Trùng tên bên mua hoặc NĐBH chính thì nối với khách đó trên hợp đồng; người khác chỉ giữ tên (PRD-3, CUS-6). Ô trống: hiểu là NĐBH chính như sheet 04 (mục 19.5) | Nêu tên không được mở khách của người khác |
| Sản phẩm file không còn liệt kê | Giữ lại, không xóa | Success vẫn ghi sản phẩm đã chấm dứt kèm tình trạng |
| Màn hình | **Trang Sản phẩm** mở ở "Sản phẩm của khách" (`GET /clients/product-lines`, phân trang theo hợp đồng, lọc theo loại, hiệu lực, FC, tìm không dấu); danh mục là cách xem thứ hai (`?view=catalogue`). Phạm vi theo CUS-8. **Chi tiết khách hàng**: bảng sản phẩm và trang hợp đồng theo cột của file; tình trạng chỉ màu xanh khi cả sản phẩm và hợp đồng đang hiệu lực. Có "Xem dạng bảng tính" | Yêu cầu của chủ dự án |
| Màn hình **Nhập sản phẩm** (`/products/import`) | Chủ dự án yêu cầu thêm chỗ tải file sản phẩm cho khách đã có trong CRM: mục riêng trong nhóm "Dữ liệu", mở được từ trang Sản phẩm và từ bảng sản phẩm ở chi tiết khách. Chỉ ghép vào hợp đồng đã có, không tạo khách hay hợp đồng. Có file mẫu 12 cột (`GET /clients/product-lines/template.xlsx`). Chọn file sản phẩm ở Nhập khách hàng, hoặc ngược lại, thì màn hình báo và mở đúng màn hình kèm file đã chọn. API vẫn dùng phạm vi `CLIENTS`; lịch sử nhập ghi "Sản phẩm" | Mỗi màn hình nhập một loại dữ liệu (30/11/2026) |

DB dev: đã nhập `SanPhamBH.xlsx` ngày 07/12/2026 (427 sản phẩm trên 89 hợp đồng, 0 lỗi; nhập lần hai 427 dòng không đổi); 78/85 khách của file có số điện thoại từ file này.

## 2026-12-07: Form "Thêm khách hàng" theo 24 cột, chọn tỉnh từ danh mục, bảng "Theo khách hàng"

| Mục | Quyết định | Lý do |
|---|---|---|
| Form thêm tay | Nhóm "Hợp đồng" có thêm các cột hợp đồng của file: Người được BH chính, Tình Trạng, Định kỳ đóng phí, Ngày hiệu lực, Ngày đáo hạn, Tỉ lệ chia (chỉ đọc, 100%: hợp đồng nhập tay do một tư vấn viên phục vụ), Phí dự tính định kỳ, Phí định kỳ/cơ bản định kỳ, Phí cơ bản các kỳ trước chưa đóng, Nợ APL, Đã có người thụ hưởng. Nhóm "Thông tin khách hàng" thêm Tỉnh/ Thành phố, Sử dụng D-Connect, Thời gian đăng ký eKYC (sửa được ở "Sửa thông tin"). `POST /clients` nhận `policy: {...}` | Chủ dự án: form thêm tay có đủ các trường của bảng |
| Mã hợp đồng đã có | Thông tin hợp đồng gõ kèm **chỉ điền ô hợp đồng còn trống**, không ghi đè; phần được điền ghi vào lịch sử hợp đồng. Mã mới thì tạo hợp đồng với đủ thông tin đó. Người được BH chính trùng tên khách và khách là bên mua thì khách là NĐBH chính; tên khác là người chỉ có tên (PRD-3) | Thêm một người vào hợp đồng không được làm đổi hợp đồng của người khác |
| Tỉnh/ Thành phố | Chọn trong 34 tỉnh / thành phố sau 1/7/2025 (API `GET /geo/provinces` có sẵn, dùng chung với lead), lưu **tên chính thức** ("Thành phố Hà Nội"). Khi nhập file và khi lưu tay, tên viết khác ("TP. Hà Nội", "Hà Nội") được đổi về tên chính thức; tên không khớp tỉnh hiện tại (tỉnh cũ như "Hà Nam") giữ như file ghi | Tên tỉnh trong các file không thống nhất (audit 07/12) |
| Bảng "Theo khách hàng" | Số điện thoại tách thành cột riêng; độ rộng cột theo nội dung thật, tiêu đề không bị cắt. Số HĐBH ở bảng "Theo hợp đồng" mở chi tiết hợp đồng trên trang khách | Chủ dự án |

Tên tỉnh đã lưu trên DB dev được đổi về tên chính thức ngày 07/12/2026 theo yêu cầu chủ dự án (34 khách, ví dụ "TP. Hà Nội" → "Thành phố Hà Nội", "Tỉnh Bắc Ninh" → "Thành phố Bắc Ninh" theo danh mục mới). Không ghi vào lịch sử thay đổi vì là dọn dữ liệu, không phải người sửa. "Hà Nam" (tỉnh cũ, đã sáp nhập) giữ như file ghi. Cột này mới có từ hôm nay nên môi trường khác không cần đổi.

DB dev (07/12/2026): thêm 20 khách mẫu (mã khách `00910xxxxx`, số HĐ `0910xxxxx` / `0911xxxxx`) cho 5 tư vấn viên của "GA Thử nghiệm" (fc, fc2, fc3, fc4, Trưởng nhóm), mỗi người 4 khách, có khách 2 hợp đồng, để xem "Tổng data của GA". Thêm qua API bằng bộ chuyển tài khoản dev, nên có đủ liên kết và kiểm toán như nhập tay.
## Not built yet

| Rule | Item | Needed before go-live |
|---|---|---|
| USER-16 | Self-service "forgot password" by email; admins can create reset links today (no email service yet) | Yes |
| USER-3 | Sending invites by email; links are copied by hand for now | Yes |
| USER-4 | Full breached-password check; only a local list of common passwords exists | Yes |
| USER-16 | OIDC SSO for DLVN staff | Yes |
| USER-17 | 12-hour idle timeout for admins (OPEN in the spec) | PO decision |
| Section 17.1 | Redis-backed rate limits; the per-IP and per-user throttlers are in memory, so they are per process (Redis now runs, for realtime only). Sign-in counters are in PostgreSQL | Yes, once there is more than one instance |
| Section 17.1 | `Idempotency-Key` | Yes |
| Review | Role ceiling: a `users.manage` holder can still grant other users roles they do not hold | PO decision |
| Review | Audit chain uses unkeyed SHA-256, so someone with DB write access can rebuild it; needs an HMAC key outside the DB, external anchoring and a scheduled verifier | Yes |
| Review | Unaccepted invites hold an email forever, and the 409 reveals that an email exists in another GA (global uniqueness is USER-2) | PO decision |
| LEAD-19 | Kanban board; a stage can be changed from the detail screen | Later |
| LEAD-26, 27 | Consent rule for telesales campaigns; automatic assignment of form and file leads (round robin or by region, off by default) | When a GA asks for it |
| NOTE-8 | Attachments on notes (images, PDF up to 10 MB); object storage now exists (chat C4), the notes UI and API do not | With file storage (IMP-14) |
| Section 17.8 | `GET /clients/search` | When a search box needs it |
| CMT-3 for clients | A "new comment" label and tab on the client list | If owners ask for it |
| NTF-1 | Web push (PWA, VAPID keys, `pushSubscriptions`) and the daily email digest | After PWA and an email service |
| NTF-2 | "Import finished" and AI budget 80% / 100% notices | With background imports and the AI slice |
| TASK-5 | Quick note from the Today screen; bottom navigation on phones | Later |
| Section 16.3 | Exporting leads | Slice 6 |
| RPT-6 | Server-side export jobs with a signed link valid 15 minutes, masked Success data for Marketing | With list exports |
| RPT-7 | Nightly `dailyAgentStats` snapshot for large GAs | When a GA is large |
| R4, R6 | Activity targets, production | Waiting on sheet columns (IMP-33) |
| AGT-8 | Org chart export | Later |
| IMP-13 | Files of 2,000 rows or more are written in batches in the background with live progress (open question I), but inside the API process, not a queue worker; a write cut off by a restart is closed, not resumed; only 2,000 rows are measured | Before go-live |
| IMP-14 | Object storage for the original file | Before go-live |
| Review | Rate-limited sign-ins and bad reset or invite tokens are not audited; a lock only goes to the server log | Before go-live |
| AUD-1 | DB account limited to insert and find on `auditEvents`; development uses the root account and only the Mongoose model refuses changes | Yes |
| Section 5.2 | Secondary lists (lost reasons, needs, phone sources, regions, campaign types), logo, working calendar on the GA settings screen | With the features that use them; default list values wait on open question D |
| Section 2.2 | i18n English catalogue, PWA, Playwright E2E, CI | Later slices |

## 2026-12-09: File mã và loại sản phẩm của khách, hai tab ở "Nhập sản phẩm"

Chủ dự án gửi file `CategoryProductCRM.xlsx` ngày 09/12/2026 (một sheet, tiêu đề ở dòng 2, 59 mã) và yêu cầu nhập được, đặt ở tab thứ hai của màn hình Nhập sản phẩm.

| Mục | Quyết định | Lý do |
|---|---|---|
| Cột của file | Đọc **Mã sản phẩm, Loại sản phẩm, Tên sản phẩm**. "Nguồn mã" và "Số dòng trong CRM" là ghi chú, không lưu. File 11_Products vẫn đọc được như trước. Vai trò suy từ loại: chỉ "BẢO HIỂM CHÍNH" là Chính (PRD-6) | File khách không có cột vai trò |
| Loại sản phẩm | Cột mới `products.product_type`, giữ đúng chữ của Success, **tách khỏi `category`** (nhóm quyền lợi, COV-3) | Loại không nói sản phẩm là sức khỏe hay tai nạn; nhóm quyền lợi vẫn suy từ `category` rồi tên |
| Khớp sản phẩm của khách với mã | Theo **loại + tên** (bỏ dấu, hoa thường), thay cho chỉ theo tên (`productMatcher`). Mã chưa ghi loại đại diện cho mọi loại cùng tên, trừ loại đã có mã riêng. Chữ không ghi loại (file lead) hiểu là sản phẩm chính. Hai mã khớp như nhau thì không nối | 3 tên trong file có hai mã: sản phẩm chính (`BHC-`) và song hành (`SH-`) |
| Gắn mã cho sản phẩm đã có | Lưu danh mục (file hoặc form) là gắn mã ngay cho dòng sản phẩm đã nhập từ file sản phẩm, **ở mọi GA** vì danh mục dùng chung, trong cùng giao dịch. Chỉ đổi mã, không đổi trường khác. Dòng nhập tay (không có loại) giữ mã người nhập đã chọn. Nhật ký từng GA có ghi; GA khác không thấy tên người làm, và người làm chỉ thấy số dòng của GA mình (TEN-3) | Không phải nhập lại file sản phẩm |
| Mã cũ trùng tên | Màn hình liệt kê và có ô "Ẩn mã cũ" (chọn sẵn, bỏ được). Chỉ ẩn, không xóa | Tránh hai sản phẩm cùng tên khi thêm hợp đồng |
| Dòng lỗi | Thiếu loại, hoặc một loại + tên có hai mã trong file: bỏ qua dòng đó và báo lý do | Hai mã cho một sản phẩm thì không nối được |
| Màn hình | `/products/import` có hai tab: **Nhập sản phẩm** và **Nhập loại sản phẩm** (`?tab=types`), kèm file mẫu (`GET /platform/products/template.xlsx`) và bảng xem trước. Tab thứ hai chỉ Giám đốc GA thấy, đúng quyền của API danh mục (30/11/2026). Quản trị nền tảng nhập ở màn hình Danh mục sản phẩm | Yêu cầu của chủ dự án |
| Ai đang dùng sản phẩm nào | Danh mục ở trang Sản phẩm có thêm cột Loại sản phẩm (lọc được) và **Khách đang dùng** (sắp xếp được): số bên mua có sản phẩm đang hiệu lực, trong phạm vi người xem (CUS-8), `GET /clients/product-lines/usage` | Mục đích của file là biết khách dùng loại nào |

Đối chiếu với DB dev: 427/427 dòng sản phẩm khớp đúng một mã, số dòng từng mã trùng cột "Số dòng trong CRM". Đã nhập vào DB dev ngày 09/12/2026: thêm 59 mã, gắn mã cho 427 dòng, ẩn 4 mã DEMO trùng tên.

## 2026-12-09: Thông báo hoạt động theo cây đại lý: quản lý trực tiếp, Giám đốc GA, Quản trị viên (mở rộng NTF-2)

Chủ dự án yêu cầu 09/12/2026: người nhận thông báo theo sơ đồ cây đại lý, và hoạt động của cấp dưới báo cho quản lý trực tiếp. Ba điểm đầu là câu trả lời của chủ dự án cùng ngày.

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Hoạt động được báo | **Liên hệ khách** (gọi, Zalo, gặp ghi trên lead); **tiến độ lead** (thêm lead, chuyển giai đoạn, đánh dấu Chốt xịt / Không quan tâm); **khách và hợp đồng** (thêm khách, thêm hợp đồng). Không báo việc cần làm | Ba loại thông báo mới `TEAM_CONTACT`, `TEAM_LEAD`, `TEAM_CLIENT`, mỗi loại một công tắc ở Cài đặt thông báo (NTF-3), mặc định bật |
| Thời điểm | Báo ngay. Hoạt động tiếp theo cùng loại (cùng giai đoạn, với chuyển giai đoạn) của cùng một người trong ngày **cộng dồn** vào thông báo chưa đọc và đưa nó lên đầu; đã đọc rồi thì mở thông báo mới | Một trưởng nhóm 10 người có thể có khoảng 100 hoạt động mỗi ngày |
| Tên khách | **Không hiện**: chỉ tên cấp dưới, loại hoạt động, số lượng. Bấm vào mở báo cáo (hoạt động, chuyển đổi, pipeline, khối lượng chăm sóc), không mở lead hay khách | Giữ quyết định 27/11/2026: quản lý tuyến không xem khách của tuyến |
| Ai nhận | **Quản lý trực tiếp**: người đứng ngay trên người làm thao tác trong cây (phần tử cuối của `agents.ancestors`, AGT-3): hoạt động của tư vấn viên báo Trưởng nhóm, của Trưởng nhóm báo Trưởng ban; Trưởng ban không nhận hoạt động của tư vấn viên thuộc nhóm. **Giám đốc GA và Quản trị viên** nhận hoạt động của mọi người trong GA, không theo nhóm hay ban. Không ai nhận thông báo về việc chính mình làm; người vừa là quản lý trực tiếp vừa là Giám đốc chỉ nhận một. Đổi quản lý trên cây thì người mới nhận ngay | Chủ dự án nêu cụ thể 09/12/2026. "Toàn bộ" gồm cả hoạt động của Giám đốc (báo Quản trị viên) và của Quản trị viên (báo Giám đốc). Không bao giờ sang GA khác (TEN-7) |
| Quản lý không có tài khoản hoạt động | Không ai nhận thay; Giám đốc GA và Quản trị viên vẫn nhận như thường | NTF-5 |
| Không báo | Nhập file (lead, khách, hợp đồng, sản phẩm), form công khai, vòng quét tự động. Thêm khách kèm hợp đồng mới chỉ báo một lần (thêm khách); liên hệ đầu tiên làm lead sang "Đã liên hệ" chỉ báo là liên hệ | Nhập file là nạp dữ liệu hàng loạt; một thao tác một thông báo |
| Lead quá hạn của tuyến (`TEAM_OVERDUE`) | Trưởng ban, Trưởng nhóm nhận số lead quá hạn của **cả tuyến** theo cây, bấm vào mở báo cáo chuyển đổi 90 ngày | Từ 27/11/2026 số này chỉ còn đếm lead của chính họ, dù câu chữ ghi "Tuyến của bạn" |
| Danh sách chi tiết của báo cáo hoạt động (R2, 26/11/2026) | **Giữ như hiện tại**: bấm vào một số, quản lý tuyến vẫn thấy tên khách trong hoạt động của tuyến, không thấy số điện thoại. Chủ dự án quyết định 09/12/2026 | Ngoại lệ của quyết định 27/11/2026, chỉ cho danh sách này; thông báo vẫn không có tên khách và không mở danh sách này |

## 2026-12-09: Chỉ Giám đốc GA đứng đầu cây đại lý, mọi đại lý khác phải có quản lý (AGT-3, AGT-4, AGT-5)

Chủ dự án yêu cầu 09/12/2026: "Bỏ phần thêm cấp cao nhất này. ADMIN và chủ GA có thể tạo account thêm đại lý. Theo mô hình cây tài khoản admin được tạo ở dưới Chủ GA. Admin có thể tạo cấp dưới của mình luôn. Nếu không có quản lý thì sẽ bị đứng đầu cây điều này là sai nghiệp vụ dạng đa cấp".

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Thêm đại lý, đổi quản lý | Form "Thêm đại lý" và hộp "Đổi quản lý" không còn lựa chọn "Không có quản lý (cấp cao nhất)"; ô Quản lý là bắt buộc. API cũng chặn (CLAUDE.md quy tắc 9): `POST /agents` không có `managerCode` trả 400 `manager_required`, `PATCH /agents/:code/manager` với `managerCode: null` trả 400 `manager_required`. Ngoại lệ duy nhất: đại lý của Giám đốc GA (mã đại lý trên tài khoản GAD), hoặc đại lý đầu tiên của một GA chưa có Giám đốc GA trên cây (để bắt đầu cây) | Cây là mô hình đa cấp, người không có quản lý sẽ thành gốc thứ hai |
| Giám đốc GA | Đứng đầu cây, không có quản lý: đặt quản lý cho Giám đốc GA trả 409 `director_heads_tree` (mã lỗi mới). Khung chi tiết của Giám đốc GA chỉ còn "Sửa thông tin" (không có "Đổi quản lý", "Xóa khỏi cây"); sơ đồ vẫn cho kéo ô của Giám đốc GA để sắp xếp nhưng không thả lên người khác. `GET /agents/tree` trả thêm `directorCode` (chỉ khi Giám đốc GA nằm trong cây người xem thấy) | Sửa thông tin Giám đốc GA vẫn bình thường vì form sửa không có ô Quản lý |
| Quyền | Admin và Giám đốc GA đã có `agents.edit_tree` mặc định (Admin giữ mọi quyền trừ cài đặt AI, quyết định 04/12/2026), không cần đổi. Tài khoản Admin vào cây dưới Giám đốc GA (quyết định 29/11/2026) và Admin thêm được đại lý dưới chính mình | |
| Nhập file 01_Agents | Khi Giám đốc GA đã có trên cây, đại lý đã có trên cây mà dòng để trống ô Quản lý thì giữ quản lý hiện tại (cảnh báo `manager_missing_kept`), không còn bị xóa quản lý và thành gốc cây. Đại lý mới để trống Quản lý vẫn nhập như trước (tạm đứng đầu cây) cho đến khi chủ dự án trả lời câu hỏi M | Chưa chặn dòng mới vì file Success thật có thể có đại lý đầu nhánh để trống Quản lý mà không phải Giám đốc GA: bỏ qua dòng đó thì cả nhánh bên dưới thành gốc tạm, tệ hơn hiện nay. Mẫu tải về (test 28) và các file thử của test nhập cũng có dòng như vậy |

## 2026-12-09: Sơ đồ tổ chức kéo thả và xóa đại lý khỏi cây (AGT-1, AGT-5, AGT-8, DATA-8)

Chủ dự án yêu cầu 09/12/2026: "làm visual phần cây đại lý để người dùng hình dung được", "điều phối nhân viên chuyển đổi giữa phòng ban, xóa sửa nhân viên". Các điểm dưới là câu trả lời của chủ dự án cùng ngày.

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Sơ đồ | Màn hình "Cây đại lý" có thêm kiểu xem "Sơ đồ" (`?view=chart`): sơ đồ khối từ trên xuống, mỗi ô là một thẻ đại lý (chủ dự án chọn cùng ngày: vòng tròn chữ viết tắt tên, tên, dòng "cấp bậc · mã", chấm "Ngưng hoạt động" khi ngưng; số người trong nhóm là nút nhỏ giữa cạnh dưới, bấm để mở / đóng nhánh), bấm thẻ để xem chi tiết. Vẽ bằng **React Flow** (`@xyflow/react`, MIT) và xếp cây bằng `d3-hierarchy` (ISC), chủ dự án chọn cùng ngày vì sơ đồ HTML trước đó "cứng nhắc": kéo nền để di chuyển, cuộn / chụm hai ngón để phóng to thu nhỏ (cả điện thoại), nút "Xem toàn bộ sơ đồ", bản đồ thu nhỏ trong modal phóng to. Thay "xuất sơ đồ tổ chức" của AGT-8: xem ngay trên màn hình, không xuất file | Chủ dự án chọn "Sơ đồ khối, kéo thả" |
| Phóng to | Nút "Phóng to" ở thanh công cụ (cả kiểu Cây và Sơ đồ) mở sơ đồ trong modal gần kín cửa sổ (`?zoom=1`, `Dialog size="full"`), kéo thả như trên trang. Chủ dự án chọn cùng ngày bố cục "Sơ đồ + khung chi tiết": một thanh công cụ duy nhất phía trên (tìm kiếm, mở / thu gọn tất cả, "Định dạng lại", thu nhỏ / mức phóng to / phóng to / xem toàn bộ), bản đồ thu nhỏ ở góc phải trên (ẩn dưới 1024 px), bấm vào một người thì thông tin hiện ở khung bên phải ngay trong modal, modal không đóng; sửa, đổi quản lý, xóa mở hộp thoại chồng lên modal. Trên điện thoại khung chi tiết nằm dưới sơ đồ và chỉ hiện khi đã chọn một người | Chủ dự án yêu cầu 09/12/2026: "Click phóng to hiển thị Modal lớn" |
| Sắp xếp tự do | Chủ dự án quyết định cùng ngày: mọi người xem sơ đồ đều kéo được ô tới chỗ trống, cả nhánh đang mở của người đó đi theo; vị trí chỉ lưu ở trình duyệt đó (`localStorage`, `lib/chartPositions.ts`), không lưu lên máy chủ, không đổi dữ liệu. Nút "Định dạng lại" ở góc sơ đồ xóa vị trí đã kéo, mọi ô về chỗ theo cây, rồi canh lại để thấy toàn bộ sơ đồ (mức phóng to tối đa 100%, người đang chọn vẫn được chọn). Chủ dự án yêu cầu cùng ngày "ở định dạng lại sẽ đặt lại focus luôn" và báo "khi zoom nhỏ tôi đặt lại không được": nút nay luôn bấm được (trước đây bị tắt khi chưa kéo ô nào, nên chỉ thu nhỏ hay kéo khung thì không có đường về), và khung được tính thẳng từ bố cục cây, đặt ngay không chạy hiệu ứng (`fitView` của React Flow 13 chỉ xếp hàng chờ lần cập nhật ô kế tiếp, ô vừa trả về mất kích thước đã đo, hiệu ứng từ mức thu nhỏ có lúc dừng ở khung đầu). |
| Chuyển phòng ban | Người có `agents.edit_tree` kéo một ô thả lên ô khác (cả trên điện thoại; khi đó nhánh về chỗ theo cây, dù xác nhận hay hủy): hỏi xác nhận rồi gọi API đổi quản lý (AGT-5, liên kết sửa tay được giữ qua các lần nhập). **Đi cùng cả nhóm**: cấp dưới đi theo người được chuyển. Không thả được lên chính mình, cấp dưới của mình hay quản lý hiện tại | Chủ dự án chọn "Đi cùng cả nhóm"; dùng lại API đã có |
| Xóa đại lý | Nút "Xóa khỏi cây" (`DELETE /agents/:code`, quyền `agents.edit_tree`), xem trước bằng `GET /agents/:code/removal`. **Không xóa cứng** (AGT-1, DATA-8): đại lý bị ẩn khỏi cây, sơ đồ, danh sách chọn người (`agents.removed_at`, `removed_by`), chuyển "Ngưng hoạt động", ngày chấm dứt là hôm nay nếu còn trống; hồ sơ giữ để lịch sử và báo cáo cũ còn tên, số liệu | Chủ dự án chọn "Ẩn khỏi cây, giữ hồ sơ" |
| Dữ liệu của người bị xóa | **Chuyển hết cho Giám đốc GA**: lead (kể cả lead trong thùng rác; có lịch sử, kiểm toán từng lead, thông báo cho Giám đốc), khách hàng (liên kết nhập tay / từ file), hợp đồng (người phục vụ, tỉ lệ: Giám đốc đã có trên hợp đồng thì cộng tỉ lệ), hồ sơ yêu cầu bảo hiểm, việc đang mở. Yêu cầu phân công đang chờ giao cho người này bị hủy. Hoạt động Success đã ghi giữ nguyên tên người làm | Chủ dự án: "Chuyển hết data khách hàng Lead cho Chủ GA đảm bảo dữ liệu được bảo toàn không mất"; hợp đồng chọn "Chuyển sang Giám đốc GA" |
| Cấp dưới | Cấp dưới trực tiếp lên dưới quản lý của người bị xóa (người ở đỉnh cây thì cấp dưới lên đỉnh), liên kết đánh dấu sửa tay | Không ai bị treo khỏi cây |
| Tài khoản | **Khóa** (DISABLED, xóa mật khẩu, MFA, phiên đăng nhập), kể cả lời mời chưa nhận; không mở lại được, không mời ai bằng mã này, không đổi mã của ai sang mã này (`agent_removed`) | Chủ dự án chọn "Khóa tài khoản" |
| Không xóa được | Giám đốc GA (`agent_is_director`), chính mình (`cannot_remove_self`); GA chưa gắn mã đại lý cho Giám đốc thì chưa xóa được ai (`director_not_on_tree`). Đại lý GA khác: 404 (TEN-7) | Phải có người nhận dữ liệu |
| Nhập file sau đó | File đại lý có dòng của người đã xóa: bỏ qua dòng, cảnh báo `agent_removed`; cột Quản lý ghi người đã xóa: giữ quản lý hiện tại, cảnh báo `manager_removed`; không tạo lại người đã xóa từ cột Quản lý. Trong file Success, mã của người đã xóa coi như không có trên cây | Chủ dự án chọn "Không tạo lại, báo cảnh báo" |
| Cả thao tác | Một giao dịch; kiểm toán `DELETE agent` kèm số bản ghi đã chuyển, `ASSIGN` cho lead và khách, `UPDATE user` cho tài khoản | AUD-3 |

## 2026-12-10: Tư vấn viên tự nhập file lead thì lead về chính người đó (đổi IMP-24)

Chủ dự án quyết định ngày 10/12/2026: "nhân viên nào upload phần danh sách lead lên thì là lead của người đó nhận luôn phân công. Admin có thể thay đổi phân công cho người khác". Lý do: trên staging, 975/1025 lead do FC tự nhập rơi vào "Chưa phân công" vì tên trong cột tư vấn viên không ghép được với cây đại lý, FC không thấy lead của mình và nhập lại nhiều lần.

| Điểm | Cách làm | Khác đặc tả |
|---|---|---|
| Ai nhận lead | Người nhập có mã đại lý và **không** có quyền `leads.manage`: mọi lead mới trong file giao cho người đó; cột tư vấn viên không được đọc để phân công, màn nhập không còn bước "Ghép tư vấn viên" mà báo lead sẽ giao cho bạn (`uploaderAssignee` trong `leads/import/lead-import-plan.rules.ts`) | IMP-24: cột đại lý quyết định, giá trị không ghép được để chưa phân công |
| Lead đã có | Lead đang chưa có ai phụ trách thì về người nhập, kể cả khi dòng không mới hơn: khi đó chỉ đổi người phụ trách, thông tin lead giữ nguyên theo IMP-26 và dòng báo `lead_claimed` (`planClaim`). Lead của tư vấn viên khác giữ người phụ trách | IMP-26: dòng không mới hơn thì bỏ qua cả dòng |
| Người chia lead | Ai có `leads.manage` (Giám đốc GA, Admin) vẫn chia theo cột tư vấn viên như IMP-24, rồi phân công lại khi cần | Mọi tài khoản đều có mã đại lý (29/11/2026), nên phải tách theo quyền |
| Lead đã nhập trước ngày này | Không tự chuyển khi deploy. Ở tab "Chưa phân công", Giám đốc GA hoặc Admin thấy số lead do tư vấn viên tự nhập mà chưa ai phụ trách và bấm "Trả về người đã nhập" để giao một lần cho đúng người nhập (`uploaderHandback` trong `leads/assignment/lead-assignment.service.ts`, API `GET/POST /leads/uploader-handback`). Chỉ lấy lead từ file, chưa từng được phân công hay trả về kho, người nhập đang hoạt động, có trên cây đại lý và không phải Giám đốc GA/Admin. Đây là phân công bình thường: lịch sử, việc liên hệ, thông báo, nhật ký từng lead. Tư vấn viên nhập lại file của mình cũng nhận lại lead như trên | |
| File nhập lại trong ngày | Khi mọi dòng của file lead đều "Giữ nguyên", trang lần nhập giải thích vì sao và rằng không cần nhập lại (`imports.allSkippedLeads`) | |

Cũng ngày 10/12/2026, sau khi xem lịch sử nhập trên staging: ô `Quản lý` và `Tư vấn tài chính` của file cây đại lý chấp nhận khoảng trắng quanh dấu ":" và "-", ví dụ `FC : 1190977 - Họ tên` (`parseAgentRef` trong `imports/parsing/agent-cells.rules.ts`). Đặc tả AGT-2 ghi regex `^(\w+):\s*(\d+)-(.+)$`, vốn từ chối khoảng trắng trước ":" và quanh "-".

## 2026-12-10: Nguồn lead mặc định và nguồn từ file (trang "Nguồn gốc lead")

Chủ dự án yêu cầu ngày 10/12/2026: tư vấn viên nhập file sẽ ghi nhận nhiều nguồn, nên cần ô đặt một nguồn làm mặc định (có popup xác nhận), và nguồn thường có nút sửa để chuyển sang nguồn khác. Làm thử ở trang riêng trước; chủ dự án duyệt cùng ngày nên đã gộp vào trang "Nguồn gốc lead" (`CatalogPage` với `only="source"`), trang thử đã bỏ.

| Điểm | Cách làm |
|---|---|
| Nguồn mặc định | Cột mới `lead_options.is_default`. Nguồn Giám đốc GA hoặc Admin thêm trong danh mục (một hoặc nhiều) là mặc định; nguồn do file thêm (IMP-25) thì không. Migration đặt "KH hội thảo", "KH thị trường" và nguồn đã thêm bằng "Thêm nhiều" là mặc định; các nguồn còn lại chờ rà soát |
| Đặt làm mặc định | `POST /lead-options/:id/make-default` (Giám đốc GA, Admin), có ghi audit; nguồn cũng hiện lại trong ô chọn. Chưa có thao tác bỏ mặc định |
| Chuyển sang nguồn khác | `POST /lead-options/:id/merge` với `targetId`, chỉ cho nguồn từ file. Mọi lead mang nguồn đó đổi sang nguồn đích, mỗi lead một dòng lịch sử `source`; `updated_at` của lead không đổi, để IMP-26 không coi đây là cập nhật. Nguồn cũ được ẩn và ghi `merged_into`; file hoặc form ghi tên cũ (mọi kiểu hoa thường, dấu) được hiểu là nguồn đích. Nguồn đã chuyển vào nguồn cũ cũng đi theo |
| Số lead theo nguồn | `GET /lead-options/source-counts` (Giám đốc GA, Admin), hiện ở cột "Số lead" |
| Trang "Nguồn gốc lead" | Giữ thêm, thêm nhiều, đổi tên, biểu tượng, ẩn/hiện, thứ tự, xóa như trước; thêm tab Tất cả / Nguồn mặc định / Nguồn từ file / Đã chuyển, cột "Số lead" và "Mặc định". Nguồn từ file xếp theo số lead giảm dần (tab này không có cột thứ tự); ô "Mặc định" mở popup xác nhận; nút bút (chỉ nguồn từ file) mở hộp chọn nguồn đích; tab "Đã chuyển" ghi nguồn nhận. Sửa nguồn vẫn chỉ Giám đốc GA trên giao diện (29/11/2026), API cho cả Admin như các thao tác danh mục khác |

## 2026-12-10: Cột "Thao tác" bằng icon ở các bảng danh sách

Chủ dự án muốn mỗi bảng có cột "Thao tác" căn giữa, dùng icon thay chữ: mắt để xem, bút để sửa (tên hiện khi rê chuột). Đã áp dụng cho Danh sách lead (mắt mở khung chi tiết, bút mở modal trạng thái), Danh sách khách hàng theo hợp đồng, Chiến dịch (bút mở form sửa, cần quyền quản lý chiến dịch, CMP-5), Danh mục sản phẩm (bút mở form sửa, chỉ Giám đốc GA) và Sản phẩm của khách (mắt mở hợp đồng trên trang khách, bút mở form sửa hợp đồng). Bút chỉ hiện với người được sửa: API sản phẩm của khách trả thêm `canEdit` theo CUS-6, như danh sách hợp đồng. Nền phía sau mọi modal giờ mờ nhẹ.

## 2026-12-10: Thanh cuộn chỉ hiện khi đang cuộn

Chủ dự án muốn thanh cuộn mỏng, nhẹ và chỉ hiện khi cuộn. Toàn app: thanh cuộn rộng 6 px, ẩn khi đứng yên, hiện trong lúc một khung đang cuộn và thêm 0,9 giây sau đó (`frontend/src/lib/scrollbars.ts` gắn `data-scrolling` lên khung đang cuộn, `index.css` tô thanh theo thuộc tính này), và hiện khi trỏ chuột vào chính thanh. Bảng (Ant Design) vẫn hiện thanh khi rê chuột lên bảng, để người dùng biết bảng cuộn ngang được.

## 2026-12-10: "Đã chốt" chuyển lead thành khách hàng; lý do chốt xịt chỉ chọn trong danh mục

Chủ dự án quyết hai điều, khác đặc tả LEAD-11 và OPT (lý do chốt xịt trước đây gõ tự do được):

| Mục | Quyết định | Cách làm |
|---|---|---|
| "Đã chốt" | Không nhập số hồ sơ / số hợp đồng ở ô trạng thái nữa. Chọn "Đã chốt" thì nhân viên điền các trường bắt buộc của khách hàng (MAN-2: mã hợp đồng, vai trò, mã khách hàng với bên mua bảo hiểm, họ tên), đã điền sẵn từ lead; khi lưu, lead chuyển sang khách hàng | `POST /leads/{id}/convert` (`clients/lead-link/lead-convert.service.ts`): một giao dịch đặt lead `WON` với số hợp đồng (LEAD-11 vẫn đúng vì số hợp đồng có trong form), thêm khách trên hợp đồng đó cho người phụ trách lead (MAN-1 đến MAN-3) và liên kết lead với khách (LEAD-32, CUS-4). Một bước lỗi thì không bước nào được lưu. Lead đã là khách hàng thì `409 lead_already_client`. Giao diện: modal "Sửa" ở danh sách lead và khung trạng thái ở trang lead mở `LeadConvertDialog` (`?convert=<id lead>`), lưu xong mở trang khách hàng. Lead vẫn ở danh sách lead với "Đã chốt" và giai đoạn "Đã nộp HSYCBH" |
| Kanban | Kéo sang "Đã nộp HSYCBH" vẫn cần số hồ sơ hoặc số hợp đồng như LEAD-19 | Chưa đổi; hỏi chủ dự án nếu muốn kéo thả cũng chuyển thành khách hàng |
| Lý do chốt xịt | Nhân viên chỉ chọn lý do trong danh mục, không gõ lý do mới. Chỉ Giám đốc GA và Admin thêm, sửa lý do (Danh mục > Lý do chốt xịt; trước đây Admin chỉ xem danh mục) | API trả `400 unknown_option` khi lý do không có trong danh mục (trừ lý do lead đang mang). GA chưa có lý do nào thì chưa đánh dấu Chốt xịt được: Giám đốc GA hoặc Admin cần thêm lý do trước. File nhập không bị kiểm tra này |

## 2026-12-10: Định nghĩa lại các "trạng thái" của lead, nút sửa ở từng dòng

Danh sách lead có bốn thứ cùng gọi là "trạng thái", dễ lẫn. Chủ dự án chọn giữ ba trường và đặt tên rõ:

| Tên mới | Trường | Nghĩa |
|---|---|---|
| Nhu cầu (trước: "Tình trạng TVV") | `interest` | Khách muốn gì sau cuộc gọi: Chưa nghe máy, Chưa xác định, Không quan tâm, Quan tâm nhân thọ, Quan tâm thẻ rời |
| Kết quả chăm sóc (trước: "Trạng thái hiện tại TVV", "Trạng thái") | `care_status` | Nhân viên chăm sóc khách tới đâu: Đang chăm sóc, Đã chốt (cần số HSYCBH hoặc số HĐ, LEAD-11), Chốt xịt (cần lý do), Không quan tâm |
| Giai đoạn | `stage` | Bước bán hàng, là cột Kanban; tự đổi theo hai trường trên (LEAD-19, OPT-7) |
| Cần chú ý (trước: cột "Trạng thái") | tín hiệu | Nhãn hệ thống: Quá hạn, Mới giao, Góp ý mới, Tự khai thác, Đang hỗ trợ; không sửa tay |

File tải về và file nhập vẫn dùng tên cột của file khách hàng. Bảng lead có thêm cột "Thao tác" ở cuối (cố định bên phải trên màn hình rộng): nút bút mở modal sửa Nhu cầu và Kết quả chăm sóc (`frontend/src/components/LeadStatusDialog.tsx`, `?status=<id lead>`), cùng quy tắc với khung trạng thái ở trang lead; ô lý do và số hồ sơ / hợp đồng luôn hiện, chỉ mở khi cần, để modal không đổi chiều cao. Tab "Theo nhân viên" chuyển lên ngay sau "Tất cả".

## 2026-12-10: Thêm cột làm việc ở tab "Theo nhân viên" của Danh sách lead

Chủ dự án muốn thấy nhân viên đã liên hệ, đã báo cáo lead tới đâu. Bảng thêm 6 cột, khung chi tiết hiện cùng các số đó, và mỗi khách hàng hiện thêm lần liên hệ gần nhất, trạng thái hiện tại TVV và tiến độ tư vấn TVV.

| Cột | Cách đếm |
|---|---|
| Mới tháng này | Lead có ngày nhận lead (LEAD-5) từ ngày 1 của tháng hiện tại, giờ Việt Nam |
| Tiềm năng | Lead còn mở (chưa phát hành, chưa thất bại) có tình trạng TVV là giá trị được đánh dấu "cơ hội" trong danh mục của GA (mặc định: Quan tâm nhân thọ, Quan tâm thẻ rời) |
| Đã liên hệ / Chưa liên hệ | Lead đã có lần liên hệ đầu tiên (ghi tương tác hoặc phân loại tình trạng TVV) / phần còn lại của tổng |
| Đã báo cáo / Chưa báo cáo | Lead đã có tình trạng TVV, trạng thái hiện tại TVV hoặc tiến độ tư vấn TVV / phần còn lại của tổng |

Cách hiểu "tiềm năng" và "báo cáo" là do nhóm phát triển chọn khi chủ dự án chưa định nghĩa; đổi được nếu chủ dự án muốn khác (ví dụ tính theo số lần liên hệ).

## 2026-12-10: File khách hàng 3 sheet (Khách hàng, Sản phẩm, Loại sản phẩm) theo kịch bản 09/12, mã sản phẩm mới chờ duyệt

Chủ dự án gửi file "Danh sach hop dong CRM co ma san pham - update 0912.xlsx" và chốt ngày 10/12/2026: **một hợp đồng mang một mã sản phẩm, một sản phẩm có nhiều sản phẩm con**. Cùng ngày, chủ dự án thấy bản dựng đầu tiên "đi hơi sai" và yêu cầu làm lại đúng kịch bản đã chốt ngày 09/12/2026 (bản dựng cũ chưa commit ở nhánh `feature/lead-client-excel`, màn `/clients/import-book`). Chủ dự án chọn: dùng hàng chờ duyệt, đổi file khách hàng sang 30 cột, giữ tên mục "Nhập tất cả thông tin khách hàng".

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Mục "Nhập tất cả thông tin khách hàng" | Trang `/clients/import-all` (menu Dữ liệu, quyền `imports.upload`) đọc cả 3 sheet theo tiêu đề cột, không theo tên sheet (`lib/clientBookFile.ts`), rồi gửi Khách hàng + Sản phẩm trong **một** lần nhập (02_Clients, 03_Policies, 04_Policy_Products), chỉ ghi khi bấm "Xác nhận ghi" (IMP-3). File không sửa danh mục sản phẩm | Thay bản 10/12 đầu tiên, trong đó Giám đốc GA nạp thẳng sheet Loại sản phẩm vào danh mục và dòng sản phẩm nhận mã theo loại + tên |
| Khóa nối | Sản phẩm → Khách hàng bằng Số HĐBH, mỗi dòng nhận ra theo Số HĐBH + STT SP; Sản phẩm → Loại sản phẩm bằng **Mã sản phẩm**. Dòng có mã thì mang đúng mã của file (`codeOf` trong `product-file-plan.rules.ts`); dòng không có mã vẫn được nhận ra theo loại + tên như quyết định 09/12/2026. Tên hoặc loại trống ở sheet Sản phẩm lấy từ dòng cùng mã ở sheet Loại sản phẩm | Cột "Mã sản phẩm" của file Nhập sản phẩm (nếu có) cũng được đọc như vậy |
| Mã chưa có không chặn file | Mã danh mục chưa có (NEW), hoặc có nhưng file ghi khác tên, loại, vai trò (DIFFERENT), vào hàng "Mã sản phẩm chờ duyệt" của GA khi lần nhập được ghi (bảng `product_code_requests`, migration `1767456000000-product-code-review`, module `products/code-requests/`, trang `/product-codes` ở menu Thiết lập, thông báo `PRODUCT_CODES_PENDING` cho Giám đốc GA và Quản trị viên, trừ người nhập). Quyền mới `products.review`: Giám đốc GA và Quản trị viên có sẵn, không vai trò nào khác được cấp | Hợp đồng đã nhập giữ mã trong file. Danh mục dùng chung: mã một GA đã thêm thì không còn chờ ở GA khác |
| Duyệt một mã | Thêm: vào danh mục chung ở trạng thái Nháp, tên và vai trò theo file (sửa được). Gộp: thành mã phụ của một mã có sẵn (`products.alias_of`), ẩn khi chọn sản phẩm mới. Bỏ qua: danh mục giữ nguyên (cách duy nhất cho DIFFERENT). Có kiểm toán; "Mã sản phẩm gốc" ở sheet Loại sản phẩm chỉ là gợi ý cho người duyệt | Mã thế hệ mới (BHC-ATSH1 bên cạnh BHC-ATSH) do người duyệt quyết định gộp hay thêm, không đoán |
| File khách hàng 30 cột | Sheet Khách hàng và file danh sách hợp đồng 1 sheet (mẫu, Tải về, bảng "Theo hợp đồng") dùng đúng 30 cột của file thật, theo thứ tự của file: bỏ "Tuổi", thêm Giới Tính, Email, Địa Chỉ, Tổng HĐ còn / mất hiệu lực, Thời gian đăng nhập D-Connect gần nhất, Lịch sử chăm sóc. File 24 và 28 cột cũ vẫn tải lên được | Thay layout 24 cột ngày 07/12/2026. Email, Địa Chỉ, Lịch sử chăm sóc che như SĐT (`seesPhoneOf`, CLAUDE.md quy tắc 3). Nhãn cột "Người được BH chính" nay là "NĐBH chính" như file, ở cả form thêm hợp đồng |
| File mẫu | `GET /clients/contracts/book-template.xlsx`: Khách hàng (30 cột), Sản phẩm (10 cột như file thật), Loại sản phẩm (Mã, Loại, Tên, Mã sản phẩm gốc), Hướng dẫn; dữ liệu giả, danh sách chọn loại sản phẩm | Đã thử ngày 10/12/2026 với file của khách: 85 khách, 89 hợp đồng, 427 sản phẩm, 55 mã, không từ chối, không cảnh báo (mọi dòng "Không đổi", lần nhập thử đã hủy) |
| Xem trước file | Nút "Xem dạng bảng tính" ở trang này mở file (giữ trên trình duyệt như màn Nhập khách hàng) với một tab cho mỗi sheet: Khách hàng, Sản phẩm, Loại sản phẩm (`bookSheets` trong `lib/clientBookFile.ts`, `?view=` trong `ImportSheetPage.tsx`, `?from=all` để nút quay lại về đúng trang). Sau "Kiểm tra file", lỗi được đánh dấu trên đúng sheet của nó. Nút "Xem các cột" (`TemplatePreview`) cạnh "Tải file mẫu" liệt kê cột của từng sheet trong file mẫu, kèm giá trị ví dụ | Chủ dự án yêu cầu 10/12/2026 "làm phần preview file" và "preview các cột" |
| Ba sheet, ba màn | Màn Nhập khách hàng và Nhập sản phẩm vẫn tự chọn sheet của mình trong file 3 sheet (`insurerFile`, `findProductSheet`); tab Nhập loại sản phẩm vẫn để Giám đốc GA nạp danh mục trực tiếp | |
| Mã sản phẩm của hợp đồng | Là mã của dòng "BẢO HIỂM CHÍNH". Các dòng SONG HÀNH BẢO VỆ, BẢO HIỂM BỔ SUNG là sản phẩm con | Một sản phẩm chính có thể mua nhiều lần trên một hợp đồng với số tiền khác nhau (chủ dự án xác nhận 10/12/2026, ví dụ hợp đồng 003232524: hai dòng BHC-ATHTTD 700 triệu và 50 triệu): mỗi dòng là một dòng "Chính" riêng, nhận ra theo STT SP (test `product-file-plan.spec.ts`, `code-requests.e2e-spec.ts`) |

## 2026-12-10: Trợ lý AI không nhận địa chỉ nhà trong văn bản tự do (AI-19, PDP-7)

Đặc tả AI-19 liệt kê tên, số hợp đồng, email, số điện thoại, dãy số dài và câu về sức khỏe, nhưng không nói địa chỉ; đầu file bộ ẩn danh lại ghi là có xóa địa chỉ mà code chưa làm. Chủ dự án chọn sửa ngày 10/12/2026, theo CLAUDE.md quy tắc 5 (AI không bao giờ nhận danh tính thật): địa chỉ nhà chỉ ra đúng một người như số điện thoại.

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Cái bị ẩn | Trong câu hỏi, ghi chú, góp ý và lịch sử hội thoại gửi cho AI: số nhà kèm tên đường, đường / phố / ngõ / ngách / hẻm / kiệt, phường / xã / thị trấn / thôn / xóm / ấp / tổ / khu phố, chung cư / tòa nhà / căn hộ / block / lô, cùng quận và tỉnh viết tiếp trong cùng địa chỉ, thành `[địa chỉ]` | Chạy sau tên, email, số điện thoại, dãy số dài (`blankAddresses` trong `ai/privacy/address.rules.ts`, gọi cuối `Pseudonymizer.scrub`) |
| Cái được giữ | Quận, huyện, tỉnh, thành phố đứng một mình ("khách ở quận 7", "sống ở Hà Nội"); ngày, số tiền, tuổi; từ thường trùng từ địa chỉ ("trên đường đi", "tổ chức", "căn bản") | Không chỉ ra nhà ai mà nhân viên cần để hẹn gặp; tỉnh của lead vốn đã gửi cho AI |
| Giới hạn | Nhận diện bằng mẫu chữ, nghiêng về ẩn thừa: một tên riêng viết hoa ngay sau địa chỉ có thể bị ẩn theo. Địa chỉ viết không theo mẫu (không số nhà, không từ khóa) như "nhà gần chợ Bến Thành" không nhận ra, giống AI-21 với tên lạ | Test `ai/test/unit/address.spec.ts` có cả câu phải ẩn và câu phải giữ |

## 2026-12-09: Tab "Theo nhân viên" ở Danh sách lead: tổng quan lead của từng nhân viên

Chủ dự án yêu cầu 09/12/2026: một bảng tổng quan lead của nhân viên, bấm vào thấy khách hàng nhân viên đó đang có. Chủ dự án chọn: chỉ người quản lý lead xem, chi tiết hiện ở khung bên phải.

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Ai xem | Chỉ người có quyền `leads.manage` (Giám đốc GA, Admin): tab chỉ hiện với họ, API `GET /leads/by-agent` trả 403 cho người khác, kể cả quản lý tuyến | Họ vốn đã thấy mọi lead của GA (LEAD-6), nên không mở thêm dữ liệu cho ai; quản lý tuyến vẫn không mở khách của tuyến (27/11/2026) |
| Bảng | Mỗi đại lý đang làm việc một dòng (cả người chưa có lead), thêm dòng "Chưa phân công" ở đầu, rồi theo số lead giảm dần: Tổng, Đang chăm sóc (chưa phát hành, chưa thất bại), Phát hành, Thất bại, Quá hạn (LEAD-29), Chưa xem (nhân viên chưa mở lead được giao). Đại lý đã ngưng mà còn giữ lead vẫn có dòng, gắn nhãn "Ngưng hoạt động" | Tổng các dòng bằng số ở tab "Tất cả"; thấy ngay ai đang ôm nhiều lead, ai chưa có việc |
| Khung chi tiết | Bấm một dòng: số lead theo từng giai đoạn, rồi danh sách khách đang phụ trách (tên, SĐT, giai đoạn, mức quan tâm, ngày cập nhật), 20 khách một trang; bấm tên mở trang lead. "Mở trong danh sách" chuyển sang tab "Tất cả" lọc sẵn theo nhân viên đó | Danh sách khách lấy từ API danh sách lead có sẵn, nên SĐT che đúng quy tắc PDP-3 (Giám đốc GA thấy, Admin thấy dạng che) |
| Trạng thái trong URL | `?tab=byAgent&agent=<mã>` (`NONE` cho lead chưa giao), trang khách `agentPage` | Tải lại trang vẫn ở đúng nhân viên |

## 2026-12-09: Góp ý của lead nằm trong tab "Thông tin", không còn tab riêng

Chủ dự án yêu cầu 09/12/2026, để Giám đốc GA nhận xét khách hàng và nhân viên thấy ngay khi mở lead. Thay quyết định "CMT-1 trong tab riêng".

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Chỗ hiện | Khung "Góp ý" ở đầu cột phải của tab "Thông tin", trên "Cập nhật trạng thái"; trên điện thoại nằm sau khung thông tin lead | Ở cuối khung thông tin (dài) thì màn hình 1280 px không thấy, nhân viên dễ bỏ qua |
| Ai viết, ai thấy | Không đổi: mọi người xem được lead viết góp ý, không @nhắc tên (29/11/2026); người được giao nhận thông báo | Chỉ là chuyển chỗ trên giao diện, API không đổi |
| Link cũ | Thông báo góp ý vẫn mở `?tab=comments` (cả thông báo đã gửi trước đó): trang mở tab "Thông tin" và cuộn tới khung góp ý | Không phải sửa thông báo đã lưu |

## 2026-12-09: Giám đốc GA thấy thông tin liên lạc của mọi khách trong GA (đổi PDP-3)

Chủ dự án quyết định 09/12/2026, để Giám đốc GA dễ kiểm soát việc tư vấn của nhân viên. Thay một phần quyết định 03/12/2026 ("không ai thấy số của khách người khác, kể cả Giám đốc GA và Quản trị viên") và 04/12/2026 (xung đột số, tìm theo số khi gợi ý liên kết).

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Ai | Chỉ Giám đốc GA (vai trò GAD). Quản trị viên, Trưởng ban, Trưởng nhóm, người hỗ trợ và FC khác vẫn bị che như cũ | Chủ dự án chọn; quản lý tuyến vẫn không thấy khách của tuyến (27/11/2026) |
| Thấy gì | Mọi thông tin liên lạc: số điện thoại, email, điện thoại nhà, địa chỉ, và ghi chú chăm sóc của khách hàng | Cùng một nhóm dữ liệu với quyết định 03/12 và 06/12/2026 |
| Khách nào | Mọi lead và khách hàng của GA, kể cả lead chưa giao | Giám đốc GA là người chia lead |
| Ở đâu | Danh sách, chi tiết, lịch sử, thùng rác, file tải về, danh sách hợp đồng và sản phẩm, xem địa chỉ hợp đồng, lỗi của lần nhập file lead, báo trùng số khi thêm lead (có link tới lead), tìm theo số ở danh sách lead, khách hàng và gợi ý liên kết | "Ở mọi chỗ" theo câu trả lời của chủ dự án |
| Sửa | Giám đốc GA vốn sửa được khách hàng; nay ô liên lạc không còn bị khóa với Giám đốc GA. Lead vẫn chỉ người được giao sửa (LEAD-7) | Ô liên lạc chỉ khóa khi giá trị bị che |
| Trợ lý AI | Trợ lý AI của Giám đốc GA đọc được ghi chú chăm sóc như FC phụ trách: tên và số vẫn được ẩn trước khi gửi, câu về sức khỏe bị bỏ | Quy tắc 5 của CLAUDE.md không đổi: AI không nhận danh tính thật |
| Kiểm toán | Không đổi: xem khách, tải file, xem địa chỉ hợp đồng vẫn ghi kiểm toán | |

## 2026-12-09: Hai nguồn khách "KH hội thảo" và "KH thị trường" có sẵn ở mọi GA

Chủ dự án yêu cầu 09/12/2026. Thay dòng "GA mới: danh sách nguồn gốc trống" ngày 29/11/2026.

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Chỗ thêm | Danh sách "Nguồn gốc lead" của GA: form thêm / sửa lead, bộ lọc và báo cáo theo nguồn dùng ngay | Đây là danh sách nguồn khách duy nhất của CRM; "Nguồn SĐT" là danh sách khác |
| GA đã có, GA mới | Migration `CustomerSources1767283200000` thêm vào cuối danh sách của mọi GA đã có; GA mới có sẵn (`DEFAULT_SOURCES`). GA đã có nguồn cùng tên (khác hoa thường, dấu) thì giữ nguyên | Staging và production có ngay khi triển khai, không phải nhập tay |
| Sửa được | Không phải giá trị hệ thống: Giám đốc GA, Quản trị viên đổi tên, ẩn, xóa như nguồn tự thêm; xóa rồi không tự thêm lại | OPT-5 chỉ khóa giá trị mà pipeline và báo cáo cần |
| Nguồn "Hội thảo" đã có | Giữ nguyên, không gộp với "KH hội thảo" | Yêu cầu là bổ sung; lead cũ đang dùng nguồn "Hội thảo" |

## 2026-12-11: Duyệt file nhập và xóa dữ liệu của một lần nhập

Chủ dự án yêu cầu 11/12/2026: Giám đốc GA và Quản trị viên kiểm tra file lead, file khách hàng của nhân viên trước khi ghi; file đã ghi mà sai thì xóa dữ liệu của đúng lần nhập đó để nhân viên nhập lại theo file mẫu. Đặc tả chưa có luồng duyệt file nhập (IMP-3 ghi ngay khi người nhập xác nhận).

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| Ai duyệt, ai xóa | Quyền mới `imports.review`: chỉ Giám đốc GA và Quản trị viên, không cấp được cho vai trò khác qua ma trận phân quyền (`RUNNER_ONLY_PERMISSIONS`) | Chủ dự án chọn |
| File nào phải duyệt | File lead và file Success phạm vi khách hàng (kể cả file nhiều sheet) của người không có `imports.review`. File đại lý giữ như cũ. File của Giám đốc GA, Quản trị viên ghi ngay | Chủ dự án chọn "file lead và file khách hàng" |
| Gửi duyệt | Sau "Kiểm tra file", nhân viên bấm "Gửi duyệt" thay cho "Xác nhận ghi" (gọi thẳng `commit` trả 409 `import_review_required`). Trạng thái mới "Chờ duyệt"; Giám đốc GA và Quản trị viên nhận thông báo | Chưa có dữ liệu nào được ghi khi chờ |
| Duyệt và ghi | Ghi với tư cách người nhập: dữ liệu vẫn thuộc người nhập (quyết định 06/12/2026), lead mới về người nhập như cũ. Người nhập đã bị khóa hoặc mất quyền nhập thì trả 409 `import_uploader_inactive` | Người duyệt chỉ kiểm tra, không thành chủ dữ liệu |
| Từ chối | Bắt buộc có ghi chú (tối đa 1000 ký tự); các dòng tạm của file bị xóa; người nhập nhận thông báo, đọc ghi chú trên trang lần nhập và tải lại file đã sửa ("Nhập lại file") | Chủ dự án: "khi từ chối có ghi chú để nhân viên làm theo" |
| Xóa dữ liệu lần nhập | Chỉ file lead hoặc file khách hàng đã ghi. Bắt buộc có ghi chú; trạng thái thành "Đã xóa dữ liệu"; không hoàn tác; người nhập nhận thông báo | Chủ dự án: "bắt buộc upload lại file đó" |
| Xóa gì (file lead) | Xóa hẳn mọi lead do lần nhập tạo (nguồn `IMPORT`, cùng thời điểm ghi, cùng người nhập), kể cả lead đã có người chăm, cùng ghi chú, việc, góp ý, lịch sử của lead đó. Nhập lại được ngay với cùng số điện thoại | Chủ dự án chọn "xóa hết" và "xóa hẳn" |
| Xóa gì (file khách hàng) | Xóa hẳn khách hàng và hợp đồng do lần nhập tạo, mọi hợp đồng của khách đó, hồ sơ yêu cầu bảo hiểm, liên kết gia đình, chăm sóc, giới thiệu, ghi chú, việc, góp ý của khách. Lead liên kết với khách bị xóa giữ nguyên, chỉ bỏ liên kết. Khách khác có tên trên hợp đồng bị xóa được tính lại người phụ trách (CUS-4) | |
| Giữ nguyên | Lead, khách, hợp đồng đã có từ trước mà file chỉ cập nhật giữ giá trị hiện tại. Mọi lần nhập khác (ngày khác, người khác) không bị ảnh hưởng. Lịch sử thay đổi (`record_changes`) và yêu cầu mã sản phẩm giữ nguyên vì chỉ được thêm | Chủ dự án chọn "giữ nguyên dữ liệu hiện tại" |
| Giới hạn đã biết | Dòng sản phẩm, hồ sơ yêu cầu bảo hiểm, hoạt động Success mà file thêm vào khách hoặc hợp đồng đã có từ trước không nhận diện được theo lần nhập nên giữ nguyên | Bảng không lưu lần nhập đã tạo dòng đó |
| Kiểm toán, thông báo | Gửi duyệt, duyệt, từ chối ghi `UPDATE` trên `import` (`meta.review`); xóa ghi `DELETE` kèm số bản ghi đã xóa và ghi chú, trong cùng giao dịch (AUD-3). Thông báo loại `IMPORT_REVIEW` | |
| Lịch sử nhập | Lọc theo trạng thái, loại file (Lead / File Success) và người nhập (người nhập chỉ với ai xem được mọi lần nhập); banner "N file đang chờ bạn duyệt" cho người duyệt | Chủ dự án: "quản lý các lần nhập liệu của user" |

Bổ sung cùng ngày 11/12/2026 (chủ dự án: "Làm những phần này", "khi xóa phải có cảnh báo cho người dùng về mặt dữ liệu"):

| Mục | Quyết định | Lý do / hệ quả |
|---|---|---|
| File sản phẩm (chỉ sheet `04_Policy_Products`) | Chỉ Giám đốc GA và Quản trị viên nhập (`imports.review`); tư vấn viên gửi lên nhận 403 `forbidden`, nút "Nhập từ Excel" ở trang Sản phẩm ẩn với tư vấn viên. File của Giám đốc, Quản trị viên thêm dòng sản phẩm vào mọi hợp đồng trong GA (không còn lỗi `policy_of_other_agent`); hợp đồng vẫn thuộc tư vấn viên phụ trách. File khách hàng có sheet 03 + 04 của tư vấn viên vẫn mang theo dòng sản phẩm như cũ | Chủ dự án chọn "GĐ/Admin thêm vào mọi HĐ" |
| Sửa ô, bỏ dòng khi chờ duyệt | Khi file đang "Chờ duyệt", người duyệt xem từng dòng của file (tab "Sửa các dòng của file"), sửa ô sai hoặc bỏ dòng. File được kiểm tra lại theo người nhập sau mỗi lần sửa; khi duyệt chỉ ghi các dòng còn lại và đúng. Ô liên lạc (điện thoại, email, địa chỉ, thông tin chăm sóc) bị che với Quản trị viên nên giữ nguyên như trong file (quy tắc bảo mật số 3). Bỏ dòng có hộp xác nhận nói rõ dòng đó sẽ không được ghi | Kiểm toán `UPDATE` trên `import` với `meta.review` `ROW_EDITED` (chỉ tên cột đã sửa, không ghi giá trị ô) hoặc `ROW_REMOVED`. Lưu thêm cột `import_rows.cells` (dòng bị từ chối cũng được lưu để sửa) |
| Xóa một phần lần nhập đã ghi | Hộp "Xóa dữ liệu của lần nhập" liệt kê lead hoặc khách hàng do lần nhập tạo, kèm số ghi chú, việc, hợp đồng, hồ sơ của từng bản ghi. Không chọn gì là xóa toàn bộ; chọn một số bản ghi thì chỉ xóa các bản ghi đó, lần nhập vẫn "Đã ghi" và hiện ghi chú xóa một phần. Chỉ xóa được bản ghi do đúng lần nhập đó tạo. Số điện thoại trong danh sách bị che với Quản trị viên | Kiểm toán `DELETE` với `meta.review = REVERTED_PART`; người nhập nhận thông báo |
| Xóa khách hàng | Giám đốc GA và Quản trị viên xóa hẳn một khách hàng từ trang khách hàng (menu "..."): cùng mọi hợp đồng khách là bên mua hoặc người được bảo hiểm chính, hồ sơ yêu cầu bảo hiểm, quan hệ gia đình, ghi chú, việc, góp ý. Lead liên kết giữ lại, chỉ bỏ liên kết. Tư vấn viên nhận 403; khách GA khác trả 404 | Chủ dự án chọn "Xóa cùng hợp đồng". Kiểm toán `DELETE` trên `client` (chỉ số hợp đồng, hồ sơ đã xóa) |
| Cảnh báo trước khi xóa | Mọi thao tác xóa nói trước dữ liệu nào sẽ mất, kèm số lượng và "không hoàn tác được": xóa lần nhập (toàn bộ hoặc một phần), bỏ dòng khi duyệt, xóa khách hàng (`GET /clients/:id/removal`, `GET /imports/:id/created`) | Chủ dự án yêu cầu |
| Nhập cây đại lý | Chỉ Giám đốc GA và Quản trị viên (`imports.agent_tree`). Nhân viên (FC, UM, BM...) không còn nhập file đại lý: API trả 403 `forbidden`, mục "Nhập đại lý" và nút "Nhập từ Excel" ở trang Đại lý ẩn với họ. Quyền này không còn hiện trong ma trận phân quyền và không cấp được cho vai trò khác (`RUNNER_ONLY_PERMISSIONS`). Đổi AGT-4: trước đây nhân viên được cập nhật dòng của mình và tuyến dưới, FC chưa có trên cây được tạo dòng của chính mình | Chủ dự án yêu cầu 11/12/2026: "Nhân viên không có quyền hạn nhập đại lý. Chức năng này dành riêng cho Admin và Chủ GA" |
| Sửa lead do tư vấn viên nhập | Không đổi: Giám đốc GA và Quản trị viên vốn đã sửa được mọi lead của GA (LEAD-7 qua `leads.manage`); ô liên lạc vẫn bị che với Quản trị viên | Đã kiểm tra, không cần đổi quy tắc |

## 2026-12-13: Đổi mã đại lý của tài khoản thì dữ liệu đi theo mã mới

Chủ dự án hỏi 13/12/2026: nhân viên được nhập mã đại lý sau, hoặc mã bị sửa về sau, thì lead của người đó có đổi theo không. Trước đây không: lead, khách hàng, hợp đồng và việc gắn với **mã đại lý**, không gắn với tài khoản, nên sửa mã trên tài khoản thì mọi thứ vẫn đứng tên mã cũ, người đó không còn thấy, và không ai được báo (mã cũ không tính là "người đã nghỉ" vì tài khoản vẫn hoạt động). Chủ dự án chọn: "Chuyển cả lead và khách", và "thêm pop up khi đổi mã nhân viên".

| Điểm | Cách làm | Lý do |
|---|---|---|
| Cái gì chuyển | Khi tài khoản đang có mã A được sửa thành mã B (`PATCH /users/:id`): lead đang giao cho A (ghi lịch sử người phụ trách A → B và audit `ASSIGN` từng lead, lý do `code_changed`), khách hàng, liên kết khách, hợp đồng (`agents`, `current_agent_codes`, `servicing_agent_code`), hồ sơ yêu cầu bảo hiểm, **mọi** việc (cả việc đã xong) và yêu cầu phân công đang chờ gửi tới A. Ai thấy và sở hữu khách được tính lại (CUS-4) | Cùng người, chỉ đổi mã. Dùng lại các bước của "Xóa đại lý khỏi cây" (09/12/2026, `AgentRemovalStepsService`), chuyển sang mã mới thay vì sang Giám đốc GA |
| Khác với xóa đại lý | Tài khoản không bị khóa (bước tài khoản `removalOnly`); lead giữ nguyên thời điểm, người giao và trạng thái đã xem; không gửi thông báo "được giao lead"; yêu cầu phân công đang chờ chuyển sang mã B chứ không bị hủy | Người đó vẫn đang làm việc với chính những lead này |
| Cây đại lý | Nếu mã B chưa có trên cây và người sửa có `agents.edit_tree`: đại lý mã A nhận mã B, giữ quản lý, vị trí và đội nhóm (tuyến dưới đổi `manager_code`, cây tính lại `ancestors`), audit `UPDATE agent`. Nếu B đã có trên cây thì cây giữ nguyên | Quản lý tuyến (SCOPE-1) không mất tuyến khi đổi mã; ô chọn đại lý không hiện một người hai lần |
| Không chuyển | Lịch sử: `interactions`, `success_activities`, `imports.agent_code`, audit cũ | Là dữ liệu đã xảy ra |
| Tài khoản chưa có mã rồi mới nhập mã | Không có gì để chuyển (lead chỉ giao được theo mã). Lead nhân viên tự nhập lúc chưa có mã vẫn dùng "Trả về người đã nhập" (10/12/2026) | |
| Hộp xác nhận | Form "Sửa người dùng": đổi mã đang có sang mã khác thì bấm Lưu hiện hộp xác nhận "Đổi mã đại lý của X từ A sang B?" kèm số lead, khách hàng, hợp đồng, việc, yêu cầu phân công sẽ chuyển (`GET /users/:id/code-change`). Ô "Quản lý trực tiếp" báo đại lý mã cũ sẽ nhận mã mới. Sau khi lưu, thông báo nói đã chuyển những gì | Như mọi thao tác ảnh hưởng nhiều dữ liệu (quyết định 11/12/2026) |
| Audit | Bản ghi `UPDATE user` có `meta.moved` (số đã chuyển), cùng giao dịch với việc chuyển (AUD-3) | |

## 2026-12-13: Nhân viên chỉ quản lý data của chính mình khi nhập file (đổi một phần quyết định 06/12/2026)

Chủ dự án báo 13/12/2026: "FC nào thì tự quản lý data phần FC đó, hiện tại đang lỗi FC A đang bị lọt danh sách vào FC B", lỗi nghiêm trọng. Rà trên DB dev bằng từng tài khoản FC/UM của GA Thử nghiệm: danh sách khách hàng, hợp đồng, lịch sử nhập của mỗi FC chỉ có của chính họ; lead của FC khác chỉ hiện ở người được Giám đốc GA thêm làm **người hỗ trợ** (tab "Đang hỗ trợ", số đã che, quyết định 26/11/2026, giữ nguyên). Hai đường làm data của FC A sang FC B nằm ở **nhập file**:

| Điểm | Trước | Từ 13/12/2026 |
|---|---|---|
| File khách hàng của nhân viên (không phải file toàn GA) có mã khách hàng đang thuộc nhân viên khác | Người nhập thành **đồng sở hữu** khách, thấy số điện thoại, và file ghi đè các cột của khách (quyết định 06/12/2026 "trùng khách thì cùng sở hữu"). Trưởng nhóm nhập mã khách của FC dưới mình cũng thành chủ | Dòng bị từ chối `client_of_other_agent` ("Khách hàng này đã thuộc nhân viên khác nên không nhập được vào dữ liệu của bạn..."); khách giữ nguyên, người nhập không thấy khách. Trừ khi chính file có hợp đồng của người nhập cho khách đó (người nhập phục vụ hợp đồng, như trước 06/12) |
| File lead của nhân viên (không có `leads.manage`) có số điện thoại đang là lead của nhân viên khác | File mới hơn thì **ghi đè** lead của người kia (tên, nguồn, nhu cầu, kết quả chăm sóc, tiến độ, ghi chú); cũ hơn thì báo "bỏ qua" | Dòng bị từ chối `lead_of_other_agent`; lead giữ nguyên và vẫn của người kia |
| File của Giám đốc GA, Quản trị viên (toàn GA) | | Không đổi: file khách làm khách thành của người nhập (06/12/2026), file lead chia theo cột tư vấn viên (IMP-24) |
| Hợp đồng của nhân viên khác | Đã từ chối `policy_of_other_agent` từ 06/12/2026 | Không đổi |

Code: `lead-import-plan.rules.ts` (`planLeads`), `success-plan.rules.ts` (`planClients`, `heldByOtherAgent`), lời nhắn ở `imports/parsing/import-messages.constants.ts`. Test: `leads/test/e2e/import.e2e-spec.ts`, `clients/test/e2e/list-visibility.e2e-spec.ts` (mục 12.2), unit `lead-import-plan.spec.ts`, `success-plan.spec.ts`.

Rà tiếp cùng ngày theo yêu cầu "check lại luồng logic data khách hàng và lead của tất cả các role" (chạy thử từng role trên DB dev và đọc code mọi đường đọc lead / khách). Danh sách, chi tiết, tìm theo số, xuất file, bảng tin, báo cáo số liệu, AI đều đúng: Giám đốc GA thấy hết, Quản trị viên thấy hết với liên hệ bị che, Trưởng ban / Trưởng nhóm / FC chỉ thấy của mình (cộng lead mình hỗ trợ, số che). Sửa thêm:

| Điểm | Trước | Từ 13/12/2026 |
|---|---|---|
| Việc của lead khi lead chuyển sang người khác (giao lại, nhập file) | Chỉ huỷ việc liên hệ tự động; lịch hẹn, việc tiếp theo vẫn ở người cũ, nên người cũ vẫn thấy tên lead ở Việc cần làm, Hôm nay, Lịch, file .ics | Việc còn mở chuyển sang người được giao mới; việc đã xong giữ ở người đã làm |
| File 05_Applications của Trưởng ban / Trưởng nhóm có mã đại lý của FC dưới tuyến | Được ghi, và hồ sơ làm người nhập thành chủ khách của FC (thấy liên hệ) | Từ chối `out_of_scope`: file của nhân viên chỉ ghi hồ sơ dưới mã của chính họ |
| Dòng sản phẩm không có "STT SP" trên hợp đồng của FC dưới tuyến | Trưởng tuyến ghi được, thêm được người được bảo hiểm | Chỉ hợp đồng của chính người nhập (như dòng có "STT SP") |
| Số điện thoại khách trong file hoạt động (07) ở màn hình duyệt | Không che với người không phải người nhập / Giám đốc GA | Che như các cột liên hệ khác |
| Nhập file lead bằng tài khoản nhân viên không có mã đại lý và không có `leads.manage` | Bỏ qua kiểm tra chủ lead, ghi đè được lead của bất kỳ ai | Không được nhập (403) |

Còn để chủ dự án quyết:
1. Người hỗ trợ có tiếp tục thấy lead của người khác trong danh sách không (hiện có, số che).
2. ~~Ma trận phân quyền vẫn cho cấp cho FC/UM/BM các quyền mở data toàn GA.~~ Chủ dự án quyết 13/12/2026: "chỉ để Chủ GA và Admin có quyền xem". `users.manage`, `leads.manage`, `reports.view_all`, `imports.view_all`, `imports.tenant_wide`, `agents.edit_tree` vào `RUNNER_ONLY_PERMISSIONS` (`access/permissions/permissions.rules.ts`): trang phân quyền không còn hiện chúng, lưu ma trận thì bỏ đi, và quyền đã cấp từ trước (vd. trên staging) bị bỏ qua ngay khi chạy bản mới, không cần migration.
3. Danh sách chi tiết báo cáo hoạt động (R2) cho trưởng tuyến thấy tên lead, tên khách và ghi chú liên hệ khách của FC dưới tuyến (quyết định 26/11 và 29/11/2026), trái tinh thần "trưởng tuyến không thấy khách của tuyến" (27/11/2026).
4. File của nhân viên ghi một hợp đồng / hồ sơ mới của chính họ có mã khách của FC khác thì họ thành chủ khách đó (khách mua thêm hợp đồng qua người khác là thật, nhưng file cũng có thể khai sai); hiện chỉ có bước duyệt của Giám đốc GA chặn.
5. Các cột lead "CDYT - TRANG CÁ NHÂN", "Link tham khảo", "Thông tin thêm" không bị che với Quản trị viên và người hỗ trợ.

## 2026-12-13: Tab "Theo nhân viên" theo mẫu bảng tính "Theo dõi lead theo nhân viên" của GA

Chủ dự án gửi mẫu bảng tính "THEO DÕI LEAD THEO NHÂN VIÊN", duyệt bản xem thử ở trang riêng rồi bảo thay luôn (13/12/2026). Bảng của tab "Theo nhân viên" ở Danh sách lead giờ theo mẫu (chỉ người có `leads.manage`: Giám đốc GA, Quản trị viên), API `GET /leads/tracking`, chỉ số lượng. Bấm một dòng nhân viên vẫn mở hộp chi tiết như trước (số theo giai đoạn, khách đang phụ trách, `GET /leads/by-agent`); trang xem thử đã gỡ. Các cột cũ Tiềm năng, Đã báo cáo / Chưa báo cáo, Phát hành, Thất bại, Quá hạn, Chưa xem không còn trên bảng, vẫn có trong hộp chi tiết.

| Cột của mẫu | Trong CRM |
|---|---|
| Tổng lead, Mới trong tháng, Đã liên hệ | Như tab "Theo nhân viên" (quyết định 10/12/2026) |
| Chưa liên hệ sau 12 giờ | Chưa có lần liên hệ, phân loại quan tâm hay trạng thái chăm sóc, đã giao quá 12 giờ (lead chưa giao: tính từ lúc vào CRM). Cố định 12 giờ theo mẫu, khác hạn liên hệ của GA (mặc định 48 giờ) |
| Phân loại quan tâm | Mỗi giá trị "quan tâm" đang dùng trong danh mục của GA một cột |
| Trạng thái hiện tại | Mỗi trạng thái chăm sóc trong danh mục một cột, thêm "Đang chăm sóc - Tiềm năng cao" = Đang chăm sóc và quan tâm thuộc loại cơ hội (nhân thọ, thẻ rời). chủ dự án xác nhận cách tính này 13/12/2026 (CRM không có trạng thái riêng) |
| Nguồn gốc lead | Mỗi nguồn trong danh mục một cột; "Khác" là lead không có nguồn hoặc nguồn không còn trong danh mục |
| Dòng Tổng cộng, Chưa phân công | Có; sau đó mỗi đại lý đang làm việc một dòng, cả người chưa có lead |

Màu nền theo nhóm cột của mẫu (cam, tím, xanh) không làm vì quy tắc giao diện (chỉ màu xanh cho thao tác). 

## 2026-12-15: Quản lý tuyến (UM, BM) thấy lead và khách của tuyến dưới (đổi quyết định 27/11/2026, PDP-3)

Chủ dự án yêu cầu 15/12/2026: "cho Role UM quản lý thấy được data lead của nhân viên nó quản lý", trả lời câu hỏi làm rõ cùng ngày: áp dụng cho cả UM và BM; thấy đầy đủ liên hệ của lead; xem và sửa lead; mở cả khách hàng của tuyến. Thay dòng "Thấy khách" và "Phần 2" của quyết định 27/11/2026 và phần "quản lý tuyến" của PDP-3 (03/12/2026, 09/12/2026).

| Điểm | Trước | Từ 15/12/2026 |
|---|---|---|
| Tuyến của một người | | Mã đại lý của họ và mọi đại lý có họ trong `ancestors` trên Cây đại lý (SCOPE-1, SCOPE-2), tính trên server mỗi lần (`AccessService.lineCodes`). FC: chỉ mã của mình. Giám đốc GA, Quản trị viên: không đổi (toàn GA) |
| Lead: thấy (LEAD-6) | Chỉ lead của mình | Lead của cả tuyến: danh sách (tab "Tất cả" hiện cho quản lý tuyến, lọc theo người phụ trách trong tuyến), bảng, chi tiết, số đếm các tab, chiến dịch, trợ lý AI, thông báo sáng |
| Lead: liên hệ (PDP-3) | Che | Thấy số điện thoại, email, địa chỉ của lead tuyến dưới, cả trong lịch sử đổi số, file xuất và tìm theo số (số chỉ tìm ra lead của tuyến mình). Báo trùng số (LEAD-1) nêu lead nếu nó thuộc tuyến |
| Lead: sửa (LEAD-7) | Không | Sửa thông tin, giai đoạn, quan tâm, trạng thái chăm sóc, việc cần làm của lead tuyến dưới, đánh dấu tham dự hội thảo, xin người hỗ trợ |
| Lead: ghi chú cá nhân, ghi liên hệ | Chỉ người phụ trách viết; người phụ trách, Giám đốc GA, Quản trị viên đọc | Không đổi (quyết định 29/11/2026): quản lý tuyến dùng góp ý |
| Lead: liên kết / chuyển thành khách (LEAD-32) | | Chỉ người phụ trách lead và người quản lý lead (`requireLinkable`), vì việc này ghi sang khách hàng, mà khách của tuyến quản lý tuyến chỉ được xem. Quản lý tuyến nhận `403 lead_not_yours`, nút ẩn (`canLink`) |
| Lead: phân công | | Không đổi: cần `leads.assign_line` (mặc định không cấp từ 04/12/2026) và vẫn qua Giám đốc duyệt; nay chọn được lead của tuyến |
| Khách: thấy (CUS-5, CUS-8) | Chỉ khách của mình | Khách và hợp đồng của cả tuyến. Trang Khách hàng: "Data khách hàng của tôi" (mặc định, CUS-7) và "Tổng data của tuyến", lọc theo đại lý trong tuyến; danh sách hợp đồng lọc theo đại lý |
| Khách: liên hệ | Che | Thấy (bổ sung cùng ngày, xem dưới) |
| Khách: ghi chú chăm sóc | Che | **Vẫn che** (chỉ người phụ trách và Giám đốc GA) |
| Khách: sửa (CUS-6) | | Không: `403 client_not_yours` như trước; thêm người vào hợp đồng của đại lý tuyến dưới bị từ chối `policy_not_yours` (`ClientAccess.changeReach`) |
| Trợ lý AI | Lead / khách của mình | Lead và khách của tuyến (RLS `crm_ai` nhận mã của tuyến); prompt BM / UM sửa theo. AI vẫn không nhận liên hệ hay danh tính thật |

Bổ sung cùng ngày 15/12/2026, chủ dự án: "Tab Theo nhân viên ở danh sách lead mở cho Giám đốc và admin cả UM. Mở phần liên hệ khách cho role Chủ GA, Admin, UM luôn."

| Điểm | Trước | Từ 15/12/2026 |
|---|---|---|
| Tab "Theo nhân viên" (`/leads/by-agent`, `/leads/tracking`) | Người quản lý lead (`leads.manage`: Giám đốc GA, Quản trị viên) | Thêm quản lý tuyến (UM, BM): chỉ các đại lý đang làm việc trong tuyến, không có dòng lead chưa giao; dòng "Tổng cộng" là tổng của tuyến. Lead một người chỉ hỗ trợ không tính (`reachOnly`). FC vẫn `403` |
| Liên hệ của **khách** (số điện thoại, email, số nhà, địa chỉ, địa chỉ liên hệ của hợp đồng) | Người phụ trách khách, Giám đốc GA | Thêm Quản trị viên (mọi khách của GA) và quản lý tuyến (khách của tuyến): `seesClientContactOf`, `ClientAccess.seesContact`. Có ở danh sách khách, chi tiết, hợp đồng, file xuất hợp đồng, dòng sản phẩm, nút xem địa chỉ liên hệ của hợp đồng (vẫn ghi nhật ký). Tìm theo số ra mọi khách mà người tìm thấy số (`phoneSeen`) |
| Ghi chú chăm sóc của khách | Người phụ trách, Giám đốc GA | **Không đổi**: chủ dự án chỉ nói "phần liên hệ"; Quản trị viên và quản lý tuyến vẫn thấy che |
| Liên hệ của **lead** với Quản trị viên | Che | **Không đổi**: yêu cầu chỉ nói khách hàng. Quản lý tuyến vẫn thấy liên hệ lead của tuyến như trên |
| Lịch sử đổi thông tin khách | Luôn lưu số đã che | Không đổi (PDP-9) |

Chưa làm, để chủ dự án quyết nếu cần:
1. Quản trị viên có thấy liên hệ của **lead** như của khách không.
2. Ghi chú chăm sóc của khách có mở cho Quản trị viên và quản lý tuyến như phần liên hệ không.
3. Câu hỏi mở 3 của quyết định 13/12/2026 (báo cáo R2 cho trưởng tuyến thấy tên lead, khách của tuyến) nay khớp với quyết định này.

## 2026-12-15: "Theo nhân viên" thành trang "Báo cáo lead" riêng trên thanh bên

Chủ dự án yêu cầu (15/12/2026): tách tab "Theo nhân viên" ở Danh sách lead ra thành một mục riêng trên thanh bên, tên "Báo cáo lead".

| Điểm | Quyết định |
|---|---|
| Đường dẫn | `/leads/report` (`frontend/src/pages/LeadReportPage.tsx`); trên thanh bên ngay dưới "Trang chủ", ngoài các nhóm (chủ dự án chỉnh cùng ngày) |
| Ai thấy | Như tab cũ: người có `leads.manage` (Giám đốc GA, Quản trị viên) và quản lý tuyến UM, BM (`canSeeLeadReport` ở `lib/nav.ts`); FC không thấy, vào thẳng đường dẫn thì bị chặn |
| Nội dung | Giữ nguyên: bảng theo dõi lead theo nhân viên, bấm dòng mở hộp chi tiết (`?agent=`); API không đổi (`GET /leads/tracking`, `GET /leads/by-agent`) |
| Danh sách lead | Bỏ tab "Theo nhân viên"; liên kết cũ `?tab=byAgent` rơi về tab đầu tiên |
| "Mở trong danh sách" | Mở `/leads?tab=all&assignee=<mã>` (Danh sách lead, lọc theo nhân viên) |

## 2026-12-15: Căn cột bảng: tên nhân viên không bị cắt, cột ngắn vừa nội dung, tiêu đề xuống 2 dòng

Chủ dự án yêu cầu (15/12/2026): "cột tên FC đừng để bị ẩn tên", các cột ngắn (số điện thoại, ngày...) thu lại cho vừa, tiêu đề dài hơn nội dung thì cho xuống 2 dòng.

| Điểm | Quyết định |
|---|---|
| Tiêu đề bảng (mọi bảng `DataTable`) | Được xuống dòng (`index.css`, `.data-grid ... th { white-space: normal }`), kể cả khi ô của cột giữ một dòng |
| Báo cáo lead (`LeadTrackingTable.tsx`) | Thay quyết định 13/12/2026 (tiêu đề một dòng): cột đếm rộng vừa tiêu đề trên tối đa 2 dòng; cột Nhân viên rộng vừa tên dài nhất (190 đến 280 px), dài hơn thì xuống dòng, không còn cắt "…" |
| Danh sách lead (`LeadsPage.tsx`) | Tên FC hiện đủ (xuống dòng nếu dài, rộng 160); Ngày cập nhật 112, Ngày nhận lead 128; Số điện thoại, Nguồn SĐT, Khu vực, Chiến dịch, Liên hệ gần nhất, Hẹn liên hệ tiếp 160 (vừa số và nhãn "Chưa cập nhật"); Nhu cầu, Kết quả chăm sóc 196 (vừa nhãn) |
| Giữ nguyên | Tiến độ tư vấn và Chiến dịch vẫn cắt "…" khi chữ dài, di chuột xem đủ |

## 2026-12-15: Báo cáo lead thêm "Mới trong ngày", "Mới trong tuần" và sắp xếp theo cột

Chủ dự án yêu cầu (15/12/2026): thêm cột số lead mới trong ngày và trong tuần cạnh cột "Mới trong tháng", và cho sắp xếp.

| Điểm | Quyết định |
|---|---|
| Đếm | Theo ngày nhận lead (LEAD-5), giờ Việt Nam, như "Mới trong tháng": trong ngày = ngày nhận là hôm nay; trong tuần = từ **thứ Hai** của tuần này (`trackingPeriods` ở `leads/list/lead-tracking.rules.ts`); API `GET /leads/tracking` trả thêm `newToday`, `newThisWeek` |
| Vị trí | Thứ tự: Tổng lead, Mới trong ngày, Mới trong tuần, Mới trong tháng, Đã liên hệ... |
| Sắp xếp | Bấm tiêu đề bất kỳ cột nào (kể cả cột trong nhóm Phân loại quan tâm, Trạng thái, Nguồn và cột Nhân viên theo tên): giảm dần, tăng dần, bỏ sắp xếp. Sắp xếp ngay trên trang (bảng đã có đủ nhân viên). Dòng "Tổng cộng" luôn ở trên cùng; cột đang sắp xếp lưu trên URL (`?sort=&order=`) |
| Thanh sắp xếp | Chủ dự án không thấy mũi tên trên tiêu đề (15/12/2026): thêm thanh phía trên bảng gồm ô "Sắp xếp theo" (mọi cột, nhóm theo tiêu đề), nút "Giảm dần" / "Tăng dần" và "Bỏ sắp xếp" (`TrackingSortBar` ở `LeadTrackingTable.tsx`); thanh và mũi tên tiêu đề dùng chung một trạng thái |
| Tuần | Chủ dự án xác nhận 15/12/2026: tuần tính từ thứ Hai (không phải 7 ngày gần nhất) |

## 2026-12-15: Quy tắc căn cột bảng: ô vừa nội dung, cột tên nhân viên vừa một dòng

Chủ dự án yêu cầu (15/12/2026) đưa thành quy tắc chung cho mọi bảng: ô bảng vừa với nội dung, và cột tên nhân viên phải vừa chiều ngang (hiện đủ tên trên một dòng).

| Điểm | Quy tắc |
|---|---|
| Cột ngắn | Ngày, giờ, số điện thoại, số đếm, mã, nhãn trạng thái / "Chưa cập nhật": cột vừa đủ nội dung, không để khoảng trống rộng |
| Tiêu đề | Tiêu đề ngắn (khoảng 3 chữ, tối đa `ONE_LINE_TITLE` = 112 px) nằm một dòng: "Tổng lead", "Đã liên hệ", "Mới trong ngày" (chủ dự án: "thử dãn ra"); dài hơn thì xuống 2 dòng cân đối ("Chưa liên hệ / sau 12 giờ"), không kéo rộng cột; cột số dùng `titleWidth` |
| Cột tên nhân viên | Luôn hiện đủ tên trên một dòng, không cắt "…": độ rộng đo theo tên dài nhất bằng `fitColumn` (`frontend/src/lib/columnWidth.ts`), đo trên mọi nhân viên của GA với danh sách có phân trang để cột không đổi độ rộng khi chuyển trang. Thay cách làm buổi trước ở Danh sách lead (tên dài xuống dòng) |
| Được cắt "…" | Chỉ chữ tự do (ghi chú, tiến độ, tên chiến dịch / sản phẩm, địa chỉ), di chuột xem đủ |
| Ghi ở đâu | Skill giao diện `.claude/skills/ga-crm-ui/SKILL.md` (mục bảng) để mọi màn hình sau theo |
| Đã áp | Danh sách lead (cột Tên FC), Báo cáo lead (cột Nhân viên), Hôm nay (tải file của nhân viên), Hồ sơ yêu cầu bảo hiểm ở trang khách hàng, chi tiết hoạt động ở Báo cáo |

## 2026-12-15: Góp ý của nhân viên báo cho Giám đốc GA, Quản trị viên và quản lý trực tiếp; báo cáo đếm góp ý; biểu đồ hoạt động

Chủ dự án yêu cầu: góp ý của nhân viên trên lead hoặc khách hàng bắt buộc hiện thông báo cho Chủ GA, Quản trị viên và UM; ghi nhận để đánh giá mức tham gia; thêm biểu đồ xem tần suất hoạt động của nhân viên. Đã hỏi và chủ dự án chọn:

- **Ai nhận:** quản lý trực tiếp của người góp ý trên cây đại lý (như thông báo hoạt động đội 09/12/2026), cùng mọi Giám đốc GA và Quản trị viên của GA. Không gửi cho chính người góp ý. Người đã được góp ý đó báo rồi (người phụ trách lead, chủ khách, người được nhắc tên) không nhận thêm thông báo này. Góp ý của Giám đốc GA hoặc Quản trị viên không báo thêm ai, vì họ là người theo dõi.
- **Dạng:** mỗi góp ý một thông báo (loại `TEAM_COMMENT`), ghi tên người góp ý và tên lead / khách, bấm vào mở tab góp ý của lead (`?tab=comments`) hoặc phần góp ý ở tab thông tin của khách (`?tab=comments`; ban đầu trỏ nhầm sang tab chăm sóc, đã sửa cùng ngày, cả cho thông báo góp ý và nhắc tên gửi chủ khách). Thông báo không chứa nội dung góp ý. Tên được đọc khi mở danh sách thông báo (NTF-4), nên người nhận không thấy lead của tuyến khác qua thông báo nhiều hơn quyền của họ cho phép mở.
- **Bắt buộc:** loại này luôn bật, không tắt được trong Cài đặt thông báo (`ALWAYS_ON` ở `notification.rules.ts`; trang cài đặt hiện ô đã tick và khóa).
- **Ghi nhận hoạt động:** báo cáo R2 "Hoạt động đại lý" có cột "Góp ý" riêng: số góp ý nhân viên viết trên lead và khách trong kỳ, theo mã đại lý của tài khoản viết; **không cộng** vào cột Tổng (Tổng vẫn là hoạt động với khách). Bấm vào số mở danh sách từng góp ý (loại `COMMENT` của `/reports/activities/details`); góp ý trên lead đã xóa không tính. Nội dung góp ý trên khách chỉ hiện cho người có sổ khách (như ghi chú hoạt động, CUS-16).
- **Biểu đồ:** tab R2 có nút "Bảng / Biểu đồ" (`view=chart` trên URL). Biểu đồ thanh ngang, mỗi nhân viên một thanh chồng hai phần: hoạt động với khách (Tổng) và góp ý, người nhiều nhất ở trên; dựng từ chính dữ liệu R2 nên theo đúng phạm vi người xem (RPT-3) và kỳ đã chọn.

## 2026-12-15: Báo cáo lead lọc theo ngày nhận lead; quy tắc kiểm tra bộ lọc

Chủ dự án yêu cầu thêm phần chọn ngày bằng lịch ở thanh lọc của Báo cáo lead, kiểm tra dữ liệu nhập chặt chẽ và thêm quy tắc kiểm tra bộ lọc. Chủ dự án chọn **"Từ ngày – Đến ngày"**:

- Bảng chỉ đếm những lead có ngày nhận (LEAD-5) nằm trong khoảng đã chọn, tính cả hai đầu, cho mọi cột. "Mới trong ngày / tuần / tháng" tính lùi từ "Đến ngày" (bỏ trống thì từ hôm nay). Bỏ trống một đầu là để mở đầu đó; bỏ trống cả hai thì như trước: mọi lead.
- Chọn nhanh: Hôm nay, Tuần này (từ thứ Hai), Tháng này, Tháng trước; mỗi khoảng dừng muộn nhất ở hôm nay. Bấm lại nút đang chọn để bỏ lọc.
- Thanh lọc bỏ cặp nút "Giảm dần / Tăng dần" (chủ dự án yêu cầu cùng ngày): chọn một cột ở ô "Sắp xếp" thì xếp từ cao xuống thấp; đổi chiều bằng cách bấm tiêu đề cột.
- Kiểm tra: ngày phải có thật, không sau hôm nay, "Đến ngày" không trước "Từ ngày". Lịch không cho chọn ngày sai (giới hạn `min` / `max`); ngày gõ tay sai thì không áp dụng và báo lý do; đường link bị sửa tay sai thì bị bỏ qua, không gửi lên API. API kiểm tra lại cùng các quy tắc (`GET /leads/tracking?from&to`, `LeadTrackingQueryDto`) và trả `invalid_input`.
- **Quy tắc chung (CLAUDE.md quy tắc 11):** mọi bộ lọc được kiểm tra ở cả hai phía. Trình duyệt coi giá trị trên URL là không tin cậy và bỏ giá trị sai thay vì gửi đi; ô chọn không cho chọn giá trị API sẽ từ chối. API kiểm tra lại trong DTO (`IsCalendarDate`, `IsNotFutureDate`, `IsOnOrAfter`, `IsIn`, `Matches`, `MaxLength`). Chủ dự án yêu cầu chuyển luôn (cùng ngày):
  - **Danh sách lead** ("Nhận từ ngày / đến ngày" trong "Bộ lọc"): như Báo cáo lead, ngày có thật, không sau hôm nay, "đến ngày" không trước "từ ngày" (`ListLeadsQueryDto`). Giá trị sai trên đường link bị bỏ đi; chọn sai thì không áp dụng và báo lý do.
  - **Báo cáo** (R1–R6, xuất file, danh sách chi tiết): ngày có thật, "Đến ngày" không trước "Từ ngày" (`ReportRangeDto`), dài nhất 400 ngày như trước (RPT-4, `MAX_DAYS`). Đầu cuối **được phép** sau hôm nay, vì một kỳ là cả tuần, tháng hoặc quý (nút "Tháng này" kết thúc ngày cuối tháng). Kỳ sai trên đường link thì về tháng này. Đường dẫn từ báo cáo sang Danh sách lead cắt ngày ở hôm nay (`untilToday`), vì danh sách không nhận ngày sau hôm nay.

## 2026-12-15: Heatmap tần suất hoạt động của nhân viên

Chủ dự án hỏi heatmap hoạt động nhân viên xem ở đâu; CRM chưa có, chủ dự án yêu cầu làm. Tab R2 "Hoạt động đại lý" có thêm lựa chọn thứ ba **"Heatmap"** cạnh "Bảng / Biểu đồ" (`view=heatmap` trên URL):

- Mỗi hàng một nhân viên, mỗi cột một ngày của kỳ đã chọn, chỉ đến hôm nay. Mỗi ô có màu đậm nhạt theo số hoạt động với khách (như cột Tổng: gộp trùng cùng số trong ngày, bỏ Success nháp / từ chối) **cộng** số góp ý của nhân viên đó trong ngày, theo ngày Việt Nam. Một màu (xanh của biểu đồ) chia 4 bậc so với ô nhiều nhất; ô nhạt xám là ngày không có gì.
- Người hoạt động nhiều nhất trong kỳ ở trên; cột "Tổng" cạnh tên. Rê chuột vào ô hiện tên, thứ và ngày, số hoạt động với khách và số góp ý.
- Số theo ngày lấy từ chính báo cáo R2 (giá trị `day:YYYY-MM-DD` và `commentDay:YYYY-MM-DD` của mỗi dòng, chỉ ngày khác 0), nên khớp với bảng và theo đúng phạm vi người xem (RPT-3).
- Cùng ngày, chủ dự án yêu cầu bỏ đoạn mô tả phía trên bảng của tab "Hoạt động đại lý" (cách đếm hoạt động, cột Góp ý, và dòng "Dữ liệu Success" đến ngày nào). Các tab báo cáo khác vẫn giữ đoạn mô tả của mình.

## 2026-12-15: Cây đại lý ghi rõ vai trò từng cấp; người đứng đầu là "Giám đốc GA {tên GA}"

Chủ dự án yêu cầu: người đứng đầu cây là Giám đốc GA, hiện kèm tên GA; trang Cây đại lý định nghĩa rõ vai trò của người ở các cấp.

- Người đứng đầu cây (`directorCode`) hiện "Giám đốc GA {tên GA}"; tên GA đã bắt đầu bằng "GA" thì không lặp ("Giám đốc GA Thử nghiệm" cho GA "GA Thử nghiệm"). Trên cây có nhãn "Giám đốc GA" cạnh tên; ô Quản lý ghi "Không có (Giám đốc GA … đứng đầu cây đại lý)".
- Ô chi tiết có dòng "Vai trò" theo cấp bậc Success, lấy đúng nghĩa trong bảng thuật ngữ (`requirement/00-thuat-ngu.md`): SUM và UM quản lý một Phòng kinh doanh (UM là Trưởng nhóm), BM là Trưởng ban quản lý một Ban kinh doanh gồm nhiều phòng, SA là đại lý cao cấp tư vấn như FC, FC là tư vấn tài chính tuyến đầu. Dưới cây có chú thích các cấp; rê chuột vào nhãn cấp bậc cũng hiện nghĩa.
- Đây là cấp bậc, không phải vai trò trong app (ROLE-6); quyền vẫn theo vai trò của tài khoản.

## 2026-12-15: Dòng tổng và dòng đặc biệt nằm cuối bảng, cố định, có màu

Chủ dự án yêu cầu: hai dòng "Tổng cộng" và "Chưa phân công" của Báo cáo lead chuyển xuống cuối bảng và cố định; tô màu để làm nổi bật; thành quy tắc cho mọi bảng sau này.

- Dòng tổng hợp hoặc khác loại với các dòng còn lại (tổng, lead chưa ai giữ) không nằm lẫn trong bảng: chúng đóng bảng, cố định ở đáy khi cuộn, dòng đặc biệt trước, tổng cuối cùng. Sắp xếp chỉ đổi thứ tự các dòng thường.
- Màu theo ý nghĩa: dòng tổng nền xanh nhạt (`band-blue`), dòng cần người xử lý (Chưa phân công) nền cam nhạt (`warning-band`). Một đường kẻ đậm ngăn chúng với các dòng thường. Dòng Chưa phân công vẫn bấm được để mở danh sách lead chưa giao.
- `DataTable` có `pinned` cho các dòng này, vẽ bằng chính các cột của bảng; dòng tổng của trang Báo cáo cũng đổi sang màu tổng.
- Ghi vào CLAUDE.md (quy tắc 10) và skill `ga-crm-ui`.

## 2026-12-15: Bỏ lý do chốt xịt

Chủ dự án yêu cầu: bỏ qua lý do chốt xịt, bỏ hẳn lý do. Khác đặc tả LEAD-11 (`DROPPED` cần lý do, `400 lost_reason_required`), mục 5.2 (danh sách phụ "lý do chốt xịt") và mục 23 test 22.

- Đặt Chốt xịt (trên form cập nhật, trang lead hay kéo thẻ sang cột Chốt xịt) không hỏi lý do nữa. API bỏ mã lỗi `lost_reason_required` và không nhận trường `lostReason` (gửi lên thì `invalid_input`). Đã chốt vẫn cần số hồ sơ / hợp đồng.
- Danh mục không còn danh sách "Lý do chốt xịt"; API từ chối tạo giá trị loại `lost_reason`. Các giá trị GA đã tạo vẫn nằm trong cơ sở dữ liệu, không đọc nữa.
- Trang lead và AI không còn nhận lý do. Cột `leads.lost_reason` và lý do đã lưu được giữ nguyên, không xóa dữ liệu; lịch sử thay đổi cũ vẫn hiện "Lý do chốt xịt". File nhập lead bỏ cột "LÝ DO CHỐT XỊT/ DỪNG TÌM HIỂU" (file có cột này vẫn nhập được, cột bị bỏ qua).
- Dữ liệu cũ được giữ (chủ dự án chốt ngày 16/12/2026): không xóa cột `leads.lost_reason` và các giá trị danh sách lý do đã tạo.

## 2026-12-16: Ghi chú của lead là "Tiến độ tư vấn" và được tính là hoạt động

Chủ dự án yêu cầu: đổi tên phần "Ghi chú cá nhân" thành "Tiến độ tư vấn"; khi FC ghi chú, việc đó được ghi nhận trong phần hoạt động. Cột "Tiến độ tư vấn TVV" (`progressNote`) trên màn hình đổi thành "Tư vấn" (file nhập / xuất giữ tên cột gốc).

- Trước đây ghi chú chỉ được lưu (bảng `interactions`, loại NOTE, có audit) nhưng báo cáo Hoạt động đại lý (R2) không đếm; chỉ báo cáo chăm sóc khách (R5) đếm ghi chú trên khách hàng.
- R2 có cột **Tiến độ tư vấn**: số ghi chú mỗi đại lý tự viết trên lead và khách hàng trong kỳ, như cột Góp ý: không cộng vào Tổng (Tổng là hoạt động với khách), bấm vào số mở danh sách, có trong biểu đồ (màu thứ ba `--color-chart-3`) và heatmap.
- Chỉ đếm ghi chú người viết là chính đại lý đó, viết trên ứng dụng: không đếm ghi chú do file hay form công khai đưa vào, hay ghi chú ban đầu Admin viết hộ khi tạo lead. Ghi chú trên lead đã xóa bị bỏ.
- Nội dung ghi chú trong danh sách theo quy tắc cũ: ghi chú của lead chỉ người viết, Giám đốc GA và Admin đọc (29/11/2026); quản lý tuyến thấy có ghi chú nhưng không thấy nội dung. Ghi chú trên khách hàng chỉ người có sổ khách hàng đọc (CUS-16).

## 2026-12-16: Khung giao diện phương án B (sidebar xanh đậm, header có số việc gấp)

Chủ dự án muốn CRM có màu linh động hơn để người dùng nhận ra ngay dữ liệu quan trọng, và chọn phương án B cho header và sidebar. Điểm này thay một phần quyết định 29/11/2026 (header và sider trắng) và nới quy tắc "chỉ màu xanh dùng cho thao tác" ở thanh bên.

- **Sidebar** là dải xanh navy ở mọi giao diện (token `--color-rail-*`; giao diện tối và midnight đậm hơn để vẫn tách khỏi nội dung). Mỗi nhóm menu có một màu cho biểu tượng (`--color-group-*`): mục chính xanh dương, Công việc xanh ngọc, Kinh doanh xanh lá, Trao đổi tím, Đội ngũ vàng, Dữ liệu xanh trời, Giám sát cam đỏ, Thiết lập xám, Nền tảng hồng. Mục đang mở sáng hơn, có vạch màu của nhóm bên trái.
- **Số đếm cạnh mục**: Việc cần làm (việc quá hạn, đỏ), Danh sách lead (lead quá hạn liên hệ, vàng), Trò chuyện và Thông báo (chưa đọc, xanh). Thu gọn sidebar thì số đếm ẩn, như trước. *(Màu số đếm được thay sau đó: mỗi số đếm mang màu nhóm menu của dòng, xem mục "Chọn kiểu thanh bên A hoặc B".)*
- **Header**: đường dẫn trang nằm ngay sau tên GA từ 1024 px (màn hình hẹp hơn vẫn để một dòng riêng). Có ba ô số: việc quá hạn (đỏ), lead quá hạn liên hệ (vàng), việc đến hạn hôm nay (xanh); bấm vào mở danh sách tương ứng. Số 0 hiện xám. Nhãn vai trò (Giám đốc GA tím, Admin xanh, BM/UM xanh lá, FC xám) và tên tài khoản chỉ hiện trên màn hình rộng từ 1536 px để header không chật.
- Các số lấy từ bảng "Hôm nay" (TASK-5), vốn đã đếm theo phạm vi của từng người: FC thấy việc và lead của mình, quản lý tuyến thấy tuyến của mình, Giám đốc thấy cả GA. Không thêm API mới.
- Màu nhóm và màu số đếm chỉ dùng ở sidebar, không dùng cho nút hay ô nhập; test giao diện kiểm tra độ tương phản của chúng ở cả 5 giao diện.

## 2026-12-16: Bảng phương án B: tô nền cả ô trạng thái (giữ icon)

Chủ dự án chọn phương án B cho bảng, có giữ icon: trạng thái tô nền cả ô như bảng tính Excel của GA, thay cho nhãn nhỏ có viền. Điểm này thay quy tắc "nhãn chỉ dùng 6 tông" trong bảng.

- **Ô trạng thái** tô nền theo màu của giá trị, luôn kèm icon và chữ để người mù màu vẫn đọc được. Bảy tông `--color-cell-*` (xanh dương, xanh ngọc, xanh lá, cam, đỏ, vàng, tím) và màu hạng khách hàng có sẵn; test giao diện kiểm tra độ tương phản ở cả 5 giao diện.
- **Bảng lead**:
  - Nhu cầu: Nhân thọ xanh lá, Thẻ rời xanh ngọc, Không quan tâm cam; Chưa nghe máy và Chưa xác định để trắng.
  - Kết quả chăm sóc: Đang chăm sóc xanh dương, Đã chốt xanh lá chữ đậm, Chốt xịt đỏ chữ đậm, Không quan tâm cam.
  - Lead chưa phân công: ô Tên FC nền vàng.
  - Hàng lead quá hạn liên hệ (LEAD-36): cả hàng nền đỏ nhạt, kể cả các cột cố định.
  - Hẹn liên hệ tiếp: đã qua thì chữ đỏ kèm đồng hồ báo, hôm nay thì chữ xanh "Hôm nay HH:mm".
- **Bảng khác** cùng kiểu: khách hàng (hạng, nguồn), hợp đồng (hạng), sản phẩm của khách và của hợp đồng, người dùng, chiến dịch, nhập file, nhật ký, GA (nền tảng), duyệt yêu cầu, mã sản phẩm, người thân.
- **Trạng thái bình thường để trắng**: người dùng đang hoạt động, GA đang hoạt động. Chỉ tô màu những gì khác thường (bị khóa, chờ kích hoạt, tạm ngưng), để bảng không ngập màu.
- Giá trị GA tự thêm vào danh mục để trắng với dấu chấm, cho đến khi có chức năng chọn màu trong Danh mục.
- Nhãn ngoài bảng (khung xem nhanh, Kanban, trang chi tiết) và ô chứa nhiều nhãn (cần chú ý, vai trò) vẫn dùng nhãn nhỏ như cũ.
- **Bổ sung cùng ngày (rà toàn bộ bảng):**
  - Hợp đồng: "Đang hiệu lực" chữ xanh trên nền trắng (trạng thái bình thường); "Mất hiệu lực", hủy, chấm dứt nền đỏ; đáo hạn tím; giá trị khác nền vàng để xem lại. Cùng quy tắc cho trạng thái sản phẩm trên hợp đồng.
  - Số HĐ mất hiệu lực lớn hơn 0 và phí chưa đóng lớn hơn 0 nền đỏ; nợ APL lớn hơn 0 nền vàng. DConnect, eKYC: "Có" chữ xanh, "Không" xám.
  - Khách hàng: hàng có hợp đồng mất hiệu lực nền đỏ nhạt; ngày đến hạn phí quá hạn chữ đỏ, trong 7 ngày tới chữ vàng, hôm nay chữ xanh; khách chưa có người chăm sóc nền vàng; nguồn "Từ Success" để trắng, khách "Nhập tay" nền tím.
  - Hồ sơ yêu cầu bảo hiểm: đã phát hành xanh lá, từ chối hoặc hủy đỏ, đang xử lý xanh dương.
  - Thành viên chiến dịch: giai đoạn lead mỗi bước một màu như Kanban.
  - Báo cáo: cột "Quá hạn" lớn hơn 0 nền đỏ, "Chưa liên hệ" (bàn giao) nền vàng; Báo cáo lead: "Liên hệ trễ" lớn hơn 0 nền đỏ. Số bấm được vẫn gạch chân.
  - Lỗi nhập file theo mức độ (lỗi đỏ, cảnh báo vàng); sản phẩm chính nền xanh, bổ trợ để trắng; loại hoạt động trong danh sách chi tiết mỗi loại một màu; GA chưa tải file Success lâu nền vàng.

## 2026-12-16: Form và hộp thoại phương án B

Chủ dự án chọn phương án B cho form và hộp thoại, nối màu của bảng sang form.

- **Tiêu đề hộp thoại:** nền nhạt theo màu nhóm menu của trang đang mở, kèm ô icon của trang (cùng màu với sidebar). Màu lấy tự động từ trang, không chỉnh từng hộp; hộp ngoài khung ứng dụng giữ màu trung tính.
- **Hộp xác nhận:** ô icon đỏ khi việc không hoàn tác được, xanh khi chỉ hỏi lại; có thể đặt tiêu đề là câu hỏi cụ thể.
- **Form dài chia nhóm có tiêu đề và icon** (Liên hệ / Nguồn và quan tâm / Phân công…). Ô họ tên, điện thoại, email, địa chỉ có icon phía trước.
- **Trường lựa chọn ít giá trị thành hàng nút màu**, màu và icon giống hệt ô trong bảng: Nhu cầu, Kết quả chăm sóc (hộp cập nhật lead và trang chi tiết lead), Giới tính, Hạng, D-Connect, eKYC, người thụ hưởng (form khách hàng), trạng thái chiến dịch, kết quả giới thiệu, trạng thái đại lý. Bấm lại nút đang chọn để bỏ chọn khi trường được để trống.
- **Chân hộp:** đếm "Còn N trường cần sửa", bấm vào thì nhảy tới trường lỗi đầu tiên; khi không có lỗi thì ghi "Trường có * là bắt buộc".
- **Nút Lưu không bị khóa xám nữa:** khi chưa đủ điều kiện, bấm vào sẽ hiện lý do ở dòng lỗi của form (ví dụ "Chưa có thay đổi nào để lưu"). Nút chỉ khóa trong lúc đang gửi.

## 2026-12-16: Cột thao tác của danh sách lead

Theo chủ dự án:

- **Cột thao tác chỉ còn hai nút:** Xem (mở nhanh chi tiết lead) và Sửa. Bấm Sửa sẽ mở menu gồm: Sửa thông tin lead, Cập nhật trạng thái, Phân công, Xóa lead. Xóa lead đứng tách riêng ở cuối, màu đỏ.
- **Mọi lựa chọn mở hộp ngay trên danh sách**, không rời trang. Lead đang mở được giữ trên địa chỉ trang, nên tải lại vẫn mở lại đúng hộp.
- **"Cập nhật trạng thái"** giống ô cùng tên ở trang chi tiết lead: Nhu cầu, Kết quả chăm sóc, Giai đoạn, Hẹn liên hệ tiếp.
- **"Phân công"** chỉ hiện với người được phân công lead. **"Xóa lead"** chỉ hiện với người quản lý lead, và dùng chung form xóa với trang chi tiết (xóa vì tạo nhầm, hoặc xóa theo yêu cầu của khách). API vẫn tự kiểm tra quyền.

## 2026-12-16: Trang chi tiết lead phương án A

Chủ dự án chọn phương án A: giữ 5 tab và hai cột bằng nhau, làm mới phần đầu trang.

- **Đầu trang:**
  - Tên lead kèm "Quá hạn liên hệ N ngày" (hoặc N giờ): tính từ lúc nhận lead cộng số giờ phải liên hệ của GA, rê chuột thấy hạn chót.
  - Số điện thoại có nút sao chép. Khi số hiện đầy đủ có thêm nút "Gọi", mở cuộc gọi trên máy đang dùng.
  - Bỏ các huy hiệu Giai đoạn, Nhu cầu, Kết quả chăm sóc cạnh tên, vì đã có thanh giai đoạn và ô trạng thái bên dưới.
- **Thanh giai đoạn** từ "Mới" tới "Đã phát hành HĐ": các bước đã qua có dấu tích, bước hiện tại tô theo màu giai đoạn như Kanban, lead thất bại kết thúc bằng ô đỏ. Trên điện thoại thanh cuộn ngang và tự đưa bước hiện tại vào tầm nhìn.
- **Bốn ô trạng thái** tô màu như trong danh sách lead: Nhu cầu, Kết quả chăm sóc, Hẹn liên hệ tiếp (đỏ khi đã qua, xanh khi là hôm nay), Liên hệ gần nhất.
  - Người phụ trách lead bấm vào ba ô đầu để mở hộp "Cập nhật trạng thái", dùng chung với danh sách lead.
  - Ô "Cập nhật trạng thái" luôn mở ở cột phải được bỏ. Cột phải còn Góp ý và Tiến độ tư vấn.

## 2026-12-16: Trang chi tiết khách hàng phương án A

Chủ dự án chọn phương án A: trang khách hàng có bố cục giống trang lead.

- **Đầu trang:**
  - Tên, dấu tích đủ thông tin và hạng.
  - Dòng phụ: mã khách hàng, số điện thoại có nút sao chép, tư vấn viên phụ trách.
  - Nút "Gọi" khi số hiện đầy đủ, "Sửa thông tin", "Thêm hợp đồng" và menu "…" để xóa khách hàng.
- **Bốn ô tình trạng**, tô màu như trong bảng:
  - **Hợp đồng:** số đang hiệu lực trên tổng số; ô đỏ khi có hợp đồng mất hiệu lực. Bấm vào thì mở tab Hợp đồng.
  - **Kỳ phí tới:** ngày đến hạn sớm nhất của hợp đồng đang hiệu lực; đỏ khi quá hạn, xanh khi hôm nay, vàng khi trong 7 ngày. Bấm vào thì mở hợp đồng đó.
  - **Cơ hội chăm sóc:** đỏ khi có việc cần xử lý (nợ phí, nợ APL, hợp đồng không hiệu lực, mất hiệu lực); xanh khi chỉ có cơ hội chăm sóc. Bấm vào thì mở tab Thông tin chăm sóc.
  - **Dịch vụ số:** D-Connect và eKYC, mỗi dịch vụ có dấu tích hoặc dấu chéo.
- **Tab Thông tin khách hàng:**
  - Cột trái: thông tin chia nhóm có thể thu gọn (Liên hệ, Cá nhân, Hợp đồng và dịch vụ, Thông tin chăm sóc).
  - Cột phải: Góp ý, rồi Ghi chú và liên hệ. Ghi chú chuyển từ tab Thông tin chăm sóc sang đây.
  - Bảng sản phẩm và bảng quyền lợi nằm bên dưới, rộng hết trang.
- Ô tình trạng, nhóm thông tin và khung có tiêu đề dùng chung với trang lead (`StatusTile`, `DetailParts`).

## 2026-12-16: Tiêu đề nhóm trong form (mẫu A) và ô chọn đang chọn

- Chủ dự án chọn mẫu A cho tiêu đề từng nhóm của form dài (Hợp đồng, Thông tin khách hàng, Liên hệ…):
  - Tiêu đề nằm trên một dải màu nhạt theo màu nhóm menu của màn hình, cùng màu với phần đầu hộp thoại.
  - Biểu tượng nằm trong ô vuông tô màu nhóm. Chữ lớn hơn chữ nhãn ô nhập.
  - Màn hình không thuộc nhóm nào thì dùng màu xanh.
- Ô chọn (Có/Chưa, hạng, giới tính, nhu cầu…):
  - Ô đang chọn có viền đôi theo màu của giá trị, nền tô màu, chữ đậm và dấu tích thay cho biểu tượng. Ô màu xám khi được chọn thì tô xám đậm, viền sáng.
  - Khi đã có một ô được chọn, các ô còn lại nhạt đi và có viền nét đứt.

## 2026-12-16: Danh sách khách hàng phương án A

Chủ dự án chọn phương án A: danh sách khách hàng đồng bộ với danh sách lead.

- **Mở trang là danh sách theo khách hàng.** Thay quyết định 03/12/2026 (mở trang theo bố cục file hợp đồng). "Theo hợp đồng" vẫn cách một lần bấm.
- **Đầu trang:** nút "Data khách hàng của tôi / Tổng data của GA" (hoặc "của tuyến") chỉ hiện với người được xem rộng hơn khách của mình. Nút chọn "Theo khách hàng / Theo hợp đồng" (có biểu tượng) nằm cuối dải lọc.
- **Tab lọc nhanh dùng cho cả hai kiểu xem:** Đến hạn phí 30 ngày, Nợ phí/APL, Đáo hạn 12 tháng, Sinh nhật tháng này, Có HĐ mất hiệu lực.
  - Số đếm tô màu khi lớn hơn 0: đỏ cho nợ phí và mất hiệu lực, vàng cho đến hạn phí, tím cho đáo hạn, xanh cho sinh nhật.
  - Ở "Theo hợp đồng", tab lấy ra bên mua có ít nhất một hợp đồng khớp, kèm mọi hợp đồng của họ. API có thêm `signal` cho `/clients/contracts` (và file tải về), và `/clients/contracts/counts`.
  - Tìm kiếm và tab cùng áp lên một hợp đồng.
- **Bảng theo khách hàng:**
  - Mã khách hàng nằm dưới tên.
  - "HĐ hiệu lực" ghi số hiệu lực trên tổng số, ô đỏ khi có HĐ mất hiệu lực.
  - Cột mới "Nợ phí / APL": tổng phí chưa đóng và nợ APL trên các hợp đồng khách là bên mua, ô đỏ khi lớn hơn 0.
  - Dòng có nợ phí hoặc HĐ mất hiệu lực tô nền đỏ nhạt.
  - Bỏ cột Giới tính (xem ở trang khách hàng).
- **Hạng không tô nền ô** ở cả hai bảng: chỉ biểu tượng có màu, chữ thường. Hạng là thông tin về khách, không phải tình trạng cần xử lý.
- **Bảng theo hợp đồng:**
  - Mặc định hiện 13 cột chính: STT, bên mua, số HĐ sở hữu, số HĐBH, NĐBH chính, tình trạng, ngày hiệu lực, phí định kỳ, điện thoại, hạng, phí chưa đóng, nợ APL, thao tác.
  - Nút "Cột hiển thị" bật thêm các cột khác của file; trình duyệt nhớ lựa chọn này.
- **Thao tác** ở cả hai bảng giống danh sách lead:
  - Con mắt mở trang khách hàng.
  - Menu gồm Sửa thông tin khách hàng, Thêm hợp đồng, Ghi chú / liên hệ (mở trang khách hàng ở khối ghi chú), Xóa khách hàng (chỉ giám đốc GA và Admin).
  - Xóa từ danh sách thì vẫn ở lại danh sách.

## 2026-12-16: Chọn kiểu thanh bên A hoặc B trong Cài đặt › Giao diện

Chủ dự án muốn dùng được cả hai bố cục thanh bên đã đề xuất, chọn trong cài đặt giao diện.

- **B: Xanh navy (mặc định).** Vẫn như quyết định cùng ngày: thanh bên xanh navy ở mọi chủ đề, biểu tượng mang màu nhóm, số đếm là ô màu đặc.
- **A: Nền sáng.** Thanh bên lấy nền và chữ của chủ đề đang dùng (sáng hoặc tối).
  - Biểu tượng nằm trên một ô màu nhạt của nhóm.
  - Mục đang mở có nền nhạt cùng màu nhóm và vạch màu bên trái.
  - Màu nhóm được pha về phía màu chữ của chủ đề, để đọc được ở cả giao diện sáng lẫn tối.
  - Số đếm là ô màu đặc như B.
- **Số đếm ở thanh bên mang màu nhóm menu của dòng đó** (chủ dự án chốt 16/12/2026): Duyệt yêu cầu xanh dương, Việc cần làm xanh ngọc, Danh sách lead xanh lá, Trò chuyện và Thông báo tím.
  - Nền là màu nhóm pha đậm (55% màu nhóm, 45% đen) để chữ trắng luôn đọc được (độ tương phản từ 5:1), cả ở kiểu navy lẫn nền sáng.
  - Chữ luôn trắng, kể cả khi di chuột vào dòng hoặc dòng đang mở.
  - Thay cho cách tô đỏ / cam / xanh theo mức độ ở thanh bên. Ba ô việc ở đầu trang vẫn giữ đỏ, cam, xanh.
  - "Duyệt yêu cầu" đếm các yêu cầu đang chờ mà người xem có quyền duyệt (chuyển lead, khách hàng cho Giám đốc GA; người hỗ trợ cho Giám đốc GA và Admin), như trang Duyệt yêu cầu.
- **Phần đầu trang giống nhau ở cả hai kiểu:** nhãn vai trò và các ô việc cần xử lý.
- **Lựa chọn đi theo tài khoản trên mọi thiết bị**, như chủ đề và màu nhấn.
  - Lưu trong `appearance.sidebar` (`navy` | `light`).
  - Trình duyệt cũ không gửi trường này thì giữ navy; API từ chối giá trị khác.

- **Khi thanh bên thu gọn, số đếm vẫn hiện** (chủ dự án chốt 16/12/2026). Số nằm ở góc trên bên phải của biểu tượng: nhỏ hơn, cùng màu nhóm, có viền theo màu nền thanh bên để tách khỏi ô biểu tượng. Trước đây shadcn ẩn số đếm khi thu gọn. Khi thu gọn, các nhóm menu luôn mở và không cắt phần tràn, nên số ở góc hiện trọn vẹn.
  - Rê chuột vào số đếm thì mở popup tổng quan bên phải, cùng kiểu với popup ở đầu trang (`WorkHoverCard` trong `components/WorkCard.tsx`):
    - Việc cần làm: các việc quá hạn.
    - Danh sách lead: các lead chờ gọi quá hạn.
    - Duyệt yêu cầu: các yêu cầu chờ duyệt, cũ nhất trước, với loại yêu cầu, người gửi và thời gian chờ. Bấm một dòng mở lead hoặc khách hàng của yêu cầu, giống trang Duyệt yêu cầu.
    - Trò chuyện: các cuộc trò chuyện có tin chưa đọc (bỏ qua cuộc đã tắt thông báo), mới nhất trước, với tin cuối và số tin mới. Bấm một dòng mở đúng cuộc trò chuyện.
    - Thông báo: 5 thông báo chưa đọc mới nhất. Bấm một dòng mở nội dung của thông báo.
  - Khi thanh bên mở rộng, rê chuột vào số đếm ở cuối dòng cũng mở popup này, bên phải số (chủ dự án chốt 16/12/2026). Rê chuột vào phần còn lại của dòng không mở popup. Popup ở thanh bên mở ngoài mép thanh bên, cách mép khoảng 8 px, cả khi thu gọn lẫn mở rộng.
  - Trên đầu trang, rê chuột vào số đếm trên biểu tượng trò chuyện và chuông thông báo cũng mở popup (chủ dự án chốt 16/12/2026). Bấm vào biểu tượng vẫn như cũ: trò chuyện mở trang Trò chuyện, chuông mở bảng thông báo bên phải. Popup nằm giữa theo số đếm, như popup của các ô việc, và mở ở cùng độ cao với chúng (cách số đếm 24 px, để không che biểu tượng); chỉ dịch vào trong khi chạm mép màn hình.
  - Viền popup cùng màu với phần đầu của nó: đỏ cho việc quá hạn, vàng cho lead chờ gọi và yêu cầu chờ duyệt, xanh cho các popup còn lại; xám khi không còn mục nào (chủ dự án chốt 16/12/2026).

## 2026-12-16: Đầu trang theo phương án A

Chủ dự án yêu cầu cập nhật đầu trang theo phương án A đã đề xuất.

- **Nhãn vai trò nằm trong "Tài khoản của bạn"**, ở dòng "Vai trò", không nằm trên đầu trang (chủ dự án chốt sau khi xem thử).
  - Mỗi vai trò là một nhãn có biểu tượng, mỗi cấp một màu: Giám đốc GA tím (vương miện), Admin xanh dương, BM xanh ngọc, UM xanh lá, FC xám, Quản trị nền tảng cam.
  - Người có nhiều vai trò thấy đủ các nhãn.
- **Đầu trang đi theo kiểu thanh bên chọn trong Cài đặt:**
  - Kiểu A (nền sáng): các ô việc có nền nhạt, không viền. Từ 1536 px các ô có thêm chữ ("việc quá hạn", "lead chờ gọi", "hẹn hôm nay"). Đường dẫn trang nằm trên tiêu đề trang thay vì trên đầu trang. Tên GA giữ chỗ trước, ô tìm kiếm co lại khi thiếu chỗ.
  - Kiểu B (navy): giữ như cũ, đường dẫn trang trên đầu trang, các ô việc có viền.
- **3 ô việc cần xử lý**, bấm vào mở danh sách đã lọc sẵn:
  - Quá hạn (đỏ): trang Việc cần làm lọc "Quá hạn", tức việc đang mở có hạn trước hôm nay.
  - Lead chờ gọi quá hạn (cam): tab "Quá hạn liên hệ" của danh sách lead (LEAD-36).
  - Việc, lịch hẹn hôm nay (xanh): trang Việc cần làm lọc "Hôm nay".
- **Rê chuột (hoặc dùng phím Tab) vào một ô việc thì mở popup tổng quan** (chủ dự án chốt 16/12/2026, làm lại cùng ngày):
  - Popup nằm giữa, ngay dưới ô.
  - Đầu popup là dải màu của ô, gồm tên nhóm ("Việc quá hạn", "Lead chờ gọi quá hạn", "Việc và lịch hẹn hôm nay"), số lớn ở bên phải, và một dòng nói trường hợp gấp nhất: "Trễ lâu nhất 3 ngày", "Chờ lâu nhất 27 ngày", "Việc đầu tiên lúc 16:00".
  - Dưới đó là tối đa 5 dòng, việc trễ lâu nhất hoặc lead chờ lâu nhất đứng đầu. Mỗi dòng có:
    - biểu tượng loại (lead, khách hàng, việc cá nhân);
    - tên, tối đa 2 dòng;
    - dòng phụ: khách liên quan và hạn, hoặc tư vấn viên giữ lead và ngày giao;
    - bên phải, cùng màu của ô: "Trễ 3 ngày", "Chờ 27 ngày" hoặc giờ hẹn.
  - Bấm một dòng mở trang chi tiết lead hoặc khách hàng. Việc cá nhân không có trang riêng nên mở danh sách việc.
  - Chân popup ghi "và N mục khác" nếu còn, cạnh nút "Xem tất cả (N)" mở danh sách đã lọc. Bấm bất cứ đâu trong popup thì popup đóng lại.
  - Việc lấy từ bảng "Hôm nay" đã tải sẵn. Lead chỉ tải khi popup mở: popup lấy một trang 50 lead quá hạn liên hệ rồi tự xếp lead chờ lâu nhất lên đầu, vì danh sách lead chưa có thứ tự này.
- **Trang Việc cần làm có thêm bộ lọc "Hạn"** (Mọi hạn / Quá hạn / Hôm nay):
  - Giá trị lọc nằm trên URL (`due`) và có nút "Xóa bộ lọc".
  - Ngày tính theo giờ Việt Nam, khớp với cách đầu trang đếm.
  - API dùng sẵn `dueFrom` / `dueTo`, nên không cần đổi.

## 2026-12-16: Yêu cầu phân công của lead đã bị xóa

Lỗi trên web thật: một lead bị xóa (vào thùng rác) sau khi đã có yêu cầu phân công chờ duyệt. Yêu cầu vẫn chờ, trang Duyệt yêu cầu vẫn hiện tên lead và đường dẫn tới trang lead đã không mở được, bấm "Duyệt" thì báo không tìm thấy.

- Khi một lead bị xóa (vào thùng rác), xóa vĩnh viễn thông tin cá nhân (PDP-6) hoặc bị gộp vào lead khác (LEAD-41), các yêu cầu phân công, hỗ trợ, rời hỗ trợ đang chờ có lead đó sẽ bỏ lead đó ra, trong cùng giao dịch với việc xóa. Yêu cầu còn lead khác thì vẫn chờ duyệt cho các lead còn lại; yêu cầu không còn lead nào thì chuyển sang "Đã hủy", người hủy là người đã xóa lead. Yêu cầu phân công khách hàng không bị ảnh hưởng. Nhật ký kiểm toán của việc xóa ghi số yêu cầu đã bỏ lead và đã hủy (`meta.requests`). (Claude chọn cách "bỏ lead ra, hủy khi hết lead" vì chủ dự án chưa trả lời; đổi được nếu muốn hủy cả yêu cầu.)
- Khôi phục lead từ thùng rác không mở lại yêu cầu đã hủy: người gửi gửi lại nếu vẫn cần.
- Trang Duyệt yêu cầu: lead đã bị xóa, gộp hoặc xóa vĩnh viễn hiện nhãn "Đã xóa" trước tên (gạch ngang), không có đường dẫn; rê chuột thấy hướng dẫn xem ở "Lead đã xóa". Yêu cầu đã hủy vì mọi lead đều bị xóa có dòng "Tự hủy vì lead đã bị xóa" dưới trạng thái.
- Migration `1767801600000-requests-of-removed-leads` xử lý một lần các yêu cầu đang chờ có lead đã bị xóa từ trước (như yêu cầu của lead "chị Lan" trên web thật): cùng cách trên, nhưng người hủy để trống vì không ai bấm, thời điểm hủy là lúc lead bị xóa.
- Mã: `dropRemovedLeads` ở `assignments/requests/assignment-requests.queries.ts` (xuất qua `assignments.api.ts`), gọi từ `LeadRemovalService.remove` và `LeadMergeService.merge`; cờ `deleted` của từng khách trong yêu cầu đến từ `requestLeadNames`. Test `assignments/test/e2e/removed-leads.e2e-spec.ts`.

## 2026-12-16: Thông báo hoạt động của nhân viên rõ ràng hơn (đợt 1)

Chủ dự án phản ánh thông báo chung chung: bấm "Nhân viên thêm lead mới" lại mở trang Báo cáo, không biết là lead nào.

- **Ai nhận:** mọi cấp trên của nhân viên trên cây đại lý đều nhận thông báo hoạt động của họ (thêm lead, liên hệ, đổi giai đoạn, chốt xịt / không quan tâm, thêm khách, thêm hợp đồng, góp ý), không chỉ quản lý trực tiếp như quyết định 09/12/2026. Ví dụ tư vấn viên thêm lead thì Trưởng nhóm, Trưởng ban, Giám đốc GA và Quản trị viên đều nhận. Mỗi người nhận một lần, không ai nhận thông báo về việc của chính mình.
- **Nội dung:** thông báo có dòng thứ hai ghi tên các lead hoặc khách (tối đa 3 tên, "và N lead khác"). Tên chỉ hiện trong ứng dụng; số điện thoại không bao giờ có trong thông báo (NTF-4). Thay quyết định 09/12/2026 "không ghi tên khách", vì từ 15/12/2026 quản lý tuyến đã xem và làm việc được với lead của tuyến dưới.
- **Bấm vào:** mở Danh sách lead (tab Tất cả) hoặc Danh sách khách hàng (Tổng data) chỉ gồm đúng các lead / khách của thông báo đó (`?notice=<mã thông báo>`), có dải "Đang xem N lead trong một thông báo · Xem tất cả lead". Danh sách vẫn chỉ hiện những gì người xem được phép xem; thông báo của người khác mở ra danh sách rỗng. Lead đã bị xóa không còn trong danh sách và tên.
- Thông báo vẫn gộp theo nhân viên, loại và ngày khi chưa đọc; mỗi lần gộp thêm lead / khách vào danh sách của thông báo (tối đa 100). Nhiều lần liên hệ cùng một lead chỉ tính lead đó một lần trong danh sách.
- **Các thông báo khác không còn mở trang chung:** "Tuyến của bạn có N lead quá hạn" mở tab Quá hạn của Danh sách lead (trước đây quản lý tuyến được mở Báo cáo); "Bạn có N việc quá hạn" mở Việc cần làm lọc Quá hạn; "Cơ hội chăm sóc mới" mở Danh sách khách hàng ở tab Đến hạn phí (hoặc Sinh nhật nếu không có khách đến hạn phí) thay cho Trang chủ.
- Migration `1767888000000-team-notice-records` gắn danh sách cho các thông báo đã gửi trước đây, dựa vào việc nhân viên đã làm trong ngày đó (lead, khách do họ tạo, lần liên hệ, đổi giai đoạn, chốt xịt, hợp đồng), và đổi đường dẫn của các thông báo trên.
- Mã: `data.ids` của thông báo (`NoticeData`, gộp trong `addToUnread`), `teamNotice` / `teamLink` ở `notifications/team/team-activity.rules.ts`, người nhận ở `TeamActivityService.audience` (`AgentsService.managersAbove`), tên qua móc `TeamActivityService.onRecordNames` mà leads và clients đăng ký, bộ lọc `notice` ở `ListLeadsQueryDto` và `ListClientsQueryDto` (`noticeRecords`). Giao diện: `notificationDetail`, `components/NoticeListFilter.tsx`.
- Đợt 2: xem mục ngay dưới.

## 2026-12-16: Thông báo đợt 2: xem nhanh, biểu tượng, màu nhóm, chia theo ngày

Chủ dự án yêu cầu triển khai đợt 2 trên cùng nhánh.

- Bấm một thông báo hoạt động có ghi tên lead / khách (`records`) mở khung xem nhanh: liệt kê đến 50 lead hoặc khách của thông báo, mỗi dòng mở trang chi tiết, kèm người phụ trách, giai đoạn hoặc số hợp đồng. Nút "Xem trong Danh sách lead / khách hàng" mở danh sách lọc `?notice=` như đợt 1. Khung đọc qua chính API danh sách, nên ai không được xem lead nào thì không thấy lead đó (che dữ liệu liên hệ như danh sách). Thông báo khác vẫn chuyển trang như trước.
- Mỗi thông báo thuộc một nhóm (`group` trong API, `NOTICE_GROUPS` ở `notification.rules.ts`): Khách hàng (`sales`), Việc (`work`), Nhân viên (`team`), Cần duyệt (`review`), Trò chuyện (`comms`). Mỗi dòng có biểu tượng theo loại trên ô màu của nhóm, dùng màu nhóm của menu (`--color-group-*`; Cần duyệt dùng màu nhóm Giám sát).
- Danh sách chia theo ngày Việt Nam: "Hôm nay", "Hôm qua", "Trước đó".
- Hàng chip lọc theo nhóm, mỗi chip ghi số chưa đọc của nhóm (`unreadByGroup`). Trên trang Thông báo nhóm lưu trong URL (`?group=`); trong khung chuông nhóm về "Tất cả" mỗi lần mở. API kiểm `group` bằng `IsIn` (sai trả `invalid_input`).

## 2026-12-16: Định nghĩa lại vai trò; cây đại lý theo đúng thứ bậc

Chủ dự án chốt ngày 16/12/2026 (trả lời câu hỏi làm rõ cùng ngày): app chỉ còn các vai trò dưới đây; quản trị viên viết tắt **AD**; ở quy mô một GA, Quản trị viên ở cấp **BM** trên cây; quản lý trực tiếp phải có cấp cao hơn; SA giữ nguyên, ngang FC.

| Vai trò | Viết tắt | Mã trong app | Trên cây đại lý | Ghi chú |
|---|---|---|---|---|
| Quản trị nền tảng (DLVN) | | `PLATFORM_ADMIN` | Không | Ngoài mọi GA, tạo GA và Giám đốc GA |
| Giám đốc GA | GAD | `GAD` | **SUM**, đứng đầu cây | Một người, mọi quyền |
| Quản trị viên (thư ký GA) | **AD** | `ADMIN` | **BM**, ngay dưới Giám đốc | Trước đây ở cấp FC (quyết định 29/11/2026) |
| Trưởng ban | BM | `BM` | BM | |
| Trưởng nhóm | UM | `UM` | UM | |
| Tư vấn tài chính | FC | `FC` | FC hoặc SA | SA là cấp của Success, ngang FC |

| Điểm | Quyết định |
|---|---|
| Thứ bậc trên cây | SUM > BM > UM > FC = SA (thay thứ tự SUM > BM > UM > SA > FC của 26/11/2026; bảng thuật ngữ của đặc tả ghi SUM ngang UM, không còn đúng) |
| Quản lý trực tiếp | Luôn có cấp **cao hơn** đại lý; được nhảy cấp (UM hoặc FC ngay dưới SUM); không ai nằm dưới người cùng cấp hay thấp hơn. Áp dụng khi thêm đại lý, đổi cấp, đổi quản lý (form, kéo thả trên sơ đồ), thêm tài khoản và nhập file 01_Agents |
| Lỗi | `manager_rank_too_low` (quản lý không cao hơn), `rank_below_reports` (cấp mới không cao hơn người đang quản lý), `director_rank_sum` (Giám đốc GA luôn là SUM) |
| Nhập file 01_Agents | Dòng sai thứ bậc bị **từ chối** (cột Quản lý hoặc Tư vấn tài chính), các dòng khác vẫn ghi. Dòng của Giám đốc ghi cấp khác SUM: giữ SUM, cảnh báo `director_rank_kept`, phần còn lại vẫn ghi. Cấp dùng để so là cấp sau khi ghi file (dòng đầu tiên của một mã), nên quản lý được đổi cấp ở dòng sau vẫn tính đúng; đại lý được file chuyển sang quản lý khác không chặn việc hạ cấp người cũ |
| Giao diện | Ô chọn quản lý chỉ hiện người cấp cao hơn (thêm đại lý, đổi quản lý, thêm tài khoản); sơ đồ không cho thả vào người cùng cấp hay thấp hơn |
| Dữ liệu cũ | Migration `AdminRankBm1767974400000` đổi đại lý của tài khoản chỉ có vai trò Quản trị viên từ FC/SA sang BM (khi nằm ngay dưới Giám đốc hoặc đứng đầu). Liên kết sai thứ bậc **đã có** không tự sửa: vẫn hiện như cũ, chỉ chặn khi thay đổi. DB dev có 2 liên kết như vậy ở GA Thử nghiệm (một FC dưới FC, một FC dưới SA); web thật chưa kiểm tra |
| Không đổi | Quyền theo vai trò như cũ (ROLE-6): cấp trên cây chỉ là vị trí; Quản trị viên vẫn có quyền vận hành GA (04/12/2026). Mã vai trò trong code giữ nguyên (`GAD`, `ADMIN`) |

## 2026-12-17: Cập nhật trạng thái lead tính là đã chăm sóc (vòng quét về kho)

Chủ dự án báo: tư vấn viên cập nhật kết quả chăm sóc "Đang chăm sóc - tiềm năng cao" mà lead vẫn về "Chưa phân công". Nguyên nhân: vòng quét buổi sáng (phần 3 của mục 27/11/2026) chỉ đếm ngày từ lần liên hệ gần nhất hoặc lúc được giao; đổi trạng thái không làm mới mốc, nên lead chưa ghi lần liên hệ nào trong 30 ngày vẫn về kho. Chủ dự án đồng ý sửa ngày 17/12/2026.

| Mục | Quyết định |
|---|---|
| Mốc chăm sóc | Cột mới `leads.cared_at`: lúc **chính người phụ trách** đổi kết quả chăm sóc, nhu cầu, giai đoạn hoặc lịch hẹn tiếp theo (`caresFor` trong `lead-update.rules.ts`). Người khác sửa (Giám đốc, quản lý) và các sửa khác (ghi chú tiến độ, thông tin liên hệ) không tính |
| Vòng quét | Lead về kho khi mốc muộn nhất trong lần liên hệ gần nhất, `cared_at` và lúc được giao đã quá số ngày của GA (`GREATEST`). Vì lấy mốc muộn nhất, lead vừa được giao lại cho người mới cũng không bị trả về kho ngay vì lần liên hệ cũ của người trước (trước đây lần liên hệ cũ được ưu tiên hơn lúc được giao) |
| Báo cáo | "Lần liên hệ gần nhất" giữ nguyên, chỉ tính liên hệ thật với khách |
| Dữ liệu cũ | Migration `LeadCaredAt1768060800000` điền `cared_at` từ lịch sử lead: lần đổi các trường trên gần nhất của người phụ trách hiện tại, kể từ lúc được giao |
| Kiểm thử | `leads/test/e2e/assignment-release.e2e-spec.ts` |

## 2026-12-17: Danh sách lead có cột "Tiến độ"; phần "Ghi chú" trên trang lead

Chủ dự án yêu cầu ngày 17/12/2026. Thay tên đặt ngày 16/12/2026 (mục "Tiến độ tư vấn" và cột "Tư vấn").

| Mục | Quyết định |
|---|---|
| Tên | Phần ghi chú và liên hệ của người phụ trách trên trang lead (trước là "Tiến độ tư vấn") gọi là **"Ghi chú"**, cả trong khung xem nhanh. Ô `progressNote` giữ tên **"Tư vấn"** (chủ dự án đổi thử thành "Ghi chú tư vấn" rồi đổi lại cùng ngày). Báo cáo vẫn gọi số ghi chú là "Tiến độ tư vấn" |
| Cột "Tiến độ" | Ngay sau "Tư vấn": mục mới nhất trong phần Ghi chú của lead (ngày, loại liên hệ nếu không phải ghi chú, kết quả, nội dung), cắt gọn trong ô, đủ nội dung khi rê chuột. API trả `latestNote` trong mỗi dòng của `GET /leads` |
| Ai thấy | Như phần Ghi chú trên trang lead (`seesNotes`): người phụ trách, Giám đốc GA, Quản trị viên. Quản lý tuyến và người hỗ trợ thấy ô trống ("Chưa cập nhật") |
| Kiểm thử | `leads/test/e2e/pipeline.e2e-spec.ts` |

## 2026-12-17: Mô tả khách hàng trên trang lead

Chủ dự án yêu cầu ngày 17/12/2026.

| Mục | Quyết định |
|---|---|
| Chỗ | Nhóm "Mô tả khách hàng" trong khung "Thông tin" trên trang lead, ngay dưới nhóm "Lần liên hệ" (chủ dự án chuyển xuống cùng ngày; lúc đầu là nhóm đầu tiên): nội dung tự do (tối đa 2000 ký tự, cột mới `leads.description`, migration `LeadDescription1768147200000`) |
| Sửa tại chỗ | Ai làm được lead (`canWork`: người phụ trách, quản lý tuyến, Giám đốc GA, Quản trị viên có quyền quản lý lead) thấy nút bút chì ngay cạnh nội dung; bấm mở ô nhập tại chỗ với Lưu / Hủy (Ctrl/⌘ + Enter lưu, Esc hủy); để trống là xóa. API: `PATCH /leads/:id` với `description`, ghi lịch sử và audit như các trường khác |
| "Tư vấn" | Bỏ khỏi trang lead, vì phần mô tả đã tách riêng. Ô này vẫn còn ở bảng lead, form sửa lead và file nhập / xuất |
| PDP | Mô tả là dữ liệu cá nhân như ghi chú: xóa theo PDP thì xóa luôn. Khi gộp lead, lead giữ lại lấy mô tả của lead kia nếu mình còn trống. Không gửi cho AI |
| Kiểm thử | `leads/test/e2e/pipeline.e2e-spec.ts` |

## 2026-12-17: Thanh giai đoạn trên trang lead tô màu các bước đã qua

Chủ dự án yêu cầu ngày 17/12/2026, bổ sung mục 16/12/2026 (trang lead bố cục A). Các bước lead đã đi qua được tô màu nhạt theo màu của bước hiện tại, có dấu tích; bước hiện tại tô đậm có viền; các bước chưa tới để trắng. Thanh đọc như một thanh tiến độ đến chỗ lead đang đứng. "Mới" không có màu riêng nên dùng màu xanh dương. Lead thất bại giữ như cũ (bước "Thất bại" màu đỏ, không tô các bước trước). Code: `LeadStageSteps` trong `components/LeadStatusHeader.tsx`, `.stage-step.is-done` trong `index.css`.

## 2026-12-17: Màn hình lead gọi là "Lead hoạt động"

Chủ dự án yêu cầu ngày 17/12/2026: mục "Danh sách lead" trên thanh bên đổi thành **"Lead hoạt động"**; tiêu đề màn hình `/leads`, đường dẫn (breadcrumb) và các câu nhắc tới màn hình đổi theo. Đường dẫn `/leads` và tên trong API giữ nguyên.

## 2026-12-17: Màn hình "Lead chưa phân công"; "Lead hoạt động" chỉ còn lead có người giữ

Chủ dự án yêu cầu ngày 17/12/2026: tách lead chưa phân công ra màn hình riêng, chia thành "Lead mới" và "Chốt xịt", thêm các nhóm khác của lead không ai làm; "Lead hoạt động" chỉ hiện lead đã có người phụ trách. Chủ dự án chọn thêm 4 nhóm (Quá hạn chăm sóc, Không quan tâm, Khách đăng ký lại, Lead của người đã nghỉ) và đặt màn hình thành mục riêng trên thanh bên.

| Mục | Quyết định |
|---|---|
| Chỗ | Mục "Lead chưa phân công" (`/leads/pool`) ngay dưới "Lead hoạt động" trên thanh bên, chỉ cho người có quyền quản lý lead (`leads.manage`: Giám đốc GA, Quản trị viên). API từ chối người khác (403), cả khi tải về |
| Nhóm | Mỗi lead nằm trong đúng một nhóm: **Khách đăng ký lại** (khách điền lại form công khai sau khi lead vào kho hoặc từ khi tạo, CMP-4), rồi theo lý do người phụ trách trả lead: **Chốt xịt**, **Quá hạn chăm sóc**, **Không quan tâm**; lead chưa ai giữ bao giờ là **Lead mới** (Quản trị viên tạo không giao, file nhập không có tên TVV, form công khai, lead trả lại người tải lên). **Của người đã nghỉ**: lead vẫn đứng tên người đã nghỉ (câu hỏi 12e), cũng nằm ở đây. **"Tất cả"** gồm mọi nhóm, cả lead của người đã nghỉ (chủ dự án chốt cùng ngày), nên số của nó bằng tổng các nhóm |
| Bảng | Như bảng "Lead hoạt động" nhưng cột "Tên FC" thay bằng cột "Vì sao": nhóm của lead tô màu theo nhóm, kèm người trả lead và ngày ("từ Phạm Thu Hà 9 · 29/11/2026"). Không có chế độ Kanban. Chọn nhiều lead và phân công như cũ; thông báo lead trả lại người tải lên hiện ở "Tất cả" và "Lead mới" |
| "Lead hoạt động" | Chỉ còn lead có người giữ (cả lead của người đã nghỉ, để lọc theo người). Bỏ hai tab "Chưa phân công" và "Khách bị bỏ"; bộ lọc người phụ trách bỏ lựa chọn "Chưa phân công". Số "Tất cả" chỉ đếm lead có người giữ. Liên kết cũ (`?tab=unassigned`, `?tab=released`, `?assignee=NONE`) tự mở màn hình mới; trang Hôm nay, báo cáo và bảng theo dõi lead trỏ thẳng tới đó |
| API | `GET /leads` nhận `pool` (một trong ALL, NEW, DROPPED, IDLE, NOT_INTERESTED, REREGISTERED, DEPARTED; sai thì `invalid_input`) và `held=1`; `GET /leads/counts` trả `pool` (số từng nhóm, rỗng với người không quản lý lead) và `all` chỉ đếm lead có người giữ. Mỗi dòng có thêm `releasedAt`, `releasedFrom`, `releasedFromName` |
| Kiểm thử | `leads/test/e2e/pool.e2e-spec.ts` (nhóm, số đếm, quyền, TEN-7) |

## 2026-12-17: Báo cáo lead: bấm số mở đúng các lead của số đó

Chủ dự án yêu cầu ngày 17/12/2026: bấm "Tổng lead" của một người chưa ra các lead của người đó; bấm tên phải mở hộp xem có số tổng khớp với phần đang xem; bấm một số phải lọc theo điều kiện của cột.

| Mục | Quyết định |
|---|---|
| Bấm một số | Mỗi số khác 0 trong bảng (của một người, của dòng "Chưa phân công" hay dòng "Tổng cộng") mở hộp thoại với đúng các lead của số đó: người đó (cả GA với dòng tổng), khoảng ngày đang lọc, và điều kiện của cột (mới trong ngày / tuần / tháng tính lùi từ ngày cuối của khoảng, đã liên hệ, chưa liên hệ sau 12 giờ, đang chăm sóc - tiềm năng cao, nguồn khác, từng phân loại quan tâm, trạng thái, nguồn). Ô đang xem có viền xanh trong bảng |
| Bấm tên hoặc dòng | Mở hộp thoại với tất cả lead của người đó trong khoảng ngày. Bên trái là đúng các số của dòng đó trong bảng (thay cho "Tổng quan" và "Theo giai đoạn" cũ, vốn tính trên mọi lead, không theo khoảng ngày); bấm một số ở đây cũng lọc danh sách bên phải, "Xem tất cả" bỏ lọc. Nhóm phân loại / trạng thái / nguồn chỉ liệt kê giá trị có lead |
| URL | `agent` (mã đại lý, `NONE` cho chưa phân công, `ALL` cho dòng tổng) và `metric` (khóa cột), tải lại vẫn giữ |
| API | `GET /leads` nhận `metric` (newToday, newThisWeek, newThisMonth, contacted, lateContact, caringPotential, otherSource), cùng định nghĩa với bảng (`lead-tracking.queries.ts`); phân loại / trạng thái / nguồn dùng `interest` / `care` / `source` sẵn có. Giao diện không còn gọi `GET /leads/by-agent` |
| Kiểm thử | `leads/test/e2e/by-agent.e2e-spec.ts`: mọi ô của bảng, có và không có khoảng ngày, bằng số lead danh sách trả về |

## 2026-12-17: Thanh tab trên trang lead

Chủ dự án chọn ngày 17/12/2026, trong các đề xuất chỉnh trang lead. Tab đầu đổi từ "Thông tin" thành **"Tổng quan"**, vì tab này chứa cả ghi chú và góp ý. Mỗi tab có biểu tượng (Tổng quan, Việc cần làm, Người hỗ trợ, Lịch sử, Khách hàng liên kết). Số trong tab không còn viết "(0)": số việc đang mở, số người hỗ trợ và liên kết khách hàng hiện thành ô số nhỏ cạnh tên, chỉ khi khác 0; ô số của tab đang chọn tô xanh. Trên máy tính, thanh tab vốn đã đứng yên khi nội dung cuộn. Code: `TabItem` (`icon`, `count`) trong `components/ui.tsx`, dùng được cho mọi thanh tab; `TABS` và `tabCount` trong `pages/LeadDetailPage.tsx`. Các đề xuất còn lại (Ghi chú lên trên Góp ý, bỏ nhóm "Lần liên hệ", gom ô trống, bỏ tiêu đề "Thông tin" lặp) chờ chủ dự án chốt.

## 2026-12-17: Ảnh trong ghi chú lead

Chủ dự án chốt ngày 17/12/2026, đã làm cùng ngày trên nhánh `feature/note-images`:

- Ghi chú và lượt liên hệ của **lead** nhận tối đa 5 ảnh, **chỉ JPEG, PNG, WebP**. Loại ảnh đọc từ các byte đầu, không tin tên tệp; SVG, GIF, PDF bị từ chối (`image_type`). Ghi chú của khách hàng (trang khách hàng) chưa nhận ảnh. Ghi chú vẫn phải có chữ.
- **Cấm ảnh giấy tờ của khách** (CCCD, giấy khám bệnh, giấy tờ ngân hàng), đúng PDP: dưới ô ghi chú có dòng nhắc thường trực.
- Trình duyệt vẽ lại ảnh lên canvas, xoay đúng chiều, **thu về cạnh dài 2048 px và lưu JPEG**; việc vẽ lại bỏ toàn bộ thông tin kèm ảnh (EXIF, cả vị trí GPS). Ảnh HEIC trình duyệt không mở được thì báo `image_unreadable`. Không chia mảnh khi tải, vì ảnh đã nén dưới 1 MB.
- Máy chủ vẫn kiểm tra lại: tối đa 5 MB một ảnh (`image_too_large`), tối đa 40 megapixel (`image_unreadable`), rồi **tự mã hóa lại** bằng `sharp` thành WebP 2048 px và một ảnh nhỏ 320 px, không giữ gì của tệp gốc. Mỗi tiến trình API mã hóa tối đa 4 ảnh cùng lúc (`NOTE_IMAGE_WORK_AT_ONCE`), mỗi ảnh dùng 2 luồng của `sharp`, bộ nhớ đệm của `sharp` giới hạn 64 MB.
- Giới hạn: 30 ảnh mỗi 10 phút và 200 ảnh mỗi 24 giờ mỗi người (`upload_rate_limited`), đếm trong cơ sở dữ liệu nên đúng cả khi chạy nhiều máy chủ, và ảnh bỏ khỏi ô soạn vẫn tính; 100 ảnh mỗi lead (`lead_image_limit`); dung lượng ảnh ghi chú của một GA tối đa bằng mức "Dung lượng lưu trữ" của gói, **5 GB nếu gói chưa đặt** (`plan_storage_limit`). Hiện mức gói tính riêng cho tệp chat và cho ảnh ghi chú, chưa cộng chung.
- Ảnh tải lên ngay khi chọn (nút ảnh, dán Ctrl+V, kéo thả), mỗi ô soạn 2 ảnh cùng lúc, ở trạng thái chờ gắn; cùng một ảnh chọn lại cho cùng lead thì dùng lại bản đang chờ. Lưu ghi chú thì gắn ảnh và ghi nhật ký trong cùng giao dịch; id ảnh không phải của mình, của lead khác hay đã gắn thì cả ghi chú bị từ chối. Ảnh chờ quá 24 giờ bị tác vụ nền xóa (mỗi giờ, hàng đợi `maintenance`).
- **Khi quá tải** (chủ dự án yêu cầu 17/12/2026, sau khi rà các trường hợp chạm giới hạn hoặc cạn RAM, CPU):
  - Máy chủ giữ chỗ trước khi đọc ảnh: mỗi tiến trình API nhận tối đa 16 yêu cầu tải ảnh cùng lúc (`NOTE_IMAGE_UPLOADS_AT_ONCE`). Quá mức thì trả `upload_busy` (503, kèm `Retry-After`) ngay, chưa đọc byte nào, nên RAM không tăng theo số người tải.
  - `upload_rate_limited` kèm `Retry-After` là số giây tới khi ảnh cũ nhất ra khỏi khung 10 phút (hoặc 24 giờ). Giao diện ghi "Tải tiếp được sau khoảng N phút".
  - Ổ đĩa: khi kho tệp chạy trên chính máy chủ (MinIO chung ổ với PostgreSQL), API đọc chỗ trống của ổ (mỗi 30 giây) và từ chối ảnh mới khi còn dưới 15% (`storage_disk_full`, 507; `STORAGE_DISK_PATH`, `STORAGE_MIN_FREE_PERCENT`). Quản trị nền tảng xem chỗ trống ở Cài đặt nền tảng (`GET /platform/settings/disk`), dòng đỏ khi dưới mức, và log API ghi lỗi. Dùng S3 thật thì không đo.
  - nginx (`deploy/nginx/ga-crm-note-images.conf`): đường tải ảnh chỉ nhận thân tối đa 6 MB và 2 yêu cầu/giây mỗi địa chỉ IP (dồn được 30), quá thì chặn trước khi tới API.
  - systemd: API có `MemoryHigh=35%`, `MemoryMax=45%` RAM máy. Cạn RAM thì chỉ API bị khởi động lại, không đụng PostgreSQL.
  - Trình duyệt: mở ảnh thẳng ở cỡ 2048 px (`createImageBitmap` với `resizeWidth`, trình duyệt không hỗ trợ thì mở đủ cỡ), mỗi lần thu nhỏ một ảnh, vẫn tải 2 ảnh cùng lúc. Máy chủ bận, nginx chặn (429, 502 đến 504) hay rớt mạng thì tự thử lại sau 1, 2, 4, 8 giây hoặc sau `Retry-After` nếu dài hơn. Ảnh lỗi có dòng giải thích bằng chữ dưới dãy ảnh, nút "Thử lại" và "Bỏ ảnh này"; ghi chú chưa lưu được khi còn ảnh lỗi.
- Ai đọc được ghi chú lead (người phụ trách, Giám đốc GA, Quản trị viên) thì xem được ảnh; ảnh chờ gắn chỉ người tải xem được; còn lại 404. Ảnh luôn đi qua API, không có đường dẫn công khai. Xóa ghi chú, xóa lead theo PDP hay dọn thùng rác 30 ngày thì xóa luôn ảnh; gộp lead thì ảnh theo ghi chú sang lead giữ lại. AI không nhận ảnh.
- Bấm một ảnh nhỏ mở hộp xem ảnh: ảnh lớn vừa khung, nút (và phím mũi tên) chuyển qua mọi ảnh trong các ghi chú của lead theo thứ tự danh sách, số thứ tự "2 / 5", dãy ảnh nhỏ của cùng ghi chú, và chính ghi chú (ngày giờ, loại liên hệ, nội dung) ngay dưới ảnh. Id ảnh nằm trong URL (`?image=`); chuyển ảnh thay URL nên nút Back đóng hộp (`components/NoteImagePreview.tsx`).
- Code: `backend/src/modules/leads/note-images/`, `core/storage/disk-space.ts`, bảng `lead_note_images` (migration `LeadNoteImages1768276800000`), thư viện mới `sharp`; giao diện `NoteComposer` (`imagesFor`), `components/NoteImageTray.tsx`, `lib/noteImages.ts`, `lib/useNoteImages.ts`.

## 2026-12-17: Quản trị viên là một cấp riêng (AD) trên cây đại lý; danh sách liên kết sai cấp

Chủ dự án yêu cầu 17/12/2026 cập nhật lại quy tắc cây đại lý, trả lời câu hỏi làm rõ cùng ngày: Quản trị viên là **cấp riêng giữa Giám đốc GA và BM**; vẫn được nhảy cấp; liên kết sai cấp đã có thì giữ nguyên và báo để sửa tay. Thay dòng "Quản trị viên ... cấp BM" của quyết định 16/12/2026.

| Điểm | Quyết định |
|---|---|
| Thứ bậc trên cây | **SUM (Giám đốc GA) > AD (Quản trị viên) > BM > UM > FC = SA**. Quản lý trực tiếp luôn cao cấp hơn, được nhảy cấp; BM, UM, FC được nằm dưới Quản trị viên |
| Cấp AD | Cấp bậc mới trên cây (`AGENT_RANKS`), không có trong file Success. Tài khoản Quản trị viên vào cây ở cấp AD ngay dưới Giám đốc. Form đại lý chọn được AD |
| File 01_Agents | Đại lý đang ở cấp AD giữ AD dù file ghi cấp khác (cảnh báo `admin_rank_kept`, phần còn lại của dòng vẫn ghi), như Giám đốc giữ SUM |
| Dữ liệu cũ | Migration `AdminRankAd1768190400000` thêm AD vào ràng buộc `agents_rank_check` và chuyển đại lý của tài khoản chỉ có vai trò Quản trị viên (đang ngay dưới Giám đốc hoặc đứng đầu) sang AD. Đã chạy trên DB dev: Quản trị viên duy nhất ở GA Thử nghiệm đang nằm dưới một SA nên vẫn là FC và hiện trong danh sách sai cấp |
| Liên kết sai cấp | Không tự sửa. Trang Cây đại lý có dải cảnh báo "N đại lý đang nằm dưới quản lý không cao cấp hơn họ" cho người sửa được cây (Giám đốc, Quản trị viên), mở ra danh sách theo thứ tự cây, mỗi dòng có nút "Đổi quản lý" mở thẳng hộp thoại đổi quản lý (`rankIssues` ở `lib/agentTree.ts`, `AgentRankIssues.tsx`) |
| Chưa đổi | Báo cáo nhóm theo cấp (RPT-1): AD chưa có nhãn nhóm riêng, nhóm của Quản trị viên hiện là "Nhóm" như FC. Cần chủ dự án quyết nếu muốn khác |

## 2026-12-17: Trang Giám sát hệ thống cho Platform Admin

Chủ dự án chọn ngày 17/12/2026, sau khi so sánh Beszel, Netdata, Prometheus + Grafana và VictoriaMetrics: xem số liệu ngay trong app, ở **Quản trị nền tảng > Giám sát hệ thống**, không dựng trang giám sát riêng. Mọi thành phần dùng giấy phép Apache-2.0 hoặc MIT, không mất phí bản quyền.

| Điểm | Quyết định |
|---|---|
| Lưu số liệu | VictoriaMetrics bản một máy, giữ 30 ngày, nhẹ hơn Prometheus (VPS staging 2 vCPU, 4 GB RAM). Cùng ba exporter: máy chủ, PostgreSQL, Valkey. Tất cả nằm trong `docker-compose.yml` (profile `monitoring`); thêm tối đa khoảng 576 MB RAM, đo trên máy dev khoảng 110 MB |
| Số của app | API, realtime, worker, worker-heavy tự **đẩy** số (`prom-client`) lên VictoriaMetrics mỗi 15 giây (`core/metrics/metrics.ts`), không mở route `/metrics`. Gồm RAM, CPU, độ trễ vòng sự kiện của từng tiến trình; thời gian trả lời từng route API (chỉ mẫu route như `/api/v1/leads/:id`, không có id); số việc trong từng hàng đợi |
| Trang | Chỉ Platform Admin (`GET /platform/monitoring?range=1h|24h|7d`). Gồm tình trạng 8 dịch vụ, 7 ô số, 10 biểu đồ. Câu truy vấn viết sẵn trong `monitoring.rules.ts`, không nhận câu truy vấn từ trình duyệt. Không có dữ liệu GA hay khách hàng nên không ghi kiểm toán |
| Tắt | Không có `METRICS_URL` thì không đẩy gì và trang báo "chưa bật giám sát". VictoriaMetrics không trả lời thì trang báo lỗi, app vẫn chạy bình thường |
| Deploy | `remote-deploy.sh` bật bốn dịch vụ giám sát mỗi lần deploy (lỗi thì chỉ cảnh báo, không dừng deploy) và thêm `METRICS_URL` vào `.env` một lần. Chi tiết ở `deploy/README.md`, mục "Giám sát" |
| Chưa làm | Cảnh báo tự động (vmalert gửi email hoặc Telegram khi ổ đĩa, RAM hay lỗi API vượt ngưỡng). Kiểm tra từ bên ngoài khi cả VPS sập: cần một dịch vụ ping bên ngoài, chủ dự án tự đăng ký |

## 2026-12-17: Góp ý cải thiện nền tảng gửi Chủ GA

Chủ dự án yêu cầu ngày 17/12/2026: thêm phần góp ý để nâng cao trải nghiệm nền tảng; mọi vai trò trong GA đều góp ý được, Chủ GA đọc. Chủ dự án chốt: luôn ghi tên người gửi (không ẩn danh), chỉ Chủ GA đọc (Admin và Quản trị nền tảng không đọc), mỗi góp ý gồm loại, nội dung và ảnh; Chủ GA chỉ đọc, không có trạng thái xử lý hay trả lời.

| Phần | Cách làm |
|---|---|
| Gửi | Bảng "Tài khoản của bạn" (bấm ảnh đại diện) có mục "Góp ý cải thiện", mở hộp thoại: loại (Lỗi, Đề xuất cải thiện, Khó dùng, Khác), nội dung 1-2000 ký tự, tối đa 3 ảnh chụp màn hình (chọn ảnh hoặc dán vào ô nội dung). Tự ghi màn hình đang mở (đường dẫn trong app, ví dụ `/leads`). Quản trị nền tảng không thuộc GA nên không thấy mục này, API trả 403 |
| Ảnh | Trình duyệt thu về 2048 px; máy chủ kiểm loại theo byte (JPEG, PNG, WebP), mã hóa lại sang WebP không giữ metadata (vị trí GPS), lưu thêm bản nhỏ 320 px, cùng cổng giữ chỗ và giới hạn `sharp` với ảnh ghi chú lead (`leads.api.ts` công bố `processImage`, `reserveUpload`, `sniffImage`). Ổ đĩa sắp đầy thì từ chối (`storage_disk_full`) |
| Giới hạn | 10 góp ý mỗi người trong 24 giờ (`feedback_rate_limited`, kèm Retry-After); ảnh tối đa 5 MB mỗi ảnh |
| Đọc | Màn hình "Góp ý cải thiện" (`/feedback`, nhóm Giám sát), chỉ Chủ GA: mới nhất trước, lọc theo loại, cột thời điểm, người gửi (tên, mã đại lý), loại, nội dung (kèm màn hình gửi), ảnh; "Xem" mở toàn bộ nội dung và ảnh. Người khác mở đường dẫn thì báo không có quyền; API trả 403, góp ý của GA khác trả 404 |
| Thông báo | Mỗi góp ý tạo thông báo `FEEDBACK_NEW` cho Chủ GA (nhóm Đội ngũ), ghi tên người gửi và loại; Chủ GA tự gửi thì không tự báo mình |
| Kiểm toán | Mỗi góp ý ghi `CREATE` thực thể `feedback`, `meta` chỉ có loại và số ảnh (không có nội dung) |
| Code | Bảng `feedback` (migration `Feedback1768363200000`), module `backend/src/modules/feedback/inbox/`, `frontend/src/components/FeedbackDialog.tsx`, `frontend/src/pages/FeedbackPage.tsx`, `frontend/src/lib/feedback.ts` |
| Chưa làm | Đánh dấu đã đọc, trạng thái xử lý, trả lời người gửi; xóa góp ý cũ |

## 2026-12-17: Tường lửa cho node-exporter

Trên VPS, trang Giám sát hệ thống báo "Máy chủ: Không phản hồi" và CPU, RAM, ổ đĩa, tải máy hiện "–", còn mọi nguồn khác vẫn chạy. Nguyên nhân: `node-exporter` dùng mạng của máy, nghe ở `172.31.250.1:9101` (cổng của mạng Docker `metrics`), còn VictoriaMetrics gọi nó từ trong mạng Docker; ufw của `setup-server.sh` chặn mọi chiều vào nên VictoriaMetrics hết thời gian chờ ở cả 2307 lần đọc. Trên máy dev (Docker Desktop, không có ufw) không gặp.

Sửa: `setup-server.sh` thêm quy tắc cho riêng dải `172.31.250.0/29` gọi tới `172.31.250.1:9101` (cổng vẫn không mở ra internet). VPS hiện tại đã được chủ dự án thêm tay cùng quy tắc ngày 17/12/2026; nguồn `node` chạy lại trong một phút. `deploy/README.md` mục "Giám sát" ghi lệnh cho VPS dựng trước ngày này.

## 2026-12-17: "Tư vấn" gộp vào "Mô tả khách hàng"

Chủ dự án yêu cầu ngày 17/12/2026, thay cho dòng "Tư vấn" và một phần dòng "PDP" của mục "Mô tả khách hàng trên trang lead" cùng ngày. Lý do: danh sách lead hiện ô "Tư vấn" (có ở 42/48 lead trên máy dev) nhưng bấm vào trang lead thì không thấy, vì trang chỉ còn "Mô tả khách hàng" (1/48 lead có).

| Mục | Quyết định |
|---|---|
| Một ô | Lead chỉ còn "Mô tả khách hàng" (`leads.description`). Cột `progress_note` bị bỏ; migration `LeadDescriptionMerge1768449600000` chép nội dung sang mô tả: lead chưa có mô tả lấy nguyên "Tư vấn"; lead có cả hai giữ mô tả trước, "Tư vấn" xuống đoạn mới. Không cắt chữ nào; `down` chỉ thêm lại cột trống vì không tách lại được |
| Độ dài | Tối đa 2000 ký tự (API, form, file nhập). Nội dung cũ dài hơn vẫn giữ, chỉ phải rút gọn khi sửa |
| Danh sách | Cột "Tư vấn" thành "Mô tả khách hàng", cùng chỗ (sau số điện thoại, trước "Tiến độ"). Khung lead theo tư vấn viên cũng vậy |
| Form sửa lead | Ô "Tư vấn" thành "Mô tả khách hàng" |
| File nhập / xuất | Giữ tên cột của GA "TIẾN ĐỘ TƯ VẤN TVV" (thêm tên khác "MÔ TẢ KHÁCH HÀNG"); cột này ghi vào mô tả. NOTE-7 giữ nguyên: nội dung khác mô tả hiện có thì thành một ghi chú mới |
| AI | Mô tả được gửi cho AI như "Tư vấn" trước đây: tên người thành token, số điện thoại, email, địa chỉ và câu về sức khỏe bị bỏ (`freeText`). Thay cho "Không gửi cho AI" của mục trước |
| Lịch sử | Thay đổi "Tư vấn" ghi trước ngày này vẫn hiện tên "Tư vấn"; xóa theo PDP vẫn xóa các dòng lịch sử đó |
| Kiểm thử | `leads/test/unit/lead-import-plan.spec.ts` (2000 ký tự), `ai/test/e2e/crm-context.e2e-spec.ts` (AI-4, AI-5: mô tả tới AI đã che tên, số) |

## 2026-12-17: "Ghi nhận chăm sóc" thay cho ghi chú của lead

Chủ dự án chốt ngày 17/12/2026, theo mẫu hộp thoại "Ghi nhận chăm sóc" anh gửi. Mục đích: Chủ GA và quản lý tuyến biết nhân viên chăm sóc khách thế nào. Thay cho thứ tự NOTE-1 (mới nhất dưới ô nhập), cho quy định ngày 29/11/2026 "ghi chú là của người giữ lead, quản lý tuyến và người hỗ trợ dùng Góp ý" và cho NOTE-8 với lần chăm sóc (xem "Sửa, xóa").

| Mục | Quyết định |
|---|---|
| Một lần lưu | Ba bước: bạn vừa làm gì (Gọi điện, Chat Zalo, Video call, Gặp mặt, Hội thảo), kết quả (Không nghe máy, Đã nói chuyện, Hẹn gặp, Từ chối), bao giờ liên hệ lại (Hôm nay, Ngày mai, Trong khoảng 3 ngày tới, 1 tuần tới, 2 tuần tới, hoặc chọn ngày, giờ không bắt buộc); ghi chú và tối đa 5 ảnh không bắt buộc. Cùng một giao dịch: ghi một dòng vào quá trình chăm sóc (`interactions`, thêm cột `result`, `next_on`, `late_days`; loại `VIDEO` mới), cập nhật liên hệ đầu tiên, liên hệ gần nhất, Mới → Đã liên hệ, hẹn liên hệ tiếp, mở việc "Liên hệ lại" đúng ngày hẹn (thay việc hẹn cũ, mỗi lead chỉ một hẹn mở), ghi kiểm toán `CREATE lead_care` (`meta`: loại, kết quả, số ngày trễ, số ảnh; không có nội dung) |
| Ngày hẹn | Ngày cuối của khoảng đã chọn (3 ngày = hôm nay + 3, 1 tuần = + 7, 2 tuần = + 14); rơi vào Chủ nhật thì dời sang thứ Hai. Hẹn lúc 08:00 giờ Việt Nam nếu không chọn giờ, nên nhắc việc đến lúc 08:00 ngày hẹn. Quá hẹn từ 00:00 ngày hôm sau. Không chọn được ngày đã qua |
| Đúng hẹn / trễ | Mỗi lần chăm sóc so với ngày đã hẹn ở lần trước: "Đúng hẹn" hoặc "Trễ hẹn N ngày" (`late_days`); lần đầu không có hẹn trước thì không ghi |
| Kết quả đổi lead | Không nghe máy: nhu cầu "Chưa nghe máy" nếu đang trống. Hẹn gặp: giai đoạn "Đã hẹn gặp" (chỉ từ Mới hoặc Đã liên hệ). Từ chối: nhu cầu "Không quan tâm", lead về kho như khi sửa tay; không cần ngày hẹn. Lead đã phát hành hoặc đã mất cũng không cần ngày hẹn. Đã nói chuyện: không đổi gì |
| Ai ghi | Người giữ lead và người hỗ trợ lead (`requireCareGiver`). Chủ GA, Quản trị viên và quản lý tuyến không ghi thay (403 `lead_not_yours`), họ dùng Góp ý |
| Ai đọc | Người giữ lead, người hỗ trợ, Chủ GA, Quản trị viên và quản lý tuyến của người giữ lead (`seesNotes`, `seesNotesOf`); ảnh đính kèm theo cùng quy tắc. Thay cho quy định ngày 29/11/2026 |
| Ghi muộn | Được ghi lại lần chăm sóc đã xảy ra trong 7 ngày (`care_too_old`); ghi sau hơn 2 giờ thì hiện "ghi sau N giờ / ngày" |
| Sửa, xóa | Người ghi xóa được trong 15 phút; sửa ghi chú và kết quả trong 24 giờ; sau đó không đổi được. Ghi chú thường giữ quy định cũ (sửa, xóa trong 24 giờ) |
| Trang lead | Mục "Ghi chú" thành "Quá trình chăm sóc (n)", mới nhất trước; ô ghi chú bị bỏ, thay bằng nút "Ghi nhận chăm sóc" ở đầu trang và nút "Thêm" ở mục. Mỗi dòng: thời điểm, loại, kết quả (màu như bảng), "Hẹn lại …", đúng hẹn / trễ, ghi chú, ảnh, người ghi nếu không phải người giữ lead. Mọi ghi chú và liên hệ ghi trước khi có ghi nhận chăm sóc (không có kết quả), cùng ghi chú ban đầu và dòng từ file, giữ nguyên và nằm ở mục "Ghi chú trước đó (n)" ngay dưới các lần chăm sóc, mới nhất trước; số trong tiêu đề "Quá trình chăm sóc (n)" chỉ đếm lần chăm sóc. Điểm danh hội thảo nằm cùng các lần chăm sóc. Migration chỉ thêm cột, không sửa hay xóa dòng cũ nào (máy dev: 93 dòng cũ còn đủ); kiểm thử `care.e2e-spec.ts` chứng minh ghi chú, liên hệ cũ vẫn hiện cho người giữ lead, Chủ GA và quản lý tuyến |
| Bố cục tab Tổng quan | Chủ dự án chọn phương án A ngày 17/12/2026, thay cho hai nửa bằng nhau của ngày 16/12/2026: từ 768 px nội dung, cột trái rộng (2/3) là "Quá trình chăm sóc" (kèm "Ghi chú trước đó"), cột phải hẹp (1/3) là "Góp ý" rồi "Thông tin"; mỗi cột cuộn riêng. Góp ý đứng trên thông tin để giữ quyết định 09/12/2026 (góp ý ở trước mắt khi mở lead). Người không đọc được quá trình chăm sóc thấy góp ý ở cột trái. Màn hẹp một cột: chăm sóc, góp ý, thông tin. Hàng nút đầu trang xuống dòng trên điện thoại |
| Ô trạng thái đầu trang lead | Chủ dự án yêu cầu ngày 18/12/2026: bốn ô có màu nhận diện riêng để dễ phân biệt, kể cả khi chưa có giá trị: Nhu cầu theo màu sản phẩm khách quan tâm như trong bảng (Nhân thọ xanh lá, Thẻ sức khỏe xanh ngọc, Không quan tâm cam; chưa rõ thì xám; chủ dự án 18/12/2026, thay cho màu tím cố định), Hẹn liên hệ tiếp xanh dương, Liên hệ gần nhất cam. Kết quả chăm sóc theo màu giai đoạn hiện tại trên thanh quy trình (chủ dự án, 18/12/2026), dùng màu chữ của giai đoạn đó trong bảng vì màu giai đoạn chỉ đủ tương phản cho viền, nền: Mới xám, Đã liên hệ xanh dương, Đã hẹn gặp tím, Đã gặp xanh ngọc, Đã tư vấn vàng, Đã nộp HSYCBH cam, Đã phát hành xanh lá, Thất bại đỏ (tô cả ô). Màu riêng nằm ở nhãn, ô biểu tượng nhỏ trước nhãn, viền và nền rất nhạt. Sửa cùng ngày (chủ dự án: màu nền trạng thái lệch với màu ô): giá trị chỉ mang màu trạng thái ở chữ và biểu tượng, không tô nền; riêng hẹn liên hệ đã quá giờ tô cả ô đỏ. `StatusTile` nhận `hue` và `icon`; trang khách hàng và trang Giám sát chưa dùng |
| Thanh giai đoạn | Chủ dự án yêu cầu ngày 18/12/2026, thay cho "các bước đã qua cùng màu bước hiện tại" của 17/12/2026: mỗi bước mang màu chuẩn của giai đoạn, cùng bộ với cột Kanban (`--color-stage-*`: Mới xám, Đã liên hệ xanh dương, Đã hẹn gặp tím, Đã gặp xanh ngọc, Đã tư vấn / báo giá vàng, Đã nộp HSYCBH cam, Đã phát hành HĐ xanh lá, Thất bại đỏ). Bước đã qua nhạt và có dấu tích, bước hiện tại đậm, bước chưa tới để trơn; chữ giữ màu chữ thường để đọc được ở mọi giao diện. Lead thất bại hiện các bước đã đi qua tới giai đoạn trước khi thất bại (lấy từ lịch sử đổi giai đoạn), rồi bước Thất bại đỏ |
| Thứ tự cột danh sách lead | Nhánh này mang luôn thứ tự "chăm sóc trước" của nhánh `feature/lead-list-columns` (mục "Danh sách lead xếp cột chăm sóc lên trước"), vì chủ dự án xem danh sách trên nhánh này ngày 18/12/2026 |
| Danh sách lead | Menu dòng và khung xem nhanh có "Ghi nhận chăm sóc" cho người giữ lead và người hỗ trợ; cột "Tiến độ" hiện lần chăm sóc mới nhất (loại · kết quả · ghi chú) |
| Báo cáo hoạt động | Video call tính vào cột "Gọi điện" của R2 (tạm, chờ chủ dự án xác nhận có cần cột riêng) |
| Thông báo | Dùng nhắc việc sẵn có: 08:00 ngày hẹn (TASK_DUE), sáng hôm sau nếu quá hẹn (việc quá hạn), 15 phút trước lịch hẹn gặp; Hẹn gặp báo quản lý qua thông báo đổi giai đoạn, Từ chối qua thông báo lead về kho. Lần chăm sóc thường không báo ai |
| Code | Migration `LeadCareLog1768536000000`; `backend/src/modules/leads/care/` (`POST /leads/:id/care`); `frontend/src/components/CareLogDialog.tsx`, `frontend/src/lib/care.ts`; kiểm thử `leads/test/unit/care-log.rules.spec.ts`, `leads/test/e2e/care.e2e-spec.ts` |
| Chưa làm | Báo cáo "Chăm sóc theo nhân viên"; nhắc trước 1 ngày cho hẹn 1, 2 tuần; tin hằng ngày cho quản lý về lead quá hẹn từ 2 ngày; tóm tắt cuối ngày cho Chủ GA; gợi ý sau 3 lần liền không nghe máy. Route cũ `POST /leads/:id/notes` và `/activities` vẫn còn (khách hàng và nhiều kiểm thử dùng), bỏ ở bước sau |

## 2026-12-18: "Sổ tay của tôi" (ghi chú nhanh)

Chủ dự án yêu cầu một chỗ ghi chú nhanh có biểu tượng bút, đặt trên nút trợ lý AI, và chọn "Sổ tay riêng".

| Điểm | Quyết định |
|---|---|
| Ai dùng | Mọi người trong GA (không cần quyền riêng). Quản trị nền tảng không có sổ tay (403) |
| Ai đọc | Chỉ người viết. Chủ GA, quản lý tuyến và người khác đều không thấy; ghi chú của người khác trả 404 như bản ghi ngoài phạm vi |
| Gắn với | Không gắn lead hay khách hàng nào, không tính vào báo cáo hay quá trình chăm sóc |
| Giới hạn | Mỗi ghi chú 1-2000 ký tự; mỗi người tối đa 500 ghi chú (`quick_note_limit`); danh sách hiện 200 ghi chú sửa gần nhất |
| Kiểm toán | Ghi lại thêm, sửa, xóa (`quick_note`), không lưu nội dung |
| Giao diện | Nút tròn viền xanh, biểu tượng bút, ngay trên nút trợ lý AI (hoặc ở chỗ của nút đó khi người dùng không có quyền AI); mở khung bên phải "Sổ tay của tôi"; trạng thái mở nằm trên URL (`?notes=1`); Ctrl/⌘ + Enter để lưu; sửa, xóa bằng hai nút biểu tượng trên mỗi ghi chú (menu không dùng được trong khung vì khung giữ focus) |
| Code | Module `notebook` (tầng 2), bảng `quick_notes` (RLS theo GA), `POST/GET/PATCH/DELETE /notebook` |

## 2026-12-18: Chip lựa chọn là ô nền nhạt, viền cùng màu nền

Chủ dự án thấy viền các chip trong hộp "Ghi nhận chăm sóc" chưa hợp lý và muốn thử viền trùng màu nền của chip. Áp dụng cho mọi `ChoiceChips` (hộp ghi nhận chăm sóc, form lead, form khách hàng, góp ý), để các form giống nhau:

| Trạng thái | Cách hiện |
|---|---|
| Chưa chọn | Nền nhạt theo màu của giá trị (70% dải màu của nó trong bảng), viền cùng màu nền; giá trị xám nằm trên nền chrome |
| Di chuột | Nền đậm hơn (đủ dải màu), viền vẫn cùng nền |
| Đã chọn | Như cũ: dải màu đầy, viền và vòng trong theo màu chữ của giá trị, chữ đậm, dấu tích |
| Các chip còn lại khi đã chọn một | Nền nhạt hơn (35%), chữ và biểu tượng mờ; bỏ viền nét đứt vì viền giờ cùng màu nền |
| Bước chưa trả lời | Bỏ viền đỏ trên từng chip; dòng báo lỗi đỏ ngay dưới bước đó là đủ |

Hộp "Ghi nhận chăm sóc" cũng giãn khoảng cách giữa các bước, ô ngày rộng hơn ô giờ, và nút "Thêm ảnh" nét đứt kèm lời nhắc bên cạnh (như hộp góp ý) thay cho nút chỉ có biểu tượng.

## 2026-12-18: Bảng thông báo tải dần, bộ lọc cố định; sổ tay gọn trên điện thoại

| Điểm | Quyết định |
|---|---|
| Thông báo: tải dần | Bảng thông báo ở chuông tải 20 thông báo một lần; cuộn gần cuối thì tự tải trang tiếp, hiện "Đang tải thêm thông báo...", tới khi hết thì hiện "Đã hiện hết thông báo." (`notificationFeed`, `useInfiniteQuery`). Có thông báo mới hay đánh dấu đã đọc thì các trang đã tải cùng làm mới |
| Thông báo: bộ lọc | Bộ lọc nhóm nằm cố định trên cùng khi danh sách cuộn; trong bảng ở chuông xếp 3 ô một hàng để chỉ chiếm 2 hàng. Trang "Thông báo" giữ cách xếp cũ |
| Sổ tay trên điện thoại | Ô viết luôn nằm trên cùng khi danh sách cuộn; nút "Lưu ghi chú" cùng hàng với số ký tự (hoặc lỗi), bỏ khoảng trống dành cho dòng lỗi; phím tắt Ctrl/⌘ + Enter chỉ ghi trên màn hình rộng; ô "chưa có ghi chú" thu nhỏ thành biểu tượng và một dòng |

## 2026-12-18: Nút "Thêm lead nhanh" trên mọi màn hình

Chủ dự án yêu cầu thêm nút thêm lead nhanh, đặt trên nút sổ tay, bấm vào mở form điền.

| Điểm | Quyết định |
|---|---|
| Ai thấy | Người dùng được trang lead (`canUseLeads`: có mã đại lý hoặc quyền quản lý lead). Người quản lý lead thấy thêm ô giao cho đại lý như ở danh sách lead |
| Vị trí | Nút tròn viền xanh, biểu tượng thêm người, cách nút sổ tay 12 px phía trên; ẩn khi đang mở trợ lý AI, sổ tay hay chính form này |
| Form | Đúng form "Thêm lead" của danh sách lead (LEAD-3), tách ra `components/LeadCreateForm.tsx` để dùng chung; chỉ tải khi mở. Trạng thái mở nằm trên URL (`?addLead=1`). Lưu xong mở trang lead vừa tạo |

## 2026-12-18: Cửa sổ trò chuyện nổi

Chủ dự án yêu cầu một khung chat nhỏ cạnh nút "Thêm lead nhanh" và chọn "Cửa sổ chat nổi" (chat nội bộ trong GA).

| Điểm | Quyết định |
|---|---|
| Nút | Nút tròn biểu tượng tin nhắn, nằm trên nút "Thêm lead nhanh" (trên nút sổ tay khi người dùng không có trang lead), có số tin chưa đọc góc trên. Ẩn ở màn hình Trò chuyện |
| Cửa sổ | Góc phải dưới, rộng 380 px, cao tối đa 600 px; trên điện thoại phủ gần hết màn hình. Không chặn trang: vẫn xem, bấm được trang phía sau. Escape hoặc nút X để đóng |
| Nội dung | Danh sách cuộc trò chuyện (tên, tin cuối, số chưa đọc, trạng thái online); bấm vào là mở hội thoại để nhắn ngay, có nút quay lại danh sách. Nút "Tin nhắn mới" mở hộp chọn đồng nghiệp như màn hình Trò chuyện |
| Ở màn hình đầy đủ | Tạo nhóm, thành viên nhóm, ghim, tắt thông báo, tìm tin nhắn: bấm "Mở màn hình Trò chuyện" (biểu tượng phóng to hoặc menu của hội thoại) |
| Trạng thái | Nằm trên URL (`?chat=list`, `?chat=<id>`), tải lại trang vẫn mở đúng chỗ |
| Nút nổi | Vị trí các nút nổi (sổ tay, thêm lead, trò chuyện) tính chung một chỗ (`lib/floatingButtons.ts`), mỗi nút cách nhau 12 px |

## 2026-12-18: Bong bóng chat kiểu Facebook

Chủ dự án duyệt đề xuất "làm bong bóng chat như Facebook" (thay cách mở một cửa sổ chat duy nhất ở mục trên).

| Điểm | Quyết định |
|---|---|
| Nút tin nhắn | Mở danh sách cuộc trò chuyện (`?chat=list`), có nút "Tin nhắn mới" và nút mở màn hình Trò chuyện |
| Cửa sổ neo | Chọn một cuộc thì mở cửa sổ riêng 330 × 455 px neo ở đáy màn hình, bên trái cột nút nổi. Từ 1280 px mở được 2 cửa sổ cạnh nhau, nhỏ hơn thì 1; mở thêm thì cửa sổ cũ nhất thành bong bóng |
| Thu nhỏ, đóng | "—" biến cửa sổ thành bong bóng; "×" đóng hẳn |
| Bong bóng | Tròn, chữ viết tắt tên (biểu tượng nhóm với nhóm), chấm online, số tin chưa đọc; xếp trên nút tin nhắn, tối đa 4 (ít hơn khi màn hình thấp), quá thì gộp "+n" mở danh sách. Rê chuột (hoặc trên màn hình cảm ứng thì luôn) có nút × để bỏ bong bóng; bỏ rồi chỉ hiện lại khi có tin mới hơn |
| Tin mới | Chỉ thêm bong bóng kèm số chưa đọc, không tự bật cửa sổ (khác Facebook, để không che việc đang làm). Cuộc đã tắt thông báo thì không tạo bong bóng |
| Nhớ trạng thái | Cửa sổ và bong bóng đang mở lưu trên máy theo từng người (`localStorage`, `lib/chatDock.ts`), chuyển màn hình hay tải lại vẫn còn; cuộc mình đã rời thì tự bỏ |
| Điện thoại | Dưới 640 px một cuộc trò chuyện phủ toàn màn hình, nút quay lại đưa về danh sách |
| Tin nhắn | Các tin liền nhau của một người gộp thành một khối: bo góc lớn hơn, góc phía người gửi bo nhỏ ở chỗ hai tin nối nhau (áp dụng cả màn hình Trò chuyện) |
| Màn hình Trò chuyện | Ẩn nút, cửa sổ và bong bóng, vì đó là bản đầy đủ |


## 2026-12-18: Xóa cuộc trò chuyện (chỉ phía mình)

Chủ dự án chọn "Xóa phía mình", giống Facebook.

| Điểm | Quyết định |
|---|---|
| Ai xóa | Mọi thành viên, cả trò chuyện 1-1 lẫn nhóm; menu "…" của cuộc trò chuyện (màn hình Trò chuyện và cửa sổ nổi), có hộp xác nhận |
| Phía người xóa | Không còn thấy tin nhắn và tệp đến lúc xóa, cuộc trò chuyện rời khỏi danh sách và bỏ ghim; không khôi phục được |
| Người khác | Vẫn giữ nguyên mọi tin nhắn. Giám đốc GA (và Admin) vẫn xem lại được (K3), vì dữ liệu không bị xóa khỏi hệ thống |
| Có tin mới | Cuộc trò chuyện hiện lại, chỉ có tin từ sau lúc xóa. Mở lại bằng "Tin nhắn mới" cũng hiện lại, không có tin cũ |
| Cách lưu | `conversation_members.joined_seq` dời tới tin cuối và cột mới `cleared_seq` ẩn khỏi danh sách (migration `ChatClear1768708800000`); route `DELETE /chat/conversations/:id` |
| Nhật ký | Ghi `DELETE` trên `conversation_history`, chỉ có số thứ tự tin cuối, không có nội dung |

## 2026-12-18: Ô nhập chat kiểu Facebook

Chủ dự án yêu cầu làm lại ô nhập vì bị lệch. Biểu tượng đính kèm bên trái, ô nhập nền xám bo tròn không viền, tự cao theo nội dung đến khoảng 5 dòng rồi mới cuộn, nút gửi bên phải; khi chỉ có một dòng thì cả hàng thẳng nhau. Gợi ý "Enter để gửi, Shift+Enter để xuống dòng" chuyển vào chú thích khi rê chuột. Không còn đường kẻ trên ô nhập và không giữ sẵn dòng trống cho lỗi (lỗi hiện khi có, khung tin nhắn co lại). Đây là ngoại lệ có chủ đích với quy tắc "không bo kiểu viên thuốc", chỉ trong khung chat.

## 2026-12-18: Hồ sơ của mình và ảnh đại diện

Chủ dự án yêu cầu: rê chuột vào ảnh trong bảng "Tài khoản của bạn" hiện bút sửa, bấm vào để sửa hồ sơ; mã đại lý không sửa được; thêm tải ảnh đại diện, hình tròn.

| Điểm | Quyết định |
|---|---|
| Mở | Bấm phần đầu bảng tài khoản (ảnh, tên, email); rê chuột thì ảnh tối đi và hiện bút. Hộp "Hồ sơ của bạn" giữ trong URL (`?profile=1`) |
| Sửa được | Họ tên (bấm "Lưu hồ sơ") và ảnh đại diện (lưu ngay khi chọn, có nút "Bỏ ảnh") |
| Chỉ xem | Email đăng nhập, mã đại lý, vai trò: do Chủ GA hoặc Admin đổi (ROLE-2, USER-6) |
| Ảnh | JPEG, PNG, WebP tối đa 5 MB; API kiểm tra loại theo nội dung tệp, cắt vuông 256 px ở giữa (ưu tiên vùng nổi bật), lưu WebP, bỏ mọi thông tin kèm theo (vị trí GPS); ảnh cũ bị xóa khi thay. Lưu ở kho tệp `t/<GA>/avatars/<người>/...`, cột `users.avatar_key`, `avatar_at` (migration `UserAvatar1768795200000`) |
| Ai xem | Mọi người trong cùng GA (`GET /users/:id/avatar`); GA khác nhận 404. Ảnh không phải dữ liệu khách hàng nên không che. Nhân sự nền tảng chưa có ảnh (403) |
| Hiển thị | Hình tròn; chưa có ảnh thì chữ viết tắt (chữ đầu và chữ cuối của tên). Hiện ở nút tài khoản trên thanh đầu trang và bảng tài khoản. Trong chat (chủ dự án duyệt 18/12/2026): danh sách trò chuyện (màn hình và cửa sổ nổi), bong bóng, đầu khung trò chuyện, và cạnh tin cuối của mỗi chuỗi tin người khác gửi như Facebook; nhóm giữ biểu tượng nhóm. Danh sách chọn người để nhắn, danh sách người dùng và màn hình Giám đốc xem lại chat chưa dùng |
| Đọc ảnh từ module khác | Chat lấy `avatar_at` qua `users.api` (`avatarStamps`, một câu lệnh cho cả danh sách theo id), không mở thêm cột công khai của bảng `users` |
| Nhật ký | `UPDATE` trên `user`, chỉ ghi `fields: ['avatar']` và có bỏ ảnh hay không |

## 2026-12-18: Nhãn dán (sticker) trong chat

Chủ dự án chọn bộ Microsoft Fluent Emoji 3D (giấy phép MIT, đã kiểm tra tệp LICENSE của kho chính thức `microsoft/fluentui-emoji`; thông báo giấy phép nằm ở `frontend/src/assets/stickers/LICENSE-fluent-emoji.txt`).

| Điểm | Quyết định |
|---|---|
| Bộ nhãn dán | 17 hình tĩnh, WebP 192 px, tổng 104 KB. Công việc: Cảm ơn, Chúc mừng, Cố lên, OK, Đã gọi khách, Hẹn gặp, Họp nhé, Đang bận. Cảm xúc: Thích, Tuyệt vời, Haha, Thương, Ngạc nhiên, Xin lỗi, Buồn, Sinh nhật, Chào buổi sáng |
| Gửi | Nút nhãn dán cạnh nút đính kèm mở bảng chọn (tab Gần đây, Công việc, Cảm xúc); bấm là gửi ngay. Ô nhập trống thì nút gửi thành 👍, bấm là gửi "Thích" (như Facebook). "Gần đây" lưu trên máy, tối đa 8 |
| Lưu | Tin chỉ giữ mã (`messages.data.sticker`), không có chữ, không kèm tệp; API chỉ nhận mã trong danh sách (`chat-stickers.rules.ts`), không nhận ảnh hay đường link. Không cần migration |
| Hiển thị | Nhãn dán 96 px, không có nền bong bóng, giờ gửi bên dưới; danh sách trò chuyện ghi "[Nhãn dán] Cảm ơn". Trình đọc màn hình đọc "Nhãn dán: Cảm ơn" |
| Sửa, thu hồi | Không sửa được (API trả `invalid_input`, menu không có "Sửa"); thu hồi được, mã nhãn dán bị xóa cùng |
| Tải | Hình đi kèm bản build giao diện, địa chỉ có mã băm nên trình duyệt giữ lâu; chỉ tải khi hình được hiện lần đầu; không đi qua kho tệp chat, không tính vào dung lượng GA |

## 2026-12-18: Số tin nhắn chưa đọc ngoài trang

Trong app đã có số đỏ ở nút chat trên thanh đầu, menu bên, nút chat nổi và từng bong bóng. Chủ dự án muốn thấy tin mới cả khi đang ở tab khác:

| Chỗ | Hiển thị |
|---|---|
| Tiêu đề tab | "(3) GA CRM", số đứng trước để tab hẹp vẫn thấy; quá 99 thì "99+" |
| Biểu tượng tab | Chấm đỏ nhỏ góc trên phải với số; quá 9 thì "9+" |
| Biểu tượng app đã cài | Số trên biểu tượng (Badging API: Chrome, Edge, Safari khi cài như app); trình duyệt không hỗ trợ thì bỏ qua |

Chỉ đếm tin của cuộc trò chuyện không tắt thông báo, cùng số với nút chat. Về 0 hoặc đăng xuất thì cả ba trở lại như cũ.

## 2026-12-20: Mọi lead Chốt xịt về kho; giao lại thì chăm sóc lại từ đầu, gắn nhãn "Từng chốt xịt"

Chủ dự án hỏi vì sao lead "Nguyễn Thu Trang" trên web thật đang Chốt xịt / Thất bại mà vẫn có người giữ. Đối chiếu web thật (chỉ đọc, 20/12/2026): 19 lead Chốt xịt trong danh sách, 12 ở kho đúng. 5 lead bị đánh dấu Chốt xịt trên app ngày 16/12 và đã về kho, rồi ngày 17/12 được giao lại cho một tư vấn viên nhưng vẫn mang Chốt xịt; không phải do file Excel. 2 lead tự khai thác ở lại với FC theo ngoại lệ LEAD-9 (quyết định 27/11/2026). Chủ dự án chốt:

| Điểm | Quyết định |
|---|---|
| Mọi lead Chốt xịt về kho | Đánh dấu trên app, kéo thẻ, hay dòng file nói "Chốt xịt" (kể cả khi cùng dòng ghi tên TVV): lead về kho chưa phân công, lý do Chốt xịt. Vòng quét buổi sáng gửi về mọi lead Chốt xịt còn người giữ, dù bằng đường nào (`releaseDropped`) |
| Lead tự khai thác | Bỏ ngoại lệ LEAD-9 với Chốt xịt: lead tự khai thác Chốt xịt cũng về kho, và GA giao cho người khác được. "Không quan tâm" và quá hạn chăm sóc vẫn giữ ngoại lệ như cũ |
| Giao lại từ kho | Giao tay, duyệt yêu cầu phân công hay file giao lead (không ghi lại "Chốt xịt"): kết quả chăm sóc về "Đang chăm sóc", giai đoạn Thất bại về "Đã liên hệ", ghi vào lịch sử với tên người giao; người mới nhận việc "Liên hệ khách hàng" như lead mới giao |
| Nhãn "Từng chốt xịt" | Cột mới `leads.dropped_at` (lần gần nhất bị Chốt xịt, giữ mãi). Tiêu đề trang lead hiện nhãn đỏ "Từng chốt xịt" khi lead không còn Chốt xịt; di chuột thấy ngày. Lịch sử vẫn giữ mọi lần đổi |
| Dữ liệu cũ | Migration `LeadDroppedAt1768881600000` điền `dropped_at` từ lịch sử. Lead đã được giao lại sau khi Chốt xịt (5 lead trên web thật) chuyển về "Đang chăm sóc" / "Đã liên hệ", ở lại với người đang giữ, lịch sử ghi "Hệ thống". 2 lead tự khai thác Chốt xịt về kho ở vòng quét buổi sáng đầu tiên sau khi deploy |

Khác đặc tả và quyết định 27/11/2026 (ngoại lệ LEAD-9, "Chưa làm: dòng file Chốt xịt chưa đưa lead về kho"). Code: `assignment/lead-release.service.ts` (`release`, `restart`, `settleGiven`, `releaseDropped`), `lead-assignment.service.ts`, `import/lead-import.service.ts`, `work/reminders/reminders.job.ts`; nhãn ở `pages/LeadDetailPage.tsx`.

## 2026-12-20: Lý do chốt xịt bắt buộc trên form, không bắt buộc ở API; lịch sử phân công lead

Chủ dự án yêu cầu (thay quyết định 15/12/2026 "Bỏ lý do chốt xịt" ở phần form):

| Điểm | Quyết định |
|---|---|
| Form cập nhật lead | Ô "Lý do chốt xịt" chỉ hiện dưới "Kết quả chăm sóc" khi chọn Chốt xịt (hoặc giai đoạn Thất bại, vốn nghĩa là Chốt xịt), một ngoại lệ có chủ ý của quy tắc "không ẩn/hiện trường trong hộp thoại"; bắt buộc khi lead mới bị chốt xịt, nút Lưu khóa đến khi nhập. Lý do tự gõ, tối đa 500 ký tự. Kéo thẻ sang cột Thất bại trên bảng kanban cũng hỏi lý do |
| API | Trường `lostReason` nhận lại (tùy chọn, tối đa 500 ký tự), chỉ đi cùng Chốt xịt; gửi kèm kết quả khác thì `invalid_input`. Không bắt buộc, để file nhập và các đường khác linh động. Ghi vào lịch sử ("Lý do chốt xịt") |
| Hiển thị | Ô "Kết quả chăm sóc" trên trang lead ghi "Chốt xịt · <lý do>". Chốt xịt lần sau hỏi lý do mới; lý do cũ còn trong lịch sử. AI vẫn không nhận lý do; danh mục "Lý do chốt xịt" vẫn bỏ (lý do gõ tự do) |
| Lịch sử phân công | Tab Lịch sử của lead có bảng mới "Lịch sử phân công" trên "Lịch sử phụ trách": mỗi lần đổi người giữ là một dòng: thời gian, người thực hiện (hoặc "Hệ thống", "(qua file)"), giao cho ai / chuyển từ ai sang ai / thu lại / về kho và lý do, cùng các trạng thái đổi trong cùng bước (kết quả chăm sóc, giai đoạn, nhu cầu, lý do chốt xịt). Dựng từ lịch sử thay đổi có sẵn (`lib/assignmentLog.ts`), không thêm bảng |

## 2026-12-20: FC tự quản lý Nhu cầu; chỉ "Chốt xịt" đưa lead về kho

Chủ dự án yêu cầu, sau khi khách báo FC chọn "Tiềm năng cao" thì lead mất khỏi danh sách và về kho chờ phân công. Nguyên nhân trên web thật: GA đã đổi tên kết quả chăm sóc có sẵn "Không quan tâm" (mã hệ thống `NOT_INTERESTED`) thành "Đang chăm sóc-Tiềm năng cao", nên chọn nó vẫn bị coi là "Không quan tâm" và lead về kho.

| Điểm | Quyết định |
|---|---|
| Khóa Nhu cầu (LEAD-14) | Bỏ. FC (và mọi người làm được lead) đổi Nhu cầu bất kỳ lúc nào, không cần Admin hay Giám đốc. Cột "Khóa sau khi chọn" bỏ khỏi màn hình Danh mục; cờ cũ trong dữ liệu không còn tác dụng |
| Về kho (thay 27/11/2026) | Chỉ khi chọn "Chốt xịt". "Không quan tâm" (là Nhu cầu hay là Kết quả chăm sóc) và Nhật ký chăm sóc "Khách từ chối" để lead lại cho người đang giữ. Form hiện dòng "Khi lưu, lead chuyển về danh sách lead chưa phân công" khi chọn Chốt xịt |
| Lead đã mất | Migration `LeadNotInterestedBack` trả các lead còn trong kho với lý do "Không quan tâm" về người giữ trước đó (nếu người đó còn làm), giai đoạn về lại như trước khi thành Thất bại; lịch sử ghi là thay đổi của hệ thống |
| Phân công lại | Khi Giám đốc, Admin hoặc quản lý giao một lead cho người khác (chuyển từ FC này sang FC khác, hay giao từ kho một lead từng có người giữ), lead làm lại từ đầu: Nhu cầu "Chưa xác định", Kết quả "Đang chăm sóc", giai đoạn Thất bại về "Đã liên hệ"; mỗi thay đổi ghi vào lịch sử và hiện trong "Lịch sử phân công". Lead đã chốt (Đã chốt) giữ nguyên. Lead giao lần đầu chỉ đổi nếu đang Chốt xịt. Giao bằng file Excel giữ Nhu cầu và Kết quả của file |
| Form cập nhật lead | Giai đoạn lên đầu form, bày ra như thanh giai đoạn trên trang lead (mỗi bước một ô, màu của giai đoạn), bấm thẳng một bước để chọn, không còn ô thả xuống |
| Thêm lead | Form Thêm lead có bộ chọn Nhu cầu như form cập nhật (không bắt buộc); lead mới luôn ở giai đoạn "Mới", Kết quả chăm sóc để trống |
| Lead từ file | Dòng file không có Nhu cầu thì lead mới mang "Chưa xác định", giai đoạn vẫn "Mới". Lead đã có giữ nguyên Nhu cầu của mình |
| Đã chốt từ file Success (LEAD-33) | Hồ sơ yêu cầu bảo hiểm làm lead thành "Đã chốt" khi lead chưa có kết quả hoặc đang "Đang chăm sóc" (lead phân công lại mang sẵn "Đang chăm sóc") |
| Nhu cầu khác | Không thêm ô tự gõ (chủ dự án thử rồi bỏ): Nhu cầu chỉ chọn từ danh mục; GA thêm giá trị mới ở Danh mục |
| Còn mở | Kết quả "Không quan tâm" (`NOT_INTERESTED`) vẫn đưa giai đoạn sang Thất bại và không tính vào vòng quét quá hạn. Trên web thật nó đang mang tên "Tiềm năng cao": cần chủ dự án quyết định tách mã hay coi là đang chăm sóc |

## 2026-12-20: Bảng lead: số điện thoại nằm dưới tên khách hàng, cột "Tên FC" lên chỗ cột số điện thoại

Chủ dự án yêu cầu. Bảng "Lead hoạt động" không còn cột "Số điện thoại" riêng: số (kèm nút chép) nằm ngay dưới tên khách hàng trong cột "Tên khách hàng". Cột "Tên FC" chuyển lên vị trí cột số điện thoại cũ, ngay sau tên (sau cột lý do ở "Lead chưa phân công", nơi không có cột Tên FC). File tải về giữ thứ tự cột của "Mẫu danh sách lead".

## 2026-12-20: Ghi nhận chăm sóc và Cập nhật trạng thái tách vai (cách B)

Chủ dự án xem hai cách trên trang thử và chọn cách B: giữ hai form, mỗi form một việc, để không nhập trùng.

| Form | Làm gì |
|---|---|
| Ghi nhận chăm sóc | Ghi chuyện đã xảy ra: bạn vừa làm gì, kết quả, ngày liên hệ lại, ghi chú, ảnh. Đây là nơi duy nhất đặt ngày hẹn liên hệ. Chọn kết quả xong, form ghi rõ lead sẽ tự đổi gì (Không nghe máy: Nhu cầu "Chưa nghe máy" khi chưa có; Hẹn gặp: giai đoạn "Đã hẹn gặp"; Từ chối: Nhu cầu "Không quan tâm", lead vẫn ở lại với FC). Kết quả không tự đổi gì thì form nhắc dùng Cập nhật trạng thái |
| Cập nhật trạng thái | Chỉ còn Giai đoạn, Nhu cầu, Kết quả chăm sóc và lý do khi Chốt xịt. Bỏ ô "Hẹn liên hệ tiếp"; form chỉ hiện ngày đã hẹn |

API vẫn nhận `nextActionAt` khi cập nhật lead (không đổi hợp đồng API); giao diện không còn gửi nó. Cách A (một form, câu hỏi đổi theo kết quả) không làm.

## 2026-12-20: Bộ lọc Nhu cầu, Kết quả chăm sóc, Nguồn chỉ nhận giá trị trong danh mục

Lỗi tìm thấy khi thử: trên "Lead hoạt động", nút "Ghi nhận chăm sóc" của từng dòng mở form bằng tham số URL `care`, trùng tên với bộ lọc Kết quả chăm sóc. Mỗi lần ghi chăm sóc từ danh sách, bảng phía sau bị lọc theo mã lead nên trống, kèm thẻ lọc lạ. Sửa:

- Form ghi chăm sóc trên danh sách dùng tham số riêng `careLog`; trang chi tiết lead giữ `care` (ở đó không có bộ lọc).
- Theo quy tắc lọc (CLAUDE.md mục 11), trình duyệt bỏ giá trị Nhu cầu, Kết quả chăm sóc, Nguồn đọc từ URL mà danh mục của GA không có (NONE vẫn là "chưa có"); danh sách chờ danh mục tải xong mới hỏi API.
- API từ chối (`invalid_input`) Nhu cầu, Kết quả chăm sóc không đúng dạng mã (`OPTION_CODE`: chữ in hoa, số, gạch dưới, tối đa 60 ký tự). Mã đúng dạng nhưng không có trong danh mục vẫn trả danh sách rỗng như trước (OPT-1).

## 2026-12-20: Một component nhãn giai đoạn dùng chung (`StageBadge`)

Chủ dự án yêu cầu nhãn giai đoạn (ví dụ "Đã gặp" trong danh sách khách của từng FC ở Báo cáo lead) mang màu như thanh giai đoạn ở trang chi tiết, và định nghĩa một lần để không phải sửa nhiều chỗ.

- `StageBadge` (`frontend/src/components/StageBadge.tsx`) vẽ nhãn giai đoạn: viền, nền nhạt và chấm theo màu giai đoạn, chữ giữ màu chữ của giao diện; "Đã cấp HĐ" có dấu tích, "Thất bại" có dấu chéo.
- Màu lấy từ `--color-stage-*` trong `index.css` qua `stageHue` (`frontend/src/lib/stage.ts`). Thanh giai đoạn trang chi tiết, bộ chọn giai đoạn trong form cập nhật, Kanban và nhãn đều dùng hàm này: đổi màu một giai đoạn chỉ sửa `index.css`.
- Đã thay ở: Báo cáo lead (danh sách khách của từng FC), khung xem nhanh lead, mục "Lead gốc" ở trang khách hàng. Ô giai đoạn trong bảng vẫn tô cả ô theo `stageStatus` (quy tắc bảng ngày 16/12/2026).

## 2026-12-20: "Đang chăm sóc" tách thành hai mã hệ thống Tiềm năng cao và Tiềm năng thấp

Chủ dự án quyết định Kết quả chăm sóc có hai mức thay cho "Đang chăm sóc", để nhìn vào là biết lead đang được chăm sóc với khả năng chốt đơn cao hay thấp. Hai mức là hai mã hệ thống, không gộp nhau ở bất cứ đâu.

- Mã mới: `LOW_POTENTIAL` "Đang chăm sóc - Tiềm năng thấp", `HIGH_POTENTIAL` "Đang chăm sóc - Tiềm năng cao". Thứ tự lựa chọn: Không quan tâm, Tiềm năng thấp, Tiềm năng cao, Đã chốt, Chốt xịt.
- Hai mức hành xử như "Đang chăm sóc" trước đây: lead ở lại với FC, không về kho; giai đoạn Mới hoặc Thất bại chuyển thành Đã liên hệ; hồ sơ từ file Success làm lead thành Đã chốt (LEAD-33, `isOngoingCare`).
- `CARING` "Đang chăm sóc" thành mã ẩn: không chọn được nữa, lịch sử cũ vẫn đọc được tên.
- Migration `1769054400000-care-potential-levels` (mọi GA):
  - Mọi lead "Đang chăm sóc" thành "Tiềm năng thấp".
  - Giá trị GA tự thêm mang chữ "tiềm năng thấp/cao" được gộp vào mã hệ thống tương ứng. Lead đổi mã; giá trị cũ bị ẩn, tên thêm "(cũ)".
  - GA đã đổi tên "Không quan tâm" thành "...Tiềm năng cao" được trả lại tên "Không quan tâm"; lead mang giá trị đó thành "Tiềm năng cao".
  - Lead chuyển sang một trong hai mức mà đang "Thất bại" trở về giai đoạn trước đó (hoặc Đã liên hệ).
  - Mọi thay đổi ghi vào lịch sử lead là thay đổi của hệ thống.
- File lead: "Đang chăm sóc", "Chăm sóc thêm", "Hẹn gọi lại", "Quan tâm" đọc là Tiềm năng thấp; "Tiềm năng cao" hay "Đang chăm sóc - Tiềm năng cao" đọc là Tiềm năng cao. Có hay không có khoảng trắng quanh dấu gạch đều được.
- Phân công cho FC khác, hoặc giao lại lead Chốt xịt từ kho: Kết quả chăm sóc để trống, FC mới tự chọn mức (thay cho "Đang chăm sóc" ghi ở mục trước cùng ngày). Lead Đã chốt giữ nguyên.
- Báo cáo:
  - Theo dõi lead theo nhân viên: bỏ cột suy ra "Đang chăm sóc - Tiềm năng cao" (trước đây = Đang chăm sóc + Nhu cầu là cơ hội). Mỗi mức là một cột theo đúng mã của nó.
  - Báo cáo chuyển đổi: cột "Đang chăm sóc" thành hai cột Tiềm năng cao và Tiềm năng thấp.
  - Trợ lý AI lọc riêng từng mức.
- Giao diện:
  - Tiềm năng thấp màu xanh dương, biểu tượng bàn tay.
  - Tiềm năng cao màu tím, biểu tượng ngọn lửa.
  - Cột Kết quả chăm sóc trong bảng lead đủ rộng cho tên đầy đủ.
  - Bộ lọc không liệt kê giá trị đã gộp.

## 2026-12-20: Trang chi tiết lead: Thông tin bên trái, Quá trình chăm sóc bên phải

Chủ dự án yêu cầu đổi chỗ hai cột của tab Tổng quan. Từ 768 px nội dung, cột trái chứa Thông tin, rộng hơn trước một chút (tỉ lệ 2 : 3, trước là 1 : 2); cột phải chứa Góp ý ở trên, Quá trình chăm sóc ở dưới. Trên điện thoại một cột theo thứ tự: góp ý, chăm sóc, thông tin. Hàng ô trạng thái đầu trang lead:

- Mỗi ô rộng theo nội dung, phần thừa chia đều, nên "Đang chăm sóc - Tiềm năng cao" nằm trên một dòng và các ô cao bằng nhau, nhãn thẳng hàng. Chỉ khi màn hình hẹp không đủ chỗ, giá trị mới xuống tối đa hai dòng, không bị cắt.
- Ô cần xử lý ngay (hẹn liên hệ đã quá, tô đỏ) dùng màu đỏ cho cả nhãn, biểu tượng và viền khi rê chuột, không còn màu xanh riêng của ô lẫn trên nền đỏ.

## 2026-12-20: Lead đã qua bước "Mới" phải có lần liên hệ được ghi nhận

Chủ dự án thấy lead "Đã liên hệ" mà "Liên hệ gần nhất" ghi "Chưa liên hệ lần nào". Trên production, khi xem ngày 20/12/2026, 156/182 lead đã qua bước Mới chưa có liên hệ nào được ghi nhận (9 FC). Nguyên nhân: file lead, việc đặt Nhu cầu hay Kết quả chăm sóc đều tự chuyển lead sang "Đã liên hệ", trong khi "Liên hệ gần nhất" chỉ có khi FC Ghi nhận chăm sóc. Chủ dự án chọn: cảnh báo FC và bắt buộc từ nay.

- **Cảnh báo:** lead có người giữ, ở giai đoạn khác Mới và Thất bại, chưa có liên hệ được ghi nhận (`isUnlogged`), hiện "Chưa ghi nhận liên hệ" màu vàng:
  - ở cột Tín hiệu của danh sách lead;
  - ở ô "Liên hệ gần nhất" đầu trang lead;
  - ở danh sách khách của từng FC trong Báo cáo lead.
- **Tab lọc:** Lead hoạt động có tab "Chưa ghi nhận liên hệ" kèm số đếm (`unlogged=1`). Lead hết cảnh báo khi được ghi nhận chăm sóc.
- **Chọn giai đoạn bằng tay:** chuyển sang giai đoạn khác Mới và Thất bại khi lead chưa có liên hệ được ghi nhận bị từ chối (`contact_first`). Form Cập nhật trạng thái khóa các bước đó, báo lý do và có nút mở Ghi nhận chăm sóc.
- **Đặt Nhu cầu hoặc Kết quả chăm sóc** cho lead Mới chưa có liên hệ: vẫn lưu, vẫn tính là đã phân loại (LEAD-13, không còn quá hạn LEAD-29), nhưng lead đứng ở Mới. Lần Ghi nhận chăm sóc đầu tiên chuyển lead sang Đã liên hệ (LEAD-18).
- **Ngoại lệ:**
  - Đã chốt (chuyển khách hàng) vẫn đưa lead lên Đã nộp HSYCBH, kèm cảnh báo.
  - File lead và file Success vẫn tự chuyển giai đoạn như cũ.
- **Lead cũ** giữ nguyên dữ liệu, chỉ hiện cảnh báo.
- **File mẫu nhập lead** (sheet hướng dẫn, danh sách chọn, dòng mẫu) dùng 5 mức Kết quả chăm sóc theo thứ tự danh mục, ghi "Đang chăm sóc" cũ được hiểu là Tiềm năng thấp, và ghi giai đoạn mà mỗi giá trị đưa lead tới, kèm cảnh báo "Chưa ghi nhận liên hệ".
- **Ô "Đã liên hệ" ở Báo cáo lead** vẫn đếm theo lần liên hệ đầu tiên (LEAD-13: đặt Nhu cầu hay Kết quả chăm sóc là đã liên hệ), nên có thể gồm lead chưa ghi nhận liên hệ; các lead đó mang cảnh báo trong danh sách.

## 2026-12-20: Ô trạng thái đầu trang lead: một biểu tượng, màu riêng cho Kết quả chăm sóc

Chủ dự án thấy mỗi ô có hai biểu tượng (ở nhãn và ở giá trị) nên rối, và ô Kết quả chăm sóc mang màu xanh của giai đoạn, trùng với thanh giai đoạn ngay trên.

- Mỗi ô chỉ còn biểu tượng ở nhãn; giá trị không có biểu tượng riêng.
- Ô "Hẹn liên hệ tiếp" đã quá hẹn hoặc hẹn hôm nay tô xanh dương như bước "Đã liên hệ" trên thanh giai đoạn, không tô đỏ; "Đã quá hẹn" vẫn có khi rê chuột và với trình đọc màn hình. Ở các bảng, hạn đã qua vẫn màu đỏ.
- Form "Cập nhật lead" rộng hơn trên máy tính (cỡ xl, 896 px). Ô chọn giai đoạn: mỗi bước là một ô riêng, chữ trên một dòng, các bước nối nhau bằng dấu "-", "Thất bại" đứng riêng không có dấu nối. Trên máy tính cả 6 bước nằm một hàng; màn hẹp thì xuống hàng thay vì co chữ.
- Kết quả chăm sóc "Đang chăm sóc - Tiềm năng thấp / cao" rút gọn thành "Tiềm năng thấp", "Tiềm năng cao" cho đỡ tốn chỗ (danh mục, bảng, báo cáo, file mẫu). File ghi tên dài vẫn nhập được. GA nào đã tự đổi tên hai mức này thì giữ tên của GA.
- Trang lead: "Mô tả khách hàng" lên đầu phần Thông tin, trên "Liên hệ" (thay quyết định 17/12/2026: nằm dưới các lần liên hệ).
- Trang lead: cột Thông tin chiếm 60% chiều ngang, cột Góp ý và Quá trình chăm sóc 40% (thay tỉ lệ 2 : 3 cùng ngày).
- Báo cáo lead: ô chọn nhanh khoảng ngày có thêm "Hôm qua" và "Tới nay" (mọi ngày đến hôm nay, không giới hạn ngày bắt đầu). Thứ tự: Hôm qua, Hôm nay, Tuần này, Tháng này, Tháng trước, Tới nay. Khi chưa lọc ngày, "Tới nay" được chọn sẵn.
- Ô Kết quả chăm sóc có màu tím riêng (thay quyết định 18/12/2026: màu theo giai đoạn). Giá trị mang màu như trong bảng lead: Tiềm năng thấp xanh dương, Tiềm năng cao tím, Đã chốt xanh lá, Chốt xịt đỏ, Không quan tâm cam.

## 2026-12-21: Chốt lead thành khách: chọn trạng thái hợp đồng, chỉ tính "mất hiệu lực" khi thật sự mất

Chủ dự án báo: lead ký được hợp đồng, chốt sang danh sách khách hàng nhưng khách hiện "Mất hiệu lực". Trên production (xem ngày 21/12/2026) có 2 khách như vậy, hợp đồng ghi "Đã phát hành" và "Đang thẩm định": ô trạng thái khi chốt là ô chữ tự gõ, và mọi chữ khác "Đang hiệu lực" đều bị tính là không hiệu lực, vào tab "Có HĐ mất hiệu lực".

| Điểm | Quyết định (chủ dự án, 21/12/2026) | Lý do |
|---|---|---|
| Ô trạng thái khi "Chốt và chuyển thành khách hàng" | Bắt buộc chọn 1 trong 2: "Đang hiệu lực" (hợp đồng đã phát hành) hoặc "Chờ phát hành" (hồ sơ còn đang thẩm định). API từ chối giá trị khác (`invalid_input`). Form "Thêm khách hàng" vẫn để gõ như cũ | Chữ tự gõ không khớp trạng thái nào của Success |
| Mất hiệu lực (CUS-10, SIG-1) | Chỉ hợp đồng có trạng thái Mất hiệu lực, Hủy, Chấm dứt, Từ chối, Thanh lý (so theo từ nguyên, nên "Chuyển nhượng" không bị đọc là "Hủy") mới có tín hiệu NOT_ACTIVE, nhãn và tab "Có HĐ mất hiệu lực", ở cả danh sách khách hàng và danh sách hợp đồng. Trạng thái khác "Đang hiệu lực" (Chờ phát hành, Đáo hạn, chữ gõ tay) là chưa / không hiệu lực, hiện màu vàng (đáo hạn màu tím), không vào tab đó. Thay quyết định SIG-1 trước đây ("`lapsed`: có hợp đồng không hiệu lực") | Spec CUS-10: mất hiệu lực khớp theo chữ "mất hiệu lực" |
| Giai đoạn lead khi chốt | Hợp đồng "Đang hiệu lực" thì lead tự sang "Đã phát hành HĐ" (ghi lịch sử, audit), kể cả khi người chốt là FC; "Chờ phát hành" thì lead ở "Đã nộp HSYCBH". Số hợp đồng GA đã có thì theo trạng thái đang lưu của hợp đồng đó | Thay một phần quy tắc "chỉ người quản lý lead đưa lead sang Đã phát hành HĐ" cho trường hợp này |
| LEAD-33 | Hợp đồng "Chờ phát hành" không làm lead sang "Đã phát hành HĐ" khi nhập file Success; khi Success ghi hợp đồng đang hiệu lực thì lần nhập sau mới chuyển | Hợp đồng chưa phát hành chưa phải hợp đồng đã phát hành |

- Code: `isLapsedStatus` ở `clients/shared/client-links.rules.ts`; `CONVERT_POLICY_STATUSES` ở `clients/shared/client.constants.ts` và `frontend/src/lib/types.ts`; `ConvertPolicyDto`, `LeadConvertService.issue`; `awaitsIssue` trong `lead-link.rules.ts`; màu ở `policyStatus` (`frontend/src/lib/statusCell.tsx`).
- Dữ liệu cũ (chủ dự án: "cập nhật để chị đó không phải gõ tay nữa"): migration `ConvertedPolicyStatus1769140800000` đổi trạng thái gõ tay của hợp đồng nhập tay (`origin = 'MANUAL'`): "Đã phát hành" và các cách viết tương tự thành "Đang hiệu lực", "Đang thẩm định" / "Chờ phát hành" thành "Chờ phát hành"; trạng thái từ Success không đụng tới. Lead đã chốt và liên kết với bên mua của hợp đồng nay "Đang hiệu lực" chuyển từ "Đã nộp HSYCBH" sang "Đã phát hành HĐ", ghi lịch sử là của hệ thống. Trên production: 2 hợp đồng nêu trên, 1 lead sang "Đã phát hành HĐ".

## 2026-12-21: Hộp "Cập nhật lead": giai đoạn theo lựa chọn, số hồ sơ khi "Đã nộp HSYCBH"

Ý kiến của người dùng, chủ dự án chọn cách làm ngày 21/12/2026.

| Điểm | Quyết định | Lý do |
|---|---|---|
| Giai đoạn trong hộp | Mở ra ở giai đoạn hiện tại của lead. Khi đổi Nhu cầu hoặc Kết quả chăm sóc, thanh giai đoạn đổi theo ngay, đúng như máy chủ sẽ đặt khi lưu: Đã chốt → Đã nộp HSYCBH (lead đã phát hành giữ nguyên), Không quan tâm / Chốt xịt → Thất bại, lead Mới hoặc Thất bại được phân loại → Đã liên hệ (lead Mới chưa ghi nhận liên hệ vẫn ở Mới). Giá trị GA tự thêm không đổi giai đoạn. Chỉ bước chọn tay mới được gửi lên; bước tự đổi là để xem trước | FC thấy trước giai đoạn sau khi lưu |
| Số hồ sơ | Chọn tay "Đã nộp HSYCBH" thì hiện ô "Số hồ sơ" (4-20 chữ và số), bắt buộc khi lead chưa có số hồ sơ, và ô "Số hợp đồng" không bắt buộc. Trước đây hộp không có ô nào nên lưu bị lỗi `won_needs_numbers`. Cùng ngày (chủ dự án: "Bắt buộc luôn"): API và Kanban cũng bắt buộc số hồ sơ khi chuyển tay sang Đã nộp HSYCBH, số hợp đồng một mình không đủ nữa (mã lỗi mới `application_required`, `numbersMissing` ở `leads/pipeline/lead-update.rules.ts`); thay LEAD-19 "cần số hồ sơ / hợp đồng" cho bước chuyển tay. "Đã chốt" (LEAD-11) vẫn nhận số hồ sơ hoặc số hợp đồng, và chốt thành khách vẫn theo số hợp đồng | Hộp đòi số mà không có chỗ nhập |

- Thanh giai đoạn trong hộp (chủ dự án, 21/12/2026, sau ý kiến "để giai đoạn mặc định theo giai đoạn của lead"): chỉ bước đang chọn có dấu tích và tô màu; các bước đã qua để trơn như bước chưa tới, để hộp không trông như chọn nhiều bước. Thanh giai đoạn trên trang lead vẫn đánh dấu các bước đã qua.
- Hai ô Số hồ sơ và Số hợp đồng (chủ dự án, 22/12/2026: "không được ẩn"): hiện mỗi khi thanh giai đoạn đứng ở Đã nộp HSYCBH, dù do chọn tay, do Đã chốt, hay vì lead đang ở đó, điền sẵn số của lead. Số hồ sơ bắt buộc khi lead chuyển sang mà chưa có số; số đã có (hồ sơ hoặc hợp đồng) chỉ được sửa, không xóa ở hộp này.
- Lead đã lưu "Đã chốt" mà chưa thành khách hàng (chủ dự án, 22/12/2026, sau câu hỏi "chọn Đã chốt mà không hiện mục tiếp tục với khách hàng"): trước đây hộp chỉ mở bước "Tiếp tục: thông tin khách hàng" khi vừa đổi sang Đã chốt, nên lead đã chốt từ trước (qua Kanban, file hoặc bản cũ) không có đường sang khách hàng. Nay hộp luôn mở bước đó khi Kết quả chăm sóc là Đã chốt và lead chưa là khách hàng, kể cả khi không đổi gì khác.
- Code: `stageAfterChoice` ở `frontend/src/lib/leadStages.ts` (cùng các bước với `stageFor`, `stageAfter`, `loggedStage` của API), `components/LeadStatusDialog.tsx`.

## 2026-12-22: Form chốt lead thành khách hàng có số hồ sơ YCBH

Ý kiến người dùng "form chốt đang thiếu field HSYCBH đã nhập"; chủ dự án chọn "Bắt buộc" ngày 22/12/2026.

- Form "Chốt lead … chuyển thành khách hàng" có ô "Số hồ sơ YCBH" đầu phần Hợp đồng, điền sẵn số của lead (nhập ở bước Đã nộp HSYCBH), bắt buộc, 4-20 chữ và số. Khi chốt, số này lưu lại vào lead cùng số hợp đồng.
- API: `POST /leads/:id/convert` bắt buộc `applicationNo` (sai hoặc thiếu thì `invalid_input`, lead giữ nguyên). Thay LEAD-11 "số hồ sơ hoặc số hợp đồng" cho bước chốt thành khách: chốt thành khách cần cả hai. Số hồ sơ chỉ lưu ở lead; hợp đồng (`policies`) không có cột số hồ sơ, bảng `applications` vẫn chỉ đến từ file Success.
- Code: `ConvertLeadDto.applicationNo`, `LeadConvertService.convert`, `CreateClientForm` (`convertSchema`) ở `frontend/src/components/ClientForms.tsx`.

## 2026-12-22: Báo cáo lead lọc theo Kết quả chăm sóc

Ý kiến người dùng "Thêm mục lọc theo Kết quả chăm sóc"; chủ dự án chọn đặt ở trang Báo cáo lead ngày 22/12/2026 (danh sách lead đã có ô lọc này).

- Thanh lọc của Báo cáo lead có thêm ô "Kết quả chăm sóc", cạnh khoảng ngày: Mọi kết quả, Chưa có kết quả chăm sóc, hoặc một giá trị trong Danh mục lead, như ô lọc của danh sách lead. Bảng chỉ đếm lead có kết quả đã chọn; bấm một con số thì danh sách lead mở ra cũng giữ bộ lọc này, nên số lead khớp với con số.
- Cùng ngày (chủ dự án: "thêm cả trong bộ lọc"): ở danh sách lead, ô "Kết quả chăm sóc" có cả trong nút "Bộ lọc", ngay sau Nhu cầu, ngoài ô cạnh ô tìm kiếm; hai ô dùng chung một giá trị, được tính vào số trên nút "Bộ lọc" và bị xóa khi bấm "Xóa bộ lọc" trong đó.
- API: `GET /leads/tracking?care=` (mã trong danh mục hoặc `NONE`, kiểm tra như ô `care` của danh sách lead, sai thì `invalid_input`); trình duyệt chỉ đọc mã từ URL khi danh mục của GA có mã đó.
- Code: `LeadTrackingQueryDto.care`, `LeadAgentOverviewService.tracking`, `components/LeadAgentOverview.tsx`, `cellLeadsQuery` ở `lib/leadTracking.ts`.

## 2026-12-22: Chu kỳ cập nhật lead theo Kết quả chăm sóc

Chủ dự án yêu cầu: mỗi Kết quả chăm sóc có một khoảng thời gian (theo ngày, tuần hoặc tháng) mà nhân viên phải cập nhật lead, để thúc nhân viên liên lạc. Ví dụ: Tiềm năng cao tối thiểu 2 ngày 1 lần, Tiềm năng thấp 1 tháng 1 lần, Đang chăm sóc 3 ngày 1 lần. Chủ dự án chọn cách làm ngày 22/12/2026.

| Điểm | Quyết định | Lý do |
|---|---|---|
| Nơi đặt | Danh mục › Trạng thái hiện tại, cột "Cập nhật tối thiểu": một số và đơn vị "ngày 1 lần", "tuần 1 lần", "tháng 1 lần" (1 tháng = 30 ngày), lưu bằng số ngày, từ 1 đến 365. Để trống là không nhắc. Chỉ Giám đốc GA sửa, như các cột khác của danh mục. Mặc định cho mọi GA: Tiềm năng cao 2 ngày, Tiềm năng thấp 30 ngày, Đang chăm sóc 3 ngày; Đã chốt, Chốt xịt, Không quan tâm để trống | Ví dụ của chủ dự án |
| Thế nào là "cập nhật" | Chỉ một lần Ghi nhận chăm sóc (`last_contact_at`); trước lần đầu thì đếm từ lúc lead được giao. Đổi kết quả, giai đoạn hay lịch hẹn không tính | Mục đích là buộc nhân viên liên lạc với khách |
| Lead chưa có kết quả | Theo chu kỳ của "Đang chăm sóc" (giá trị này ẩn khỏi ô chọn nhưng vẫn có cột chu kỳ, ghi chú "Áp cho cả lead chưa có kết quả") | Lead mới giao cũng cần được liên lạc |
| Lead tính là quá hạn | Có người giữ, chưa Thất bại, và lần ghi nhận chăm sóc gần nhất (hoặc lúc giao) cũ hơn chu kỳ của kết quả hiện tại | |
| Ai được nhắc | Danh sách lead có tab "Quá hạn cập nhật" (số đếm như các tab khác), dòng tô đỏ, nhãn "Quá hạn cập nhật" ở cột tín hiệu. Mỗi sáng (vòng nhắc buổi sáng), FC nhận một thông báo gộp `LEAD_CARE_DUE` (một lead thì mở lead đó, nhiều lead thì mở tab); trưởng nhóm, trưởng ban nhận `TEAM_CARE_DUE` với số lead quá hạn của tuyến mình trên cây đại lý. Người dùng tắt được hai loại này trong Cài đặt thông báo. Cùng ngày: Giám đốc GA và Quản trị viên cũng nhận `TEAM_CARE_DUE`, với số của cả GA (mục "Quá hẹn chưa cập nhật") | FC + quản lý trực tiếp, sau đó thêm Quản trị viên và Giám đốc GA |
| Thu hồi về kho | Vòng quét buổi sáng chỉ thu hồi lead sau chu kỳ của kết quả cộng số ngày thu hồi của GA (mặc định 30). Ví dụ: Tiềm năng thấp thu hồi sau 60 ngày không chăm sóc, lead chưa có kết quả sau 33 ngày. Kết quả không có chu kỳ giữ như cũ (30 ngày). Thay mục 27/11/2026 phần 3 ("30 ngày không liên hệ") | Chủ dự án chọn "Thu hồi sau chu kỳ + 30 ngày" |

- API: `PATCH /lead-options/:id` nhận `careEveryDays` (số nguyên 1-365 hoặc `null`; chỉ lưu cho kết quả chăm sóc, danh mục khác bỏ qua; sai thì `invalid_input`). `GET /leads?careDue=1`, cờ `careDue` trên từng dòng, `counts.careDue`.
- Migration `LeadCareEvery1769227200000`: cột `lead_options.care_every_days` (kiểm tra 1-365) và ba giá trị mặc định cho mọi GA đã có. Đã chạy trên DB dev.
- Code: `isCareDue` ở `leads/shared/lead.rules.ts`; `leads/shared/lead-care-due.queries.ts`; `idleLeads` ở `leads/assignment/lead-assignment.queries.ts`; `LeadRemindersService.careDue`; `frontend/src/components/CareCadenceInput.tsx`, `lib/careCadence.ts`.

## 2026-12-22: Một khách hàng giữ nhiều người phụ trách

Khi rà nghiệp vụ quản lý khách hàng (`docs/de-xuat-siet-quan-ly-khach-hang.md`), đề xuất ban đầu là mỗi khách có đúng một người phụ trách chính. Chủ dự án chọn ngày 22/12/2026: **giữ nhiều người**. Quyết định 06/12/2026 "cả hai cùng sở hữu" giữ nguyên, `owner_agent_codes` vẫn là danh sách và không ai trong đó là chính.

Chưa đổi code. Cách những người cùng phụ trách phối hợp (nhận xử lý, một người liên hệ thì tính cho cả nhóm) mới là đề xuất F1 trong tài liệu trên, chưa được duyệt.

## 2026-12-22: Giao khách kèm hợp đồng, FC nghỉ thì khách về mục "Phân công lại khách hàng"

Chủ dự án quyết định ngày 22/12/2026. **Chưa làm trong code.**

| Điểm | Quyết định | Thay cho |
|---|---|---|
| Người nhận | Được giao khách trong CRM thì thấy hợp đồng của khách ngay, không chờ Success đổi đại lý | Trước đây chỉ đại lý có tên trên hợp đồng mới thấy (CUS-8, ASG-3) |
| FC đang phụ trách | Vẫn quản lý khách đó. Hiểu là giao **thêm** người, không thay người | ASG-2: lần phân công tay sau thay lần trước |
| Giám đốc GA, Quản trị viên | Thấy mọi khách của GA và điều phối | Không đổi |
| FC nghỉ | Khách về mục "Phân công lại khách hàng", Giám đốc và Quản trị viên giao cho người khác chăm sóc | Phần khách hàng của quyết định 09/12/2026 (xóa khỏi cây thì khách thành của Giám đốc) và của câu 12e (chỉ có dải nhắc) |

Chưa quyết: lead và việc đang mở khi xóa đại lý khỏi cây (phần còn lại của câu N6). Đề xuất chi tiết ở `docs/de-xuat-siet-quan-ly-khach-hang.md`, mục F1.

## 2026-12-22: Một nút tiện ích thay bốn nút nổi

Chủ dự án yêu cầu gộp bốn nút tròn ở góc dưới bên phải (trò chuyện, thêm lead nhanh, ghi chú nhanh, trợ lý AI) thành một nút, bấm vào mở các lựa chọn xung quanh, và số thông báo vẫn hiện ở nút chung. Thay vị trí các nút ở mục 30/11/2026 (bong bóng trợ lý AI) và các mục 18/12/2026 (sổ tay, thêm lead nhanh, cửa sổ trò chuyện nổi).

| Điểm | Quyết định |
|---|---|
| Nút | Một nút tròn 56 px màu chính, biểu tượng lưới, ở chỗ nút trợ lý AI trước đây; đang mở thì thành dấu × |
| Mở ra | Các công cụ xòe thành một phần tư vòng tròn, từ thẳng lên tới ngang trái: Trò chuyện, Thêm lead nhanh, Ghi chú nhanh, Trợ lý AI. Mỗi công cụ luôn có tên bên cạnh (màn hình cảm ứng không có chú thích khi rê chuột); nền trang mờ đi. Bấm ra ngoài, Escape hoặc × để đóng; dùng được bằng phím mũi tên và Enter |
| Ai thấy gì | Như trước: Thêm lead nhanh cần trang lead, Trợ lý AI cần `ai.use`; ở màn hình Trò chuyện không có mục Trò chuyện. Ít công cụ hơn thì chia đều trên cùng cung tròn |
| Số thông báo | Nút chung hiện tổng số của các công cụ bên trong; mở ra thì số nằm ở đúng công cụ. Hiện chỉ trò chuyện có số (tin chưa đọc); ghi chú chưa có gì để báo. Số thông báo của chuông vẫn ở chuông trên đầu trang, không cộng vào |
| Bong bóng chat | Giữ nguyên, xếp ngay trên nút tiện ích; tạm ẩn khi đang mở các lựa chọn |

- Code: `components/FloatingTools.tsx` (nút và cả bốn công cụ), `lib/floatingButtons.ts` (vị trí), `components/CountBadge.tsx`.

## 2026-12-22: Chỉ Giám đốc GA và Quản trị viên thêm giá trị vào danh mục; file lệch thì ghi "Chưa xác định"

Chủ dự án yêu cầu khi thấy FC gõ được giá trị mới ở ô "Nguồn SĐT": trường dữ liệu do Chủ GA tạo thì nhân viên không được tạo giá trị mới, file tải lên có giá trị lệch với ứng dụng thì để "Chưa xác định". Áp dụng cho mọi danh sách của GA. Thay phần nhập file của OPT-13, IMP-25, IMP-28, dòng "Vẫn tự thêm" ngày 29/11/2026, và dòng "NGUỒN SĐT mới được thêm vào danh sách" ngày 03/12/2026.

| Điểm | Quyết định |
|---|---|
| Ai thêm giá trị | Chỉ Giám đốc GA và Quản trị viên, ở "Danh mục" và "Nguồn gốc lead" (PERM-3). Form, file nhập, form đăng ký công khai không thêm giá trị nào, kể cả khi người làm là Giám đốc |
| Ô "Nguồn SĐT" của lead | Chỉ chọn trong danh sách, gõ là để tìm. API từ chối giá trị không có hoặc đã ẩn (`400 unknown_option`); giá trị lead đang mang vẫn giữ được (OPT-8) |
| File lead: Nguồn, Nguồn SĐT, Nhu cầu không có trong danh sách | Dòng vẫn được nhập, lead mới ghi "Chưa xác định", bản xem trước có cảnh báo nêu đúng giá trị lệch (`unlisted_value`). Trước đây Nguồn và Nguồn SĐT tự thêm vào danh sách, còn Nhu cầu lạ thì cả dòng bị từ chối |
| File lead: Kết quả chăm sóc không có trong danh sách | Dòng vẫn được nhập, lead chưa có kết quả chăm sóc, có cảnh báo (`unlisted_care`). Danh sách này không có giá trị "Chưa xác định" và kết quả điều khiển giai đoạn, nên để trống |
| File lead: Chiến dịch chưa có | Không tạo chiến dịch mới; lead không gắn chiến dịch, có cảnh báo (`unlisted_campaign`). Tên khớp không phân biệt hoa thường, dấu |
| Lead đã có trên CRM | Giá trị lệch được coi như ô trống: lead giữ giá trị cũ, không bị đổi thành "Chưa xác định" (như IMP-27) |
| Giá trị đã ẩn | Trong file cũng tính là lệch. Nguồn đã chuyển sang nguồn khác vẫn được đọc là nguồn nhận |
| "Chưa xác định" của Nguồn | Giá trị hệ thống, tạo khi GA cần lần đầu, không xóa được. Thay "Chưa rõ nguồn" (25/11/2026): migration `UndeterminedSource1769313600000` đổi tên trong danh sách và trên các lead đang mang nó. Nguồn SĐT để trống thì hiện "Chưa xác định" |
| Form đăng ký công khai, lead từ người thân | Kênh của chiến dịch, hoặc "Giới thiệu", nếu GA có trong danh sách; không có thì "Chưa xác định". Trước đây kênh tự thêm thành nguồn; lead từ người thân bị báo lỗi khi GA chưa có "Giới thiệu" |

Giá trị đã được thêm trước ngày này (kể cả "Nguồn từ file") giữ nguyên, Giám đốc GA rà soát và chuyển ở "Nguồn gốc lead". Lead cũ đang mang nguồn SĐT không có trong danh sách cũng giữ nguyên chữ.

- Code: `leads/options/lead-options.rules.ts` (`shownByLabel`), `matchLabels` / `resolveOrigins` / `undeterminedSource` trong `lead-options.service.ts`, `matchSources` trong `lead-import.service.ts`, `parseLeadRow`, `OptionPicker.tsx`.

## 2026-12-22: Tin nhắn: dòng "Đã xem" và xem ảnh ngay trong cuộc trò chuyện

Chủ dự án yêu cầu: tin nhắn cần có phần đã xem; ảnh bấm vào phải mở xem trước, không mở sang trang khác.

| Điểm | Quyết định |
|---|---|
| Đã xem, trò chuyện hai người | Dưới tin cuối cùng của mình: "Đã gửi" khi người kia chưa đọc, rồi ảnh đại diện của họ và "Đã xem". Trước đây chưa đọc thì không hiện gì |
| Đã xem, nhóm | Ảnh đại diện (tối đa 5) và "N người đã xem", hoặc "Mọi người đã xem"; bấm vào thì hiện tên từng người |
| Luôn nhìn thấy | Cuộc trò chuyện giữ ở cuối khi ảnh tải xong, và tin của mình không nằm dưới nút tiện ích |
| Ảnh trong cuộc trò chuyện | Chủ dự án yêu cầu cùng ngày: ảnh đứng riêng, ngoài bong bóng, hiện nguyên vẹn, không khung, không bo góc, không cắt. Tin có chữ thì chữ là bong bóng riêng ngay dưới ảnh. File khác ảnh vẫn nằm trong bong bóng |
| Bấm vào ảnh | Mở hộp xem ảnh ngay trên màn hình, có người gửi, giờ gửi, nút tải về; mũi tên hoặc phím ← → chuyển qua các ảnh của cuộc trò chuyện đã tải. File khác vẫn tải về như trước |

- Code: `components/chat/SeenLine.tsx`, `ChatImagePreview.tsx`, `imagesOf` / `seenSummary` trong `lib/chat.ts`. API không đổi.

## 2026-12-22: Tag khách hàng trong tin nhắn, hiện thẻ khách

Chủ dự án yêu cầu: thêm phần tag tên khách hàng, thiết kế thẻ khi tag bằng số điện thoại hoặc tên. Các điểm về quyền xem dưới đây là cách làm theo PDP-3 và quy tắc 3 của `CLAUDE.md`.

| Điểm | Quyết định |
|---|---|
| Cách tag | Gõ `@` trong ô tin nhắn (chat 1:1 và nhóm), rồi gõ từ 2 ký tự: tên (không cần dấu) hoặc số điện thoại; khách hàng còn tìm được theo số hợp đồng. Gợi ý chia ba nhóm: thành viên nhóm, khách hàng, lead |
| Tag được ai | Lead và khách hàng người gửi được xem; mỗi tin tối đa 5. Số điện thoại chỉ tìm ra khách mà người gửi được xem số |
| Chữ trong tin | Luôn là `@Tên khách`, kể cả khi tìm bằng số: ghi số vào tin là đưa số cho mọi người trong cuộc trò chuyện (PDP-3) |
| Thẻ | Tên, loại (Lead / Khách hàng), số điện thoại, người phụ trách; lead thêm giai đoạn, kết quả chăm sóc, nhu cầu; khách hàng thêm hạng, số HĐ hiệu lực. Nút "Gọi" (khi được xem số) và "Mở hồ sơ" |
| Chỗ đứng của thẻ | Chủ dự án yêu cầu cùng ngày: thẻ là khối riêng ngay dưới bong bóng tin, không nằm trong bong bóng |
| Mỗi người thấy theo quyền của mình | Tin chỉ lưu loại, id và tên; thẻ đọc lại theo người đang xem, số được che khi họ không có quyền. Không có quyền xem hồ sơ, hoặc hồ sơ đã xóa: chỉ thấy tên và một câu chung, không nói rõ là trường hợp nào |
| Sửa, thu hồi | Xóa `@Tên` khỏi tin thì bỏ tag; thu hồi tin thì xóa luôn tag |
| Nhật ký | Không ghi theo từng tin, như chat (14/11/2026) |

- Code: `chat/customers/`, `leads/tag/`, `clients/tag/`; `CustomerCard.tsx`, `TagOptions.tsx`, `lib/customerTags.ts`.

## 2026-12-22: Trợ lý AI đứng mở như khung trò chuyện; Góp ý của lead xuống dưới Quá trình chăm sóc

Chủ dự án yêu cầu hai việc: khung chat AI phải giữ trạng thái đang mở như chat trong CRM, người dùng tắt thì mới về ban đầu; mục Góp ý chuyển xuống dưới Quá trình chăm sóc để đọc và góp ý theo một chiều cuộn. Thay ngăn kéo phủ màn hình của AI-3 (30/11/2026, 01/12/2026) và vị trí Góp ý ngày 09/12/2026, 20/12/2026.

| Điểm | Quyết định |
|---|---|
| Khung trợ lý | Cửa sổ neo ở đáy, cạnh nút tiện ích. Trang phía sau vẫn bấm, cuộn được; bấm ra ngoài, chuyển trang, tải lại trang thì khung vẫn mở. Tắt bằng "×", hoặc Esc khi con trỏ đang ở trong khung |
| Lưu ở đâu | Trên thiết bị, theo từng người (`lib/aiDock.ts`), chỉ giữ mã cuộc trò chuyện. Link có `?ai=` vẫn mở được |
| Mở cùng cửa sổ chat | Cửa sổ chat dời sang trái khung trợ lý: hai cửa sổ từ 1440 px, một từ 900 px. Hẹp hơn thì chat che trợ lý, đóng hoặc thu nhỏ chat thì trợ lý hiện lại. Cửa sổ không còn chỗ thành bong bóng |
| Điện thoại | Trợ lý chiếm cả màn hình như trước |
| Trợ lý đang xem gì | Cuộc trò chuyện gắn với lead, khách lúc bắt đầu. Khi sang lead, khách khác, khung ghi rõ điều đó và có nút "Hỏi về lead này" / "Hỏi về khách này" để mở cuộc mới |
| Góp ý của lead | Cột phải: Quá trình chăm sóc trên, Góp ý dưới. Trên điện thoại: chăm sóc, góp ý, thông tin. Bấm thông báo góp ý vẫn tới đúng mục. Trang khách hàng không đổi |

- Code: `AiAssistant.tsx`, `FloatingTools.tsx`, `dockLayout` / `fitWindows` trong `lib/chatDock.ts`, `LeadDetailPage.tsx`.

## 2026-12-22: Góp ý và sang lead kế tiếp ngay trên Kanban

Chủ dự án yêu cầu theo ý kiến khách hàng: trưởng nhóm phải mở trang chi tiết mới góp ý được, rồi quay lại chọn lại danh sách lead của FC để xem lead sau, mất nhiều thao tác. Thay phần "nhấp đúp" và "3 ghi chú" của mục 2026-11-14 "Màu giai đoạn trên Kanban lead".

| Điểm | Quyết định |
|---|---|
| Mở khung xem nhanh | Bấm một lần vào thẻ (trước là nhấp đúp); Enter và "Xem chi tiết" trong menu vẫn dùng được. Kéo thả vẫn chỉ để chuyển giai đoạn |
| Góp ý | Ô góp ý luôn nằm ở cuối khung, các góp ý đã có hiện dưới Quá trình chăm sóc, mới nhất trên cùng. Quyền và thông báo như góp ý ở trang chi tiết (CMT-1) |
| Báo đã gửi | Ngay tại ô: nút gửi thành dấu tích, góp ý mới hiện trong khung. Không dùng thông báo nổi vì nó che đúng ô nhập, cản góp ý liên tiếp |
| Lead trước, kế tiếp | Hai nút trên đầu khung kèm vị trí, ví dụ "3 / 13", theo thứ tự đang hiện trên màn hình: hết cột này sang cột sau, giữ nguyên bộ lọc FC. Chỉ tính các thẻ đã tải (tối đa 50 mỗi cột) |
| Chữ gõ dở | Giữ theo từng lead khi chuyển qua lại; đóng trang danh sách hoặc tải lại thì mất |
| Kanban phía sau | Vẫn bấm, cuộn, kéo thẻ được khi khung mở: bấm thẻ khác là khung đổi sang lead đó. Thẻ đang xem được viền xanh và tự cuộn vào tầm nhìn. Đóng bằng "×", Esc hoặc nút quay lại |
| Quá trình chăm sóc | Ba lần gần nhất kèm kết quả, "Xem tất cả" mở hết tại chỗ. Trước đây khung lấy nhầm ba lần cũ nhất |
| Dạng bảng | Khung xem nhanh mở từ bảng có cùng ô góp ý và nút chuyển lead (trong trang đang xem), nhưng vẫn làm mờ nền như trước |

- Code: `LeadPeek.tsx`, `LeadBoard.tsx`, `SidePanel` (`beside`), `CommentBox` / `CommentFeed` trong `CommentThread.tsx`, `lib/neighbours.ts`.

## 2026-12-22: Bỏ các cột không nghiệp vụ nào dùng

Chủ dự án duyệt làm nhóm "Bỏ được ngay" trong bản rà soát field ERD ([danh-gia-field-erd.md](danh-gia-field-erd.md)). Người dùng không thấy gì thay đổi.

Làm theo 2 bước (expand và contract, [thiet-ke-he-thong.md](thiet-ke-he-thong.md) mục Migration), để không bản nào đang chạy bị hỏng:

1. **Bước 1, migration `StopUsingUnusedColumns1769400000000` (bản này):** code thôi đọc và ghi các cột dưới đây; DB vẫn giữ nguyên chúng. Migration chỉ:
   - chép `assignee_seen_at` sang `assignee_viewed_at` cho lead đã thấy mà chưa có ngày xem;
   - cho `applications.holder_name_norm` được để trống, vì code mới không ghi cột này nữa.
2. **Bước 2, xóa hẳn (bản sau):** chỉ làm khi bản bước 1 đã chạy ổn trên staging và production. SQL soạn sẵn ở [backlog-schema.md](backlog-schema.md).

Lý do không xóa ngay: `deploy/remote-deploy.sh` chạy migration trước khi khởi động lại API, và tự quay về bản trước nếu bản mới không qua health check. Bản trước vẫn đọc các cột này. Ví dụ, entity `User` chọn `users.version`, nên nếu cột đã mất thì mọi lần đăng nhập đều lỗi, cả trong vài giây giữa migration và lúc khởi động lại.

Đã thử trên bản sao DB demo (máy dev, 61 bảng): bước 1, `down` của bước 1 và bước 2 đều không đổi số dòng hay giá trị nào của các cột còn lại. Dữ liệu demo mất đi khi xóa: 2 lựa chọn lead còn cờ `is_final` (cờ đã vô hiệu); bảng `idempotency_keys`, `success_activities` và cột `applications.holder_name_norm` trống; mọi `users.version` bằng 0; không lead nào có "đã thấy" mà chưa "đã xem". Không view, function hay index nào phụ thuộc các cột này.

| Thôi dùng (xóa ở bước 2) | Vì sao | Thay bằng |
|---|---|---|
| Bảng `idempotency_keys` | Không code nào đọc hay ghi. §17.1 đặt khoá chống gửi lặp trong Redis | Làm bằng Redis khi cần |
| `users.version` | Không code nào tăng hay kiểm tra | Không cần |
| `lead_options.is_final` | Khoá Nhu cầu (LEAD-14) đã bỏ ngày 20/12/2026. API danh mục không nhận `isFinal` nữa | Không cần |
| `applications.holder_name_norm` | Có ghi nhưng không ai tìm theo cột này; ô tìm theo tên đọc `policies.holder_name_norm` | Không cần |
| `leads.assignee_seen_at` | Luôn ghi và xoá cùng lúc với `assignee_viewed_at` | `assignee_viewed_at` trả lời "lead mới với FC" (LEAD-25) |
| `success_activities.customer_phone` | Số thô của khách chỉ để tạo `phone_key`, nằm ngoài cơ chế che số (CLAUDE.md quy tắc 3) | File vẫn đọc ô này để tạo `phone_key` (IMP-32), không lưu |
| `success_activities.duration_seconds` | Bằng giờ kết thúc trừ giờ bắt đầu, không ai đọc | `ended_at - started_at` |

- Không bỏ `leads.age` dù bản rà soát xếp vào nhóm này: file lead có cột TUỔI, và một lead có thể chỉ có tuổi mà không có ngày sinh. Chuyển sang câu hỏi cho chủ dự án.
- `down` của bước 1 điền lại `holder_name_norm` (gần đúng, chữ hoa của tên) cho dòng còn trống rồi bắt buộc lại cột.

## 22/12/2026: Hub marketing là project riêng, CRM chỉ mở API kết nối

Chủ dự án quyết định:

| Điểm | Quyết định |
|---|---|
| Chỗ của Hub | Project riêng, database riêng, không chung source code với CRM. Module `social` viết cùng ngày đã chuyển khỏi repo này, chưa từng commit |
| Kết nối đợt đầu | Chỉ đăng nhập Hub bằng tài khoản CRM. Gửi lead, danh sách nhân viên và thông báo chưa mở |
| "GA trả" tiền quảng cáo | Cần Giám đốc GA duyệt (làm ở phía Hub) |

Cách làm đăng nhập (Claude chọn): mã dùng một lần sống 60 giây, có PKCE và khóa riêng của máy chủ Hub; địa chỉ quay về lấy từ cấu hình, không nhận từ trình duyệt; Hub nhận tên, vai trò, mã đại lý và GA, không nhận email, số điện thoại hay mật khẩu. Chi tiết: `docs/ket-noi-hub.md`.

## 2026-12-22: Lead "Quá hẹn chưa cập nhật"; thông báo về nhân viên đến trưởng nhóm, trưởng ban, Quản trị viên và Giám đốc GA

Khách yêu cầu: lead đang chăm mà đến hẹn nhưng chưa cập nhật thì phải báo cáo. Chủ dự án duyệt đề xuất ngày 22/12/2026, và yêu cầu thêm: thông báo về tương tác của nhân viên phải đến trưởng nhóm / trưởng ban, Quản trị viên và Giám đốc GA.

| Điểm | Quyết định |
|---|---|
| Lead bị tính khi nào | Đã hết ngày hẹn ("Hẹn liên hệ tiếp", theo ngày Việt Nam) mà chưa có lần Ghi nhận chăm sóc nào từ ngày hẹn trở đi. Trong chính ngày hẹn thì chưa tính. Đánh dấu xong việc nhắc không làm mất cảnh báo |
| Lead không tính | Chưa có người giữ; giai đoạn Đã phát hành HĐ hoặc Thất bại; kết quả Đã chốt, Chốt xịt hoặc Không quan tâm; lead được giao cho người hiện tại sau ngày hẹn (lịch hẹn của người trước) |
| Hiện ở đâu | Cột "Quá hẹn chưa cập nhật" ở Báo cáo lead (bấm số mở đúng các lead đó); tab cùng tên ở danh sách lead; nhãn "Quá hẹn" và dòng tô đỏ; ngày hẹn màu đỏ trên Kanban |
| Báo mỗi sáng | FC nhận `LEAD_NEXT_MISSED`. Trưởng nhóm, trưởng ban nhận `TEAM_NEXT_MISSED` với số của tuyến mình; Quản trị viên và Giám đốc GA nhận với số của cả GA |
| Ghi nhận chăm sóc báo cho quản lý | Mỗi lần Ghi nhận chăm sóc gửi `TEAM_CONTACT` đến mọi cấp trên trên cây, Quản trị viên và Giám đốc GA. Từ 17/12/2026 form này thay các nút gọi / Zalo / gặp nhưng không gửi thông báo nào, trái quyết định 09/12/2026 |
| Liên hệ ghi trên trang khách hàng | Gọi, Zalo, gặp ghi trên khách hàng cũng báo cho cùng những người đó (chủ dự án đồng ý 22/12/2026; quyết định 09/12/2026 chỉ có lead). Thông báo thuộc loại `TEAM_CLIENT`, ghi tên khách và số lần, không có nội dung ghi nhận. Ghi chú thường không báo, như trên lead |
| Khách từ chối | Ghi nhận kết quả "Từ chối" xóa lịch hẹn cũ và hủy việc nhắc của nó, để lead không bị tính quá hẹn |

- Dời ngày hẹn mà không ghi nhận chăm sóc vẫn đưa lead ra khỏi danh sách. Đề xuất được duyệt không nói đến trường hợp này.
- Kết quả "Hẹn gặp" cho lead chưa tới bước Hẹn gặp gửi hai thông báo: liên hệ khách và chuyển giai đoạn. Hai loại có công tắc riêng, nên giữ cả hai.
- Người nhận vẫn tắt được các loại này trong Cài đặt thông báo, trừ góp ý (`TEAM_COMMENT`).
- API: `GET /leads?nextMissed=1`, `metric=nextMissed`, cờ `nextMissed` trên từng dòng, `counts.nextMissed`, cột `nextMissed` của `GET /leads/tracking`. Không có migration.
- Code: `leads/care/lead-next-missed.rules.ts` và `.queries.ts` (cùng một quy tắc), `LeadRemindersService.nextMissed` và `tellManagers` (người nhận chung cho quá hạn liên hệ, quá hạn cập nhật, quá hẹn), `CareLogService.add`, `ClientNotesService` (`CLIENT_CONTACT`). Test: `lead-next-missed.rules.spec.ts`, `next-missed.e2e-spec.ts`, `care-due.e2e-spec.ts`, `team-activity.e2e-spec.ts`.

## 2026-12-22: Trang chi tiết lead quay về đúng danh sách đã mở

Chủ dự án báo: mở một lead từ "Lead chưa phân công" thì nút quay lại và thanh vị trí lại chỉ về "Lead hoạt động".

- Lead mở từ danh sách nào thì nút quay lại, thanh vị trí và mục sáng ở menu trái theo danh sách đó; nút quay lại giữ cả tab, bộ lọc và số trang. Sau khi giao lead cho nhân viên vẫn quay về "Lead chưa phân công" để giao lead kế tiếp.
- Mở bằng đường dẫn, thông báo hay ô tìm kiếm: lead chưa có người giữ thuộc "Lead chưa phân công" (chỉ với người xem được màn hình đó), còn lại thuộc "Lead hoạt động".
- Xóa lead từ trang chi tiết cũng về đúng danh sách đó.
- Dữ liệu hai danh sách không đổi (tách từ 17/12/2026). Lead của người đã nghỉ vẫn có ở cả hai.
- Code: `frontend/src/lib/leadHome.ts` (`fromList`, `leadHome`, `useNavPath`); `useUrlState` giữ `location.state` khi đổi tab. Test: `lead-home.test.ts`, `breadcrumb.test.ts`.

## 2026-12-23: Thông báo theo vai trò: FC, trưởng nhóm / trưởng ban, Giám đốc GA và Quản trị viên

Chủ dự án yêu cầu ngày 23/12/2026: FC thấy nhắc hẹn công việc và lead mới được giao; trưởng nhóm nhận khi FC trong nhánh cập nhật; chủ GA nhận khi trưởng nhóm góp ý vào khách của FC. Thay phần "Giám đốc GA và Quản trị viên nhận mọi thao tác của nhân viên" ở mục 2026-12-22 (và 09/12, 15/12, 16/12/2026). Chủ dự án đã trả lời ba câu hỏi: chủ GA giữ thêm số lead quá hạn mỗi sáng; Quản trị viên như chủ GA; FC vẫn nhận góp ý.

| Vai trò | Nhận | Không nhận nữa |
|---|---|---|
| FC | Nhắc việc, lịch hẹn, lead sắp / đã quá hạn hoặc quá hẹn; lead, khách được giao và được thêm làm người hỗ trợ; góp ý trên khách của mình, được nhắc tên; tin nhắn; kết quả duyệt yêu cầu và file nhập của mình | Sinh nhật và phí đến hạn (`CLIENT_SIGNALS`), khách đăng ký lại form hoặc Trang (`FORM_REREGISTERED`, khác CMP-4), trợ lý AI soạn xong (`AI_AUTOMATION`) |
| Trưởng nhóm, trưởng ban | Như trước: việc của chính họ, mọi cập nhật và góp ý của người trong nhánh, số lead quá hạn của nhánh | Không đổi |
| Giám đốc GA, Quản trị viên | Góp ý của trưởng nhóm, trưởng ban trên lead hoặc khách do người khác phụ trách; số lead quá hạn liên hệ, quá hạn cập nhật, quá hẹn mỗi sáng; việc của chính họ, Cần duyệt, Trò chuyện như trước | Từng thao tác của nhân viên (`TEAM_CONTACT`, `TEAM_LEAD`, `TEAM_CLIENT`); góp ý do FC viết |

- Người có nhiều vai trò tính theo vai trò cao nhất (UM kiêm FC tính là trưởng nhóm).
- Đại lý nằm ngay dưới Giám đốc GA hoặc Quản trị viên, không có trưởng nhóm / trưởng ban ở trên, thì cập nhật của họ không báo ai.
- Thông báo cũ thuộc loại vai trò không còn nhận được ẩn khỏi danh sách và số chưa đọc, không xóa. Góp ý cũ của FC trong hộp thư của Giám đốc GA vẫn còn đó.
- Cài đặt thông báo chỉ hiện các loại vai trò của người đó nhận được.
- Không có migration. Code: `notifications/shared/notice-roles.rules.ts` (một quy tắc cho gửi, danh sách, cài đặt), `TeamActivityService.lineManagers` / `watchers`. Test: `notice-roles.rules.spec.ts`, `team-activity.e2e-spec.ts`, `team-comments.e2e-spec.ts`, `preferences.e2e-spec.ts`.

## 2026-12-23: Bước kiểm tra file nhập mở ra bảng dữ liệu, ô lỗi tô đỏ

Chủ dự án yêu cầu ngày 23/12/2026: khi kiểm tra file, hiện bảng tính để rà thông tin nhập lên, chỗ nào lỗi thì đánh dấu đỏ chỗ đó. Trước đó bảng các dòng chỉ mở cho người duyệt khi file đang chờ duyệt (11/12/2026), người nhập chỉ có danh sách lỗi.

| Điểm | Quyết định |
|---|---|
| Hiện ở đâu | Trang chi tiết lần nhập, thẻ "Bảng dữ liệu trong file", mở sẵn. Danh sách lỗi cũ là thẻ thứ hai (`?view=problems`) |
| Ai xem | Ai xem được lần nhập (IMP-12). Sửa ô, bỏ dòng vẫn chỉ người duyệt, khi file chờ duyệt |
| Khi nào có | File đã kiểm tra hoặc chờ duyệt. Ghi xong, bị từ chối hay hủy thì các dòng tạm bị xóa như cũ, nên chỉ còn danh sách lỗi |
| Đánh dấu | Ô lỗi nền đỏ, ô cảnh báo nền vàng, đều có biểu tượng; ô thiếu ghi "Để trống"; rê chuột đọc lý do. Cột "Kiểm tra" cạnh số dòng cho biết dòng hợp lệ, lỗi, cảnh báo hay giữ nguyên; cột cuối ghi đủ lý do. Lỗi của cả dòng, hoặc của cột file không có, chỉ hiện ở hai cột này |
| Lọc | "Chỉ dòng có lỗi hoặc cảnh báo", kèm số dòng |
| Che số điện thoại | Câu báo lỗi trích số điện thoại nay được che với Admin trong bảng này, như ở danh sách lỗi (CLAUDE.md quy tắc 3; trước đó chỉ ô được che) |

- API: `GET /imports/:id/rows` thêm `problemRows`. Không có migration. Code: `components/ImportRowsReview.tsx`, `lib/importRows.ts`, `ImportRowReviewService.list`. Test: `import-rows.test.ts`, `review.e2e-spec.ts`.

## 2026-12-23: Đồng bộ lead từ Google Sheet, một chiều

Chủ dự án quyết định ngày 23/12/2026: "Làm tự ghi luôn, nếu lỗi warning không cho đồng bộ cho tới khi không lỗi. Và pop up cảnh báo lỗi ở đâu". Đặc tả không có chức năng này.

| Điểm | Quyết định |
|---|---|
| Chiều | Google Sheet vào CRM. CRM không ghi ngược lại sheet (quyền đọc: `spreadsheets.readonly`) |
| Ai cài | Giám đốc GA, Admin (cần `imports.review`, `leads.import`, `leads.manage`). Mỗi GA một sheet, một tab. Dòng được kiểm tra và ghi bằng quyền của người lưu liên kết; người đó mất quyền thì đồng bộ dừng và báo |
| Khi nào chạy | 15 phút một lần khi bật tự đồng bộ, và khi bấm "Đồng bộ ngay". "Kiểm tra thử" chỉ đọc, không ghi |
| Chặn | Còn một lỗi hoặc cảnh báo thì **không ghi dòng nào của cả sheet**, kể cả dòng đúng. Lượt sau tự kiểm tra lại, hết lỗi thì ghi hết |
| Không tính là cảnh báo | `lead_exists` ("lead đã có, sẽ được cập nhật"): đây là việc đồng bộ phải làm, tính vào thì mọi lần cập nhật đều bị chặn. Số 0 đầu mà Google bỏ mất khi số điện thoại gõ dạng số được thêm lại, không báo; số gõ dạng chữ thiếu số 0 vẫn là cảnh báo |
| Báo lỗi | Popup liệt kê từng ô (D12), lý do, link mở đúng ô trên Google Sheet; bật trên mọi trang cho Giám đốc GA và Admin, mỗi sự cố một lần trên mỗi trình duyệt. Kèm một thông báo `SHEET_SYNC` cho mỗi sự cố. Google tạm không trả lời thì chỉ ghi ở trang đồng bộ |
| Quy tắc ghi | Như nhập file lead (mục 12.4, IMP-26): dòng chỉ cập nhật lead có sẵn khi "Ngày cập nhật lead" mới hơn. Ô trống, dòng bị xóa trên sheet không xóa gì trên CRM. Đổi số điện thoại là lead mới |
| Tên tư vấn viên lạ | Là lỗi trên đúng ô (đổi 24/12/2026, trước đây lead vào "chưa phân công" mà không báo). Ô trống, hoặc tên đã chọn "Chưa phân công" khi liên kết, thì lead chưa phân công |
| Cột bị đổi | Cột dời chỗ thì tìm lại theo tên. Cột đổi tên hoặc bị xóa, tab bị xóa thì dừng và báo, không đoán |
| Dữ liệu cấm | Chỉ các cột đã ghép được đọc từ Google. Cột CCCD, tài khoản ngân hàng không chọn được và không được đọc (PDP-1) |

- Mỗi lượt chỉ kiểm tra dòng mới hoặc đã đổi (`row_hashes`), cùng dòng cũ trùng số điện thoại với chúng. Mỗi lượt có dòng mới là một lần nhập trong Lịch sử nhập (`imports.source = 'GOOGLE_SHEET'`); lần nhập này không ai xác nhận hay hủy bằng tay được, file người khác tải lên không hủy nó và ngược lại (IMP-2).
- Khóa Google là file ngoài dự án, `GOOGLE_SHEETS_KEY_FILE`; để trống thì chức năng tắt. Cách lấy và cài: `docs/ket-noi-google-sheet.md`.
- Migration `GoogleSheetLinks1769659200000` (bảng `google_sheet_links`, cột `imports.source`). API: `/imports/google-sheet`. Code: `imports/google-sheet/`, `imports/adapters/google-sheets.*`, `pages/GoogleSheetPage.tsx`, `components/SheetSyncWarning.tsx`, `lib/googleSheet.ts`. Test: `google-sheet.e2e-spec.ts`, `google-sheet.rules.spec.ts`, `google-sheets.adapter.spec.ts`, `google-sheet.test.ts`.

## 2026-12-24: Gom các màn hình nhập vào một mục "Nhập dữ liệu"

Chủ dự án yêu cầu ngày 24/12/2026: nhóm Dữ liệu trên thanh bên quá dài, gom lại cho đồng nhất, dễ tìm. Thay cho việc mỗi màn hình nhập là một dòng của thanh bên (30/11/2026); mỗi màn hình vẫn chỉ nhập một loại dữ liệu như cũ.

| Điểm | Quyết định |
|---|---|
| Thanh bên | Nhóm Dữ liệu còn hai dòng: "Nhập dữ liệu" và "Lịch sử nhập" |
| Trang "Nhập dữ liệu" | `/import-data`: mỗi cách nhập một thẻ có mô tả, chia ba nhóm: Lead; Khách hàng và sản phẩm; Đại lý và hoạt động. Mỗi người chỉ thấy thẻ mình có quyền |
| Chỉ có một cách nhập | Người chỉ được nhập một loại (ví dụ FC chỉ nhập lead) giữ dòng của màn hình đó, không phải qua trang chỉ có một thẻ |
| Đường dẫn, tìm kiếm | Đường dẫn trang có "Nhập dữ liệu" để quay lại. Địa chỉ các trang không đổi. Ô tìm kiếm đầu trang vẫn tìm thẳng từng màn hình nhập |
| Không có phần nhập tay | Các trang nhập chỉ nhận file. Bỏ khung "Điền tay từng lead", "Thêm từng khách hàng", "Điền tay từng đại lý", "Thêm từng sản phẩm": thêm tay làm ở trang danh sách của từng loại (chủ dự án, cùng ngày) |

- Code: `IMPORT_ITEMS`, `sidebarItems` trong `lib/nav.ts`, `pages/DataImportPage.tsx`, `components/ScreenCard.tsx` (dùng chung với trang Cài đặt). Màn hình nhập mới thì thêm vào `IMPORT_ITEMS`.

## 2026-12-24: Đồng bộ khách hàng và hợp đồng từ Google Sheet

Chủ dự án yêu cầu ngày 24/12/2026 ("Làm thêm Khách hàng"), sau khi được báo sheet cần có cột cho biết khách của tư vấn viên nào. Chiều, lịch chạy, cách chặn, popup và khóa giống đồng bộ lead (mục 2026-12-23).

| Điểm | Quyết định |
|---|---|
| Liên kết | Mỗi GA hai liên kết riêng, một cho lead, một cho khách hàng (`google_sheet_links.kind`); sheet này lỗi không chặn sheet kia |
| Ai cài | Giám đốc GA, Admin (cần `imports.review`, `imports.upload`) |
| Một dòng | Một hợp đồng kèm thông tin bên mua, cột như file hợp đồng tải từ Success, **thêm cột tư vấn viên (bắt buộc)**. Dòng không có cả Số HĐBH lẫn Mã khách hàng thì bỏ qua |
| Khách của ai | Của tư vấn viên trên dòng, không phải người cài liên kết. Khác với nhập file Excel, nơi khách thuộc về người tải file (06/12/2026) |
| Đã có người khác giữ | Sheet không tự chuyển khách hay hợp đồng sang tư vấn viên khác: dòng đó chặn sheet cho đến khi Giám đốc GA xác nhận hoặc tên trong sheet được sửa (mục "Sửa 9 điểm" bên dưới, thay cho "chuyển trên CRM trước") |
| Khách đã có trên CRM | Theo luật nhập file: dòng mới hoặc vừa sửa trên sheet ghi đè; điện thoại, email, địa chỉ chỉ điền khi CRM đang trống (CUS-3); ô trống, dòng bị xóa không xóa gì |
| Tên không ai có | Là lỗi trên đúng ô, không có "chưa phân công" như lead |
| Không tính là cảnh báo | Thêm `servicing_changed`: đổi tỉ lệ chia thì người phục vụ đổi theo, không có gì để sửa |
| Mã mất số 0 | Mã khách hàng, Số HĐBH mà Google giữ dạng số được thêm lại số 0 đầu; mã gõ dạng chữ thiếu số 0 vẫn là cảnh báo |

- Mỗi lượt thành một lần nhập `CLIENTS` gồm 02_Clients (các dòng của mỗi khách, gộp lại) và 03_Policies, chạy đúng luật kiểm tra của file (`planSuccess` với `byRow`).
- Migration `GoogleSheetClients1769745600000`. API đổi thành `/imports/google-sheet/leads` và `/imports/google-sheet/clients`. Code: `imports/google-sheet/`, `imports/google-sheet-reading/`, `ClientGoogleSheetPage`. Test: `google-sheet-clients.e2e-spec.ts`, `google-sheet.rules.spec.ts`, `success-plan.spec.ts`.

## 2026-12-24: Sửa 9 điểm của đồng bộ Google Sheet

Rà soát lại hai phần đồng bộ, chủ dự án chốt "Sửa cả 9 điểm" (24/12/2026).

| Điểm | Quyết định |
|---|---|
| 1. Hợp đồng đổi tư vấn viên | Vẫn chặn, nhưng popup có danh sách "thay đổi tư vấn viên cần xác nhận". **Chỉ Giám đốc GA** xác nhận, chọn từng dòng; Admin thấy và chờ. Xác nhận xong thì sheet được kiểm tra lại ngay, đang bật tự đồng bộ và hết lỗi thì ghi luôn. Người cũ rời hợp đồng; họ không còn thấy khách nếu không còn lý do nào khác (hợp đồng, hồ sơ, lead) |
| 2. Hợp đồng mới của tư vấn viên khác cho khách đã có | Cũng chờ Giám đốc GA, vì tư vấn viên đó sẽ thấy khách và số điện thoại. Xét cả bên mua và NĐBH chính. Người đang phụ trách vẫn giữ khách |
| 3. Tên tư vấn viên lạ trong sheet lead | Là lỗi trên đúng ô, không vào "chưa phân công" |
| 4. Ngày kiểu Mỹ | Có cột ngày mà sheet không đặt khu vực Việt Nam thì dừng (`google_sheet_locale`): 05/06 đã bị Google lưu thành 6/5 và không có dấu hiệu nào để nhận ra. Ô ngày đã nhập trước khi đổi khu vực phải kiểm tra lại |
| 5. Một sheet một GA | GA nào liên kết trước thì sheet thuộc GA đó; GA khác không đọc, không liên kết được (`google_sheet_taken`, TEN-1). Mọi GA chia sẻ sheet cho cùng một email, nên chỉ có link là chưa đủ. Một GA dùng một sheet cho cả hai loại được |
| 6. Dòng sửa mà ngày không mới hơn | Vẫn không ghi (IMP-26), nhưng trang đồng bộ liệt kê các dòng đó, có link, cho đến khi dòng được sửa hoặc bấm "Đã xem, ẩn đi". Lần đọc đầu tiên của sheet không liệt kê |
| 7. Khách có nhiều dòng | Gộp thành một khách, dòng này bù ô trống của dòng kia. Hai dòng ghi khác nhau là lỗi ở dòng dưới, nói rõ khác dòng nào (`client_rows_differ`) |
| 8. Liên kết lại cùng sheet | Chỉ ghi dòng đã đổi; thêm, dời, bỏ cột không làm ghi lại cả sheet đè lên phần sửa trên CRM. Đổi sang sheet hoặc tab khác thì đọc lại từ đầu |
| 9. Việc nhỏ | Google lỗi thoáng qua không làm báo lại sự cố đang có. Mã tư vấn viên gõ dạng số được nhận ra dù mất số 0, nếu chỉ khớp một người. Tỉ lệ chia cộng lại chưa đủ 100% là lỗi (`split_incomplete`); để trống thì không xét. Bỏ một người khỏi hợp đồng chia thì chờ Giám đốc GA xác nhận như điểm 1 (`policy_agent_left`) |

- Một xác nhận ghi rõ hợp đồng hoặc khách, tư vấn viên trước và sau; CRM hoặc sheet đổi thì xác nhận hết giá trị. Ghi xong là hết hiệu lực, đổi ngược lại phải xác nhận lại. Có ghi nhật ký (AUD-3).
- Giới hạn đã biết: người không có trong sheet vẫn ở lại hợp đồng khi tổng chưa vượt 100%; sheet đã chia sẻ mà chưa GA nào liên kết thì ai liên kết trước được trước; đổi ghép tên tư vấn viên không xử lý lại các dòng đã vào CRM.
- Migration `GoogleSheetHandovers1769832000000` (xóa `row_hashes` cũ: mọi dòng được đọc lại một lần). API: `POST /imports/google-sheet/:kind/handovers`, `DELETE /imports/google-sheet/:kind/kept-rows`. Code: `clients/sheet-sync/handover.rules.ts`, `imports/planning/client-rows.rules.ts`, `imports/google-sheet/google-sheet-handover.service.ts`, `components/SheetHandovers.tsx`.

## 2026-12-26: Mô tả khách hàng trên trang lead có cả chữ và ảnh

Khách của chủ dự án muốn đưa ảnh vào "Mô tả khách hàng"; chủ dự án giao tự chọn cách làm phù hợp (26/12/2026). Các điểm dưới đây là lựa chọn khi làm, chủ dự án đổi được.

| Điểm | Quyết định |
|---|---|
| Cách dùng | Bấm bút chì ở "Mô tả khách hàng": một khung có ô chữ, dãy ảnh nhỏ và nút thêm ảnh (chọn, dán Ctrl+V, kéo thả). Bấm Lưu mới gắn ảnh vào, bỏ ảnh cũng chỉ có hiệu lực khi Lưu; bấm Hủy thì mô tả giữ nguyên. Chữ và ảnh đều không bắt buộc, có thể chỉ có ảnh |
| Số ảnh | Tối đa **10 ảnh** một mô tả (ghi chú vẫn 5). Ảnh vẫn tính vào 100 ảnh mỗi lead, giới hạn mỗi người và dung lượng của GA như ảnh ghi chú |
| Ai thêm, bỏ | Người sửa được mô tả: người phụ trách, trưởng nhóm / trưởng ban của tuyến, Quản trị viên, Giám đốc GA |
| Ai xem | Người xem được lead, giống phần chữ của mô tả, gồm cả người hỗ trợ; lead của GA khác trả 404. Ảnh có thể chứa số điện thoại mà hệ thống không che được |
| Ảnh cấm | Như ảnh ghi chú: không CCCD, giấy khám bệnh, giấy tờ ngân hàng; dòng nhắc nằm dưới khung |
| Hai người cùng sửa | Máy chủ nhận "thêm ảnh nào, bỏ ảnh nào", không nhận cả danh sách, nên người lưu sau không làm mất ảnh của người lưu trước |
| Lịch sử, nhật ký | Lịch sử lead ghi "Ảnh mô tả khách hàng: 0 ảnh → 3 ảnh"; nhật ký chỉ ghi tên trường |
| Gộp, xóa lead | Gộp thì ảnh mô tả của cả hai lead về lead giữ lại, dù quá 10. Xóa theo PDP hay dọn thùng rác thì xóa luôn ảnh |
| Chưa làm | Form "Sửa thông tin lead" chỉ có chữ (form "Thêm lead" có ảnh từ 30/12/2026, xem mục dưới); danh sách, file xuất và AI không có ảnh |

Kỹ thuật: dùng chung đường tải ảnh và bảng `lead_note_images` (cột mới `in_description`, migration `LeadDescriptionImages1769918400000`; một ảnh chỉ thuộc ghi chú hoặc mô tả). `POST /leads/:id/images?for=description`, rồi `PATCH /leads/:id` với `addImageIds`, `removeImageIds`. Không phải đổi cấu hình nginx. Code: `leads/note-images/lead-description-images.*`, `components/LeadDescription.tsx`.

## 2026-12-30: Form "Thêm lead" có mô tả khách hàng, cả chữ và ảnh

Chủ dự án yêu cầu (30/12/2026): đưa khung "Mô tả khách hàng" của trang lead vào form "Thêm lead" (ở danh sách lead và nút Tiện ích).

| Điểm | Quyết định |
|---|---|
| Khung | Dùng chung một khung với trang lead: chữ tối đa 2.000 ký tự, tối đa 10 ảnh, chọn, dán hoặc kéo thả. Không bắt buộc |
| Vị trí | Mục riêng "Mô tả khách hàng", ngay trên "Ghi chú ban đầu" |
| Ghi chú ban đầu | Cũng chèn được ảnh như ghi chú ở trang lead: tối đa 5 ảnh, phải có chữ đi kèm. Vẫn là ghi chú đầu tiên của lead |
| Ai gắn ảnh vào ghi chú ban đầu | Người vừa thêm lead (kể cả Admin thêm rồi giao cho FC), trong 24 giờ như thời hạn sửa ghi chú (NOTE-8). Quyền ghi chú khác không đổi: vẫn chỉ người giữ lead viết |
| Lúc tải ảnh | Ảnh nằm trên trình duyệt đến khi bấm Lưu; tạo lead xong mới tải từng ảnh. Bấm Hủy thì không có gì được lưu |
| Ảnh lỗi | Lead vẫn được thêm, các ảnh tải được vẫn giữ; thông báo nói mấy ảnh chưa lên và lý do, để thêm lại ở trang lead. Không tạo lead lần hai |

Kỹ thuật: `POST /leads` nhận `description`; ảnh đi đường có sẵn (`POST /leads/:id/images?for=description`, `PATCH /leads/:id` với `addImageIds`). Ảnh của ghi chú ban đầu: `POST /leads` trả thêm `noteId`, rồi `POST /leads/:id/notes/:noteId/images` với `imageIds`. Không có migration mới. Code: `components/ImageTextBox.tsx`, `lib/usePickedImages.ts`, `components/LeadCreateForm.tsx`, `activity/lead-notes.service.ts` (`addNoteImages`).

## 2026-12-30: Báo cáo lead: danh sách khách của từng FC bỏ khách đã nộp HSYCBH, đã chốt

Chủ dự án (30/12/2026): khách đã nộp HSYCBH hoặc đã chốt là đã sang bên khách hàng, không cần hiện trong bảng khách của từng FC ở Báo cáo lead.

- Danh sách bên phải bỏ lead ở giai đoạn Đã nộp HSYCBH, Đã phát hành HĐ, hoặc có Kết quả chăm sóc "Đã chốt". Áp dụng cho mọi con số bấm vào, trừ chính ô "Đã chốt" (hoặc khi đang lọc báo cáo theo "Đã chốt").
- Các con số của bảng và cột bên trái không đổi (thay một phần quyết định 17/12/2026 "bấm số mở đúng số lead đó"): khi danh sách ngắn hơn con số, có dòng "Không gồm N khách đã nộp HSYCBH hoặc đã chốt".
- "Mở trong danh sách" vẫn mở đủ mọi lead.
- Hai nhóm "Phân loại quan tâm" và "Trạng thái hiện tại" có thêm ô "Chưa cập nhật" (lead chưa ghi Nhu cầu, chưa có Kết quả chăm sóc), và ô cho giá trị đã ẩn trong Danh mục mà còn lead, nên mỗi nhóm cộng đủ "Tổng lead". Bấm ô nào thì danh sách lọc theo ô đó. Bảng lớn chưa thêm cột này.
- Thêm nhóm "Kết quả chăm sóc gần nhất" (Chủ GA, Admin, và UM, BM trong tuyến của mình, như cả trang) theo bước "2. Kết quả?" của form Ghi nhận chăm sóc: Không nghe máy, Đã nói chuyện, Hẹn gặp, Từ chối (hiện cả khi bằng 0) và "Chưa ghi nhận". Mỗi lead tính một lần, theo lần ghi nhận mới nhất kể từ khi giao cho người đang giữ; kết quả của người giữ trước không tính. `GET /leads?careResult=`, `results` trong `GET /leads/tracking`.

Kỹ thuật: `GET /leads?notClient=1` (`notClientLeads` trong `list/lead-pool.queries.ts`), `leavesClientsOut` trong `lib/leadTracking.ts`.
