// ─── CONSTANTS ───
const BUILDER_STORAGE_KEY = 'pdf_quiz_builder_quizzes';
const BUILDER_SESSION_KEY = 'pdf_quiz_builder_session';
const API_BASE = '/api'; // Vercel serverless path
const MAX_PDF_UPLOAD_BYTES = 4 * 1024 * 1024;

// ─── STATE ───
const state = {
  currentStep: 0,
  pdfFile: null,
  pdfContent: { fullText: '', pages: [], totalPages: 0 },
  questions: [],
  selectedQuestionIndex: null,
  generationAbortController: null,
  config: {
    questionCount: 10,
    difficulty: 'mixed',
    language: 'auto',
    pageRange: '',
    questionTypes: ['mcq', 'true-false', 'fill-blank'],
    context: ''
  }
};

// ─── MODAL API ───
let modalResolver = null;
let modalApi = null;

function initModal() {
  const modal = document.getElementById('app-modal');
  const titleEl = document.getElementById('modal-title');
  const messageEl = document.getElementById('modal-message');
  const cancelBtn = document.getElementById('modal-cancel-btn');
  const confirmBtn = document.getElementById('modal-confirm-btn');
  if (!modal) return null;

  const closeModal = (result) => {
    modal.classList.add('hidden');
    const r = modalResolver;
    modalResolver = null;
    if (r) r(result);
  };

  cancelBtn.addEventListener('click', () => closeModal(false));
  confirmBtn.addEventListener('click', () => closeModal(true));
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(false); });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeModal(false);
  });

  modalApi = {
    async confirm({ title, message, confirmText = '\u0110\u1ed3ng \u00fd', cancelText = 'H\u1ee7y', danger = false }) {
      titleEl.textContent = title;
      messageEl.textContent = message;
      confirmBtn.textContent = confirmText;
      cancelBtn.textContent = cancelText;
      confirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      modal.classList.remove('hidden');
      return new Promise(r => { modalResolver = r; });
    },
    async alert({ title, message }) {
      titleEl.textContent = title;
      messageEl.textContent = message;
      confirmBtn.textContent = '\u0110\u00e3 hi\u1ec3u';
      cancelBtn.textContent = '\u0110\u00f3ng';
      confirmBtn.className = 'btn btn-primary';
      modal.classList.remove('hidden');
      return new Promise(r => { modalResolver = () => r(true); });
    }
  };
}

function getModal() {
  return modalApi || { confirm: async () => false, alert: async () => {} };
}

// ─── WIZARD NAVIGATION ───
function goToStep(stepIndex) {
  state.currentStep = stepIndex;
  document.querySelectorAll('.wizard-content').forEach((el, i) => {
    el.classList.toggle('active', i === stepIndex);
  });
  document.querySelectorAll('.wizard-step').forEach((el, i) => {
    el.classList.toggle('active', i === stepIndex);
    el.classList.toggle('done', i < stepIndex);
  });
  document.querySelectorAll('.wizard-step-connector').forEach((el, i) => {
    el.classList.toggle('done', i < stepIndex);
  });
}

// ─── FILE UPLOAD HANDLING ───
function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function handleFileSelect(file) {
  if (!file || file.type !== 'application/pdf') {
    getModal().alert({ title: 'L\u1ed7i', message: 'Vui l\u00f2ng ch\u1ecdn file PDF.' });
    return;
  }
  if (file.size > MAX_PDF_UPLOAD_BYTES) {
    getModal().alert({ title: 'File qu\u00e1 l\u1edbn', message: 'File PDF t\u1ed1i \u0111a 4MB khi deploy tr\u00ean Vercel.' });
    return;
  }
  state.pdfFile = file;
  document.getElementById('file-name').textContent = file.name;
  document.getElementById('file-size').textContent = formatFileSize(file.size);
  document.getElementById('file-info').style.display = 'flex';
  document.getElementById('upload-zone').classList.add('has-file');
  document.getElementById('upload-next-btn').disabled = false;
}

async function generateQuestions() {
  // Step 1: If PDF was uploaded but not yet parsed, try to parse it via server
  if (state.pdfFile && !state.pdfContent.fullText && state.pdfContent.pages.length === 0) {
    try {
      document.getElementById('loading-text').textContent = 'Đang tải lên và phân tích PDF...';
      document.getElementById('loading-hint').textContent = 'Kết nối đến server Vercel để xử lý PDF';
      goToStep(2);

      const response = await fetch(API_BASE + '/parse-pdf', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/octet-stream',
          'X-Filename': encodeURIComponent(state.pdfFile.name)
        },
        body: state.pdfFile
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Parse failed' }));
        throw new Error(err.error || 'Parse failed');
      }

      const result = await response.json();
      state.pdfContent = {
        fullText: result.fullText,
        pages: result.pages || [],
        totalPages: result.totalPages || 0,
        parsedPages: result.parsedPages || (result.pages || []).length,
        metadata: result.metadata || {},
        warnings: result.warnings || []
      };
    } catch (parseError) {
      console.warn('PDF parse failed (server not available?), using mock:', parseError);
      // Fallback: generate mock questions
      state.questions = generateMockQuestions();
      enterEditor();
      return;
    }
  }

  // Step 2: If we still have no PDF content (no file uploaded), use mock
  if (!state.pdfContent.fullText && state.pdfContent.pages.length === 0) {
    state.questions = generateMockQuestions();
    enterEditor();
    return;
  }

  // Step 3: Call AI model via OpenRouter to generate questions from PDF text
  try {
    document.getElementById('loading-text').textContent = 'AI đang tạo câu hỏi...';
    document.getElementById('loading-hint').textContent = 'Đang gọi Server AI để tạo câu hỏi từ nội dung PDF';
    goToStep(2);

    state.generationAbortController = new AbortController();

    const types = [];
    if (document.getElementById('type-mcq').checked) types.push('mcq');
    if (document.getElementById('type-truefalse').checked) types.push('true-false');
    if (document.getElementById('type-fillblank').checked) types.push('fill-blank');

    const response = await fetch(API_BASE + '/generate-questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullText: state.pdfContent.fullText,
        pages: state.pdfContent.pages,
        totalPages: state.pdfContent.totalPages,
        questionCount: parseInt(document.getElementById('q-count').value) || 10,
        types,
        difficulty: document.getElementById('q-difficulty').value,
        language: document.getElementById('q-language').value,
        pageRange: document.getElementById('q-pages').value || '',
        topicContext: document.getElementById('q-context').value || ''
      }),
      signal: state.generationAbortController.signal
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: 'Generation failed' }));
      throw new Error(err.error || 'Generation failed');
    }

    const result = await response.json();
    state.questions = result.questions || [];
    enterEditor();
  } catch (error) {
    if (error.name === 'AbortError') {
      document.getElementById('loading-text').textContent = 'Đã hủy tạo câu hỏi.';
      return;
    }
    // Fallback to mock on error
    console.warn('AI generation failed, using mock data:', error);
    state.questions = generateMockQuestions();
    enterEditor();
  }
}

// ─── MOCK QUESTION GENERATOR (for dev/demo when server is unavailable) ───
function generateMockQuestions() {
  const count = parseInt(document.getElementById('q-count').value) || 10;
  const types = [];
  if (document.getElementById('type-mcq').checked) types.push('mcq');
  if (document.getElementById('type-truefalse').checked) types.push('true-false');
  if (document.getElementById('type-fillblank').checked) types.push('fill-blank');
  if (types.length === 0) types.push('mcq');

  const questions = [];
  const topics = [
    'c\u1ea5u tr\u00fac t\u1ebf b\u00e0o', 'qu\u00e1 tr\u00ecnh trao \u0111\u1ed5i ch\u1ea5t',
    'h\u1ec7 tu\u1ea7n ho\u00e0n', 'h\u00f4 h\u1ea5p t\u1ebf b\u00e0o',
    'enzyme v\u00e0 x\u00fac t\u00e1c sinh h\u1ecdc', 'c\u01a1 ch\u1ebf di truy\u1ec1n',
    'h\u1ec7 th\u1ea7n kinh trung \u01b0\u01a1ng', 'mi\u1ec5n d\u1ecbch t\u1ef1 nhi\u00ean'
  ];

  for (let i = 0; i < count; i++) {
    const type = types[i % types.length];
    const topic = topics[i % topics.length];
    const id = 'gen-q-' + (i + 1);

    if (type === 'true-false') {
      const tfCorrect = Math.random() > 0.5;
      questions.push({
        id,
        ordinal: i + 1,
        type: 'true-false',
        prompt: `Theo n\u1ed9i dung t\u00e0i li\u1ec7u, ph\u00e1t bi\u1ec3u sau v\u1ec1 ${topic} l\u00e0 \u0111\u00fang hay sai?`,
        options: [
          { key: "A", text: "\u0110\u00fang" },
          { key: "B", text: "Sai" }
        ],
        correctKey: tfCorrect ? "A" : "B",
        explanation: tfCorrect
          ? `Ph\u00e1t bi\u1ec3u tr\u00ean v\u1ec1 ${topic} l\u00e0 ch\u00ednh x\u00e1c.`
          : `Ph\u00e1t bi\u1ec3u tr\u00ean v\u1ec1 ${topic} l\u00e0 kh\u00f4ng ch\u00ednh x\u00e1c.`
      });
    } else if (type === 'fill-blank') {
      const fillAns = ["A", "B", "C", "D"][Math.floor(Math.random() * 4)];
      questions.push({
        id,
        ordinal: i + 1,
        type: 'fill-blank',
        prompt: `... l\u00e0 m\u1ed9t kh\u00e1i ni\u1ec7m quan tr\u1ecdng trong ${topic}.`,
        options: [
          { key: "A", text: "T\u1ebf b\u00e0o" },
          { key: "B", text: "Protein" },
          { key: "C", text: "Enzyme" },
          { key: "D", text: "Gen" }
        ],
        correctKey: fillAns,
        explanation: `\u0110\u00e1p \u00e1n ${fillAns} l\u00e0 ch\u00ednh x\u00e1c d\u1ef1a tr\u00ean n\u1ed9i dung t\u00e0i li\u1ec7u.`
      });
    } else {
      // MCQs with random correct answer
      const correctIdx = Math.floor(Math.random() * 4);
      const keys = ["A", "B", "C", "D"];
      const opts = [
        `\u0110\u00e2y l\u00e0 \u0111\u1ecbnh ngh\u0129a ch\u00ednh x\u00e1c v\u1ec1 ${topic}`,
        `M\u1ed9t kh\u00eda c\u1ea1nh quan tr\u1ecdng c\u1ee7a ${topic}`,
        `\u1ee8ng d\u1ee5ng th\u1ef1c t\u1ebf c\u1ee7a ${topic}`,
        `C\u01a1 ch\u1ebf li\u00ean quan \u0111\u1ebfn ${topic}`
      ];
      questions.push({
        id,
        ordinal: i + 1,
        type: 'mcq',
        prompt: `Theo t\u00e0i li\u1ec7u, ph\u00e1t bi\u1ec3u n\u00e0o sau \u0111\u00e2y \u0111\u00fang v\u1ec1 ${topic}?`,
        options: opts.map((text, idx) => ({ key: keys[idx], text })),
        correctKey: keys[correctIdx],
        explanation: `\u0110\u00e1p \u00e1n ${keys[correctIdx]} l\u00e0 ch\u00ednh x\u00e1c d\u1ef1a tr\u00ean n\u1ed9i dung t\u00e0i li\u1ec7u v\u1ec1 ${topic}.`
      });
    }
  }

  return questions;
}

// ---- EDITOR FUNCTIONS ----

function enterEditor() {
  goToStep(3);
  state.selectedQuestionIndex = null;
  renderPreviewList();
  saveToLocalStorage();
  updateToolbarButtons();
}

function renderPreviewList() {
  const container = document.getElementById('preview-list');
  const countDisplay = document.getElementById('q-count-display');
  countDisplay.textContent = state.questions.length;

  if (state.questions.length === 0) {
    container.innerHTML = '<div class="editor-detail-empty"><span class="empty-icon">📋</span><p>Chưa có câu hỏi nào.</p></div>';
    return;
  }

  const typeLabels = { 'mcq': 'Trắc nghiệm', 'true-false': 'Đúng/Sai', 'fill-blank': 'Điền khuyết' };

  container.innerHTML = state.questions.map((q, i) => `
    <div class="editor-preview-card ${i === state.selectedQuestionIndex ? 'selected' : ''}" data-index="${i}">
      <span class="q-ordinal">${i + 1}</span>
      <div>
        <div class="q-text">${escapeHtml(q.prompt || '')}</div>
        <div class="q-meta">
          <span class="q-type-badge ${q.type || 'mcq'}">${typeLabels[q.type] || q.type}</span>
        </div>
      </div>
      <button class="q-del-btn" data-index="${i}" title="Xóa câu hỏi">&times;</button>
    </div>
  `).join('');

  container.querySelectorAll('.editor-preview-card').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.q-del-btn')) return;
      selectQuestion(parseInt(el.dataset.index));
    });
  });

  container.querySelectorAll('.q-del-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteQuestionWithConfirm(parseInt(btn.dataset.index));
    });
  });

  if (state.selectedQuestionIndex !== null) {
    const selected = container.querySelector('.editor-preview-card.selected');
    if (selected) selected.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function selectQuestion(index) {
  if (state.selectedQuestionIndex !== null && state.selectedQuestionIndex < state.questions.length) {
    saveCurrentQuestion();
  }
  state.selectedQuestionIndex = index;
  renderPreviewList();
  renderDetailForm(state.questions[index]);
}

function renderDetailForm(q) {
  document.getElementById('detail-empty-state').style.display = 'none';
  const form = document.getElementById('detail-form');
  form.style.display = 'block';

  const typeLabels = { 'mcq': 'Trắc nghiệm', 'true-false': 'Đúng/Sai', 'fill-blank': 'Điền khuyết' };

  let optionsHtml = q.options.map((opt, oi) => `
    <div class="detail-option-row">
      <input type="radio" name="correct-answer" value="${opt.key}" ${opt.key === q.correctKey ? 'checked' : ''}>
      <span class="option-key">${opt.key}</span>
      <input type="text" value="${escapeHtml(opt.text)}" data-opt-index="${oi}" class="opt-input">
      ${opt.key === q.correctKey ? '<span class="correct-label">✅ Đáp án</span>' : ''}
    </div>
  `).join('');

  form.innerHTML = `
    <div class="detail-form">
      <div class="detail-form-group">
        <label for="detail-type">Loại câu hỏi</label>
        <select id="detail-type">
          <option value="mcq" ${q.type === 'mcq' ? 'selected' : ''}>Trắc nghiệm</option>
          <option value="true-false" ${q.type === 'true-false' ? 'selected' : ''}>Đúng/Sai</option>
          <option value="fill-blank" ${q.type === 'fill-blank' ? 'selected' : ''}>Điền khuyết</option>
        </select>
      </div>
      <div class="detail-form-group">
        <label for="detail-prompt">Nội dung câu hỏi</label>
        <textarea id="detail-prompt" rows="3">${escapeHtml(q.prompt || '')}</textarea>
      </div>
      <div class="detail-form-group">
        <label>Đáp án (chọn radio để đánh dấu đúng)</label>
        <div class="detail-options-list">${optionsHtml}</div>
      </div>
      <div class="detail-form-group">
        <label for="detail-explanation">Giải thích</label>
        <textarea id="detail-explanation" rows="2">${escapeHtml(q.explanation || '')}</textarea>
      </div>
      <div class="detail-form-actions">
        <button class="btn btn-sm btn-secondary" id="save-question-btn">💾 Lưu câu hỏi</button>
        <button class="btn btn-sm btn-secondary" id="delete-question-btn">🗑 Xóa</button>
      </div>
    </div>
  `;

  document.getElementById('save-question-btn').addEventListener('click', saveCurrentQuestion);
  document.getElementById('delete-question-btn').addEventListener('click', () => {
    if (state.selectedQuestionIndex !== null) deleteQuestionWithConfirm(state.selectedQuestionIndex);
  });

  ['detail-prompt', 'detail-explanation', 'detail-type'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', saveCurrentQuestion);
  });

  form.querySelectorAll('.opt-input').forEach(inp => {
    inp.addEventListener('change', saveCurrentQuestion);
  });
  form.querySelectorAll('input[name="correct-answer"]').forEach(radio => {
    radio.addEventListener('change', saveCurrentQuestion);
  });
}

function saveCurrentQuestion() {
  const idx = state.selectedQuestionIndex;
  if (idx === null || idx >= state.questions.length) return;
  const q = state.questions[idx];
  const form = document.getElementById('detail-form');
  if (!form || form.style.display === 'none') return;

  const typeEl = document.getElementById('detail-type');
  const promptEl = document.getElementById('detail-prompt');
  const explEl = document.getElementById('detail-explanation');
  if (typeEl) q.type = typeEl.value;
  if (promptEl) q.prompt = promptEl.value;
  if (explEl) q.explanation = explEl.value;

  form.querySelectorAll('.opt-input').forEach(inp => {
    const oi = parseInt(inp.dataset.optIndex);
    if (q.options[oi]) q.options[oi].text = inp.value;
  });

  const checkedRadio = form.querySelector('input[name="correct-answer"]:checked');
  if (checkedRadio) q.correctKey = checkedRadio.value;

  renderPreviewList();
  saveToLocalStorage();
}

function addNewQuestion() {
  state.questions.push({
    id: 'gen-q-' + (state.questions.length + 1),
    ordinal: state.questions.length + 1,
    type: 'mcq',
    prompt: 'Câu hỏi mới',
    options: [
      { key: 'A', text: 'Lựa chọn A' },
      { key: 'B', text: 'Lựa chọn B' },
      { key: 'C', text: 'Lựa chọn C' },
      { key: 'D', text: 'Lựa chọn D' }
    ],
    correctKey: 'A',
    explanation: ''
  });
  renderPreviewList();
  selectQuestion(state.questions.length - 1);
  saveToLocalStorage();
}

function deleteQuestion(index) {
  saveCurrentQuestion();
  state.questions.splice(index, 1);
  state.questions.forEach((q, i) => q.ordinal = i + 1);
  if (state.selectedQuestionIndex === index) {
    state.selectedQuestionIndex = null;
    document.getElementById('detail-empty-state').style.display = 'block';
    document.getElementById('detail-form').style.display = 'none';
  } else if (state.selectedQuestionIndex > index) {
    state.selectedQuestionIndex--;
  }
  renderPreviewList();
  saveToLocalStorage();
}

async function deleteQuestionWithConfirm(index) {
  const confirmed = await getModal().confirm({
    title: 'Xóa câu hỏi',
    message: 'Bạn có chắc muốn xóa câu hỏi này?',
    confirmText: 'Xóa',
    danger: true
  });
  if (confirmed) deleteQuestion(index);
}

// ---- SAVE / LOAD ----

function saveToLocalStorage() {
  try {
    const data = {
      id: 'builder-' + Date.now(),
      title: state.pdfFile ? 'Bộ đề: ' + state.pdfFile.name : 'Bộ đề từ PDF',
      sourcePdf: state.pdfFile ? state.pdfFile.name : '',
      generatedAt: Date.now(),
      questions: state.questions,
      config: state.config
    };
    localStorage.setItem(BUILDER_SESSION_KEY, JSON.stringify(data));
  } catch (e) { console.warn('Save failed:', e); }
}

function loadSession() {
  try {
    const saved = localStorage.getItem(BUILDER_SESSION_KEY);
    if (saved) {
      const data = JSON.parse(saved);
      if (data.questions && data.questions.length > 0) {
        state.questions = data.questions;
        return data;
      }
    }
  } catch (e) { /* ignore */ }
  return null;
}

function persistQuiz() {
  try {
    const quizzes = JSON.parse(localStorage.getItem(BUILDER_STORAGE_KEY) || '[]');
    const session = JSON.parse(localStorage.getItem(BUILDER_SESSION_KEY) || '{}');
    if (session.questions && session.questions.length > 0) {
      const existingIdx = quizzes.findIndex(q => q.id === session.id);
      if (existingIdx >= 0) quizzes[existingIdx] = session;
      else quizzes.push(session);
      localStorage.setItem(BUILDER_STORAGE_KEY, JSON.stringify(quizzes));
    }
  } catch (e) { console.warn('Persist failed:', e); }
}

function loadSavedQuizzes() {
  const container = document.getElementById('saved-quiz-list');
  if (!container) return;
  try {
    const quizzes = JSON.parse(localStorage.getItem(BUILDER_STORAGE_KEY) || '[]');
    if (quizzes.length === 0) {
      container.innerHTML = '<p style="color: var(--muted); text-align: center; padding: 20px; font-style: italic;">Chưa có bộ đề nào. Tạo bộ đề đầu tiên bằng cách tải lên PDF!</p>';
      return;
    }
    container.innerHTML = quizzes.map(q => `
      <div class="quiz-list-item">
        <div class="ql-info">
          <div class="ql-title">${escapeHtml(q.title || 'Bộ đề không tên')}</div>
          <div class="ql-meta">
            <span>📝 ${q.questions ? q.questions.length : 0} câu</span>
            <span>📅 ${new Date(q.generatedAt || Date.now()).toLocaleDateString('vi-VN')}</span>
            ${q.sourcePdf ? `<span>📄 ${escapeHtml(q.sourcePdf)}</span>` : ''}
          </div>
        </div>
        <div class="ql-actions">
          <button class="btn btn-sm btn-secondary load-quiz-btn" data-id="${escapeHtml(q.id)}">Mở</button>
          <button class="btn btn-sm btn-success take-saved-quiz-btn" data-id="${escapeHtml(q.id)}">▶ Làm bài</button>
          <button class="btn btn-sm btn-ghost delete-quiz-btn" data-id="${escapeHtml(q.id)}">&times;</button>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('.load-quiz-btn').forEach(btn => {
      btn.addEventListener('click', () => loadQuizIntoEditor(btn.dataset.id));
    });
    container.querySelectorAll('.take-saved-quiz-btn').forEach(btn => {
      btn.addEventListener('click', () => takeSavedQuiz(btn.dataset.id));
    });
    container.querySelectorAll('.delete-quiz-btn').forEach(btn => {
      btn.addEventListener('click', () => deleteSavedQuiz(btn.dataset.id));
    });
  } catch (e) { console.warn('Load quizzes failed:', e); }
}

function loadQuizIntoEditor(id) {
  try {
    const quizzes = JSON.parse(localStorage.getItem(BUILDER_STORAGE_KEY) || '[]');
    const quiz = quizzes.find(q => q.id === id);
    if (quiz) {
      state.questions = quiz.questions || [];
      state.pdfFile = null;
      enterEditor();
    }
  } catch (e) { console.warn('Load quiz failed:', e); }
}

function takeSavedQuiz(id) {
  try {
    const quizzes = JSON.parse(localStorage.getItem(BUILDER_STORAGE_KEY) || '[]');
    const quiz = quizzes.find(q => q.id === id);
    if (quiz) takeQuiz(quiz);
  } catch (e) { console.warn('Take quiz failed:', e); }
}

function deleteSavedQuiz(id) {
  try {
    let quizzes = JSON.parse(localStorage.getItem(BUILDER_STORAGE_KEY) || '[]');
    quizzes = quizzes.filter(q => q.id !== id);
    localStorage.setItem(BUILDER_STORAGE_KEY, JSON.stringify(quizzes));
    loadSavedQuizzes();
  } catch (e) { console.warn('Delete quiz failed:', e); }
}

// ---- DOWNLOAD ----

function downloadJson() {
  const data = {
    id: 'generated-' + Date.now(),
    title: state.pdfFile ? 'Generated Quiz: ' + state.pdfFile.name : 'Generated Quiz',
    type: 'ai-generated',
    generatedAt: Date.now(),
    sourcePdf: state.pdfFile ? state.pdfFile.name : '',
    config: state.config,
    questions: state.questions
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (state.pdfFile ? state.pdfFile.name.replace('.pdf', '') : 'quiz') + '-questions.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---- TAKE QUIZ ----

function takeQuiz(quizData) {
  try {
    sessionStorage.setItem('pdf_quiz_player_data', JSON.stringify({
      title: (quizData && quizData.title) || (state.pdfFile ? state.pdfFile.name : 'Bộ đề từ PDF'),
      questions: (quizData && quizData.questions) || state.questions,
      sourcePdf: (quizData && quizData.sourcePdf) || (state.pdfFile ? state.pdfFile.name : '')
    }));
    window.location.href = 'quiz-player.html';
  } catch (e) { console.warn('Start quiz failed:', e); }
}

// ---- UTILITY ----

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function updateToolbarButtons() {
  const hasQuestions = state.questions.length > 0;
  document.getElementById('download-json-btn').style.display = hasQuestions ? '' : 'none';
  document.getElementById('take-quiz-btn').style.display = hasQuestions ? '' : 'none';
  document.getElementById('regenerate-all-btn').style.display = hasQuestions ? '' : 'none';
}

// ---- INIT ----

document.addEventListener('DOMContentLoaded', async () => {
  initModal();
  const uploadZone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('pdf-input');

  uploadZone.addEventListener('click', () => fileInput.click());
  uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('drag-over');
    handleFileSelect(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => handleFileSelect(fileInput.files[0]));

  document.getElementById('upload-next-btn').addEventListener('click', () => goToStep(1));
  document.getElementById('config-back-btn').addEventListener('click', () => goToStep(0));
  document.getElementById('config-generate-btn').addEventListener('click', async () => { await generateQuestions(); });

  document.getElementById('generate-cancel-btn').addEventListener('click', () => {
    if (state.generationAbortController) state.generationAbortController.abort();
    goToStep(1);
  });

  document.getElementById('editor-back-btn').addEventListener('click', () => { persistQuiz(); goToStep(1); });
  document.getElementById('add-question-btn').addEventListener('click', addNewQuestion);
  document.getElementById('download-json-btn').addEventListener('click', downloadJson);
  document.getElementById('take-quiz-btn').addEventListener('click', () => takeQuiz(null));
  document.getElementById('editor-take-quiz-btn').addEventListener('click', () => { persistQuiz(); takeQuiz(null); });

  document.getElementById('regenerate-all-btn').addEventListener('click', async () => {
    const confirmed = await getModal().confirm({
      title: 'Tạo lại tất cả',
      message: 'Thao tác này sẽ xóa tất cả câu hỏi hiện tại và tạo lại. Bạn có chắc?',
      confirmText: 'Tạo lại',
      danger: true
    });
    if (!confirmed) return;
    state.questions = [];
    await generateQuestions();
  });

  loadSavedQuizzes();

  const session = loadSession();
  if (session && session.questions && session.questions.length > 0) {
    const resume = await getModal().confirm({
      title: 'Khôi phục phiên làm việc',
      message: 'Bạn có phiên làm việc trước đó với ' + session.questions.length + ' câu hỏi. Bạn có muốn tiếp tục?',
      confirmText: 'Tiếp tục',
      cancelText: 'Bắt đầu lại'
    });
    if (resume) enterEditor();
    else localStorage.removeItem(BUILDER_SESSION_KEY);
  }
});
