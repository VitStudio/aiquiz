const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const API_DIR = path.join(__dirname, 'api');
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  content.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const [key, ...valueParts] = trimmed.split('=');
      const value = valueParts.join('=').trim();
      if (key && !process.env[key.trim()]) {
        process.env[key.trim()] = value;
      }
    }
  });
}

loadEnvFile(path.join(ROOT_DIR, '.env.local'));

function log(message, type = 'info') {
  const timestamp = new Date().toISOString();
  const prefix = type === 'error' ? '❌' : type === 'warn' ? '⚠️' : 'ℹ️';
  console.log(`[${timestamp}] ${prefix} ${message}`);
}

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  
  fs.readFile(filePath, (err, data) => {
    if (err) {
      log(`Static file not found: ${filePath}`, 'warn');
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

function createMockResponse(res) {
  return {
    _statusCode: 200,
    _headers: {},
    _ended: false,
    setHeader(key, value) {
      this._headers[key] = value;
      log(`  Set header: ${key} = ${value}`);
    },
    status(code) {
      this._statusCode = code;
      log(`  Status: ${code}`);
      return this;
    },
    json(data) {
      if (this._ended) return;
      this._ended = true;
      this._headers['Content-Type'] = 'application/json';

      const responseStr = JSON.stringify(data);
      log(`  Response (${this._statusCode}): ${responseStr.substring(0, 200)}${responseStr.length > 200 ? '...' : ''}`);

      res.writeHead(this._statusCode, this._headers);
      res.end(responseStr);
    },
    end(data) {
      if (this._ended) return;
      this._ended = true;
      const preview = typeof data === 'string' ? data.substring(0, 200) : '';
      log(`  Response (${this._statusCode}): ${preview}`);
      res.writeHead(this._statusCode, this._headers);
      res.end(data || '');
    }
  };
}

function callApiHandler(handlerPath, req, res) {
  const handler = require(handlerPath);

  if (handler.config && handler.config.api && handler.config.api.bodyParser === false) {
    log(`API Request: ${req.method} ${req.url}`);
    log(`Calling raw-body handler: ${path.basename(handlerPath)}`);
    const mockRes = createMockResponse(res);
    try {
      handler(req, mockRes);
    } catch (error) {
      log(`Handler error: ${error.message}`, 'error');
      log(error.stack);
      if (!mockRes._ended) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    }
    return;
  }

  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    log(`API Request: ${req.method} ${req.url}`);
    log(`Request body length: ${body.length} bytes`);

    const mockRes = createMockResponse(res);
    
    let parsedBody = {};
    try {
      parsedBody = body ? JSON.parse(body) : {};
    } catch (parseError) {
      log(`Failed to parse request body: ${parseError.message}`, 'error');
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
      return;
    }
    
    const mockReq = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: parsedBody
    };
    
    try {
      log(`Calling handler: ${path.basename(handlerPath)}`);
      log(`  OPENROUTER_API_KEY: ${process.env.OPENROUTER_API_KEY ? 'SET (length: ' + process.env.OPENROUTER_API_KEY.length + ')' : 'NOT SET'}`);
      log(`  OPENROUTER_MODEL: ${process.env.OPENROUTER_MODEL || 'default'}`);
      
      handler(mockReq, mockRes);
    } catch (error) {
      log(`Handler error: ${error.message}`, 'error');
      log(error.stack);
      if (!mockRes._ended) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    }
  });
  
  req.on('error', (error) => {
    log(`Request error: ${error.message}`, 'error');
  });
}

function addCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Filename');
}

const server = http.createServer((req, res) => {
  addCorsHeaders(res);
  
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  
  log(`Incoming: ${req.method} ${pathname}`);
  
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  
  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', model: process.env.OPENROUTER_MODEL, timestamp: Date.now() }));
    return;
  }
  
  if (pathname.startsWith('/api/')) {
    const handlerName = pathname.replace('/api/', '').split('?')[0];
    const handlerPath = path.join(API_DIR, handlerName + '.js');
    
    if (fs.existsSync(handlerPath)) {
      try {
        delete require.cache[require.resolve(handlerPath)];
        callApiHandler(handlerPath, req, res);
      } catch (error) {
        log(`API Error: ${error.message}`, 'error');
        log(error.stack);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    } else {
      log(`API endpoint not found: ${handlerName}`, 'warn');
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'API endpoint not found' }));
    }
  } else {
    let filePath = pathname === '/' ? path.join(ROOT_DIR, 'index.html') : path.join(ROOT_DIR, pathname);
    log(`Serving static: ${filePath}`);
    serveStaticFile(res, filePath);
  }
  
  res.on('finish', () => {
    log(`Response completed: ${res.statusCode}`);
  });
  
  res.on('error', (error) => {
    log(`Response error: ${error.message}`, 'error');
  });
});

server.listen(PORT, () => {
  log('='.repeat(60));
  log(`Server running at http://localhost:${PORT}`);
  log(`API routes available at http://localhost:${PORT}/api/*`);
  log(`OpenRouter model: ${process.env.OPENROUTER_MODEL || 'not set'}`);
  log(`OPENROUTER_API_KEY: ${process.env.OPENROUTER_API_KEY ? 'SET' : 'NOT SET'}`);
  log('='.repeat(60));
});

process.on('uncaughtException', (error) => {
  log(`Uncaught Exception: ${error.message}`, 'error');
  log(error.stack);
});

process.on('unhandledRejection', (reason, promise) => {
  log(`Unhandled Rejection at: ${promise}`, 'error');
  log(`Reason: ${reason}`);
});
