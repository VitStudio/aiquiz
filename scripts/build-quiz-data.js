const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");
const OUTPUT_DIR = path.join(DATA_DIR, "generated");
const chapterArg = process.argv.find((arg) => arg.startsWith("--chapter="));
const SELECTED_CHAPTERS = chapterArg
  ? new Set(
      chapterArg
        .replace("--chapter=", "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    )
  : null;

const CHAPTERS = [
  { id: "ho-hap", title: "HO HAP", count: 84, aliases: ["hohap", "ho-hap", "ho_hap"] },
  { id: "mach-mau", title: "MACH MAU", count: 52, aliases: ["machmau", "mach-mau", "mach_mau"] },
  { id: "mau", title: "MAU", count: 50, aliases: ["mau"] },
  { id: "sinh-san", title: "SINH SAN", count: 148, aliases: ["sinhsan", "sinh-san", "sinh_san"] },
  { id: "tiet-nieu", title: "TIET NIEU", count: 198, aliases: ["tietnieu", "tiet-nieu", "tiet_nieu"] },
  { id: "tieu-hoa", title: "TIEU HOA", count: 76, aliases: ["tieuhoa", "tieu-hoa", "tieu_hoa"] },
  { id: "tim", title: "TIM", count: 499, aliases: ["tim"] }
];

function normalizeVietnamese(text) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function normalizeForMatch(text) {
  return normalizeVietnamese(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cleanText(text) {
  return text
    .replace(/\*\*/g, "")
    .replace(/^[\s>*-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function discoverMarkdownFiles() {
  const files = fs.readdirSync(DATA_DIR, { withFileTypes: true });
  return files
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
    .map((entry) => entry.name);
}

function resolveChapterSource(chapter, mdFiles) {
  const normalizedAliases = chapter.aliases.map((alias) => normalizeForMatch(alias));

  // Pass 1: exact filename match to avoid collisions like "mau" vs "mach-mau".
  for (const fileName of mdFiles) {
    const normalizedFile = normalizeForMatch(fileName.replace(/\.md$/i, ""));
    if (normalizedAliases.includes(normalizedFile)) {
      return fileName;
    }
  }

  // Pass 2: fallback partial match for flexible naming variants.
  for (const fileName of mdFiles) {
    const normalizedFile = normalizeForMatch(fileName.replace(/\.md$/i, ""));
    if (normalizedAliases.some((alias) => normalizedFile.includes(alias))) {
      return fileName;
    }
  }
  return null;
}

function parseOptionLine(rawLine) {
  const line = cleanText(rawLine);
  const match = line.match(/^([A-Z])[\.\)\:\-]\s*(.+)$/i);
  if (!match) {
    return null;
  }
  return {
    key: match[1].toUpperCase(),
    text: cleanText(match[2]),
    isBold: /\*\*/.test(rawLine)
  };
}

function parseQuestionHeader(rawLine) {
  const line = cleanText(rawLine);
  const normalized = normalizeForMatch(line);
  const match = normalized.match(/^cau(?: hoi)? (\d+)\s*[:.)-]?\s*(.*)$/i);
  if (!match) {
    return null;
  }
  const ordinal = Number(match[1]);
  const promptRegex = new RegExp(`^\\s*\\**\\s*c[âa]u(?:\\s*h[oỏ]i)?\\s*${ordinal}\\s*[:.)-]?\\s*`, "i");
  const prompt = cleanText(line.replace(promptRegex, ""));
  return {
    ordinal,
    prompt: prompt || line
  };
}

function finalizeQuestion(question, warnings, chapterId) {
  if (!question) {
    return null;
  }
  if (question.options.length !== 4) {
    warnings.push(
      `[${chapterId}] Cau ${question.ordinal}: khong du 4 lua chon (co ${question.options.length}).`
    );
  }
  if (!question.correctKey) {
    warnings.push(`[${chapterId}] Cau ${question.ordinal}: khong xac dinh duoc dap an dung.`);
  }
  return {
    id: `${chapterId}-q${question.ordinal}`,
    ordinal: question.ordinal,
    prompt: question.prompt,
    options: question.options.map((opt) => ({ key: opt.key, text: opt.text })),
    correctKey: question.correctKey || null
  };
}

function classifyChapterIntegrity(questions, chapter, chapterId) {
  const warnings = [];
  const ordinalMap = new Map();
  questions.forEach((q) => {
    if (!ordinalMap.has(q.ordinal)) {
      ordinalMap.set(q.ordinal, 0);
    }
    ordinalMap.set(q.ordinal, ordinalMap.get(q.ordinal) + 1);
  });
  for (const [ordinal, count] of ordinalMap.entries()) {
    if (count > 1) {
      warnings.push(`[${chapterId}] Cau ${ordinal}: malformed_options - duplicate_ordinal_${count}`);
    }
  }
  if (questions.length < chapter.count) {
    warnings.push(`[${chapterId}] missing_questions - expected=${chapter.count}, actual=${questions.length}`);
  } else if (questions.length > chapter.count) {
    warnings.push(`[${chapterId}] extra_questions - expected=${chapter.count}, actual=${questions.length}`);
  }
  return warnings;
}

function parseMarkdownChapter(content, chapter) {
  const warnings = [];
  const lines = content.split(/\r?\n/);
  const questions = [];
  let currentQuestion = null;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i].replace(/\u00a0/g, " ");
    if (!rawLine.trim()) {
      continue;
    }

    const header = parseQuestionHeader(rawLine);
    if (header) {
      const finalized = finalizeQuestion(currentQuestion, warnings, chapter.id);
      if (finalized) {
        questions.push(finalized);
      }
      currentQuestion = {
        ordinal: header.ordinal,
        prompt: header.prompt,
        options: [],
        correctKey: null
      };
      continue;
    }

    if (!currentQuestion) {
      continue;
    }

    const option = parseOptionLine(rawLine);
    if (!option) {
      continue;
    }

    const existingIndex = currentQuestion.options.findIndex((opt) => opt.key === option.key);
    if (existingIndex === -1) {
      currentQuestion.options.push(option);
    } else if (!currentQuestion.options[existingIndex].text && option.text) {
      currentQuestion.options[existingIndex] = option;
    }
    if (option.isBold && !currentQuestion.correctKey) {
      currentQuestion.correctKey = option.key;
    }
  }

  const finalized = finalizeQuestion(currentQuestion, warnings, chapter.id);
  if (finalized) {
    questions.push(finalized);
  }

  return { questions, warnings };
}

function ensureDir(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

async function build() {
  ensureDir(OUTPUT_DIR);
  const markdownFiles = discoverMarkdownFiles();

  const manifest = [];
  const warnings = [];

  for (const chapter of CHAPTERS) {
    if (SELECTED_CHAPTERS && !SELECTED_CHAPTERS.has(chapter.id)) {
      continue;
    }
    const matchedSource = resolveChapterSource(chapter, markdownFiles);
    const sourcePath = matchedSource ? path.join(DATA_DIR, matchedSource) : null;
    const outputPath = path.join(OUTPUT_DIR, `${chapter.id}.json`);
    const chapterMeta = {
      id: chapter.id,
      title: chapter.title,
      expectedCount: chapter.count,
      source: matchedSource ? `data/${matchedSource}` : null,
      data: `data/generated/${chapter.id}.json`,
      available: false,
      actualCount: 0
    };

    if (!sourcePath || !fs.existsSync(sourcePath)) {
      warnings.push(`[${chapter.id}] Khong tim thay file markdown tuong ung.`);
      manifest.push(chapterMeta);
      continue;
    }

    const raw = fs.readFileSync(sourcePath, "utf8");
    const parsed = parseMarkdownChapter(raw, chapter);
    warnings.push(...parsed.warnings);
    warnings.push(...classifyChapterIntegrity(parsed.questions, chapter, chapter.id));

    const chapterJson = {
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      expectedCount: chapter.count,
      actualCount: parsed.questions.length,
      questions: parsed.questions
    };

    fs.writeFileSync(outputPath, JSON.stringify(chapterJson, null, 2), "utf8");
    chapterMeta.available = true;
    chapterMeta.actualCount = parsed.questions.length;
    manifest.push(chapterMeta);
  }

  const manifestPath = path.join(DATA_DIR, "generated", "manifest.json");
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        chapters: manifest,
        warnings
      },
      null,
      2
    ),
    "utf8"
  );

  if (warnings.length > 0) {
    console.log("Canh bao parse du lieu:");
    warnings.forEach((warning) => console.log(`- ${warning}`));
  } else {
    console.log("Da sinh du lieu quiz khong co canh bao.");
  }
  console.log(`Manifest: ${manifestPath}`);
}

build().catch((error) => {
  console.error("Build quiz data that bai:", error);
  process.exitCode = 1;
});
