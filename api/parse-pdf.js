const pdfParse = require('pdf-parse');

// Helper to read stream into buffer
function readStream(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', (err) => reject(err));
  });
}

const handler = async (req, res) => {
  // Enable CORS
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
    const buffer = await readStream(req);

    if (!buffer || buffer.length === 0) {
      return res.status(400).json({ error: 'No PDF content provided' });
    }

    const data = await pdfParse(buffer);
    
    // Split text into pages for easier filtering later
    const pages = data.text
      .split(/\f/)
      .map((text, index) => ({
        pageNumber: index + 1,
        text: text.trim()
      }))
      .filter(page => page.text.length > 0);

    return res.status(200).json({
      success: true,
      filename: req.headers['x-filename'] || 'document.pdf',
      totalPages: data.numpages || pages.length,
      fullText: data.text,
      pages,
      message: `Successfully extracted ${pages.length} pages from PDF.`
    });
  } catch (error) {
    console.error('PDF parse error:', error);
    return res.status(500).json({
      error: 'Failed to parse PDF',
      details: error.message
    });
  }
};

module.exports = handler;
module.exports.config = {
  api: {
    bodyParser: false,
  },
};
