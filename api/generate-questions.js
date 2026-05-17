// ─── POST /api/generate-questions ───
// Vercel serverless function that uses OpenRouter to generate quiz questions from extracted PDF text
// Accepts JSON: { fullText, pages[], questionCount, types[], difficulty, language, pageRange, topicContext }

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'openai/gpt-4o';
const MAX_SOURCE_CHARS = 120000;
const MAX_SOURCE_PAGES = 50;

function getOpenRouterReferer() {
  if (!process.env.VERCEL_URL) return 'https://quiz-builder.vercel.app';
  if (/^https?:\/\//.test(process.env.VERCEL_URL)) return process.env.VERCEL_URL;
  return `https://${process.env.VERCEL_URL}`;
}

function parseRequestBody(body) {
  if (Buffer.isBuffer(body)) return JSON.parse(body.toString('utf8') || '{}');
  if (typeof body === 'string') return JSON.parse(body || '{}');
  return body || {};
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = parseRequestBody(req.body);
    const { 
      fullText, 
      pages = [], 
      questionCount = 10, 
      types = ['mcq', 'true-false'], 
      difficulty = 'mixed', 
      language = 'auto', 
      pageRange = '', 
      topicContext = '' 
    } = body;

    if (!fullText && pages.length === 0) {
      return res.status(400).json({ error: 'Source text is required' });
    }

    let selectedPages = Array.isArray(pages) ? pages.slice(0, MAX_SOURCE_PAGES) : [];
    let textContent = selectedPages.length > 0
      ? selectedPages
          .filter(p => p && p.text)
          .map(p => `--- Page ${p.pageNumber || '?'} ---\n${p.text}`)
          .join('\n\n')
      : (fullText || '');

    // Apply page range filter if specified
    if (pageRange && selectedPages.length > 0) {
      const match = pageRange.match(/^(\d+)\s*-\s*(\d+)$/);
      if (match) {
        const start = parseInt(match[1]);
        const end = parseInt(match[2]);
        textContent = selectedPages
          .filter(p => p.pageNumber >= start && p.pageNumber <= end)
          .slice(0, MAX_SOURCE_PAGES)
          .map(p => p.text)
          .join('\n\n');
      }
    }

    // Truncate if too long (safe limit for context window)
    if (textContent.length > MAX_SOURCE_CHARS) {
      textContent = textContent.slice(0, MAX_SOURCE_CHARS) + '\n\n[...truncated]';
    }

    // Build the prompt for OpenRouter
    const typeDescriptions = {
      'mcq': 'Multiple choice (4 options, A-D, single correct answer)',
      'true-false': 'True/False statement',
      'fill-blank': 'Fill-in-the-blank style (4 options, A-D, single correct answer)'
    };
    const selectedTypes = types.map(t => typeDescriptions[t] || t).join(', ');

    const difficultyDesc = {
      'easy': 'Easy (basic recall, straightforward)',
      'medium': 'Medium (requires understanding)',
      'hard': 'Hard (application/analysis level)',
      'mixed': 'Mix of all difficulty levels'
    };

    const langInstruction = language === 'vi'
      ? 'Generate ALL questions in Vietnamese.'
      : language === 'en'
        ? 'Generate ALL questions in English.'
        : 'Generate questions in the same language as the source text.';

    const contextInstruction = topicContext
      ? `Additional focus: ${topicContext}`
      : '';

    const prompt = `You are an expert quiz generator for medical/educational content.

Generate exactly ${questionCount} quiz questions based on the following text.

Question types to use: ${selectedTypes}
Difficulty level: ${difficultyDesc[difficulty] || 'Mixed'}
${langInstruction}
${contextInstruction}

For each question, provide:
- "type": "mcq", "true-false", or "fill-blank"
- "prompt": The question text
- "options": Array of { "key": "A|B|C|D", "text": "option text" }
- "correctKey": The key of the correct option
- "explanation": Brief explanation of the correct answer

IMPORTANT FORMAT RULES:
- True/False questions MUST have exactly 2 options: A: "True", B: "False"
- MCQ questions MUST have exactly 4 options (A, B, C, D)
- Fill-in-blank questions MUST have exactly 4 options (A, B, C, D) with the blank indicated by "..." in the prompt
- The correctKey must match one of the option keys exactly
- Make questions that test understanding, not just memorization
- Ensure factual accuracy based ONLY on the provided text

SOURCE TEXT:
${textContent}

Return ONLY valid JSON in this exact structure:
{
  "questions": [
    {
      "type": "mcq",
      "prompt": "Question text",
      "options": [
        { "key": "A", "text": "Option A" },
        { "key": "B", "text": "Option B" },
        { "key": "C", "text": "Option C" },
        { "key": "D", "text": "Option D" }
      ],
      "correctKey": "B",
      "explanation": "Explanation text"
    }
  ]
}`;

    if (!OPENROUTER_API_KEY) {
      console.warn('OPENROUTER_API_KEY not configured');
      return res.status(503).json({ 
        error: 'AI service not configured',
        detail: 'OPENROUTER_API_KEY environment variable is not set. Please configure it in Vercel dashboard.',
        questions: []
      });
    }

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
        'HTTP-Referer': getOpenRouterReferer(),
        'X-Title': 'PDF Quiz Builder'
      },
      body: JSON.stringify({
        model: OPENROUTER_MODEL,
        messages: [
          { role: 'system', content: 'You are a precise JSON generator. Always return valid JSON without markdown formatting.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.7,
        max_tokens: 16384,
        response_format: { type: 'json_object' }
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('OpenRouter API error:', response.status, errorText);
      return res.status(502).json({ error: `OpenRouter API error: ${response.status}` });
    }

    const data = await response.json();
    let generatedText = data.choices?.[0]?.message?.content;

    if (!generatedText) {
      return res.status(502).json({ error: 'Empty response from AI' });
    }

    // Parse JSON from response
    let parsed;
    try {
      parsed = JSON.parse(generatedText);
    } catch {
      const jsonMatch = generatedText.match(/```json?\s*([\s\S]*?)\`\`\`/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[1]);
      } else {
        throw new Error('Could not parse AI response as JSON');
      }
    }

    const questions = (parsed.questions || []).map((q, i) => ({
      id: `gen-q-${i + 1}`,
      ordinal: i + 1,
      type: q.type || 'mcq',
      prompt: q.prompt || '',
      options: q.options || [],
      correctKey: q.correctKey || '',
      explanation: q.explanation || ''
    }));

    if (questions.length === 0) {
      return res.status(502).json({ error: 'No questions were generated' });
    }

    return res.status(200).json({
      questions,
      generatedAt: Date.now(),
      model: OPENROUTER_MODEL
    });

  } catch (error) {
    console.error('Generate questions error:', error);
    return res.status(500).json({ error: error.message || 'Internal server error' });
  }
};
module.exports.getOpenRouterReferer = getOpenRouterReferer;
module.exports.parseRequestBody = parseRequestBody;
