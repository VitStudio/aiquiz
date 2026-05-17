const pdfjs = require('pdf-parse/lib/pdf.js/v2.0.550/build/pdf.js');

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_PAGES_TO_PARSE = 50;
const MAX_RESPONSE_TEXT_CHARS = 120000;
const MIN_EXTRACTABLE_CHARS = 20;

pdfjs.disableWorker = true;

function readStream(stream, maxBytes = MAX_FILE_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;

    stream.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        done = true;
        reject(new Error(`PDF is too large. Maximum supported size is ${Math.round(maxBytes / 1024 / 1024)}MB.`));
        if (typeof stream.destroy === 'function') stream.destroy();
        return;
      }
      chunks.push(chunk);
    });

    stream.on('end', () => {
      if (!done) resolve(Buffer.concat(chunks, total));
    });
    stream.on('error', (err) => {
      if (!done) reject(err);
    });
  });
}

async function readPdfBody(req) {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_FILE_BYTES) {
      throw new Error(`PDF is too large. Maximum supported size is ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB.`);
    }
    return req.body;
  }

  if (typeof req.body === 'string') {
    const buffer = Buffer.from(req.body);
    if (buffer.length > MAX_FILE_BYTES) {
      throw new Error(`PDF is too large. Maximum supported size is ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB.`);
    }
    return buffer;
  }

  return readStream(req);
}

function normalizeSpaces(value) {
  return value.replace(/[ \t]+/g, ' ').replace(/\s+\n/g, '\n').trim();
}

function decodeHeaderValue(value, fallback) {
  if (!value) return fallback;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function buildFullText(pages) {
  return pages
    .filter((page) => page.text)
    .map((page) => `--- Page ${page.pageNumber} ---\n${page.text}`)
    .join('\n\n');
}

function limitExtractedText(result, maxChars = MAX_RESPONSE_TEXT_CHARS) {
  let remaining = maxChars;
  let truncated = false;
  const pages = result.pages.map((page) => {
    if (remaining <= 0) {
      truncated = truncated || page.text.length > 0;
      return { ...page, text: '', responseTruncated: page.text.length > 0 };
    }

    if (page.text.length > remaining) {
      truncated = true;
      const text = page.text.slice(0, remaining);
      remaining = 0;
      return { ...page, text, charCount: text.length, responseTruncated: true };
    }

    remaining -= page.text.length;
    return page;
  });

  if (!truncated) return result;

  return {
    ...result,
    fullText: buildFullText(pages),
    pages,
    metadata: {
      ...result.metadata,
      responseTextChars: maxChars,
      responseTextTruncated: true
    },
    warnings: [
      ...result.warnings,
      `Extracted text was truncated to ${maxChars} characters to stay within Vercel Function response limits.`
    ]
  };
}

function sortTextItemsIntoLines(items) {
  const rows = [];

  items
    .filter((item) => item.str && item.str.trim())
    .forEach((item) => {
      const x = item.transform[4];
      const y = item.transform[5];
      const height = Math.abs(item.transform[3]) || item.height || 10;
      const tolerance = Math.max(2, height * 0.35);
      let row = rows.find((candidate) => Math.abs(candidate.y - y) <= tolerance);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ ...item, x, y });
      row.y = (row.y * (row.items.length - 1) + y) / row.items.length;
    });

  rows.sort((a, b) => b.y - a.y);
  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    let line = '';
    let previousEnd = null;

    row.items.forEach((item) => {
      const raw = item.str.replace(/\s+/g, ' ');
      if (!raw.trim()) return;

      if (previousEnd !== null) {
        const gap = item.x - previousEnd;
        const averageCharWidth = item.width && raw.length ? item.width / raw.length : 5;
        if (gap > averageCharWidth * 3) line += '\t';
        else if (gap > averageCharWidth * 0.6 && !line.endsWith(' ')) line += ' ';
      }

      line += raw;
      previousEnd = item.x + (item.width || 0);
    });

    return line.trim();
  }).filter(Boolean);
}

function detectTableLikeLayout(lines) {
  const tabbedRows = lines.filter((line) => line.includes('\t')).length;
  return tabbedRows >= 2 || (lines.length >= 3 && tabbedRows / lines.length >= 0.25);
}

async function detectImages(page) {
  try {
    const opList = await page.getOperatorList();
    const imageOps = new Set([
      pdfjs.OPS.paintImageXObject,
      pdfjs.OPS.paintInlineImageXObject,
      pdfjs.OPS.paintJpegXObject
    ]);
    return opList.fnArray.filter((fn) => imageOps.has(fn)).length;
  } catch {
    return 0;
  }
}

async function extractPage(page, pageNumber) {
  const [textContent, imageCount] = await Promise.all([
    page.getTextContent({
      normalizeWhitespace: true,
      disableCombineTextItems: false
    }),
    detectImages(page)
  ]);
  const lines = sortTextItemsIntoLines(textContent.items);
  const text = normalizeSpaces(lines.join('\n'));

  return {
    pageNumber,
    text,
    charCount: text.length,
    imageCount,
    hasImages: imageCount > 0,
    hasTables: detectTableLikeLayout(lines)
  };
}

async function parsePdfBuffer(buffer) {
  const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const loadingTask = pdfjs.getDocument({
    data: uint8,
    disableFontFace: true,
    nativeImageDecoderSupport: 'none',
    maxImageSize: -1,
    stopAtErrors: false
  });
  const doc = await loadingTask.promise;
  const totalPages = doc.numPages;
  const parsedPages = Math.min(totalPages, MAX_PAGES_TO_PARSE);
  const pages = [];
  const warnings = [];

  try {
    for (let pageNumber = 1; pageNumber <= parsedPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      pages.push(await extractPage(page, pageNumber));
      if (typeof page.cleanup === 'function') page.cleanup();
    }
  } finally {
    if (typeof doc.destroy === 'function') await doc.destroy();
  }

  if (totalPages > MAX_PAGES_TO_PARSE) {
    warnings.push(`Only the first ${MAX_PAGES_TO_PARSE} pages were parsed from this ${totalPages}-page PDF.`);
  }

  const fullText = buildFullText(pages);
  const extractableChars = pages.reduce((sum, page) => sum + page.charCount, 0);
  const imageCount = pages.reduce((sum, page) => sum + page.imageCount, 0);
  const tableLikePages = pages.filter((page) => page.hasTables).map((page) => page.pageNumber);

  if (imageCount > 0) {
    warnings.push('Images were detected. Text around images was extracted, but OCR for image-only text is not available.');
  }
  if (tableLikePages.length > 0) {
    warnings.push(`Table-like layout detected on page(s): ${tableLikePages.join(', ')}. Columns were preserved with tab spacing where possible.`);
  }

  return {
    totalPages,
    parsedPages,
    fullText,
    pages,
    metadata: {
      extractableChars,
      responseTextChars: fullText.length,
      responseTextTruncated: false,
      imageCount,
      tableLikePages,
      truncated: totalPages > MAX_PAGES_TO_PARSE
    },
    warnings
  };
}

const handler = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Filename');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const buffer = await readPdfBody(req);

    if (!buffer || buffer.length === 0) {
      return res.status(400).json({ error: 'No PDF content provided' });
    }

    const result = limitExtractedText(await parsePdfBuffer(buffer));

    if (result.metadata.extractableChars < MIN_EXTRACTABLE_CHARS) {
      return res.status(422).json({
        error: 'No extractable text found in this PDF.',
        detail: result.metadata.imageCount > 0
          ? 'This looks like a scanned or image-only PDF. OCR is required before quiz generation.'
          : 'The document did not contain enough selectable text for quiz generation.',
        totalPages: result.totalPages,
        parsedPages: result.parsedPages,
        metadata: result.metadata,
        warnings: result.warnings
      });
    }

    return res.status(200).json({
      success: true,
      filename: decodeHeaderValue(req.headers['x-filename'], 'document.pdf'),
      totalPages: result.totalPages,
      parsedPages: result.parsedPages,
      fullText: result.fullText,
      pages: result.pages,
      metadata: result.metadata,
      warnings: result.warnings,
      message: `Successfully extracted ${result.metadata.extractableChars} characters from ${result.parsedPages} page(s).`
    });
  } catch (error) {
    const status = /too large/i.test(error.message) ? 413 : 500;
    if (status === 413) {
      console.warn('PDF upload rejected:', error.message);
    } else {
      console.error('PDF parse error:', error);
    }
    return res.status(status).json({
      error: status === 413 ? 'PDF file is too large' : 'Failed to parse PDF',
      details: error.message
    });
  }
};

module.exports = handler;
module.exports.parsePdfBuffer = parsePdfBuffer;
module.exports.constants = {
  MAX_FILE_BYTES,
  MAX_PAGES_TO_PARSE,
  MAX_RESPONSE_TEXT_CHARS,
  MIN_EXTRACTABLE_CHARS
};
module.exports.readPdfBody = readPdfBody;
module.exports.limitExtractedText = limitExtractedText;
module.exports.config = {
  api: {
    bodyParser: false
  }
};
