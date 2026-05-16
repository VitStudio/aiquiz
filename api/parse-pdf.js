const pdfParse = require('pdf-parse');

// Simple in-memory cache (in production, use Vercel KV or similar)
const pdfCache = new Map();

module.exports = async (req, res) => {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const buffer = req.body;
    if (!buffer || buffer.length === 0) {
      return res.status(400).json({ error: 'No PDF file provided' });
    }

    if (buffer.length > 20 * 1024 * 1024) {
      return res.status(400).json({ error: 'File too large. Maximum size is 20MB.' });
    }

    const data = await pdfParse(buffer);
    
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Split text into pages
    const pages = data.text
      .split(/\f/)
      .filter(page => page.trim().length > 0)
      .map((text, index) => ({
        pageNumber: index + 1,
        text: text.trim()
      }));

    // Cache the extracted content
    pdfCache.set(sessionId, {
      filename: req.headers['x-filename'] || 'document.pdf',
      pages,
      totalPages: data.numpages || pages.length,
      fullText: data.text
    });

    // Clean old cache entries (keep last 50)
    if (pdfCache.size > 50) {
      const oldestKey = pdfCache.keys().next().value;
      pdfCache.delete(oldestKey);
    }

    return res.status(200).json({
      success: true,
      sessionId,
      filename: req.headers['x-filename'] || 'document.pdf',
      totalPages: data.numpages || pages.length,
      textLength: data.text.length,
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

// Export cache for use by other functions
module.exports.pdfCache = pdfCache;
