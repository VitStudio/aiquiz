const { Readable } = require('stream');
process.env.OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || 'test-key';
const parsePdfHandler = require('../api/parse-pdf');
const generateQuestionsHandler = require('../api/generate-questions');

function escapePdfText(text) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function makeObject(id, body) {
  return `${id} 0 obj\n${body}\nendobj\n`;
}

function makeStreamObject(id, content) {
  return makeObject(id, `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
}

function buildPdf(pageCount, options = {}) {
  const objects = [];
  const pageObjectIds = [];
  const fontObjectId = 3;
  const imageObjectId = 4;
  let nextObjectId = 5;

  objects[fontObjectId] = makeObject(fontObjectId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects[imageObjectId] = makeObject(
    imageObjectId,
    '<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length 3 >>\nstream\nrgb\nendstream'
  );

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const contentObjectId = nextObjectId;
    const pageObjectId = nextObjectId + 1;
    nextObjectId += 2;
    pageObjectIds.push(pageObjectId);

    const lines = options.imageOnly
      ? []
      : [
          `BT /F1 12 Tf 72 742 Td (Page ${pageNumber} physiology text for quiz generation.) Tj ET`,
          `BT /F1 12 Tf 72 720 Td (Term) Tj ET BT /F1 12 Tf 260 720 Td (Definition) Tj ET`,
          `BT /F1 12 Tf 72 700 Td (${escapePdfText(`Cardiac output row ${pageNumber}`)}) Tj ET BT /F1 12 Tf 260 700 Td (${escapePdfText('Heart rate times stroke volume')}) Tj ET`
        ];
    if (options.withImages || options.imageOnly) {
      lines.push('q 40 0 0 40 400 650 cm /Im1 Do Q');
    }

    objects[contentObjectId] = makeStreamObject(contentObjectId, lines.join('\n'));
    objects[pageObjectId] = makeObject(
      pageObjectId,
      [
        '<< /Type /Page',
        '/Parent 2 0 R',
        '/MediaBox [0 0 612 792]',
        `/Resources << /Font << /F1 ${fontObjectId} 0 R >> /XObject << /Im1 ${imageObjectId} 0 R >> >>`,
        `/Contents ${contentObjectId} 0 R`,
        '>>'
      ].join('\n')
    );
  }

  objects[1] = makeObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objects[2] = makeObject(2, `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < nextObjectId; id += 1) {
    offsets[id] = Buffer.byteLength(pdf);
    pdf += objects[id];
  }

  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${nextObjectId}\n`;
  pdf += '0000000000 65535 f \n';
  for (let id = 1; id < nextObjectId; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextObjectId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'binary');
}

function mockResponse() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end(payload) {
      this.body = payload;
      return this;
    }
  };
}

async function postPdf(buffer, filename = 'fixture.pdf') {
  const req = Readable.from([buffer]);
  req.method = 'POST';
  req.headers = {
    'content-type': 'application/octet-stream',
    'x-filename': filename
  };
  const res = mockResponse();
  await parsePdfHandler(req, res);
  return res;
}

async function postParsedPdfBody(buffer, filename = 'fixture.pdf') {
  const req = {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-filename': filename
    },
    body: buffer
  };
  const res = mockResponse();
  await parsePdfHandler(req, res);
  return res;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function run() {
  const mixedPdf = buildPdf(3, { withImages: true });
  const mixed = await postPdf(mixedPdf, 'mixed-layout.pdf');
  assert(mixed.statusCode === 200, `mixed-layout status ${mixed.statusCode}`);
  assert(mixed.body.pages.length === 3, 'mixed-layout should return three pages');
  assert(mixed.body.metadata.imageCount >= 3, 'mixed-layout should detect images');
  assert(mixed.body.metadata.tableLikePages.length >= 1, 'mixed-layout should detect table-like rows');
  assert(mixed.body.fullText.includes('Page 1 physiology text'), 'mixed-layout should extract text');

  const parsedBody = await postParsedPdfBody(mixedPdf, 'vercel-buffer-body.pdf');
  assert(parsedBody.statusCode === 200, `vercel-buffer-body status ${parsedBody.statusCode}`);
  assert(parsedBody.body.pages.length === 3, 'vercel-buffer-body should support parsed Buffer request bodies');

  const cappedResult = parsePdfHandler.limitExtractedText({
    totalPages: 2,
    parsedPages: 2,
    fullText: 'unused',
    pages: [
      { pageNumber: 1, text: 'a'.repeat(80), charCount: 80, imageCount: 0, hasImages: false, hasTables: false },
      { pageNumber: 2, text: 'b'.repeat(80), charCount: 80, imageCount: 0, hasImages: false, hasTables: false }
    ],
    metadata: { extractableChars: 160, imageCount: 0, tableLikePages: [], truncated: false },
    warnings: []
  }, 100);
  assert(cappedResult.metadata.responseTextTruncated === true, 'response text cap should mark truncation');
  assert(cappedResult.pages[0].text.length === 80, 'response cap should keep page 1 text');
  assert(cappedResult.pages[1].text.length === 20, 'response cap should trim page 2 text');
  assert(cappedResult.fullText.includes('--- Page 2 ---'), 'response cap should rebuild fullText from capped pages');

  const fiftyPagePdf = buildPdf(50);
  const fifty = await postPdf(fiftyPagePdf, 'fifty-pages.pdf');
  assert(fifty.statusCode === 200, `fifty-pages status ${fifty.statusCode}`);
  assert(fifty.body.totalPages === 50, 'fifty-pages should report 50 total pages');
  assert(fifty.body.parsedPages === 50, 'fifty-pages should parse all 50 pages');
  assert(fifty.body.pages[49].text.includes('Page 50 physiology text'), 'fifty-pages should include page 50 text');

  const imageOnlyPdf = buildPdf(1, { imageOnly: true });
  const imageOnly = await postPdf(imageOnlyPdf, 'image-only.pdf');
  assert(imageOnly.statusCode === 422, `image-only status ${imageOnly.statusCode}`);
  assert(/OCR/.test(imageOnly.body.detail), 'image-only should explain OCR requirement');

  const baseLargePdf = buildPdf(2, { withImages: true });
  const targetSize = 5 * 1024 * 1024;
  const largePdf = Buffer.concat([baseLargePdf, Buffer.alloc(targetSize - baseLargePdf.length, 0x20)]);
  const large = await postPdf(largePdf, 'large-5mb.pdf');
  assert(largePdf.length > 4 * 1024 * 1024, 'large fixture should be over the Vercel-safe 4MB app limit');
  assert(large.statusCode === 413, `large-5mb status ${large.statusCode}`);

  let capturedAiRequest = null;
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    capturedAiRequest = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              questions: [{
                type: 'mcq',
                prompt: 'Which page is included?',
                options: [
                  { key: 'A', text: 'Page 1' },
                  { key: 'B', text: 'Page 50' },
                  { key: 'C', text: 'Page 51' },
                  { key: 'D', text: 'None' }
                ],
                correctKey: 'B',
                explanation: 'The source is capped at 50 pages.'
              }]
            })
          }
        }]
      })
    };
  };

  const generateReq = {
    method: 'POST',
    body: {
      pages: Array.from({ length: 60 }, (_, index) => ({
        pageNumber: index + 1,
        text: `Page ${index + 1} source text`
      })),
      questionCount: 1,
      types: ['mcq'],
      difficulty: 'mixed',
      language: 'en'
    }
  };
  const generateRes = mockResponse();
  await generateQuestionsHandler(generateReq, generateRes);
  global.fetch = originalFetch;
  const aiPrompt = capturedAiRequest.messages[1].content;
  assert(generateRes.statusCode === 200, `generate-questions status ${generateRes.statusCode}`);
  assert(aiPrompt.includes('Page 50 source text'), 'generate-questions should include page 50');
  assert(!aiPrompt.includes('Page 51 source text'), 'generate-questions should cap source pages at 50');

  console.log(JSON.stringify({
    ok: true,
    mixed: {
      pages: mixed.body.pages.length,
      images: mixed.body.metadata.imageCount,
      tableLikePages: mixed.body.metadata.tableLikePages
    },
    parsedBufferBodyStatus: parsedBody.statusCode,
    responseTextCap: cappedResult.metadata.responseTextTruncated,
    fiftyPage: {
      totalPages: fifty.body.totalPages,
      parsedPages: fifty.body.parsedPages
    },
    imageOnlyStatus: imageOnly.statusCode,
    largeUploadMb: Math.round(largePdf.length / 1024 / 1024),
    largeStatus: large.statusCode,
    generateQuestions: {
      status: generateRes.statusCode,
      cappedAtPage50: true
    }
  }, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
