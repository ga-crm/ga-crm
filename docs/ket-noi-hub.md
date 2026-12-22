# Kết nối Hub marketing với CRM

Chủ dự án quyết định 22/12/2026: Hub marketing (Facebook, Trang, chi phí quảng cáo) là **project riêng, database riêng**. CRM không chứa code Hub, chỉ mở API kết nối. Đợt đầu chỉ có một kết nối: **đăng nhập Hub bằng tài khoản CRM**.

## Bật kết nối

Điền vào `.env` của CRM rồi khởi động lại (trên máy chủ: deploy lại):

| Biến | Giá trị |
|---|---|
| `HUB_CALLBACK_URL` | Địa chỉ Hub nhận người dùng quay về, ví dụ `https://hub.example.vn/api/v1/auth/callback` (trên máy mình: `http://localhost:5273/api/v1/auth/callback`). Dùng `https` khi chạy thật |
| `HUB_CLIENT_SECRET` | Khóa chung của hai máy chủ, ít nhất 32 ký tự. Tạo bằng `openssl rand -hex 32`. Không đưa vào trình duyệt, không gửi qua chat |

Để trống thì API trả `hub_not_ready`, phần còn lại của CRM chạy bình thường. Đổi khóa thì phải đổi ở cả hai bên.

## Luồng đăng nhập

1. Người dùng bấm "Đăng nhập" ở Hub. Máy chủ Hub tạo hai giá trị ngẫu nhiên và giữ lại theo phiên trình duyệt đó:
   - `state`: 8 đến 512 ký tự.
   - `codeVerifier`: 43 đến 128 ký tự `A-Z a-z 0-9 . _ ~ -`.
2. Hub chuyển trình duyệt sang `<địa chỉ CRM>/connect/hub?state=...&code_challenge=...`, với `code_challenge = base64url(SHA-256(codeVerifier))`, không có dấu `=`.
3. Người dùng đăng nhập CRM nếu chưa (kể cả mã MFA), rồi bấm "Tiếp tục vào Hub".
4. CRM chuyển trình duyệt về `HUB_CALLBACK_URL?code=...&state=...`. Hub **phải** kiểm `state` đúng với phiên trình duyệt đã tạo ở bước 1.
5. Máy chủ Hub đổi mã trong vòng **60 giây**; mỗi mã chỉ dùng một lần:

```http
POST /api/v1/auth/hub/token
Authorization: Bearer <HUB_CLIENT_SECRET>
Content-Type: application/json

{ "code": "...", "codeVerifier": "..." }
```

```json
{
  "id": "01a29e72-8d80-77c3-aee8-750086ee9017",
  "name": "Tư vấn viên 1",
  "roles": ["FC"],
  "agentCode": "00100004",
  "ga": { "id": "01a29e72-8d58-7c61-bfc0-1a4ea23f5d6a", "code": "GA-HN", "name": "Tổng đại lý khu vực Hà Nội" }
}
```

6. Hub tự mở phiên đăng nhập của mình cho người đó.

| Lỗi | HTTP | Khi nào |
|---|---|---|
| `invalid_input` | 400 | Thiếu hoặc sai dạng dữ liệu |
| `hub_code_invalid` | 400 | Mã sai, đã dùng, quá 60 giây, sai `codeVerifier`, hoặc tài khoản vừa bị khóa |
| `unauthenticated` | 401 | Sai khóa của Hub |
| `hub_not_ready` | 503 | CRM chưa cấu hình Hub |

## Hub cần nhớ

- Dùng `id` làm khóa của người và `ga.id` làm khóa của GA. Tên, vai trò và mã đại lý có thể đổi; cập nhật chúng ở mỗi lần đăng nhập.
- Mọi dữ liệu của Hub phải tách theo `ga.id`.
- `roles`: `GAD` (Giám đốc GA), `ADMIN`, `BM`, `UM`, `FC`. Một người có thể có nhiều vai trò.
- **CRM chưa báo cho Hub khi một tài khoản bị khóa hay nghỉ việc.** Hub nên để phiên ngắn, đề xuất tối đa 12 giờ, để người đó phải đăng nhập lại qua CRM.
- CRM không gửi email, số điện thoại, mật khẩu hay dữ liệu khách hàng.

## Chưa mở

Chủ dự án chưa chọn ở đợt đầu: gửi lead sang CRM, danh sách nhân viên và tuyến quản lý, gửi thông báo vào chuông CRM. Vì vậy Hub chưa tự biết ai quản lý ai, và lead lấy từ Facebook chưa tự vào CRM.

## Trong code

`backend/src/modules/auth/hub-sign-in/`, bảng `hub_sign_in_codes` (migration `1769572800000-hub-sign-in.ts`), màn hình `frontend/src/pages/HubConnectPage.tsx`. Mỗi lần đăng nhập Hub ghi nhật ký `LOGIN` trên đối tượng `hub`. Test: `backend/src/modules/auth/test/e2e/hub-sign-in*.e2e-spec.ts`.
