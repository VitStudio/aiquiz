const STORAGE_KEY = "sinhly2_quiz_state_v2";
const HISTORY_KEY = "sinhly2_quiz_history_v1";
const manifestPath = "data/generated/manifest.json";
const AUTO_NEXT_DELAY_MS = 2000;

const DISPLAY_TITLE_MAP = {
  "ho-hap": "Hô hấp",
  "mach-mau": "Mạch máu",
  mau: "Máu",
  "sinh-san": "Sinh sản",
  "tiet-nieu": "Tiết niệu",
  "tieu-hoa": "Tiêu hóa",
  tim: "Tim",
  "tim-part-1": "Tim 250 câu",
  "tim-part-2": "Tim 249 câu"
};

const appState = {
  chapters: [],
  chapterQuestions: new Map(),
  selectedChapterIds: [],
  quizQuestions: [],
  answers: {},
  reviewMarks: {},
  currentIndex: 0,
  activeMode: "full",
  autoNextTimer: null,
  modalResolver: null,
  reviewSnapshot: {},
  quizOptions: {
    shuffleQuestions: true,
    shuffleAnswers: true
  }
};

function getDisplayTitle(chapterId, fallbackTitle) {
  return DISPLAY_TITLE_MAP[chapterId] || fallbackTitle;
}

function parseChapterIdsFromUrl() {
  const url = new URL(window.location.href);
  const params = url.searchParams.getAll("chapterId");
  if (params.length === 0) return [];
  return Array.from(
    new Set(
      params
        .flatMap((value) => value.split(","))
        .map((value) => value.trim())
        .filter(Boolean)
    )
  );
}

function parseQuizOptionsFromUrl() {
  const url = new URL(window.location.href);
  return {
    shuffleQuestions: url.searchParams.get("shuffleQuestions") !== "0",
    shuffleAnswers: url.searchParams.get("shuffleAnswers") !== "0"
  };
}

function buildQuizUrl(chapterIds, quizOptions) {
  const url = new URL("quizv2.html", window.location.href);
  if (chapterIds.length > 0) {
    url.searchParams.set("chapterId", chapterIds.join(","));
  }
  url.searchParams.set("shuffleQuestions", quizOptions.shuffleQuestions ? "1" : "0");
  url.searchParams.set("shuffleAnswers", quizOptions.shuffleAnswers ? "1" : "0");
  return url.toString();
}

function clearAllQuizLocalData() {
  Object.keys(localStorage).forEach((key) => {
    if (key.startsWith("sinhly2_quiz_")) {
      localStorage.removeItem(key);
    }
  });
}

function clearAutoNextTimer() {
  if (appState.autoNextTimer) {
    clearTimeout(appState.autoNextTimer);
    appState.autoNextTimer = null;
  }
}

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function indexToOptionKey(index) {
  return String.fromCharCode(65 + index);
}

function buildQuestionWithShuffledOptions(question, shouldShuffleAnswers) {
  const sourceOptions = shouldShuffleAnswers ? shuffleArray(question.options) : [...question.options];
  const relabeledOptions = sourceOptions.map((opt, index) => ({
    ...opt,
    originalKey: opt.key,
    key: indexToOptionKey(index)
  }));
  const correctOption = relabeledOptions.find((opt) => opt.originalKey === question.correctKey);
  return {
    ...question,
    options: relabeledOptions,
    correctKey: correctOption ? correctOption.key : question.correctKey
  };
}

async function loadManifest() {
  const response = await fetch(manifestPath);
  if (!response.ok) throw new Error("Không thể tải manifest dữ liệu.");
  const data = await response.json();
  appState.chapters = data.chapters;
}

async function loadChapterData(chapterMeta) {
  if (!chapterMeta?.available) return [];
  if (appState.chapterQuestions.has(chapterMeta.id)) {
    return appState.chapterQuestions.get(chapterMeta.id);
  }
  const response = await fetch(chapterMeta.data);
  if (!response.ok) throw new Error(`Không thể tải dữ liệu chương ${chapterMeta.title}.`);
  const data = await response.json();
  appState.chapterQuestions.set(chapterMeta.id, data.questions);
  return data.questions;
}

function persistQuizState() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      selectedChapterIds: appState.selectedChapterIds,
      quizQuestions: appState.quizQuestions,
      answers: appState.answers,
      reviewMarks: appState.reviewMarks,
      currentIndex: appState.currentIndex,
      activeMode: appState.activeMode,
      quizOptions: appState.quizOptions
    })
  );
}

function clearPersistedQuizState() {
  localStorage.removeItem(STORAGE_KEY);
}

function setupModal() {
  const modal = document.getElementById("app-modal");
  const titleEl = document.getElementById("modal-title");
  const messageEl = document.getElementById("modal-message");
  const cancelBtn = document.getElementById("modal-cancel-btn");
  const confirmBtn = document.getElementById("modal-confirm-btn");
  if (!modal || !titleEl || !messageEl || !cancelBtn || !confirmBtn) {
    return null;
  }

  const closeModal = (result) => {
    modal.classList.add("hidden");
    const resolver = appState.modalResolver;
    appState.modalResolver = null;
    if (resolver) resolver(result);
  };

  cancelBtn.addEventListener("click", () => closeModal(false));
  confirmBtn.addEventListener("click", () => closeModal(true));
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal(false);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.classList.contains("hidden")) {
      closeModal(false);
    }
  });

  return {
    async confirm({ title, message, confirmText = "Đồng ý", cancelText = "Hủy", danger = false }) {
      titleEl.textContent = title;
      messageEl.textContent = message;
      confirmBtn.textContent = confirmText;
      cancelBtn.textContent = cancelText;
      confirmBtn.classList.toggle("btn-danger", danger);
      confirmBtn.classList.toggle("btn-primary", !danger);
      modal.classList.remove("hidden");
      return new Promise((resolve) => {
        appState.modalResolver = resolve;
      });
    },
    async alert({ title, message, confirmText = "Đã hiểu" }) {
      titleEl.textContent = title;
      messageEl.textContent = message;
      confirmBtn.textContent = confirmText;
      cancelBtn.textContent = "Đóng";
      confirmBtn.classList.remove("btn-danger");
      confirmBtn.classList.add("btn-primary");
      modal.classList.remove("hidden");
      return new Promise((resolve) => {
        appState.modalResolver = () => resolve(true);
      });
    }
  };
}

function calculateResult() {
  const chapterStats = {};
  let correctTotal = 0;
  appState.quizQuestions.forEach((question) => {
    const selected = appState.answers[question.id];
    const isCorrect = selected === question.correctKey;
    if (!chapterStats[question.chapterId]) {
      chapterStats[question.chapterId] = { chapterTitle: question.chapterTitle, total: 0, correct: 0 };
    }
    chapterStats[question.chapterId].total += 1;
    if (isCorrect) {
      chapterStats[question.chapterId].correct += 1;
      correctTotal += 1;
    }
  });
  return {
    correctTotal,
    total: appState.quizQuestions.length,
    chapterStats,
    wrongQuestions: appState.quizQuestions.filter((q) => appState.answers[q.id] !== q.correctKey)
  };
}

function saveHistory() {
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  const result = calculateResult();
  history.unshift({
    timestamp: Date.now(),
    chapterIds: appState.selectedChapterIds,
    total: result.total,
    correct: result.correctTotal
  });
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 30)));
}

function renderAnalytics(analyticsList) {
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  if (history.length === 0) {
    analyticsList.innerHTML = `<p class="empty-state">Chưa có lịch sử ôn tập.</p>`;
    return;
  }
  analyticsList.innerHTML = history
    .map((item) => {
      const percent = item.total ? Math.round((item.correct / item.total) * 100) : 0;
      const chapterNames = item.chapterIds
        .map((id) => getDisplayTitle(id, appState.chapters.find((c) => c.id === id)?.title || id))
        .join(", ");
      return `<article class="history-item"><h3>${new Date(item.timestamp).toLocaleString("vi-VN")}</h3><p>Chương: ${chapterNames}</p><p>Điểm: ${item.correct}/${item.total} (${percent}%)</p></article>`;
    })
    .join("");
}

async function initHomePage() {
  const chapterForm = document.getElementById("chapter-form");
  const chapterList = document.getElementById("chapter-list");
  const chapterListAzota = document.getElementById("chapter-list-azota");
  const analyticsList = document.getElementById("analytics-list");
  const shuffleQuestionsInput = document.getElementById("shuffle-questions");
  const shuffleOptionsInput = document.getElementById("shuffle-options");
  const clearAllLocalDataBtn = document.getElementById("clear-all-local-data-btn");
  if (!chapterForm || !chapterList || !analyticsList) return false;
  const modalApi = setupModal();

  const renderChapters = () => {
    const mainChapters = appState.chapters.filter(c => c.group !== "azota");
    const azotaChapters = appState.chapters.filter(c => c.group === "azota");

    const renderFn = (chapter) => {
      const status = chapter.available
        ? `Sẵn sàng (${chapter.actualCount}/${chapter.expectedCount} câu)`
        : "Chưa có dữ liệu .md";
      return `<label class="chapter-row ${chapter.available ? "available" : "missing"}" data-chapter-id="${chapter.id}" for="${chapter.id}">
        <span class="chapter-left"><input type="checkbox" id="${chapter.id}" name="chapter" value="${chapter.id}" ${chapter.available ? "" : "disabled"}><span class="chapter-title">${getDisplayTitle(chapter.id, chapter.title)}</span></span>
        <span class="chapter-right"><span class="chapter-count">${chapter.expectedCount} câu</span><span class="chapter-status">${status}</span></span>
      </label>`;
    };

    chapterList.innerHTML = mainChapters.map(renderFn).join("");

    if (chapterListAzota) {
      if (azotaChapters.length > 0) {
        chapterListAzota.innerHTML = azotaChapters.map(renderFn).join("");
      } else {
        chapterListAzota.innerHTML = `<p class="empty-state" style="margin: 10px 0;">Đang chuẩn bị tài liệu...</p>`;
      }
    }
  };

  renderChapters();
  renderAnalytics(analyticsList);

  const preselected = parseChapterIdsFromUrl();
  const optionsFromUrl = parseQuizOptionsFromUrl();
  if (preselected.length > 0) {
    const set = new Set(preselected);
    chapterForm.querySelectorAll('input[name="chapter"]').forEach((input) => {
      input.checked = set.has(input.value);
    });
  }
  if (shuffleQuestionsInput) {
    shuffleQuestionsInput.checked = optionsFromUrl.shuffleQuestions;
  }
  if (shuffleOptionsInput) {
    shuffleOptionsInput.checked = optionsFromUrl.shuffleAnswers;
  }

  chapterForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const selectedIds = Array.from(chapterForm.querySelectorAll('input[name="chapter"]:checked')).map((x) => x.value);
    if (selectedIds.length === 0) {
      if (modalApi) {
        modalApi.alert({
          title: "Chưa chọn chương",
          message: "Vui lòng chọn ít nhất một chương có dữ liệu trước khi bắt đầu."
        });
        return;
      }
    }
    // Starting from home is treated as a fresh attempt.
    // Clear resumable state so new shuffle options take effect immediately.
    clearPersistedQuizState();
    window.location.href = buildQuizUrl(selectedIds, {
      shuffleQuestions: !!shuffleQuestionsInput?.checked,
      shuffleAnswers: !!shuffleOptionsInput?.checked
    });
  });

  if (clearAllLocalDataBtn && modalApi) {
    clearAllLocalDataBtn.addEventListener("click", async () => {
      const confirmed = await modalApi.confirm({
        title: "Xóa toàn bộ dữ liệu cục bộ",
        message: "Thao tác này sẽ xóa toàn bộ cache thống kê, lịch sử, phiên làm dở và các dữ liệu cục bộ của quiz. Bạn chắc chắn muốn tiếp tục?",
        confirmText: "Xóa tất cả",
        cancelText: "Giữ lại",
        danger: true
      });
      if (!confirmed) return;
      clearAllQuizLocalData();
      chapterForm.reset();
      renderAnalytics(analyticsList);
      await modalApi.alert({
        title: "Đã xóa dữ liệu",
        message: "Đã xóa toàn bộ dữ liệu cục bộ của quiz thành công."
      });
    });
  }
  return true;
}

function restoreQuizStateFromStorage() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw);
    if (!saved.quizQuestions?.length) return false;
    const savedOptions = saved.quizOptions || {};
    if (
      savedOptions.shuffleQuestions !== appState.quizOptions.shuffleQuestions ||
      savedOptions.shuffleAnswers !== appState.quizOptions.shuffleAnswers
    ) {
      return false;
    }
    appState.selectedChapterIds = saved.selectedChapterIds || [];
    appState.quizQuestions = saved.quizQuestions || [];
    appState.answers = saved.answers || {};
    appState.reviewMarks = saved.reviewMarks || {};
    appState.currentIndex = Math.min(saved.currentIndex || 0, appState.quizQuestions.length - 1);
    appState.activeMode = saved.activeMode || "full";
    return true;
  } catch {
    clearPersistedQuizState();
    return false;
  }
}

async function buildQuizQuestions(selectedIds) {
  const bundles = [];
  for (const chapterId of selectedIds) {
    const chapterMeta = appState.chapters.find((chapter) => chapter.id === chapterId);
    const questions = await loadChapterData(chapterMeta);
    bundles.push(
      ...questions.map((question) => ({
        ...buildQuestionWithShuffledOptions(question, appState.quizOptions.shuffleAnswers),
        chapterId: chapterMeta.id,
        chapterTitle: getDisplayTitle(chapterMeta.id, chapterMeta.title)
      }))
    );
  }
  return appState.quizOptions.shuffleQuestions ? shuffleArray(bundles) : bundles;
}

async function initQuizPage() {
  const quizScreen = document.getElementById("quiz-screen");
  const questionTitle = document.getElementById("question-title");
  const questionChapter = document.getElementById("question-chapter");
  const optionList = document.getElementById("option-list");
  const instantFeedback = document.getElementById("instant-feedback");
  const questionNav = document.getElementById("question-nav");
  const quizChapterLabel = document.getElementById("quiz-chapter-label");
  const quizModeLabel = document.getElementById("quiz-mode-label");
  const backHomeBtn = document.getElementById("back-home-btn");
  const markReviewBtn = document.getElementById("mark-review-btn");
  const submitBtn = document.getElementById("submit-btn");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  const retryBtn = document.getElementById("retry-btn");
  const backSelectionBtn = document.getElementById("back-selection-btn");
  const modalApi = setupModal();
  if (!quizScreen || !modalApi) return false;
  appState.quizOptions = parseQuizOptionsFromUrl();

  if (backHomeBtn) {
    backHomeBtn.addEventListener("click", async () => {
      const confirmed = await modalApi.confirm({
        title: "Quay lại trang chủ",
        message: "Bạn có muốn quay lại trang chủ ngay bây giờ không?",
        confirmText: "Quay lại",
        cancelText: "Ở lại"
      });
      if (confirmed) {
        window.location.href = "index.html";
      }
    });
  }

  const setView = () => {
    quizScreen.classList.remove("hidden");
  };

  const buildReviewSummary = (result) => {
    const percent = result.total ? Math.round((result.correctTotal / result.total) * 100) : 0;
    return `Bạn đúng ${result.correctTotal}/${result.total} câu (${percent}%).`;
  };

  const renderQuestion = () => {
    const current = appState.quizQuestions[appState.currentIndex];
    if (!current) return;
    questionTitle.textContent = `Câu ${appState.currentIndex + 1}: ${current.prompt}`;
    questionChapter.textContent = `Chương: ${getDisplayTitle(current.chapterId, current.chapterTitle)}`;
    quizModeLabel.textContent = appState.activeMode === "wrong-only" ? "Chế độ: Làm lại câu sai" : "Chế độ: Làm bài đầy đủ";
    quizChapterLabel.textContent = appState.selectedChapterIds
      .map((id) => getDisplayTitle(id, appState.chapters.find((c) => c.id === id)?.title || id))
      .join(", ");

    const selected = appState.answers[current.id];
    const reviewMode = appState.activeMode === "review";
    const marked = !!appState.reviewMarks[current.id];
    markReviewBtn.classList.toggle("active", marked);
    markReviewBtn.innerHTML = marked
      ? '<span class="icon-flag" aria-hidden="true">&#9873;</span>Bỏ đánh dấu xem lại'
      : '<span class="icon-flag" aria-hidden="true">&#9873;</span>Đánh dấu xem lại';

    optionList.innerHTML = current.options
      .map((opt) => {
        const isSelected = selected === opt.key;
        const isAnswered = !!selected;
        const cls = isSelected ? (opt.key === current.correctKey ? "correct selected" : "wrong selected") : selected && opt.key === current.correctKey ? "reveal-correct" : "";
        return `<button class="option-item ${cls} ${(reviewMode || isAnswered) ? "readonly" : ""}" type="button" data-key="${opt.key}" ${(reviewMode || isAnswered) ? "disabled" : ""}><span class="option-key">${opt.key}</span><span>${opt.text}</span></button>`;
      })
      .join("");

    if (!selected && !reviewMode) {
      instantFeedback.textContent = "Phím tắt: [1-4] Chọn đáp án · [Enter] Câu tiếp · [Backspace] Câu trước · [+/-] Zoom text";
      instantFeedback.className = "instant-feedback neutral";
    } else if (selected === current.correctKey) {
      instantFeedback.textContent = "Chính xác. Bạn đã chọn đúng đáp án.";
      instantFeedback.className = "instant-feedback success";
    } else {
      instantFeedback.textContent = `Chưa đúng. Đáp án đúng là ${current.correctKey}.`;
      instantFeedback.className = "instant-feedback error";
    }

    questionNav.innerHTML = appState.quizQuestions
      .map((q, i) => {
        const ans = appState.answers[q.id];
        let stateClass = "";
        if (ans) {
          stateClass = ans === q.correctKey ? "answered-correct" : "answered-wrong";
        }
        const classes = `${i === appState.currentIndex ? "current" : ""} ${stateClass}`.trim();
        const flag = appState.reviewMarks[q.id] ? '<span class="pill-flag">&#9873;</span>' : "";
        return `<button type="button" class="question-pill ${classes}" data-index="${i}"><span>${i + 1}</span>${flag}</button>`;
      })
      .join("");

    prevBtn.disabled = appState.currentIndex === 0;
    nextBtn.disabled = appState.currentIndex === appState.quizQuestions.length - 1;
    markReviewBtn.disabled = reviewMode;
    persistQuizState();
  };

  const goNext = () => {
    if (appState.currentIndex < appState.quizQuestions.length - 1) {
      appState.currentIndex += 1;
      renderQuestion();
    }
  };

  const selectAnswer = (key) => {
    const current = appState.quizQuestions[appState.currentIndex];
    if (!current || appState.activeMode === "review") return;
    if (appState.answers[current.id]) return; // Đã trả lời rồi thì không cho chọn lại
    if (!current.options.some(opt => opt.key === key)) return; // Ensure option exists

    clearAutoNextTimer();
    appState.answers[current.id] = key;
    renderQuestion();
    if (appState.currentIndex < appState.quizQuestions.length - 1) {
      appState.autoNextTimer = setTimeout(() => {
        goNext();
      }, AUTO_NEXT_DELAY_MS);
    }
  };

  const startWrongOnly = (wrongQuestions) => {
    appState.quizQuestions = wrongQuestions.map((q) => ({ ...q }));
    appState.answers = {};
    appState.reviewMarks = {};
    appState.currentIndex = 0;
    appState.activeMode = "wrong-only";
    setView();
    renderQuestion();
  };

  let textZoom = 1;
  const updateZoom = () => {
    const panel = document.querySelector(".quiz-panel");
    if (panel) {
      panel.style.zoom = textZoom;
    }
  };

  window.addEventListener("keydown", (event) => {
    // Only handle keyboard if quiz screen is active and no modal is showing
    if (quizScreen.classList.contains("hidden")) return;
    const modal = document.getElementById("app-modal");
    if (modal && !modal.classList.contains("hidden")) return;

    switch (event.key) {
      case "1":
      case "2":
      case "3":
      case "4":
        if (appState.activeMode !== "review") {
          const char = String.fromCharCode(64 + parseInt(event.key));
          selectAnswer(char);
        }
        break;
      case "Enter":
        clearAutoNextTimer();
        goNext();
        break;
      case "Backspace":
        clearAutoNextTimer();
        if (appState.currentIndex > 0) {
          appState.currentIndex -= 1;
          renderQuestion();
        }
        break;
      case "+":
      case "=":
        textZoom += 0.1;
        updateZoom();
        break;
      case "-":
      case "_":
        textZoom = Math.max(0.5, textZoom - 0.1);
        updateZoom();
        break;
    }
  });

  optionList.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-key]");
    if (!btn) return;
    selectAnswer(btn.dataset.key);
  });
  questionNav.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-index]");
    if (!btn) return;
    clearAutoNextTimer();
    appState.currentIndex = Number(btn.dataset.index);
    renderQuestion();
  });
  markReviewBtn.addEventListener("click", () => {
    const current = appState.quizQuestions[appState.currentIndex];
    if (!current) return;
    appState.reviewMarks[current.id] = !appState.reviewMarks[current.id];
    renderQuestion();
  });
  prevBtn.addEventListener("click", () => {
    clearAutoNextTimer();
    if (appState.currentIndex > 0) appState.currentIndex -= 1;
    renderQuestion();
  });
  nextBtn.addEventListener("click", () => {
    clearAutoNextTimer();
    goNext();
  });
  submitBtn.addEventListener("click", () => {
    (async () => {
      clearAutoNextTimer();
      const confirmed = await modalApi.confirm({
        title: "Xác nhận nộp bài",
        message: "Bạn chắc chắn muốn nộp bài và chuyển sang chế độ xem lại?",
        confirmText: "Nộp bài",
        cancelText: "Tiếp tục làm"
      });
      if (!confirmed) return;

      saveHistory();
      const result = calculateResult();
      appState.reviewSnapshot = { ...appState.answers };
      appState.activeMode = "review";
      appState.currentIndex = 0;
      renderQuestion();
      clearPersistedQuizState();

      await modalApi.alert({
        title: "Đã nộp bài",
        message: buildReviewSummary(result),
        confirmText: "Xem lại"
      });

      if (result.wrongQuestions.length > 0) {
        const retry = await modalApi.confirm({
          title: "Làm lại câu sai",
          message: `Bạn còn ${result.wrongQuestions.length} câu sai. Bạn có muốn làm lại riêng các câu sai không?`,
          confirmText: "Làm lại",
          cancelText: "Chỉ xem lại"
        });
        if (retry) {
          startWrongOnly(result.wrongQuestions);
        }
      }
    })();
  });
  if (retryBtn) {
    retryBtn.addEventListener("click", async () => {
      const questions = await buildQuizQuestions(appState.selectedChapterIds);
      appState.quizQuestions = questions;
      appState.answers = {};
      appState.reviewMarks = {};
      appState.currentIndex = 0;
      appState.activeMode = "full";
      setView();
      renderQuestion();
    });
  }
  if (backSelectionBtn) {
    backSelectionBtn.addEventListener("click", () => {
      window.location.href = "index.html";
    });
  }

  const restored = restoreQuizStateFromStorage();
  if (!restored) {
    const selectedIds = parseChapterIdsFromUrl().filter((id) => appState.chapters.some((chapter) => chapter.id === id && chapter.available));
    if (selectedIds.length === 0) {
      await modalApi.alert({
        title: "Không có chương hợp lệ",
        message: "Vui lòng chọn lại chương ôn tập ở trang chủ."
      });
      window.location.href = "index.html";
      return true;
    }
    appState.selectedChapterIds = selectedIds;
    appState.quizQuestions = await buildQuizQuestions(selectedIds);
    appState.answers = {};
    appState.reviewMarks = {};
    appState.currentIndex = 0;
    appState.activeMode = "full";
  }
  setView();
  renderQuestion();
  return true;
}

async function init() {
  try {
    await loadManifest();
    const onHome = await initHomePage();
    if (onHome) return;
    const onQuiz = await initQuizPage();
    if (onQuiz) return;
  } catch (error) {
    const chapterList = document.getElementById("chapter-list");
    if (chapterList) {
      chapterList.innerHTML = `<p class="empty-state">Không thể tải dữ liệu. Vui lòng chạy script build dữ liệu markdown.</p>`;
    }
  }
}

init();
