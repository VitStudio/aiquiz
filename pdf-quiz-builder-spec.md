# PDF Quiz Builder — Specification

## 1. Overview

A standalone feature that allows users to upload a PDF document and automatically generate a quiz from its content using AI (via OpenRouter). The user can then edit the generated questions in a side-by-side editor, save/download the quiz, and take it using a dedicated quiz player.

### Core Flow (Multi-Step Wizard)

1. **Upload** — User uploads a PDF file.
2. **Configure** — User sets generation parameters (question count, types, page range).
3. **Generate** — Frontend sends PDF to a Vercel Serverless Function, which uses OpenRouter API to generate questions.
4. **Edit** — User reviews, edits, and refines questions in a side-by-side preview/edit view (scrollable "all at once" layout).
5. **Save / Export** — Quiz is auto-saved to localStorage, and user can download it as JSON.
6. **Take Quiz** — User can launch the generated quiz in a dedicated quiz player.

---

## 2. Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | Vanilla HTML, CSS, JavaScript (same as existing project) |
| **Backend** | Vercel Serverless Functions (/api/ directory) |
| **PDF Parsing** | Server-side — pdf-parse or pdf.js on Node.js |
| **AI API** | OpenRouter (configurable model, e.g., GPT-4o, Claude, Gemini) |
| **Storage (client)** | localStorage for saving generated quizzes |
| **Quiz Player** | Dedicated new player page (separate from quizv2.html) |

---

## 3. New Files & Structure

```
/ (project root)
├── quiz-builder.html          # Multi-step wizard page
├── quiz-player.html           # Dedicated quiz player
├── quiz-builder.js            # JavaScript logic for the builder
├── quiz-player.js             # JavaScript logic for the player
├── quiz-builder.css           # Styles for builder & player
├── api/
│   ├── parse-pdf.js           # Vercel function: parse PDF
│   ├── generate-questions.js  # Vercel function: OpenRouter call
│   └── package.json           # Serverless dependencies
└── (link from index.html)
```

---

## 4. Multi-Step Wizard Details

### Step 1: Upload
- Drag-and-drop file upload area (also click-to-browse).
- Accepts .pdf files only.
- Shows file name, size, and page count after upload.
- Validates file size (max: 4MB on Vercel because Vercel Functions reject request bodies over 4.5MB).
- Uploads file to /api/parse-pdf Vercel function.

### Step 2: Configure
- **Question count**: Numeric input (default: 10, range: 5-50).
- **Question types**: Checkboxes for MCQ, True/False, Fill-in-blank (all selected by default).
- **Language**: Dropdown (English, Vietnamese, Auto-detect — default: Auto).
- **Difficulty**: Dropdown (Easy, Medium, Hard, Mixed — default: Mixed).
- **Page range**: Optional — user can specify a range (e.g., "5-20").
- **Topic/Context** (optional): Free text field for additional AI instructions.

### Step 3: Generate
- Sends configuration + extracted PDF text to /api/generate-questions.
- Serverless function calls OpenRouter with structured prompt.
- Shows progress/loading state with cancel option.
- On failure: shows retry option with error details.

### Step 4: Edit (Side-by-Side, All-at-Once)
- **Left column**: Preview panel — compact scrollable list of all question cards.
- **Right column**: Edit panel — click a question to open its editable form.
- **Edit capabilities**: Edit prompt, add/remove/change options, mark correct answer, change question type, delete question, add new question manually, regenerate single question.
- **Toolbar**: "Add Question", "Regenerate All", "Download JSON", "Save to Local", "Take Quiz".
- **Validation**: Every question needs prompt + at least 2 options + correct answer marked.

### Step 5: Save / Export
- **Auto-save**: Questions auto-saved to localStorage as user edits.
- **Download JSON**: Exports quiz in extended format.
- **Quiz list**: Sidebar or dropdown listing previously saved generated quizzes.

---

## 5. Generated Quiz JSON Format

Extended format supporting additional question types:

```json
{
  "id": "generated-<timestamp>",
  "title": "Generated Quiz: <PDF filename>",
  "type": "ai-generated",
  "generatedAt": 1700000000000,
  "sourcePdf": "original-filename.pdf",
  "config": {
    "questionCount": 10,
    "types": ["mcq", "true-false", "fill-in-blank"],
    "difficulty": "mixed",
    "language": "en"
  },
  "questions": [
    {
      "id": "gen-q1",
      "ordinal": 1,
      "type": "mcq",
      "prompt": "What is the primary function of the mitochondria?",
      "options": [
        { "key": "A", "text": "Protein synthesis" },
        { "key": "B", "text": "Energy production (ATP)" },
        { "key": "C", "text": "Lipid storage" },
        { "key": "D", "text": "Cell division" }
      ],
      "correctKey": "B",
      "explanation": "Mitochondria are the powerhouses of the cell."
    },
    {
      "id": "gen-q2",
      "ordinal": 2,
      "type": "true-false",
      "prompt": "The mitochondria is responsible for protein synthesis.",
      "options": [
        { "key": "A", "text": "True" },
        { "key": "B", "text": "False" }
      ],
      "correctKey": "B",
      "explanation": "Ribosomes are responsible for protein synthesis."
    }
  ]
}
```

### Question Types

| Type | Format | Options |
|------|--------|---------|
| mcq | Multiple choice, single answer | 4 options (A-D) |
| true-false | True or False | 2 options |
| fill-in-blank | Fill in the blank | 4 options with one correct |
| mcq-multi (future) | Multiple correct answers | 4+ options |

---

## 6. Dedicated Quiz Player (quiz-player.html)

Separate from existing quizv2.html with:
- One question at a time with interactive option cards.
- Prev/Next + number grid pill navigation.
- Click to select, auto-feedback correct/wrong.
- Optional countdown timer (togglable).
- Visual progress bar at top.
- Review mode with correct/incorrect indicators and explanations.
- Retry wrong-only mode.
- Keyboard shortcuts: 1-4 select, Enter next, Backspace prev.
- Supports fill-in-blank (text input).
- Shows explanations after each question.
- Displays source PDF name.
- Can embed images extracted from PDF.

---

## 7. Serverless Functions (/api/)

### POST /api/parse-pdf

- Accepts PDF bytes as application/octet-stream upload (max 4MB on Vercel because Vercel Functions reject request bodies over 4.5MB).
- Uses PDF.js page-by-page extraction through the bundled pdf-parse dependency.
- Detects image-heavy pages and table-like layouts; OCR is reported as required for image-only PDFs.
- Truncates returned extracted text to 120,000 characters to stay below Vercel Function response limits; the AI generation endpoint applies the same source cap.
- Returns: pages[], totalPages, parsedPages, fullText, filename, metadata, warnings.
- Large PDFs: processes up to the first 50 pages per request and reports truncation when the PDF is longer.

### POST /api/generate-questions

- Accepts JSON: { sessionId, pageRange, questionCount, types[], difficulty, language, topicContext, model }
- Retrieves cached text via sessionId.
- Constructs AI prompt for OpenRouter.
- Validates and returns structured JSON.
- Recommended models: openai/gpt-4o, anthropic/claude-3.5-sonnet, google/gemini-pro-1.5.

---

## 8. API Key Management

- OpenRouter API key stored as Vercel environment variable (OPENROUTER_API_KEY).
- Not exposed to frontend.

---

## 9. UI Design Principles

- Same design language as existing app (claymorphism, dark OLED theme).
- Professional, clean, modern feel.
- Clear wizard step progress indicator.
- Obvious active editing state on cards.
- Polished quiz player.

---

## 10. Edge Cases

| Edge Case | Handling |
|-----------|----------|
| Empty PDF | Error: "No extractable text found." |
| Scanned PDF (image-only) | Error: "No extractable text found"; detail explains OCR is required |
| Very large PDF (100+ pages) | Page-by-page extraction of first 50 pages, warning reports truncation |
| AI generation fails | Retry option with adjustable parameters |
| Corrupted JSON response | Validate server-side, retry with stricter prompt |
| Browser crash | Auto-save to localStorage on each edit |
| No internet | Offline warning; saved quizzes remain accessible |
| Fill-in-blank long text | Text input with 200 char limit |

---

## 11. Future Considerations

- Import existing JSON quizzes.
- OCR for scanned PDFs.
- Quiz sharing / collaboration.
- Export to printable PDF.
- Audio questions.
- Custom AI model selection in UI.
- Batch generation from multiple PDFs.

---

## 12. Success Metrics

- PDF upload success rate.
- AI generation success rate.
- Average edit time before quiz taking.
- Qui
