const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function escapePdfText(text) {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function makeObject(id, body) {
  return `${id} 0 obj\n${body}\nendobj\n`;
}

function makeStreamObject(id, content) {
  return makeObject(id, `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
}

function buildPdf(text) {
  const objects = [];
  objects[1] = makeObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objects[2] = makeObject(2, '<< /Type /Pages /Kids [5 0 R] /Count 1 >>');
  objects[3] = makeObject(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects[4] = makeStreamObject(4, `BT /F1 12 Tf 72 742 Td (${escapePdfText(text)}) Tj ET`);
  objects[5] = makeObject(
    5,
    [
      '<< /Type /Page',
      '/Parent 2 0 R',
      '/MediaBox [0 0 612 792]',
      '/Resources << /Font << /F1 3 0 R >> >>',
      '/Contents 4 0 R',
      '>>'
    ].join('\n')
  );

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id <= 5; id += 1) {
    offsets[id] = Buffer.byteLength(pdf);
    pdf += objects[id];
  }

  const xrefOffset = Buffer.byteLength(pdf);
  pdf += 'xref\n0 6\n0000000000 65535 f \n';
  for (let id = 1; id <= 5; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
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

const root = path.join(__dirname, '..');
const vercelConfig = readJson(path.join(root, 'vercel.json'));
const rootPackage = readJson(path.join(root, 'package.json'));
const apiPackage = readJson(path.join(root, 'api', 'package.json'));
const parsePdf = require('../api/parse-pdf');
const generateQuestions = require('../api/generate-questions');
const quizBuilderJs = readText(path.join(root, 'quiz-builder.js'));
const quizBuilderHtml = readText(path.join(root, 'quiz-builder.html'));
const spec = readText(path.join(root, 'pdf-quiz-builder-spec.md'));
const vercelIgnore = readText(path.join(root, '.vercelignore'));
const readme = readText(path.join(root, 'README.md'));

async function verifyParsePdfUploadPath() {
  const text = 'Deploy readiness octet stream parse text';
  const filename = 'ki\u1ec3m-tra.pdf';
  const req = Readable.from([buildPdf(text)]);
  req.method = 'POST';
  req.headers = {
    'content-type': 'application/octet-stream',
    'x-filename': encodeURIComponent(filename)
  };

  const res = mockResponse();
  await parsePdf(req, res);

  assert(res.statusCode === 200, `octet-stream parse status ${res.statusCode}`);
  assert(res.body.filename === filename, 'Unicode filename should round-trip through X-Filename');
  assert(res.body.fullText.includes(text), 'octet-stream parse should extract PDF text');
}

async function run() {
  assert(!vercelConfig.builds, 'vercel.json must not include legacy builds with functions');
  assert(!vercelConfig.rewrites, 'vercel.json should not rewrite /api to itself');
  assert(vercelConfig.framework === null, 'vercel.json must force the Other/static project preset');
  assert(vercelConfig.buildCommand === null, 'vercel.json must disable framework build commands');
  assert(vercelConfig.outputDirectory === '.', 'vercel.json must serve root static files');
  assert(vercelConfig.functions, 'vercel.json must configure functions');
  assert(vercelConfig.functions['api/parse-pdf.js'], 'parse-pdf function config is missing');
  assert(vercelConfig.functions['api/generate-questions.js'], 'generate-questions function config is missing');
  assert(vercelConfig.functions['api/parse-pdf.js'].maxDuration <= 60, 'parse-pdf maxDuration must fit Vercel Hobby limits without Fluid Compute');
  assert(vercelConfig.functions['api/generate-questions.js'].maxDuration <= 60, 'generate-questions maxDuration must fit Vercel Hobby limits without Fluid Compute');

  assert(rootPackage.dependencies && rootPackage.dependencies['pdf-parse'], 'root package.json must include pdf-parse');
  assert(apiPackage.dependencies && apiPackage.dependencies['pdf-parse'], 'api/package.json must include pdf-parse');
  assert(parsePdf.constants.MAX_FILE_BYTES === 4 * 1024 * 1024, 'parse-pdf upload cap must be 4MB');
  assert(parsePdf.constants.MAX_RESPONSE_TEXT_CHARS === 120000, 'parse-pdf response text cap must be 120000 chars');

  const previousVercelUrl = process.env.VERCEL_URL;
  process.env.VERCEL_URL = 'example.vercel.app';
  assert(generateQuestions.getOpenRouterReferer() === 'https://example.vercel.app', 'OpenRouter referer must add https:// to VERCEL_URL');
  process.env.VERCEL_URL = 'https://custom.example';
  assert(generateQuestions.getOpenRouterReferer() === 'https://custom.example', 'OpenRouter referer must keep explicit URLs');
  if (previousVercelUrl === undefined) delete process.env.VERCEL_URL;
  else process.env.VERCEL_URL = previousVercelUrl;
  assert(generateQuestions.parseRequestBody(Buffer.from('{"fullText":"buffer body"}')).fullText === 'buffer body', 'generate-questions must parse Buffer request bodies');
  assert(generateQuestions.parseRequestBody('{"fullText":"string body"}').fullText === 'string body', 'generate-questions must parse string request bodies');

  assert(quizBuilderJs.includes('MAX_PDF_UPLOAD_BYTES = 4 * 1024 * 1024'), 'browser upload cap must be 4MB');
  assert(quizBuilderJs.includes("'Content-Type': 'application/octet-stream'"), 'PDF upload must use application/octet-stream');
  assert(quizBuilderHtml.includes('4MB'), 'quiz-builder UI must disclose the 4MB Vercel upload limit');
  assert(spec.includes('4MB on Vercel'), 'spec must document the 4MB Vercel upload limit');
  assert(spec.includes('120,000 characters'), 'spec must document the response text cap');
  assert(readme.includes('Vercel installs from the project root'), 'README must explain root package dependency ownership');
  assert(vercelIgnore.includes('.env.local'), '.vercelignore must exclude local env files');
  assert(vercelIgnore.includes('node_modules'), '.vercelignore must exclude root node_modules');
  assert(vercelIgnore.includes('api/node_modules'), '.vercelignore must exclude api/node_modules');

  await verifyParsePdfUploadPath();

  console.log(JSON.stringify({
    ok: true,
    vercelConfig: {
    hasFunctions: true,
    hasBuilds: false,
    hasRewrites: false,
    framework: vercelConfig.framework,
    buildCommand: vercelConfig.buildCommand,
    outputDirectory: vercelConfig.outputDirectory,
    maxDurationSeconds: {
        parsePdf: vercelConfig.functions['api/parse-pdf.js'].maxDuration,
        generateQuestions: vercelConfig.functions['api/generate-questions.js'].maxDuration
      }
    },
    limits: {
      maxPdfUploadMb: parsePdf.constants.MAX_FILE_BYTES / 1024 / 1024,
      maxResponseTextChars: parsePdf.constants.MAX_RESPONSE_TEXT_CHARS
    },
    dependencies: {
      rootPdfParse: rootPackage.dependencies['pdf-parse'],
      apiPdfParse: apiPackage.dependencies['pdf-parse']
    },
    openRouterReferer: 'https://example.vercel.app',
    generateRequestBody: ['object', 'string', 'buffer'],
    ignoredArtifacts: ['.env.local', 'node_modules', 'api/node_modules'],
    parseUploadPath: {
      contentType: 'application/octet-stream',
      unicodeFilename: true,
      extractsText: true
    }
  }, null, 2));
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
