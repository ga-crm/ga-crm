# Triển khai staging lên VPS Ubuntu 24.04

Staging chạy ở **https://221-132-21-32.sslip.io** trên VPS `221.132.21.32` (Ubuntu 24.04 LTS x64). `221-132-21-32.sslip.io` là tên miễn phí luôn trỏ về IP này, nên không cần tạo bản ghi DNS. App bắt buộc chạy HTTPS vì ở production cookie đăng nhập có cờ Secure.

## Từ main sang staging

Code viết trên `main`. Nhánh `staging` do pipeline sinh ra từ `main` và chỉ chứa các đường dẫn liệt kê trong `deploy/staging-paths.txt` (`backend/`, `frontend/`, `deploy/`, `infra/` và vài file gốc). `docs/`, `requirement/`, `.claude/`, `CLAUDE.md`, `README.md`, `.github/` và mọi thứ không có trong danh sách không bao giờ sang `staging`. Không commit thẳng lên `staging`: lần đồng bộ sau sẽ thay nội dung đó.

Đưa code sang staging và deploy: trên GitHub, tab **Actions > Promote to staging > Run workflow** (nhánh `main`). Một lần chạy làm ba việc: lọc và đẩy sang `staging`, build đúng commit đó, rồi deploy lên VPS (khoảng 3 đến 4 phút).

**Test chạy ở CI của `main`, không chạy trong workflow deploy.** Workflow "CI" (`.github/workflows/ci.yml`) chạy trên mọi Pull Request vào `main` và mọi lần push lên `main`: job `Checks` (typecheck, lint, unit test, chỉ mục quy tắc; khoảng 1,5 phút) và job `Integration tests` (khoảng 9 phút). "Promote to staging" chờ CI của đúng commit đó xanh rồi mới đẩy sang `staging`; CI đỏ thì dừng. Khi khẩn cấp, đánh dấu ô "Khẩn cấp…" lúc bấm Run workflow để bỏ qua (log ghi lại ai bỏ qua). Nhánh `staging` không chứa file test (các dòng `!` trong `deploy/staging-paths.txt`).

Xem trước những gì sẽ đổi trên `staging`, không đẩy gì (chạy trên máy, tính theo `origin/main`, tức là các commit đã push):

```bash
npm run staging:sync -- --dry-run
```

Muốn thêm hoặc bớt thứ được sang staging: sửa `deploy/staging-paths.txt` trên `main`.

## Thư mục này

| File | Việc |
|---|---|
| `staging-paths.txt` | Danh sách đường dẫn được sang nhánh `staging`; dòng bắt đầu bằng `!` loại bớt file (hiện là file test) |
| `sync-staging.sh` | Dựng nhánh `staging` từ một commit của `main` theo danh sách trên, không đụng thư mục làm việc |
| `setup-server.sh` | Chạy **một lần** bằng root trên VPS mới: cài gói, Node 26, Docker, hai người dùng (`gacrm` nhận deploy, `gacrm-api` chạy API, realtime và hai worker), quyền sudo hẹp, thư mục `/opt/ga-crm`, file `.env`, systemd (API, realtime, worker, worker-heavy), nginx (kèm upstream realtime), tường lửa, sao lưu hằng ngày, chứng chỉ HTTPS. Chạy lại an toàn |
| `remote-deploy.sh` | GitHub Actions chạy mỗi lần deploy: giải nén bản mới, cài package, bật PostgreSQL, hai Valkey (cache và hàng đợi) và MinIO, migration, chuyển `current`, khởi động lại API, realtime, worker và worker-heavy, health check API và realtime, kiểm hai worker chạy liền 10 giây, tự quay về bản trước nếu hỏng |
| `systemd/ga-crm-api.service` | Dịch vụ chạy API bằng người dùng `gacrm-api` (không thuộc nhóm `docker`), có sandbox |
| `systemd/ga-crm-realtime.service` | Dịch vụ chạy tiến trình realtime (`dist/realtime.js`: giữ WebSocket của trình duyệt, cổng 4201, không phục vụ REST) bằng cùng người dùng, có sandbox; khi tắt đóng các socket, trình duyệt tự kết nối lại |
| `systemd/ga-crm-worker.service` | Dịch vụ chạy worker (việc nền: nhắc việc, thông báo tin nhắn chưa đọc, việc AI tự làm, dọn lần nhập bị dừng) bằng cùng người dùng, không mở cổng; khi tắt chờ việc đang chạy xong (tối đa 90 giây) |
| `systemd/ga-crm-worker-heavy.service` | Dịch vụ chạy worker-heavy (`dist/worker.js --queues=imports`: ghi file nhập lớn theo lô) bằng cùng người dùng, không mở cổng; khi tắt, lần nhập đang ghi xong lô hiện tại rồi quay lại hàng đợi (tối đa 180 giây), lần chạy sau ghi tiếp từ lô kế |
| `nginx/ga-crm.conf.template` | Site nginx: file tĩnh của web, `/api` chuyển vào API, `/socket.io` chuyển vào tiến trình realtime, nén gzip, cache file build 1 năm |
| `nginx/ga-crm-upstreams.conf` | Upstream `ga_crm_realtime` (cổng 4201, API cổng 4200 làm dự phòng), cài vào `/etc/nginx/conf.d/` mỗi lần chạy `setup-server.sh` |
| `nginx/ga-crm-headers.conf` | Header bảo mật cho file tĩnh (HSTS, nosniff, chặn nhúng iframe, no-referrer) |
| `../.github/workflows/staging.yml` | Workflow "Promote to staging" (chỉ có trên `main`): đồng bộ sang `staging`, build (trình biên dịch vẫn bắt lỗi kiểu), gửi gói lên VPS, gọi `remote-deploy.sh`, rồi kiểm tra địa chỉ công khai |

Trên VPS:

```
/opt/ga-crm/
  .env                     cấu hình duy nhất (quyền 640: gacrm ghi, nhóm gacrm đọc), không vào git
  docker-compose.yml       PostgreSQL 18, Valkey cache, Valkey hàng đợi (noeviction, AOF), MinIO, chỉ nghe 127.0.0.1
  infra/                   script tạo role PostgreSQL lần đầu
  incoming/                gói GitHub Actions gửi lên
  backups/                 bản sao lưu PostgreSQL hằng ngày, giữ 14 ngày
  releases/<sha>-<giờ>/    5 bản gần nhất
  current -> releases/...  bản đang chạy (systemd chạy API, realtime và hai worker, nginx dùng)
```

## Bước 1. Khóa SSH cho GitHub Actions (trên máy bạn)

```bash
ssh-keygen -t ed25519 -C "github-deploy-staging" -f ~/.ssh/ga-crm-deploy -N ""
```

Khóa công khai `~/.ssh/ga-crm-deploy.pub` lên VPS ở bước 2; khóa bí mật `~/.ssh/ga-crm-deploy` chỉ dán vào GitHub ở bước 3, không gửi đi đâu khác.

## Bước 2. Dựng VPS (một lần)

Chép các file cần thiết lên VPS, kèm khóa công khai (chạy trên máy bạn, trong thư mục repo; `origin/main` cần đã có thư mục `deploy/`):

```bash
git archive origin/main deploy docker-compose.yml infra .env.example scripts/setup-env.mjs | ssh root@221.132.21.32 'rm -rf /root/ga-crm-setup && mkdir -p /root/ga-crm-setup && tar -x -C /root/ga-crm-setup'
```

```bash
scp ~/.ssh/ga-crm-deploy.pub root@221.132.21.32:/root/ga-crm-setup/
```

Chạy script trên VPS. Thay hai địa chỉ email: `--email` nhận cảnh báo chứng chỉ của Let's Encrypt, `--admin-email` là tài khoản Platform Admin đầu tiên của app:

```bash
ssh root@221.132.21.32 'bash /root/ga-crm-setup/deploy/setup-server.sh --domain 221-132-21-32.sslip.io --email ban@vi-du.vn --admin-email ban@vi-du.vn --deploy-key-file /root/ga-crm-setup/ga-crm-deploy.pub'
```

Nếu VPS chỉ cho đăng nhập bằng người dùng có sudo (không phải root), thay `ssh root@...` bằng `ssh ten-ban@...` và thêm `sudo` trước `bash`. Nếu nhà cung cấp VPS có tường lửa riêng, mở cổng 22, 80, 443 ở đó trước khi chạy (certbot cần cổng 80).

Cuối cùng script in ra giá trị cho GitHub, gồm dòng `VPS_KNOWN_HOSTS` lấy từ chính khóa máy chủ của VPS.

**Nếu script dừng ở "HTTPS certificate".** `sslip.io` không nằm trong Public Suffix List, nên giới hạn cấp chứng chỉ của Let's Encrypt (theo tên miền đăng ký) dùng chung cho mọi người dùng sslip.io và có lúc bị đầy ("too many certificates already issued"). Cách xử lý:

1. Chạy lại đúng lệnh trên, thêm `--no-tls` ở cuối. Script hoàn tất phần còn lại và in giá trị cho GitHub. Lúc này web mở được bằng HTTP nhưng **chưa đăng nhập được** (cookie cần HTTPS).
2. Thử lấy chứng chỉ lại sau vài giờ: `sudo certbot --nginx -d 221-132-21-32.sslip.io --redirect -m <email> --agree-tos -n`.
3. Hoặc dùng tên miền riêng: tạo bản ghi A (ví dụ `staging.ten-mien.vn`) trỏ về `221.132.21.32`, chạy lại `setup-server.sh` với `--domain staging.ten-mien.vn` (script sửa nginx và `APP_URL`), rồi đặt biến `STAGING_URL` của environment `staging` trên GitHub thành `https://staging.ten-mien.vn`.

Lỗi khác của certbot thường do cổng 80 chưa mở ở tường lửa của nhà cung cấp VPS.

Script tự sinh mọi mật khẩu và khóa trong `/opt/ga-crm/.env` (PostgreSQL, MinIO, `MFA_KEYS_SECRET`, `AI_KEYS_SECRET`, mật khẩu Platform Admin) và đặt các giá trị production: `NODE_ENV=production`, `APP_URL=https://221-132-21-32.sslip.io`, `TRUST_PROXY_HOPS=1`, `MFA_ENFORCE=true`, `DEV_ACCOUNT_SWITCHER=false`, và `QUEUE_REDIS_URL` trỏ vào Valkey hàng đợi nếu `.env` chưa có. Xem mật khẩu Platform Admin:

```bash
ssh root@221.132.21.32 'grep ^PLATFORM_ADMIN_PASSWORD= /opt/ga-crm/.env'
```

**Sao lưu `.env` ở nơi an toàn.** Mất `MFA_KEYS_SECRET` thì mọi người phải cài lại MFA; mất `AI_KEYS_SECRET` thì khóa AI đã lưu không đọc được.

Tùy chọn, sửa thẳng trong `/opt/ga-crm/.env` rồi deploy lại: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (thiếu thì form lead công khai đóng), `AI_PLATFORM_KEY_*`, `GOOGLE_SHEETS_KEY_FILE` (đồng bộ lead và khách hàng từ Google Sheet, file khóa ở `/opt/ga-crm/google-sheets.json`: [docs/ket-noi-google-sheet.md](../docs/ket-noi-google-sheet.md)).

## Bước 3. Secret trên GitHub

Repo > Settings > Environments > New environment `staging`:

| Loại | Tên | Giá trị |
|---|---|---|
| Secret | `VPS_HOST` | `221.132.21.32` |
| Secret | `VPS_PORT` | Bỏ qua nếu là 22 |
| Secret | `VPS_USER` | `gacrm` |
| Secret | `VPS_SSH_KEY` | Toàn bộ nội dung `~/.ssh/ga-crm-deploy` (khóa bí mật) |
| Secret | `VPS_KNOWN_HOSTS` | Các dòng script in ra ở bước 2 |
| Variable | `STAGING_URL` | Bỏ qua nếu là `https://221-132-21-32.sslip.io` |

Trong environment `staging`, đặt **Deployment branches and tags** thành "Selected branches" và chỉ thêm `main` (workflow chạy từ `main`). Thiếu bước này, ai có quyền ghi vào repo cũng tạo được một nhánh có workflow dùng environment này và đọc khóa SSH. Nên bật thêm "Required reviewers" để mỗi lần deploy cần người duyệt.

## Bước 4. Deploy

Tab Actions > Promote to staging > Run workflow, chọn nhánh `main`. Sau đó vào https://221-132-21-32.sslip.io, đăng nhập bằng Platform Admin, cài MFA, rồi tạo GA và mời người dùng. Staging chạy ở chế độ production nên không có dữ liệu demo (repo không còn lệnh seed) và không có bộ đổi tài khoản.

Chạy lại khi `main` không có gì mới vẫn được: bước đồng bộ báo không có gì đổi, rồi build và deploy lại commit `staging` hiện có.

**VPS dựng trước khi có worker (G7, 03/12/2026)** phải chạy lại `setup-server.sh` một lần (bước 2, chép lại file từ `origin/main`) trước lần deploy đầu tiên có worker: script cài `ga-crm-worker.service`, thêm quyền sudo khởi động lại worker và thêm `QUEUE_REDIS_URL` vào `.env`. Thiếu bước này, `remote-deploy.sh` dừng ngay từ đầu, bản đang chạy không bị đụng tới.

**VPS dựng trước khi có worker-heavy (G7 bước 3, 03/12/2026)** cũng chạy lại `setup-server.sh` một lần như trên: script cài `ga-crm-worker-heavy.service` và thêm quyền sudo khởi động lại / dừng / đọc log của nó. Thiếu bước này, `remote-deploy.sh` cũng dừng ngay từ đầu.

**VPS dựng trước khi có tiến trình realtime (G7 bước 4, 03/12/2026)** cũng chạy lại `setup-server.sh` một lần như trên: script cài `ga-crm-realtime.service`, thêm quyền sudo khởi động lại / dừng / đọc log của nó, cài `/etc/nginx/conf.d/ga-crm-upstreams.conf`, và trong site đã có chứng chỉ chỉ sửa đúng một dòng: `proxy_pass` của `location /socket.io/` thành `http://ga_crm_realtime` (bản cũ của site giữ ở `/etc/nginx/sites-available/ga-crm.before-realtime`). Thiếu bước này, `remote-deploy.sh` dừng ngay từ đầu. Nếu script báo không sửa được dòng đó, sửa tay như mục "Sửa nginx" bên dưới.

**VPS dựng trước khi có ảnh ghi chú (17/12/2026)** nên chạy lại `setup-server.sh` một lần như trên trước hoặc ngay sau lần deploy có ảnh ghi chú: script cài `/etc/nginx/snippets/ga-crm-note-images.conf` (đường tải ảnh chỉ nhận 6 MB, 2 yêu cầu/giây mỗi IP), thêm vùng `ga_crm_note_images` vào `ga-crm-upstreams.conf`, chèn một dòng `include` ngay trước mỗi `location /api/` của site đã có chứng chỉ (bản cũ giữ ở `ga-crm.before-note-images`), và cài lại `ga-crm-api.service` có `MemoryHigh` / `MemoryMax`. Không chạy thì deploy vẫn chạy, chỉ thiếu hai lớp chặn đó; API vẫn tự giới hạn. Muốn đổi mức chịu tải của API thì đặt `NOTE_IMAGE_UPLOADS_AT_ONCE`, `NOTE_IMAGE_WORK_AT_ONCE`, `STORAGE_MIN_FREE_PERCENT` trong `.env` rồi khởi động lại API.

## Vận hành

- Log API (bằng root hoặc người dùng có sudo): `sudo journalctl -u ga-crm-api -f`; log realtime: `sudo journalctl -u ga-crm-realtime -f`; log worker: `sudo journalctl -u ga-crm-worker -f`; log worker-heavy: `sudo journalctl -u ga-crm-worker-heavy -f`
- Trạng thái: `systemctl status ga-crm-api ga-crm-realtime ga-crm-worker ga-crm-worker-heavy`, `curl -s http://127.0.0.1:4201/health` (realtime), `docker compose --project-directory /opt/ga-crm ps`
- Việc nền (nhắc việc mỗi phút, thông báo tin chưa đọc, việc AI tự làm, dọn lần nhập bị dừng mỗi 5 phút) chỉ chạy trong worker. Worker dừng thì API vẫn phục vụ bình thường nhưng nhắc việc và thông báo nền không ra cho tới khi worker chạy lại.
- WebSocket của trình duyệt (thông báo, kanban, trực tuyến, "đang gõ") do tiến trình realtime giữ; API không giữ socket nào (`REALTIME_IN_API` để trống nghĩa là `false` khi `NODE_ENV=production`). Realtime dừng thì REST vẫn chạy, chuông quay về hỏi lại mỗi 60 giây, trình duyệt tự kết nối lại khi realtime chạy lên. Muốn tạm cho API giữ socket như trước G7 bước 4: thêm `REALTIME_IN_API=true` vào `.env`, `sudo systemctl restart ga-crm-api`, `sudo systemctl stop ga-crm-realtime`; nginx tự chuyển `/socket.io/` sang API (upstream dự phòng).
- File nhập từ 2.000 dòng được ghi trong worker-heavy (file nhỏ hơn vẫn ghi ngay trong request). Worker-heavy dừng thì lần nhập nằm ở trạng thái "đang ghi" và chờ trong hàng đợi `imports`; khi chạy lại nó ghi tiếp từ lô kế, không ghi lại từ đầu. Worker (relay outbox) cũng phải chạy thì job mới vào hàng đợi.
- Quay về bản trước bằng tay (bằng người dùng `gacrm`): `ln -sfn /opt/ga-crm/releases/<bản-cũ> /opt/ga-crm/current && sudo systemctl restart ga-crm-api && sudo systemctl restart ga-crm-worker` (bản cũ chưa có `backend/dist/worker.js` thì thay lệnh cuối bằng `sudo systemctl stop ga-crm-worker`, vì bản đó tự chạy việc nền trong API), rồi `sudo systemctl restart ga-crm-worker-heavy`, hoặc `sudo systemctl stop ga-crm-worker-heavy` nếu bản cũ chưa có `backend/dist/modules/imports/commit/import-commit.job.js` (bản đó ghi file nhập lớn ngay trong API), và `sudo systemctl restart ga-crm-realtime`, hoặc `sudo systemctl stop ga-crm-realtime` nếu bản cũ chưa có `backend/dist/realtime.js` (bản đó giữ socket trong API; nginx tự chuyển sang API qua upstream dự phòng). Migration không được hoàn tác; các migration hiện có chỉ thêm nên bản cũ vẫn chạy.
- Sao lưu PostgreSQL: `setup-server.sh` đã đặt cron `/etc/cron.d/ga-crm-backup`, chạy 03:15 mỗi ngày, ghi vào `/opt/ga-crm/backups` (chỉ `gacrm` đọc được), giữ 14 ngày. Bản sao lưu nằm cùng ổ đĩa với dữ liệu, nên cần chép thêm ra ngoài VPS. Khôi phục: `docker exec -i ga-crm-postgres pg_restore -U crm_owner -d ga_crm --clean < file.dump`.

- Sửa nginx sau khi certbot đã thêm HTTPS: sửa thẳng `/etc/nginx/sites-available/ga-crm` (chạy lại `setup-server.sh` không ghi đè file đã có chứng chỉ), rồi `sudo nginx -t && sudo systemctl reload nginx`.
- Chứng chỉ tự gia hạn (`certbot.timer`); kiểm tra: `sudo certbot renew --dry-run`.

## Giám sát

Chủ dự án quyết định ngày 17/12/2026. Platform Admin xem tình trạng máy chủ ở **Quản trị nền tảng > Giám sát hệ thống**.

Trang có ba phần:
- **Tình trạng từng dịch vụ:** API, realtime, worker, worker nhập file, PostgreSQL, hai Valkey và máy chủ.
- **Ô số:** CPU, RAM, ổ đĩa, tải máy, dung lượng cơ sở dữ liệu, số việc nền hỏng, thời gian máy chạy liên tục.
- **Biểu đồ:** chọn xem 1 giờ, 24 giờ hoặc 7 ngày.

Trang tự cập nhật mỗi 30 giây và không chứa dữ liệu của GA hay khách hàng nào.

| Thành phần | Việc | RAM tối đa |
|---|---|---|
| `victoriametrics` (VictoriaMetrics, Apache-2.0) | Lưu số liệu 30 ngày; đọc số của các exporter mỗi 30 giây; nhận số API, realtime, worker đẩy lên mỗi 15 giây | 384 MB (thường khoảng 80 MB) |
| `node-exporter` | CPU, RAM, ổ đĩa, mạng của máy | 64 MB |
| `postgres-exporter` | Kết nối, dung lượng PostgreSQL | 64 MB |
| `valkey-exporter` | Bộ nhớ của cả hai Valkey | 64 MB |

Cách chạy:
- **Docker:** cả bốn dịch vụ nằm trong `docker-compose.yml`, profile `monitoring`. `remote-deploy.sh` bật chúng ở mỗi lần deploy. Nếu bật không được, deploy vẫn tiếp tục và trang báo "không đọc được số liệu".
- **Cấu hình đọc số:** cấu hình đọc số của các exporter nằm ở `infra/monitoring/scrape.yml`.
- **Không có cổng nào mở ra internet:**
  - VictoriaMetrics chỉ nghe `127.0.0.1:8428`.
  - `node-exporter` dùng mạng của máy để đếm đúng lưu lượng, và chỉ nghe ở `172.31.250.1:9101`. Đó là cổng (gateway) của mạng Docker `metrics`, có dải địa chỉ cố định `172.31.250.0/29`.
  - Vì `node-exporter` nằm ngoài Docker, tường lửa (ufw, mặc định chặn chiều vào) phải cho mạng `metrics` gọi tới cổng 9101; `setup-server.sh` thêm quy tắc này (từ 17/12/2026). VPS dựng trước ngày đó thì chạy một lần, bằng root: `ufw allow from 172.31.250.0/29 to 172.31.250.1 port 9101 proto tcp comment 'GA CRM: node-exporter for VictoriaMetrics'`. Thiếu quy tắc này thì ô "Máy chủ" báo "Không phản hồi" và CPU, RAM, ổ đĩa, tải máy hiện "–", còn các nguồn khác vẫn chạy.
  - Các tiến trình của app **đẩy** số lên, không mở route `/metrics`.
- **`METRICS_URL` trong `.env`:** các tiến trình đẩy số tới địa chỉ này, và API đọc số từ đây. Lần deploy đầu tiên tự thêm `METRICS_URL=http://127.0.0.1:8428` nếu `.env` chưa có. Muốn tắt: ghi `METRICS_URL=` (để trống) rồi khởi động lại API, realtime và hai worker.
- **Máy dev:** chạy `docker compose --profile monitoring up -d`, rồi đặt `METRICS_URL=http://127.0.0.1:8428` trong `.env`. Trên Docker Desktop, ổ đĩa hiện là ổ của máy ảo Docker.
- **Khi VPS sập** thì trang này cũng không mở được. Nên có thêm một dịch vụ kiểm tra từ bên ngoài (ví dụ một dịch vụ ping miễn phí), gọi `https://<tên miền>/api/v1/health` vài phút một lần và báo email khi không trả lời.
- **Xem nhanh trên VPS:** `docker compose --project-directory /opt/ga-crm --profile monitoring ps`, `curl -s 'http://127.0.0.1:8428/api/v1/query?query=up'`.

## Giới hạn đã biết

- Workflow deploy không tự chạy test; nó dựa vào CI của `main`. Ô bỏ qua khẩn cấp cho phép deploy commit chưa qua test, nên chỉ dùng khi thật cần.
- `gacrm` (người dùng nhận deploy) thuộc nhóm `docker`, tức là có quyền tương đương root trên VPS; cần để deploy bật các container cơ sở dữ liệu. Vì vậy khóa `VPS_SSH_KEY` phải được giữ như khóa root. API chạy bằng `gacrm-api`, không thuộc nhóm này.
- API (cổng 4200) và realtime (cổng 4201) lắng nghe trên mọi địa chỉ; tường lửa (ufw, mặc định chặn chiều vào) là thứ giữ hai cổng này sau nginx. Không tắt ufw và không mở 4200, 4201 ở tường lửa của nhà cung cấp. Đổi `API_PORT` hoặc `REALTIME_PORT` trong `.env` thì phải sửa cả site nginx và `/etc/nginx/conf.d/ga-crm-upstreams.conf`.
- Khi vừa deploy, tab đang mở có thể báo lỗi tải một màn hình (file build cũ đã đổi tên); tải lại trang là hết.
- MinIO trong `docker-compose.yml` là bản Bitnami cuối, không còn cập nhật; chỉ nghe `127.0.0.1`. Trước go-live nên chuyển sang S3 thật.
- Web chưa có Content-Security-Policy: `index.html` có script nội tuyến chọn giao diện sáng / tối, cần thêm hash trước khi bật.
