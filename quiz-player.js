// ---- QUIZ PLAYER ----
const PLAYER_STORAGE_KEY = 'pdf_quiz_player_data';
const PLAYER_RESULTS_KEY = 'pdf_quiz_player_results';

const playerState = {
  questions: [],
  currentIndex: 0,
  answers: {},
  isReviewMode: false,
  isCompleted: false,
  title: '',
  sourcePdf: '',
  wrongOnly: false,
  wrongQuestions: [],
  timerInterval: null,
  seconds: 0
};

function getPlayerData() {
  try {
    const data = sessionStorage.getItem(PLAYER_STORAGE_KEY);
    if (data) return JSON.parse(data);
  } catch (e) {}
  return null;
}

function initPlayer() {
  const data = getPlayerData();
  if (!data || !data.questions || data.questions.length === 0) {
    document.getElementById('quiz-player-area').innerHTML =
      '<div class="panel" style="text-align:center;padding:48px;"><p style="color:var(--muted);">Không có dữ liệu bài kiểm tra. Hãy tạo bộ đề trước.</p>' +
      '<div class="action-row center" style="margin-top:16px;"><a href="quiz-builder.html" class="btn btn-primary">Về trình soạn</a></div></div>';
    return;
  }

  playerState.questions = data.questions;
  playerState.title = data.title || 'Bộ đề';
  playerState.sourcePdf = data.sourcePdf || '';

  document.getElementById('player-title').textContent = playerState.title;
  document.getElementById('player-source').textContent = playerState.sourcePdf ? 'Nguồn: ' + playerState.sourcePdf : '';

  renderQuestion();
  renderNavPills();
  updateProgress();
  startTimer();
}

function renderQuestion() {
  const q = playerState.questions[playerState.currentIndex];
  if (!q) return;

  document.getElementById('q-number').textContent = 'Câu ' + (playerState.currentIndex + 1) + '/' + playerState.questions.length;

  const typeLabels = { 'mcq': 'Trắc nghiệm', 'true-false': 'Đúng/Sai', 'fill-blank': 'Điền khuyết' };
  const typeEl = document.getElementById('q-type');
  typeEl.textContent = typeLabels[q.type] || q.type;
  typeEl.className = 'q-type ' + (q.type || 'mcq');

  document.getElementById('q-prompt').textContent = q.prompt || '';

  const selectedKey = playerState.answers[playerState.currentIndex];
  const showResult = playerState.isReviewMode || (selectedKey !== undefined && !playerState.wrongOnly);

  const optionsContainer = document.getElementById('q-options');
  optionsContainer.innerHTML = (q.options || []).map(opt => {
    let cls = 'player-option';
    let correctLabel = '';

    if (showResult) {
      if (opt.key === q.correctKey) {
        cls += ' correct';
        correctLabel = ' ✓';
      } else if (opt.key === selectedKey && opt.key !== q.correctKey) {
        cls += ' wrong';
        correctLabel = ' ✗';
      }
    } else if (opt.key === selectedKey) {
      cls += ' selected';
    }

    return '<div class="' + cls + '" data-key="' + opt.key + '">\n      <span class="opt-key">' + opt.key + '</span>\n      <span class="opt-text">' + escapeHtmlPlayer(opt.text) + correctLabel + '</span>\n    </div>';
  }).join('');

  if (!showResult) {
    optionsContainer.querySelectorAll('.player-option').forEach(el => {
      el.addEventListener('click', function() {
        playerState.answers[playerState.currentIndex] = this.dataset.key;
        renderQuestion();
        renderNavPills();
        updateProgress();
      });
    });
  }

  const explEl = document.getElementById('q-explanation');
  if (showResult && q.explanation) {
    document.getElementById('explanation-text').textContent = q.explanation;
    explEl.classList.add('show');
  } else {
    explEl.classList.remove('show');
  }

  updateNavButtons();
}

function renderNavPills() {
  const container = document.getElementById('nav-pills');
  container.innerHTML = playerState.questions.map(function(q, i) {
    let cls = 'nav-pill';
    if (i === playerState.currentIndex) cls += ' active';
    if (i in playerState.answers) cls += ' answered';
    if (playerState.isReviewMode) {
      if (playerState.answers[i] === q.correctKey) cls += ' correct-answer';
      else if (i in playerState.answers && playerState.answers[i] !== q.correctKey) cls += ' wrong-answer';
    }
    return '<div class="' + cls + '" data-index="' + i + '">' + (i + 1) + '</div>';
  }).join('');

  container.querySelectorAll('.nav-pill').forEach(function(el) {
    el.addEventListener('click', function() {
      playerState.currentIndex = parseInt(this.dataset.index);
      renderQuestion();
      renderNavPills();
    });
  });
}

function updateProgress() {
  const total = playerState.questions.length;
  const answered = Object.keys(playerState.answers).length;
  const pct = total > 0 ? (answered / total) * 100 : 0;
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('progress-text').textContent = answered + '/' + total;
}

function updateNavButtons() {
  document.getElementById('prev-btn').style.display = playerState.currentIndex > 0 ? '' : 'none';
  document.getElementById('next-btn').textContent = playerState.currentIndex < playerState.questions.length - 1 ? 'Sau \u2192' : 'Ho\u00e0n th\u00e0nh \u2713';
}

function goNext() {
  if (playerState.currentIndex < playerState.questions.length - 1) {
    playerState.currentIndex++;
    renderQuestion();
    renderNavPills();
  } else {
    finishQuiz();
  }
}

function goPrev() {
  if (playerState.currentIndex > 0) {
    playerState.currentIndex--;
    renderQuestion();
    renderNavPills();
  }
}

function finishQuiz() {
  stopTimer();
  playerState.isCompleted = true;

  const total = playerState.questions.length;
  let correct = 0;
  const wrongQs = [];

  playerState.questions.forEach(function(q, i) {
    if (playerState.answers[i] === q.correctKey) correct++;
    else wrongQs.push({ index: i, question: q, selected: playerState.answers[i] });
  });

  const score = total > 0 ? Math.round((correct / total) * 100) : 0;

  document.getElementById('final-score').textContent = score + '%';
  document.getElementById('correct-count').textContent = correct;
  document.getElementById('wrong-count').textContent = total - correct;
  document.getElementById('total-count').textContent = total;

  document.getElementById('quiz-player-area').style.display = 'none';
  document.getElementById('result-screen').style.display = 'block';

  playerState.wrongQuestions = wrongQs;

  try {
    const results = JSON.parse(localStorage.getItem(PLAYER_RESULTS_KEY) || '[]');
    results.push({ date: Date.now(), title: playerState.title, score: score, correct: correct, total: total, sourcePdf: playerState.sourcePdf });
    localStorage.setItem(PLAYER_RESULTS_KEY, JSON.stringify(results.slice(-50)));
  } catch (e) {}
}

function reviewQuiz() {
  playerState.isReviewMode = true;
  playerState.currentIndex = 0;
  document.getElementById('result-screen').style.display = 'none';
  document.getElementById('quiz-player-area').style.display = 'block';
  document.getElementById('review-btn').style.display = 'none';
  renderQuestion();
  renderNavPills();
}

function retryWrong() {
  if (playerState.wrongQuestions.length === 0) return;
  playerState.questions = playerState.wrongQuestions.map(function(wq) { return wq.question; });
  playerState.answers = {};
  playerState.currentIndex = 0;
  playerState.isReviewMode = false;
  playerState.wrongOnly = true;
  playerState.isCompleted = false;
  playerState.seconds = 0;

  document.getElementById('result-screen').style.display = 'none';
  document.getElementById('quiz-player-area').style.display = 'block';
  document.getElementById('review-btn').style.display = 'none';
  document.getElementById('retry-wrong-btn').style.display = 'none';
  document.getElementById('player-title').textContent = 'L\u00e0m l\u1ea1i c\u00e2u sai';

  startTimer();
  renderQuestion();
  renderNavPills();
  updateProgress();
}

function startTimer() {
  stopTimer();
  playerState.seconds = 0;
  playerState.timerInterval = setInterval(function() {
    playerState.seconds++;
    const mins = String(Math.floor(playerState.seconds / 60)).padStart(2, '0');
    const secs = String(playerState.seconds % 60).padStart(2, '0');
    const el = document.getElementById('timer-display');
    el.textContent = '\u23f1 ' + mins + ':' + secs;
    if (playerState.seconds > 600) el.classList.add('warning');
  }, 1000);
}

function stopTimer() {
  if (playerState.timerInterval) {
    clearInterval(playerState.timerInterval);
    playerState.timerInterval = null;
  }
}

function escapeHtmlPlayer(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ---- INIT ----
document.addEventListener('DOMContentLoaded', function() {
  initPlayer();

  document.getElementById('next-btn').addEventListener('click', goNext);
  document.getElementById('prev-btn').addEventListener('click', goPrev);
  document.getElementById('review-btn').addEventListener('click', reviewQuiz);
  document.getElementById('retry-wrong-btn').addEventListener('click', retryWrong);
  document.getElementById('review-results-btn').addEventListener('click', reviewQuiz);
  document.getElementById('retry-wrong-results-btn').addEventListener('click', retryWrong);
  document.getElementById('back-to-builder-btn').addEventListener('click', function() { window.location.href = 'quiz-builder.html'; });
  document.getElementById('back-to-builder-results-btn').addEventListener('click', function() { window.location.href = 'quiz-builder.html'; });

  document.addEventListener('keydown', function(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (playerState.isCompleted) return;
      if (playerState.currentIndex in playerState.answers) goNext();
    }
    if (e.key === 'ArrowLeft' || e.key === 'Backspace') {
      e.preventDefault();
      goPrev();
    }
    if (['1','2','3','4'].indexOf(e.key) >= 0) {
      const options = document.querySelectorAll('.player-option');
      const idx = parseInt(e.key) - 1;
      if (options[idx] && !playerState.isReviewMode) options[idx].click();
    }
  });
});
