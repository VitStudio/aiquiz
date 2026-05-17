# 🧠 AI Quiz Builder

Ứng dụng tạo đề trắc nghiệm từ PDF bằng AI (OpenRouter) + hệ thống quiz Sinh Lý 2 có sẵn.

---

## 📋 Nội dung

| Thành phần | Mô tả |
|------------|-------|
| `index.html` + `app.js` | Trang chủ quiz Sinh Lý 2 |
| `quiz-builder.html` + `.js` + `.css` | **PDF Quiz Builder** — tải PDF → AI → chỉnh sửa → làm bài |
| `quiz-player.html` + `quiz-player.js` | Trang làm bài trắc nghiệm |
| `api/parse-pdf.js` | Serverless: nhận PDF → trích xuất văn bản |
| `api/generate-questions.js` | Serverless: gửi text → OpenRouter AI → nhận câu hỏi |
| `package.json` | Root dependencies for Vercel Functions (`pdf-parse`, using bundled PDF.js for page parsing) |

---

## ⚡ Chế độ hoạt động (2 mode)

### 1. Demo Mode (chạy local, không cần server)
Mở file `.html` trực tiếp trên trình duyệt. Khi click "Tạo câu hỏi", app tự tạo **câu hỏi mẫu (mock)** — không cần AI.

### 2. AI Mode (deploy Vercel + OpenRouter)
Cần deploy lên Vercel + OpenRouter API key. App gửi PDF lên server → parse text → gọi AI → nhận câu hỏi thật dựa trên nội dung PDF.

---

## 🚀 Dùng thử ngay (Demo Mode)

1. Mở **quiz-builder.html** trong Chrome / Edge / Firefox
2. Click vùng upload để chọn file PDF (hoặc kéo thả)
3. Click "Tiếp theo" → chọn số lượng, loại câu hỏi
4. Click "Tạo câu hỏi" → app tạo câu hỏi mẫu (mock)
5. Chỉnh sửa → bấm "Làm bài ngay" → làm bài

> **Lưu ý**: Demo tạo câu hỏi mẫu, không dựa trên nội dung PDF thật.

---

## 💡 Luồng gọi AI (khi deploy)

```
Upload PDF → Click "Tạo câu hỏi"
  → POST /api/parse-pdf → PDF.js trích xuất text theo từng trang
    → POST /api/generate-questions (text + config)
      → OpenRouter (GPT-4o / Claude / Gemini) tạo câu hỏi
        → Nhận JSON → Vào Editor
```

**Nếu thất bại**: app tự động fallback về mock questions.

---

## 📦 Yêu cầu deploy

1. Tài khoản GitHub (github.com)
2. Tài khoản Vercel (vercel.com, miễn phí)
3. Tài khoản OpenRouter + API Key (openrouter.ai/keys, nạp $1-5)
4. Git installed

---

## Bước 1: Push code lên GitHub

```bash
git init
git add .
git commit -m "Initial commit: AI quiz builder"
git remote add origin https://github.com/YOUR_USERNAME/REPO_NAME.git
git push -u origin main
```

## Bước 2: Import vào Vercel

1. Vào vercel.com → Add New... → Project → Import repo
2. Framework Preset: **Other**, Root: `./`, Build: để trống, Output: để trống

### Environment Variables
| Key | Value |
|-----|-------|
| `OPENROUTER_API_KEY` | Key từ openrouter.ai/keys |
| `OPENROUTER_MODEL` | `openai/gpt-4o` |

Model: `openai/gpt-4o`, `gpt-4o-mini`, `anthropic/claude-3.5-sonnet`, `google/gemini-2.0-flash-001`

3. Click **Deploy** → đợi ~1 phút → **Congratulations!**

## Bước 3: Kiểm tra

URL: `https://REPO_NAME.vercel.app/quiz-builder.html`

Local checks before deploy:
```bash
npm run verify:deploy-readiness
npm run verify:pdf-parser
```

Dependency note: Vercel installs from the project root, so root `package.json` contains the function dependencies. The existing `api/package.json` is kept for the local API folder workflow.

Upload PDF → cấu hình → click "Tạo câu hỏi" (PDF tối đa 4MB trên Vercel):
- Loading "Đang tải lên và phân tích PDF..." → parse thành công
- Loading "AI đang tạo câu hỏi..." → OpenRouter thành công
- Vào mock → kiểm tra API key hoặc Vercel logs

---

## 🔄 Cập nhật code

```bash
git add .
git commit -m "message"
git push
```
Vercel tự động deploy lại sau ~1 phút.

---

## 🔧 Xử lý sự cố

### "OPENROUTER_API_KEY is not configured"
Vào **Vercel Dashboard → Settings → Environment Variables** → thêm key.

### 404
Kiểm tra URL đúng dạng.

### Chỉ thấy mock, không thấy câu hỏi từ AI
Fallback tự động. Kiểm tra:
1. API key trong Vercel?
2. OpenRouter còn credit?
3. Console (F12) → có dòng "Server generation failed"?

### Vercel CLI báo token không hợp lệ
Chạy lại đăng nhập rồi kiểm tra build:

```bash
vercel login
npx vercel@latest build --yes
```

Nếu build pass, deploy lại qua Git push hoặc Vercel Dashboard.

### Đổi model
**Vercel Dashboard → Settings → Environment Variables** → sửa OPENROUTER_MODEL → Redeploy.

### Tên miền riêng
**Vercel Dashboard → Project → Settings → Domains** → Add domain.

---

## 📂 Cấu trúc thư mục

```
/
├── index.html              # Trang chủ
├── app.js / styles.css      # Quiz Sinh Lý 2
├── quiz-builder.html        # PDF Quiz Builder
├── quiz-builder.js          # Logic builder
├── quiz-builder.css         # Style OLED dark
├── quiz-player.html         # Trang làm bài
├── quiz-player.js           # Logic làm bài
├── quizv2.html / lms.html   # Phiên bản khác
├── data/generated/          # Dữ liệu quiz
├── api/
│   ├── parse-pdf.js         # POST /api/parse-pdf
│   ├── generate-questions.js # POST /api/generate-questions
├── package.json             # Vercel Function dependencies
├── pdf-quiz-builder-spec.md # Spec
└── README.md
```

---

*Deploy xong! Truy cập từ bất kỳ đâu.* 🎉
