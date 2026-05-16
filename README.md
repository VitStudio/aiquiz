# 🧠 AI Quiz Builder — Triển khai lên Vercel

Hướng dẫn từng bước deploy toàn bộ ứng dụng (quiz trắc nghiệm Sinh Lý 2 + PDF Quiz Builder) lên Vercel.

---

## 📦 Những gì sẽ được deploy

| Thành phần | Mô tả |
|------------|-------|
| `index.html` + `app.js` + `quizv2.html` | Trang chủ quiz Sinh Lý 2 (chọn chương, làm bài, thống kê) |
| `quiz-builder.html` + `quiz-builder.js` + `quiz-builder.css` | PDF Quiz Builder (tải PDF → AI tạo câu hỏi → chỉnh sửa → làm bài) |
| `quiz-player.html` + `quiz-player.js` | Trang làm bài trắc nghiệm (timer, review, retry sai) |
| `api/parse-pdf.js` | Serverless Function: nhận PDF → trích xuất văn bản |
| `api/generate-questions.js` | Serverless Function: gửi văn bản → OpenRouter AI → nhận câu hỏi |
| api/package.json | Dependencies cho serverless functions |

---

## 🪜 Yêu cầu trước khi bắt đầu

1. **Tài khoản GitHub** → [github.com/signup](https://github.com/signup)
2. **Git installed** → [git-scm.com](https://git-scm.com/downloads)
3. **Tài khoản Vercel** (miễn phí) → [vercel.com/signup](https://vercel.com/signup) (đăng nhập bằng GitHub)
4. **Tài khoản OpenRouter** + **API Key** → [openrouter.ai/keys](https://openrouter.ai/keys) (cần nạp tối thiểu $1-5)

---

## 🚀 Bước 1: Push code lên GitHub

### 1.1. Tạo repository trên GitHub

- Vào [github.com/new](https://github.com/new)
- Đặt tên: `ai-quiz` (hoặc tên bạn muốn)
- Chọn **Public** hoặc **Private**
- **Không** tích "Add a README" hay ".gitignore"
- Click **Create repository**

### 1.2. Push code từ máy lên GitHub

Mở **Terminal** (CMD / PowerShell / Git Bash) trong thư mục dự án:

```bash
# Nếu chưa có .gitignore, tạo file để không đẩy file không cần thiết
echo "node_modules/
.DS_Store
*.log
.env" > .gitignore

# Khởi tạo git repo
git init

# Thêm tất cả file vào staging
git add .

# Commit lần đầu
git commit -m "Initial commit: AI quiz builder with PDF support"

# Thay YOUR_USERNAME và REPO_NAME bằng thông tin của bạn
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/REPO_NAME.git

# Push lên GitHub
git push -u origin main
```

> **Nếu gặp lỗi "remote: Repository not found"**: Kiểm tra lại tên repo, hoặc tạo trên GitHub trước.

---

## 🚀 Bước 2: Import vào Vercel

### 2.1. Đăng nhập Vercel

- Vào [vercel.com](https://vercel.com)
- Click **Add New... → Project**
- Chọn **Import Git Repository**
- Tìm và chọn repository `YOUR_USERNAME/REPO_NAME`
- Click **Import**

### 2.2. Cấu hình Project

Trong màn hình **Configure Project**:

1. **Framework Preset**: Chọn **Other** (đây là static HTML + API, không dùng framework)
2. **Root Directory**: Để mặc định là `./`
3. **Build Command**: Để trống
4. **Output Directory**: Để trống

5. **Environment Variables** — Click **Add** và thêm:

| Key | Value | Ghi chú |
|-----|-------|---------|
| `OPENROUTER_API_KEY` | `sk-or-v1-...` | 🔑 API key từ [openrouter.ai/keys](https://openrouter.ai/keys) |
| `OPENROUTER_MODEL` | `openai/gpt-4o` | Model muốn dùng (xem danh sách model bên dưới) |

> `OPENROUTER_MODEL` có thể đổi sau. Một số model gợi ý:
> - `openai/gpt-4o` — chất lượng cao, giá ~$5/1M tokens
> - `openai/gpt-4o-mini` — rẻ hơn, chất lượng khá
> - `anthropic/claude-3.5-sonnet` — tốt cho nội dung tiếng Việt
> - `google/gemini-2.0-flash-001` — miễn phí (có giới hạn)

### 2.3. Deploy

- Click **Deploy**
- Đợi ~1-2 phút
- Khi thấy **Congratulations!** — click **Continue to Dashboard**

Vercel sẽ tự động:
- Phục vụ file `.html`, `.css`, `.js` (static files)
- Nhận diện thư mục `api/` và biên dịch thành Serverless Functions
- Cài đặt `pdf-parse` từ `api/package.json`

---

## 🚀 Bước 3: Kiểm tra & dùng thử

### 3.1. Lấy URL

Sau khi deploy, bạn có URL dạng:
```
https://REPO_NAME.vercel.app
```
Ví dụ: `https://ai-quiz.vercel.app`

### 3.2. Các trang có thể truy cập

| URL | Trang |
|-----|-------|
| `https://REPO_NAME.vercel.app/` | 🏠 Trang chủ quiz Sinh Lý 2 |
| `https://REPO_NAME.vercel.app/quiz-builder.html` | 🧠 PDF Quiz Builder |
| `https://REPO_NAME.vercel.app/quiz-player.html` | 🎮 Trang làm bài |
| `https://REPO_NAME.vercel.app/quizv2.html` | 📝 Quiz v2 |

### 3.3. Kiểm tra API hoạt động

Mở **quiz-builder.html**, upload file PDF, cấu hình, click **"Tạo câu hỏi"**.

- ✅ **Thành công**: Loading xuất hiện → AI tạo câu hỏi → vào trang chỉnh sửa
- ❌ **Thất bại**: Rơi vào mock data (câu hỏi giả) → kiểm tra `OPENROUTER_API_KEY`

Nếu gặp lỗi:
- Vào **Vercel Dashboard → Project → Functions** để xem log lỗi
- Kiểm tra API key còn hạn không
- Kiểm tra tài khoản OpenRouter còn đủ credit không

### 3.4. Kiểm tra quiz Sinh Lý 2

Trang chủ cần có file JSON dữ liệu quiz. Hiện tại code tìm file trong:
```
data/generated/*.json
```

Nếu không có file này, bạn có thể tạo thủ công một file `data/generated/manifest.json`:
```json
{
  "chapters": [
    {
      "id": "ho-hap",
      "title": "Hô hấp",
      "filename": "ho-hap.json"
    }
  ]
}
```

---

## 🔄 Cập nhật code sau khi deploy

Mỗi lần bạn sửa code, push lên GitHub, Vercel tự động deploy lại:

```bash
git add .
git commit -m "Mô tả thay đổi"
git push
```

Đợi ~1 phút là code mới online.

---

## 🔧 Xử lý sự cố thường gặp

### Lỗi: "OPENROUTER_API_KEY is not configured"
→ Vào **Vercel Dashboard → Settings → Environment Variables** và thêm key.

### Lỗi: 404 khi vào trang
→ Kiểm tra URL, đảm bảo đúng dạng `https://ten-repo.vercel.app/quiz-builder.html`.

### Lỗi: "Failed to fetch" khi generate questions
→ Mở **DevTools (F12) → Console** xem lỗi chi tiết. Kiểm tra log Vercel Functions.

### Muốn đổi model AI

**Cách 1** (không cần deploy lại): Vào **Vercel Dashboard → Settings → Environment Variables** → sửa `OPENROUTER_MODEL` → Save → Deployments → Redeploy.

**Cách 2** (sửa trong code): Sửa dòng này trong `api/generate-questions.js`:
```javascript
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'openai/gpt-4o';
// Đổi 'openai/gpt-4o' thành model bạn muốn
```

### Muốn dùng tên miền riêng
Vào **Vercel Dashboard → Project → Settings → Domains** → Add domain.

---

## 📂 Cấu trúc thư mục sau deploy

```
/
├── index.html           → https://REPO.vercel.app/
├── quiz-builder.html    → https://REPO.vercel.app/quiz-builder.html
├── quiz-player.html     → https://REPO.vercel.app/quiz-player.html
├── quizv2.html          → https://REPO.vercel.app/quizv2.html
├── styles.css
├── app.js
├── quiz-builder.css
├── quiz-builder.js
├── quiz-player.js
├── data/
│   └── generated/       ← Dữ liệu quiz (manifest.json + các file .json)
├── api/
│   ├── parse-pdf.js           → POST /api/parse-pdf
│   ├── generate-questions.js  → POST /api/generate-questions
│   └── package.json
└── README.md
```

---

*Deploy xong rồi! Giờ bạn có thể truy cập từ bất kỳ đâu, trên điện thoại hay máy tính.* 🎉
