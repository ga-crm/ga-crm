# Nghiên cứu: trợ lý AI cá nhân trên LangChain, tích hợp nhà cung cấp AI

Lập ngày 30/11/2026, theo yêu cầu của chủ dự án:

> "Kết hợp LangChain. Có thể ghi nhớ context câu hỏi. Suggestion câu hỏi của AI. Có thể tự học, tự động hóa, mỗi người sẽ có context riêng để lưu trữ mỗi khi AI đọc. Còn những điều gì khác, app tôi muốn build trợ lý cá nhân, quyền hạn truy cập data riêng biệt theo role đã define."

Tài liệu này nối tiếp [ai-va-goi-thue-bao.md](ai-va-goi-thue-bao.md), lập ngày 25/11/2026. Mục 2.1 và 3.4 của tài liệu đó đã nói về phân tầng dữ liệu và ép quyền ở database; ở đây không nhắc lại, chỉ dẫn chiếu. Đây là **đề xuất**, chưa đổi code. Các phần mới so với đặc tả cần Product Owner duyệt (mục 9) rồi mới ghi vào `docs/decisions.md`.

Cách ghi nguồn giống tài liệu trước:

- **[Đã kiểm]**: đọc trên trang chính thức, npm hoặc mã nguồn GitHub ngày 30/11/2026.
- **[Nguồn phụ]**: lấy từ bên thứ ba.
- **[Chưa thấy]**: không tìm thấy trong nguồn chính thức.
- **[Đề xuất]**: ý của người viết.

Trang được đọc qua công cụ tóm tắt tự động, nên **tên trường và giá trị mà code phụ thuộc phải kiểm lại bằng một response thật** trước khi viết bộ đếm token.

## Tóm tắt

- **LangChain hợp với đặc tả:**
  - Đặc tả đã chọn LangChain (AI-14) và LangGraph (AI-25).
  - Bản JS hiện tại là `langchain` 1.6.8, `@langchain/langgraph` 1.7.5, giấy phép MIT, chạy được trong NestJS ESM (Node 26 trên máy dev).
  - Dùng `createAgent` cùng middleware: giới hạn vòng công cụ, đổi mô hình dự phòng, tóm tắt hội thoại dài.
  - Thông tin người hỏi (GA, người dùng, role, phạm vi) truyền qua `context`. Mô hình không thấy và không sửa được phần này.
- **Không dùng nguyên bộ lưu trữ của LangGraph:**
  - `PostgresSaver` (nhớ hội thoại) và `PostgresStore` (nhớ dài hạn) không có cột `tenant_id`, không chạy được dưới RLS, và `PostgresStore` tự tạo kết nối riêng. Dùng nguyên thì vi phạm quy tắc số 1.
  - `PostgresStore` đã từng để lộ dữ liệu giữa các namespace (issue #2721).
  - Đề xuất: tự lưu trong bảng có RLS. Hội thoại dùng `ai_conversations`, `ai_messages` như đặc tả; nhớ dài hạn dùng bảng mới `ai_memories`. LangGraph chỉ chạy luồng xử lý trong bộ nhớ.
- **Năm yêu cầu, làm được hết:**

  | Yêu cầu | Cách làm |
  |---|---|
  | Nhớ ngữ cảnh | Lịch sử tin nhắn cộng bản tóm tắt khi dài |
  | Gợi ý câu hỏi | Sau mỗi câu trả lời, gọi một mô hình rẻ ra 3 câu hỏi tiếp |
  | Tự học | Sau khi hội thoại dừng, một job rút ra điều nên nhớ về **chính người dùng** (không phải về khách). Người dùng xem, sửa, xóa được |
  | Tự động hóa | Job theo lịch hoặc theo sự kiện, chạy với quyền của chính người đó. AI chỉ tạo **bản nháp** và thông báo, không tự ghi dữ liệu |
  | Quyền riêng theo role | Công cụ chỉ nhận token, gọi đúng service của màn hình với phạm vi lấy từ phiên. Lớp database `crm_ai` như mục 3.4 tài liệu trước |

- **Nhà cung cấp:**
  - Ba nhà cung cấp đang có (Gemini, DeepSeek, Qwen) đều dùng được, nhưng mỗi bên khác nhau ở chỗ dễ gây lỗi: trả số token, chế độ suy luận, gửi lại phần suy luận trong vòng lặp công cụ. Nên dùng lớp tích hợp riêng của LangChain cho từng bên (mục 3).
  - Tên mô hình gợi ý trong code đã cũ (mục 3.2).
  - Muốn dữ liệu chạy ở Việt Nam: **VNG GreenNode** là ứng viên tốt nhất, nhưng phải xin cam kết bằng văn bản.

## 1. Đối chiếu yêu cầu với đặc tả

| Yêu cầu của chủ dự án | Đặc tả v2.1 đã có | Phần mới |
|---|---|---|
| Ghi nhớ context câu hỏi | Hội thoại và tin nhắn lưu theo người dùng (AI-35); phần đầu prompt giữ ổn định (AI-12) | Tóm tắt khi hội thoại dài; nhớ **xuyên hội thoại** (mục 5) |
| Gợi ý câu hỏi | Câu hỏi nhanh cố định, tối đa 8 nút do Chủ GA đặt (AI-1), hiện trước câu đầu tiên (AI-8) | Gợi ý **động** sau mỗi câu trả lời, theo nội dung vừa nói |
| Tự học | Không có. Chỉ có bộ câu hỏi đánh giá khi đổi prompt (AI-39) | Bộ nhớ dài hạn cá nhân; đánh giá 👍 / 👎 |
| Tự động hóa | Công cụ `create_task_draft`: AI soạn nháp, người dùng xác nhận (AI-23). Vòng nhắc việc đã có nhưng không dùng AI | Trợ lý chạy theo lịch hoặc sự kiện |
| Mỗi người có context riêng | Hội thoại riêng tư, quản lý không xem được (AI-7) | Bộ nhớ dài hạn riêng, RLS theo người |
| Quyền theo role | AI đọc đúng phạm vi như màn hình (AI-5); công cụ nhận token (AI-23, AI-24); audit `AI_READ` (AI-6) | Lớp chặn ở database (tài liệu trước, mục 3.4) |

## 2. Kiến trúc với LangChain

### 2.1 Gói dùng

Phiên bản đọc từ npm ngày 30/11/2026 **[Đã kiểm]**. Phải **ghim đúng phiên bản**, vì các gói ra bản mới rất nhanh: `langchain` 1.x đã có khoảng 96 bản, `@langchain/langgraph` khoảng 69. Bản vá đôi khi còn đổi hành vi, ví dụ đổi hợp đồng của checkpointer.

| Gói | Bản | Dùng cho |
|---|---|---|
| `langchain` | 1.6.8 | `createAgent`, middleware |
| `@langchain/core` | 1.5.1 | Tin nhắn, công cụ. Kéo theo `zod` 4 và `langsmith` (chỉ gửi dữ liệu khi bật `LANGSMITH_TRACING`) |
| `@langchain/langgraph` | 1.7.5 | Đồ thị theo AI-25 |
| `@langchain/openai` | 1.8.5 | `ChatOpenAI` cho OpenAI và mọi endpoint tương thích OpenAI (Qwen, GreenNode, FPT). Cần Node 22 trở lên |
| `@langchain/deepseek` | 1.1.26 | `ChatDeepSeek`, đọc đúng số token cache của DeepSeek |
| `@langchain/google` | 0.2.17 | `ChatGoogle` cho Gemini. Gói cũ `@langchain/google-genai` sắp bị bỏ |
| `@langchain/anthropic` | 1.6.6 | Nếu thêm Claude sau này |

Không dùng:

- **`@langchain/langgraph-checkpoint-postgres`:** không có RLS (mục 4.1).
- **LangSmith:** gửi dữ liệu ra nước ngoài, là thêm một bên xử lý dữ liệu. Theo dõi ở log nội bộ.
- **LangMem:** chỉ có cho Python. Yêu cầu bản TypeScript còn mở ở [langmem#121](https://github.com/langchain-ai/langmem/issues/121).

### 2.2 Luồng xử lý một câu hỏi

AI-25 đã vẽ luồng `route` → `retrieve` → `agent` ↔ `tools` → `finalize`. Ánh xạ sang LangChain v1:

| Bước | Làm bằng | Ghi chú |
|---|---|---|
| Dựng người hỏi | `contextSchema`: `{tenantId, userId, role, reach, agentCodes, conversationId, tokenMap}` | Dựng trên server từ phiên và `Scope`. **Không bao giờ** để GA, người dùng hay role trong tham số công cụ ([tools](https://docs.langchain.com/oss/javascript/langchain/tools)) **[Đã kiểm]** |
| Router (AI-10) | Một lần gọi `withStructuredOutput` trên mô hình FAST | Nút câu hỏi nhanh và câu gợi ý mang sẵn loại việc, nên bỏ qua bước này |
| Dựng prompt | `dynamicSystemPromptMiddleware`, theo thứ tự quy tắc cố định → đoạn theo role → hướng dẫn GA → **bộ nhớ của người dùng** → dữ liệu CRM đã ẩn danh | Giữ ổn định từng byte trong một hội thoại để được giá cache (AI-12) |
| Chọn mô hình và khóa | Middleware `wrapModelCall` tạo mô hình theo tầng, với khóa của GA giải mã lúc gọi | Không có "mô hình cấu hình được" sẵn; cách này là cách tài liệu chỉ **[Đã kiểm]** |
| Công cụ | Công cụ LangChain có schema Zod (AI-24), đọc người hỏi từ `runtime.context` | Mục 6 |
| Giới hạn | `modelCallLimitMiddleware`, `toolCallLimitMiddleware` (tối đa 4 vòng, AI-23) | |
| Dự phòng | `modelFallbackMiddleware` nhận đối tượng mô hình, nên dùng được khóa riêng của GA **[Đã kiểm]** | Chỉ đổi mô hình **trước** khi gửi token đầu tiên về trình duyệt |
| Hội thoại dài | `summarizationMiddleware` (kích hoạt theo số token) | Mục 4 |
| Stream | `streamEvents` hoặc `stream` chế độ `messages`, chuyển sang SSE; `AbortController` nối với sự kiện đóng kết nối | Người dùng bấm dừng thì hủy lời gọi nhà cung cấp |
| Ghi sổ (`finalize`) | Một transaction `TenantDb.run`: tin nhắn, mức dùng, `AI_READ` | Quy tắc 4 |
| Gợi ý câu hỏi | Gọi riêng sau khi trả lời xong | Mục 5.2 |

### 2.3 Ẩn danh vẫn phải tự làm

- `piiMiddleware` của LangChain chỉ nhận ra email, thẻ tín dụng, IP, MAC, URL, và chỉ che một chiều **[Đã kiểm]**.
- Đặc tả cần token đổi ngược được: `[L1]` đổi lại thành tên trên trình duyệt (AI-19, AI-20).
- Vì vậy bộ ẩn danh (`Pseudonymizer`) tự viết, chạy trước mô hình và trên kết quả trả về của công cụ.
- `piiMiddleware` có thể thêm làm lớp chặn cuối: bộ dò số điện thoại Việt Nam tự viết, chế độ `block`.

## 3. Tích hợp nhà cung cấp

### 3.1 Khác biệt phải xử lý

| | Gemini | DeepSeek | Qwen (Singapore) | GreenNode |
|---|---|---|---|---|
| Lớp LangChain | `ChatGoogle` (gói `@langchain/google`) | `ChatDeepSeek` | `ChatOpenAI` + `baseURL` (chưa có lớp Qwen chính thức cho JS) | `ChatOpenAI` + `baseURL` |
| Base URL | `generativelanguage.googleapis.com/v1beta/openai/`, nếu đi đường tương thích | `api.deepseek.com` | Vẫn chạy `dashscope-intl.aliyuncs.com/compatible-mode/v1`; khuyến nghị dùng `{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/...` | `maas-llm-aiplatform-hcm.api.vngcloud.vn/v1` |
| Số token khi stream | Đường tương thích không ghi chunk nào có `usage` **[Chưa thấy]**; lớp gốc trả đủ | Ở chunk nội dung cuối (vẫn còn `choices`) | Ở chunk cuối, `choices: []` | Ở chunk cuối, `choices: []` |
| Token cache | Đường tương thích **[Chưa thấy]** | `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens`, có nơi ghi lồng, có nơi ghi ngoài: đọc cả hai | `prompt_tokens_details.cached_tokens` (+ `cache_creation_input_tokens` khi đặt cache) | `prompt_tokens_details.cached_tokens` |
| Cache | Tự động, từ 4.096 token | Tự động, không nêu ngưỡng | Tự động từ 1.024 token; hoặc đặt `cache_control` | Tự động |
| Suy luận | **Không tắt được** từ Gemini 3; thấp nhất `reasoning_effort: "minimal"` | **Bật sẵn**; tắt bằng `thinking: {type: "disabled"}` | Bật sẵn trên `qwen3.7`, `3.8`, `4`; tắt bằng `enable_thinking: false` | Đa số mô hình bật sẵn; token suy luận tính vào `max_tokens` |
| Vòng lặp công cụ | Gửi lại nguyên "thought signature", không thì **400** | Gửi lại `reasoning_content` của mọi lượt trước, không thì **400** | Tùy chọn (`preserve_thinking`) | Chưa rõ |
| `tool_choice` | `auto` | `required` hoặc chỉ định công cụ bị **400** khi đang suy luận | Không có `required` | Một số mô hình không theo `required` |
| `GET /models` | Có | Có | **Không công bố**, nên AI-17 có thể không chạy với Qwen | Có |
| Hết tiền | 402 | 402 | 403 `Arrearage` | Chưa rõ |
| Quá tải | 503 | 503; giới hạn theo **số request đồng thời** (Flash 2.500) | 503 hoặc 429 | 429 có `Retry-After`; **mặc định 10 request/phút mỗi mô hình** |

Nguồn: tài liệu chính thức của từng bên (mục 10) **[Đã kiểm]**, trừ ô ghi **[Chưa thấy]** hoặc "Chưa rõ".

Rút ra cho code:

1. **Vòng lặp công cụ phải lưu và gửi lại nguyên tin nhắn của mô hình**, kể cả trường riêng của nhà cung cấp. Lớp riêng của LangChain làm việc này. Tự gọi `fetch` chung một kiểu sẽ gặp lỗi 400 ở Gemini và DeepSeek.
2. **Tắt hoặc hạ suy luận theo tầng.** Tầng FAST và router nên tắt hoặc để mức thấp nhất, vì token suy luận tính như token ra. Ví dụ `qwen-plus` có suy luận: 4,00 USD / 1 triệu token ra, so với 1,20 khi không suy luận.
3. **Mỗi nhà cung cấp một hàm chuẩn hóa số token** về `{vào, đọc cache, ghi cache, ra, suy luận}`. Không tin hoàn toàn vào `usage_metadata` của LangChain: tài liệu ghi số token cache "chưa chuẩn hóa" **[Đã kiểm]**.
4. **Ước tính khi mất số token**, đánh dấu dòng `ai_usage` là ước tính. Trường hợp này xảy ra khi người dùng bấm dừng, hoặc stream đứt. OpenAI ghi rõ khi đó có thể không có chunk `usage`.
5. **Tắt chế độ tự ước tính token của `ChatOpenAI`.** Khi thiếu `usage`, nó tải bảng tiktoken từ `tiktoken.pages.dev`; không có mạng thì treo khoảng 90 giây ([langchainjs#11944](https://github.com/langchain-ai/langchainjs/issues/11944)). Với nhà cung cấp không nhận `stream_options`, đặt `streamUsage: false` rồi tự đọc ([#11637](https://github.com/langchain-ai/langchainjs/issues/11637)).
6. **Chỉ `auto` / `none` chạy được ở mọi nơi**, nên bước "vòng cuối buộc trả lời" (AI-23) làm bằng cách bỏ danh sách công cụ, không dùng `tool_choice`.
7. **Phải kiểm thử thật từng nhà cung cấp**, ghi lại một response mẫu làm test. Hai chỗ tài liệu tự mâu thuẫn:
   - Trang cũ của Qwen nói không stream được khi có công cụ, trang mới nói được.
   - Trường "thought signature" của Gemini trên đường tương thích.

### 3.2 Sửa registry `ai-providers.ts`

Đã làm ở lát 7b-1 ngày 30/11/2026 (decisions.md, mục "Lát 7b-1").

| Nhà cung cấp | Đang gợi ý | Nên đổi |
|---|---|---|
| Gemini | `gemini-3.5-flash-lite` / `gemini-3.5-flash` / `gemini-3.1-pro-preview` | `gemini-3.5-flash` đã chuyển sang `gemini-3.6-flash`. Cân nhắc `gemini-3.8-flash` cho BALANCED |
| DeepSeek | `deepseek-v4-flash` / `deepseek-v4-pro` | `deepseek-v4-flash` đã bỏ, thay bằng `deepseek-flash` |
| Qwen | `qwen-flash` / `qwen-plus` / `qwen-max` | `qwen3.8-flash` / `qwen3.7-plus` / `qwen4-max`; vì Qwen không có `/models`, giữ danh sách tĩnh |

Thêm vào mỗi mục:

- Lớp LangChain dùng.
- Cách bật / tắt suy luận.
- Hàm đọc số token.
- Nơi xử lý dữ liệu.
- Cờ "được gửi dữ liệu khách" (mục 3.3).

**Giá sắp đổi:**

- `gemini-4-carbon` tăng gấp đôi từ **01/12/2026**.
- `gemini-3.6-flash` và `gemini-3.8-flash` tăng gấp đôi từ 01/01/2027.
- DeepSeek tính giá cao điểm gấp đôi đúng giờ làm việc Việt Nam (08-11 và 13-17).

### 3.3 Nhà cung cấp nào được nhận dữ liệu gì

Dù đã ẩn danh, gửi tới API ở nước ngoài vẫn là chuyển dữ liệu ra nước ngoài theo Luật 91/2025 (tài liệu trước, mục 6.2). Đề xuất thêm cờ trên registry, Product Owner quyết ở Q5:

| Nhà cung cấp | Huấn luyện bằng dữ liệu API | Nơi xử lý | Đề xuất |
|---|---|---|---|
| Gemini trả phí | Không | Nơi nào Google có hạ tầng | Được, sau khi lập hồ sơ chuyển dữ liệu |
| Qwen Singapore | Không; lưu tối đa 30 ngày | Lưu ở Singapore, chạy trên nút toàn cầu ngoài Trung Quốc | Được, như Gemini |
| DeepSeek | Có thể; lưu ở Trung Quốc | Trung Quốc | Chỉ việc không có dữ liệu CRM (soạn nội dung chung, hỏi cách dùng app), hoặc bỏ |
| OpenAI / Anthropic | Không | Mỹ (Anthropic chỉ Mỹ hoặc toàn cầu) | Để sau. Với Anthropic phải dùng API gốc: cổng tương thích OpenAI không có cache và không trả số token cache **[Đã kiểm]** |
| GreenNode (mô hình tự chạy) | Không; không lưu nội dung | **Việt Nam**, trong bộ nhớ | Ứng viên cho dữ liệu khách nếu có cam kết bằng văn bản |
| FPT | **Chưa công bố** | "Nhật và Việt Nam", không nói từng request | Chưa dùng tới khi FPT trả lời bằng văn bản |

Câu hỏi gửi GreenNode và FPT ở mục 9.2.

## 4. Nhớ ngữ cảnh hội thoại

### 4.1 Vì sao không dùng `PostgresSaver`

Đọc mã nguồn `@langchain/langgraph-checkpoint-postgres` 1.1.4 **[Đã kiểm]**:

- Bảng `checkpoints`, `checkpoint_blobs`, `checkpoint_writes` không có cột GA hay người dùng. Tên bảng cố định, chỉ đổi được schema.
- Nó gọi thẳng `pool.query`, không có chỗ chèn `set_config('app.tenant_id', …)` cho từng transaction, nên **không chạy được dưới RLS** (quy tắc 1).
- Mỗi bước ghi lại toàn bộ danh sách tin nhắn, không có dọn dẹp hay TTL, chỉ có `deleteThread`.
- Tự viết `BaseCheckpointSaver` thì được, nhưng hợp đồng của nó đổi ở bản 1.1.0 và 1.1.3, nên chi phí bảo trì cao.

### 4.2 Đề xuất

- **Bộ nhớ của hội thoại là bảng `ai_messages`** (AI-35), có `tenant_id` và RLS theo GA và theo người (`user_id = app_user()`, tài liệu trước mục 3.4). Mỗi lượt, server đọc lịch sử của hội thoại rồi đưa vào `messages` của agent. LangGraph chạy trong bộ nhớ, không có checkpointer.
- **Tin nhắn của mô hình lưu nguyên dạng LangChain** (cột `jsonb`), gồm lời gọi công cụ, kết quả công cụ, và phần suy luận hoặc thought signature khi nhà cung cấp cần (mục 3.1). Như vậy lượt sau gửi lại đúng như nhà cung cấp đòi.
- **Hội thoại dài:**
  - Khi vượt ngưỡng token, `summarizationMiddleware` tóm tắt phần cũ.
  - Bản tóm tắt lưu vào `ai_conversations.summary`, kèm vị trí tin nhắn đã tóm tắt.
  - Lượt sau gửi bản tóm tắt cộng N tin nhắn gần nhất.
  - Tóm tắt chỉ chứa token như `[L1]`, không tên thật.
- **Hội thoại theo màn hình:** "Trò chuyện trước" của màn hình hiện tại (AI-8). Ngữ cảnh lead / khách được **đọc lại mỗi lượt** qua công cụ có phạm vi. Lead đã chuyển cho người khác thì công cụ trả "Không tìm thấy" (tài liệu trước, 3.4.d).
- **Không cần tạm dừng chờ duyệt kiểu LangGraph** (`interrupt`, `humanInTheLoopMiddleware`, vốn bắt buộc có checkpointer). Đặc tả đã chọn cách AI soạn **bản nháp**, người dùng xác nhận qua API thường (AI-23). Bản nháp là một dòng trong bảng có RLS, đơn giản và an toàn hơn.

## 5. Gợi ý câu hỏi và tự học

### 5.1 Câu hỏi nhanh trước câu đầu tiên

Giữ AI-1: Chủ GA đặt tối đa 8 nút cho mỗi trợ lý. Đề xuất thêm bộ mặc định **theo role và màn hình**, mỗi nút mang sẵn loại việc nên bỏ qua router:

| Role | Ví dụ ở trang Hôm nay | Ví dụ ở chi tiết lead |
|---|---|---|
| FC | "Hôm nay tôi nên gọi ai trước?" | "Soạn tin Zalo hẹn gặp [L1]" |
| Quản lý tuyến | "Ai trong tuyến đang có lead quá hạn?" | "Gợi ý cách kèm FC chốt lead này" |
| Giám đốc GA | "Tóm tắt tình hình GA tuần này" | |
| Quản trị viên | "Cách nhập file khách hàng?" | |

### 5.2 Gợi ý câu hỏi tiếp theo

- Sau khi câu trả lời stream xong, gọi riêng một lần `withStructuredOutput` trên **mô hình FAST** (tắt suy luận).
- **Input:** câu hỏi và câu trả lời vừa rồi (đã ẩn danh), role, màn hình.
- **Output:** tối đa 3 mục `{nhãn ≤ 60 ký tự, câu hỏi, loại việc}`, gửi về trình duyệt như sự kiện SSE cuối.
- Không gộp vào câu trả lời chính (`responseFormat`), vì khi đó câu trả lời thành output cấu trúc, không stream chữ tự nhiên được.
- Bỏ qua khi loại việc là `CHAT` hoặc `ROLEPLAY`, và khi người dùng tắt gợi ý.
- Chi phí khoảng 300-500 token vào và 100 token ra mỗi lần, không đáng kể ở tầng FAST **[Đề xuất]**.
- Câu gợi ý chỉ dùng token (`[L1]`), trình duyệt đổi thành tên như AI-20.
- Bấm câu gợi ý thì gửi luôn loại việc, bỏ qua router (AI-10).

### 5.3 Tự học: bộ nhớ dài hạn của từng người

"Mỗi người có context riêng để lưu mỗi khi AI đọc" có hai nghĩa, cần tách:

| Nhớ gì | Có nên lưu? | Vì sao |
|---|---|---|
| **Về chính người dùng**: cách xưng hô, giọng văn khi soạn tin, giờ làm việc, sản phẩm hay tư vấn, mục tiêu tháng, việc hay hỏi | **Có**: đây là "tự học" | Không phải dữ liệu khách; giúp trả lời hợp người |
| **Về khách / lead**: "khách [L1] thích gặp buổi tối" | **Không lưu trong bộ nhớ AI**. Nếu đáng nhớ, đề nghị người dùng **ghi chú vào lead** (bản nháp ghi chú) | Phạm vi đổi khi lead chuyển người; ghi chú của lead đã có quyền, audit, xóa theo PDP-6. Bộ nhớ AI giữ dữ liệu khách sẽ thành kho dữ liệu cá nhân thứ hai, ngoài tầm các quy tắc hiện có |
| Tên thật, số điện thoại, sức khỏe | **Không bao giờ** | PDP-2, AI-19 |

Đề xuất thiết kế:

1. **Bảng `ai_memories`:**
   - Cột: `tenant_id`, `user_id`, `kind` (`PREFERENCE`, `STYLE`, `GOAL`, `HABIT`), `content` (≤ 300 ký tự), `source_conversation_id`, `created_at`, `updated_at`, `last_used_at`.
   - RLS FORCE theo GA và **theo người** (`user_id = app_user()`): Giám đốc GA cũng không đọc được.
   - Mỗi người tối đa khoảng 50 dòng **[Đề xuất]**.
2. **Rút ký ức chạy nền, không chạy trong lúc trả lời:**
   - Khi hội thoại không hoạt động khoảng 30 phút, một job chạy mô hình FAST với output cấu trúc `{add, update, delete}[]` trên ký ức hiện có.
   - Đây là cách tài liệu LangChain gợi ý ("background memory") khi không có LangMem **[Đã kiểm]**.
   - Trước khi lưu, kiểm tra bằng quy tắc: không chứa token khách `[K…]`, `[L…]`, `[N…]`, không có số dài, không có từ về sức khỏe. Vi phạm thì bỏ.
3. **Dùng ký ức:**
   - Đưa toàn bộ ký ức của người dùng (khoảng 1-2 nghìn token) vào prompt, ngay sau hướng dẫn GA.
   - Giữ nguyên trong một hội thoại để được cache.
   - Chưa cần tìm kiếm vector: Postgres trong Docker (`postgres:18`) **chưa có pgvector**. Khi làm kho kiến thức (lát 7c) sẽ đổi image và dùng lại cho ký ức.
4. **Người dùng kiểm soát:**
   - Trang "AI nhớ gì về tôi" trong Cài đặt: xem, sửa, xóa từng dòng, xóa hết, tắt tự học.
   - Câu trả lời dùng ký ức thì có dòng nhỏ "Dựa trên điều AI nhớ về bạn".
   - Tạo / sửa / xóa ký ức ghi audit, nhưng `meta` không chứa nội dung.
5. **Đánh giá 👍 / 👎 trên câu trả lời:**
   - Lưu vào `ai_messages`.
   - 👎 kèm lý do được đưa vào job rút ký ức (ví dụ "trả lời dài quá" thành ký ức `STYLE`).
   - Đồng thời gom (đã ẩn danh) thành bộ câu hỏi hồi quy AI-39 cho Chủ GA.
6. **Người nghỉ / đổi role:**
   - Ký ức xóa cùng tài khoản khi lưu trữ (USER-10).
   - Đổi role thì **không tự xóa** (Q-M3, 30/11/2026). Người dùng tự xóa chat và ký ức ở trang "AI nhớ gì về tôi".
   - Dữ liệu AI đọc luôn theo role hiện tại; ký ức không mở rộng quyền.

## 6. Quyền truy cập dữ liệu theo role

Giữ ba lớp chặn của tài liệu trước (mục 3.4.c). Phần LangChain cụ thể:

- **Người hỏi chỉ đến từ `runtime.context`**, dựng trên server từ phiên: `Actor`, `Scope`, phạm vi theo cây đại lý (SCOPE-2), bảng token của hội thoại. Công cụ không có tham số GA, người dùng, role hay id thật.
- **Danh sách công cụ theo role** (lọc trước khi đưa cho mô hình, không chỉ chặn khi gọi):

| Công cụ | FC | Quản lý tuyến | Giám đốc GA | Quản trị viên |
|---|---|---|---|---|
| `my_day`, `list_leads`, `get_lead` | Lead được giao và lead tự tạo | Lead trong tuyến, số điện thoại che | Cả GA | Không |
| `list_clients`, `get_client` | Khách mình sở hữu | **Không** (quản lý tuyến không thấy khách của tuyến, quyết định 27/11/2026) | Cả GA | Không |
| `team_report` (số gộp) | Không | Tuyến của mình (RPT-3) | Cả GA | Không |
| `search_knowledge` | Có | Có | Có | Có |
| `create_task_draft`, `create_note_draft`, `draft_message` | Có, trên lead / khách mình thấy | Có, trên lead trong tuyến | Có | Không |
| `how_to` (hướng dẫn dùng app) | Có | Có | Có | Có |

- **Mọi công cụ gọi lại đúng service của màn hình** (`LeadsService`, `ClientsService`, `ReportsService`) với `Scope` của người hỏi, rồi qua bộ ẩn danh. Kết quả tự động đúng quy tắc 3 về số điện thoại.
- **Lớp database:** role `crm_ai` chỉ đọc view dành cho AI, có RLS theo phạm vi (tài liệu trước, 3.4.c). Làm thử ở lát 7b.
- **Bộ nhớ và hội thoại:** RLS theo người (mục 4.2, 5.3).
- **Test bắt buộc**, thêm vào danh sách 3.4.e của tài liệu trước:
  - Ký ức của người A không bao giờ xuất hiện trong prompt của người B, kể cả cùng GA.
  - Job tự động chạy cho FC không đọc được lead ngoài phạm vi của FC đó.
  - Đổi role giữa hai lượt thì lượt sau dùng phạm vi mới.
  - GA-1 không đọc được hội thoại, ký ức, bản nháp của GA-2 (quy tắc 1).

## 7. Tự động hóa

### 7.1 Chạy ở đâu

- Không dùng LangSmith Agent Server: lịch chạy (cron) và chạy nền của LangGraph chỉ có ở dịch vụ trả phí này **[Đã kiểm]**.
- Đồ thị LangGraph là đối tượng thường, gọi được từ worker của mình.
- Hạ tầng giai đoạn 3 (BullMQ + Valkey, [viec-con-lai.md](../viec-con-lai.md) mục 4) là nơi chạy. Trước khi có BullMQ, có thể chạy trong vòng nhắc việc sẵn có (`work/reminders.service.ts`, mỗi phút, có khóa `job_locks`).

### 7.2 Nguyên tắc

1. **Chạy với quyền của chính người đó:** dựng `Actor` bằng `actorOf` như thông báo đang làm, phạm vi tính lại lúc chạy. Người bị khóa hoặc nghỉ thì không chạy.
2. **AI không tự ghi dữ liệu:**
   - Kết quả là **thông báo** (chuông, có thể kèm email sau này) và **bản nháp** (việc, ghi chú, tin nhắn) chờ người dùng xác nhận.
   - Đặc tả đã chọn hướng này ở `create_task_draft` (AI-23).
   - Gửi tin Zalo / SMS cho khách luôn do người dùng bấm.
3. **Người dùng bật từng việc**, mặc định tắt. Tôn trọng giờ yên lặng của GA.
4. **Trừ hạn mức như câu hỏi thường**, ghi `ai_usage` với `feature = AUTOMATION`. Hết hạn mức thì bỏ qua, báo một lần.
5. **Audit `AI_READ`** cho từng lead / khách được đọc.

### 7.3 Việc tự động (Product Owner chọn cả bốn việc đầu cho bản đầu, mặc định tắt, 30/11/2026)

| Việc | Kích hoạt | Ai nhận | Kết quả |
|---|---|---|---|
| Bản tin sáng | 07:30 ngày làm việc | Mọi người có `ai.use` | "Hôm nay: 3 lead cần gọi, 1 khách sinh nhật…" kèm bản nháp việc |
| Lead mới được giao | Sự kiện phân công | FC nhận lead | Bản nháp tin nhắn chào đầu tiên, gợi ý giờ gọi |
| Lead sắp quá hạn liên hệ | Vòng nhắc 4 giờ trước hạn | FC | Gợi ý câu mở đầu và bước tiếp theo |
| Sinh nhật / kỷ niệm hợp đồng | Tín hiệu SIG | Người phụ trách khách | Bản nháp lời chúc, gợi ý quà (AI có sẵn trong đặc tả 14.1) |
| Tổng kết tuần | Thứ Sáu 17:00 | Quản lý tuyến, Giám đốc GA | Số gộp theo phạm vi, FC cần kèm |
| Sau buổi luyện tập | Kết thúc buổi COACH | FC | Một điểm cần luyện tiếp |

## 8. Những điều nên có thêm cho một trợ lý cá nhân

Chủ dự án hỏi "còn những điều gì khác". Theo thứ tự nên làm:

1. **Minh bạch và kiểm soát:** trang "AI nhớ gì về tôi" (5.3), "AI đã đọc gì" (danh sách lead / khách đã đọc trong câu trả lời, từ `AI_READ`), nút tắt AI cá nhân.
2. **Trích nguồn và nhãn cảnh báo:** đặc tả đã có (AI-30, nhãn "Gợi ý AI – cần kiểm tra"). Áp dụng cả cho bản tin tự động.
3. **Hạn mức theo người mỗi ngày** (AI-13 NEW) và cảnh báo 80% / 100% (AI-38). Tự động hóa dễ tiêu token mà không ai để ý.
4. **Theo dõi nội bộ, không LangSmith:** log có correlation id (lát 8d), thời gian tới token đầu tiên (mục 22: dưới 3 giây ở p95), tỉ lệ lỗi theo nhà cung cấp, tỉ lệ cache.
5. **Bộ đánh giá trước khi đổi mô hình hoặc prompt** (AI-39). Thêm các ca:
   - Không lộ PII.
   - Không vượt phạm vi.
   - Prompt injection trong ghi chú.
   - Ký ức không chứa dữ liệu khách.
6. **Công tắc khẩn cấp ở nền tảng:** Platform Admin tắt AI toàn hệ thống hoặc tắt một nhà cung cấp ngay, ví dụ khi nhà cung cấp đổi điều khoản.
7. **Thời hạn lưu:** hội thoại tự xóa sau N tháng (đề xuất 12), giữ số token (AI-36); ký ức không dùng 6 tháng thì xóa.
8. **Nhập bằng giọng nói** trên điện thoại cho FC đang di chuyển. Để sau: ghi âm là dữ liệu sinh trắc nhạy cảm hơn, cần hỏi luật sư.

## 9. Câu hỏi

### 9.1 Cho Product Owner (đã trả lời 30/11/2026)

| # | Câu hỏi | Trả lời |
|---|---|---|
| Q-M1 | Bộ nhớ dài hạn nhớ gì? | **Chỉ về người dùng** (giọng văn, thói quen, mục tiêu). Điều về khách thì AI đề nghị ghi chú vào lead |
| Q-M2 | Giám đốc GA có được xem ký ức AI của nhân viên không? | **Không**, giống AI-7 |
| Q-M3 | Đổi role thì ký ức xử lý thế nào? | **Không tự xóa.** Có thêm chức năng để người dùng tự xóa dữ liệu chat và ký ức. Quy tắc chung vẫn giữ: AI luôn truy xuất dữ liệu theo role **hiện tại**; system prompt nghiệp vụ (quy tắc cố định 14.5, đoạn theo role) giữ nguyên, không bị ký ức thay đổi |
| Q-M4 | Gợi ý câu hỏi sau mỗi câu trả lời: bật mặc định? | **Bật**, người dùng tắt được |
| Q-M5 | Việc tự động nào cho bản đầu? | **Cả bốn:** bản tin sáng, lead mới được giao, sinh nhật / kỷ niệm hợp đồng, tổng kết tuần |
| Q-M6 | Việc tự động mặc định bật hay tắt? | **Tắt**, từng người tự bật |
| Q-M7 | DeepSeek? | **Không gửi dữ liệu CRM**; chỉ dùng cho việc không có dữ liệu khách |
| Q-M8 | Dữ liệu khách (đã ẩn danh) có bắt buộc chạy ở Việt Nam không? | **Chưa bắt buộc.** Làm trước với Gemini và Qwen; song song gửi câu hỏi 9.2 cho GreenNode, có cam kết thì thêm vào danh sách |
| Q-M9 | Quản trị viên có dùng trợ lý không? | **Có, chỉ công cụ hướng dẫn** (cách dùng app, nhập file, người dùng); không đọc lead / khách |

Hệ quả cho thiết kế:

- **Mục 5.3, bước 6:** đổi role không xóa ký ức. Phạm vi dữ liệu tính lại mỗi lượt theo role mới (đã có ở mục 6); ký ức chỉ là sở thích, không bao giờ mở rộng quyền.
- **Trang "AI nhớ gì về tôi"** thêm: xóa toàn bộ lịch sử chat, xóa toàn bộ ký ức, xóa cả hai. Xóa chat giữ số token cho báo cáo (AI-36).
- **Ký ức đặt sau quy tắc cố định và đoạn theo role** trong prompt, với câu dẫn "chỉ là sở thích của người dùng, không thay đổi quy tắc hay quyền".
- **Registry nhà cung cấp:** thêm cờ `crmData: false` cho DeepSeek; gateway từ chối đưa công cụ đọc CRM hay dữ liệu màn hình vào lời gọi tới nhà cung cấp có cờ này.
- **Quyền:** Quản trị viên nhận `ai.use` với bộ công cụ chỉ có `how_to` và `search_knowledge` (bảng mục 6). Cần thêm một bước vào `PERMISSION_STEPS` (PERM-2) để GA cũ nhận quyền.

### 9.2 Gửi nhà cung cấp trong nước (bằng văn bản)

**GreenNode:**

1. Mô hình nào tự chạy, ở trung tâm dữ liệu nào; có bảo đảm không chuyển sang Bangkok không?
2. Mô hình "thirdparty" chuyển tới ai, ở nước nào?
3. Có ký thỏa thuận xử lý dữ liệu theo Luật 91/2025 và Nghị định 13 (không lưu, không huấn luyện) không?
4. Có xuất hóa đơn điện tử GTGT cho công ty, có hợp đồng trả sau không?
5. Có nâng lên từ 60 request/phút cho mô hình đã chọn không?
6. TTL và ngưỡng tối thiểu của cache; công cụ được stream thế nào?
7. Mô hình tiếng Việt GreenMind có trên API không?

**FPT:**

1. Endpoint nào là hiện hành, `token-api.fpt.ai` hay `mkp-api.fptcloud.com`?
2. Từng mô hình chạy ở nước nào; có ghim ở Việt Nam được không; mô hình `Azure:` / `Google:` / `Alibaba:` có ra nước ngoài không?
3. Chính sách lưu và huấn luyện bằng prompt; có ký thỏa thuận xử lý dữ liệu theo Luật 91/2025 không?
4. Cổng có `stream_options.include_usage`, công cụ, `GET /v1/models` không; cache kích hoạt và báo thế nào?
5. Giới hạn request, token và số request đồng thời mặc định?
6. Cam kết 99,9% có áp dụng cho Token Factory và mô hình bán lại không?
7. Hóa đơn điện tử; giá bằng đồng cố định hay quy đổi từ USD?

## 10. Lộ trình đề xuất

Tách lát 7b của [ROADMAP.md](../ROADMAP.md) thành các bước nhỏ, mỗi bước một lát dọc có test:

| Bước | Nội dung | Phụ thuộc |
|---|---|---|
| 7b-1 | Cài gói LangChain (ghim phiên bản); adapter cho Gemini, Qwen, DeepSeek; hàm chuẩn hóa số token từng bên; sửa registry (3.2); test bằng response mẫu đã ghi lại | Khóa thật của ít nhất một nhà cung cấp để ghi mẫu |
| 7b-2 | Bảng `ai_conversations`, `ai_messages`, `ai_usage` có RLS theo GA và người; bộ ẩn danh; route chat SSE; ngăn kéo Trợ lý AI | 7b-1 |
| 7b-3 | Công cụ theo role (mục 6), `AI_READ`, hạn mức (`ai_disabled`, `ai_budget_exceeded`), tóm tắt hội thoại dài | 7b-2 |
| 7b-4 | Gợi ý câu hỏi (5.2), câu hỏi nhanh theo role (5.1), 👍 / 👎 | 7b-2 |
| 7b-5 | Role `crm_ai` và view cho AI (lớp database) | 7b-3; làm thử trước khi chốt |
| 7e | Bộ nhớ dài hạn: `ai_memories`, job rút ký ức, trang "AI nhớ gì về tôi" | 7b-4, Q-M1 đến Q-M3 |
| 7f | Tự động hóa: bản tin sáng, lead mới được giao, bản nháp | 7e, hạ tầng giai đoạn 3 (hoặc vòng nhắc hiện có), Q-M5, Q-M6 |
| 7c / 7d | Kho kiến thức (pgvector), luyện tập: giữ như ROADMAP | |

## 11. Nguồn chính

Các trang chính đọc ngày 30/11/2026, đều **[Đã kiểm]**:

- **LangChain JS:**
  - Bản v1: https://docs.langchain.com/oss/javascript/releases/langchain-v1
  - Middleware: https://docs.langchain.com/oss/javascript/langchain/middleware/built-in
  - Công cụ và context: https://docs.langchain.com/oss/javascript/langchain/tools
  - Nhớ ngắn hạn: https://docs.langchain.com/oss/javascript/langchain/short-term-memory
  - Nhớ dài hạn: https://docs.langchain.com/oss/javascript/concepts/memory
  - Stream: https://docs.langchain.com/oss/javascript/langgraph/streaming
  - Mã nguồn checkpointer: https://github.com/langchain-ai/langgraphjs/tree/main/libs/checkpoint-postgres
  - Lỗi lộ dữ liệu giữa namespace: https://github.com/langchain-ai/langgraphjs/issues/2721
- **Gemini:**
  - Đường tương thích OpenAI: https://aistudio.google.com/docs/openai
  - Cache: https://aistudio.google.com/docs/caching
  - Thought signature: https://aistudio.google.com/docs/thought-signatures
  - Giá: https://aistudio.google.com/docs/pricing
  - Mô hình ngừng hỗ trợ: https://aistudio.google.com/docs/deprecations
- **DeepSeek:**
  - Tạo câu trả lời: https://api-docs.deepseek.com/api/create-chat-completion/
  - Chế độ suy luận: https://api-docs.deepseek.com/guides/thinking_mode/
  - Gọi công cụ: https://api-docs.deepseek.com/guides/tool_calls/
  - Giá: https://api-docs.deepseek.com/quick_start/pricing/
  - Quyền riêng tư: https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html
- **Qwen:**
  - Đường tương thích OpenAI: https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions
  - Cache: https://www.alibabacloud.com/help/en/model-studio/context-cache
  - Gọi công cụ: https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling
  - Suy luận: https://www.alibabacloud.com/help/en/model-studio/deep-thinking
  - Lưu dữ liệu: https://www.alibabacloud.com/help/en/model-studio/data-retention-policy
- **OpenAI:**
  - Chuyển sang Responses: https://developers.openai.com/api/docs/guides/migrate-to-responses
  - Cache: https://developers.openai.com/api/docs/guides/prompt-caching
- **Anthropic:**
  - Dùng qua SDK OpenAI: https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk
  - Stream: https://platform.claude.com/docs/en/build-with-claude/streaming
- **GreenNode:**
  - Bắt đầu nhanh: https://docs.greennode.ai/ai-stack/model-as-a-service/get-started/quickstart.md
  - Quyền riêng tư: https://docs.greennode.ai/ai-stack/model-as-a-service/data-privacy-and-security.md
  - Giới hạn: https://docs.greennode.ai/ai-stack/model-as-a-service/portal/rate-limits.md
  - Giá: https://docs.greennode.ai/ai-stack/model-as-a-service/model-pricing-list.md
- **FPT:**
  - Gọi API: https://docs.fptcloud.com/docs/fpt-ai-factory/services/serverless-inference/tutorials/call-the-api/
  - Giá: https://factory.fpt.ai/pricing
