import {
  RoomSync,
  generateRoomCode,
  getRoomFromUrl,
  normalizeRoomCode,
  saveLocalState,
} from "./sync.js";

(async function () {
  const ANSWERS = ["A", "B", "C", "D"];
  const CUSTOM_STUDENTS_KEY = "abcd-custom-students";
  const CUSTOM_QUESTIONS_KEY = "abcd-custom-questions";

  // DOM
  const video = document.querySelector("#video");
  const overlay = document.querySelector("#overlay");
  const emptyCamera = document.querySelector("#emptyCamera");
  const startCameraBtn = document.querySelector("#startCamera");
  const switchCameraBtn = document.querySelector("#switchCamera");
  const zoomCameraBtn = document.querySelector("#zoomCamera");
  const toggleSoundBtn = document.querySelector("#toggleSound");
  const stabilitySelect = document.querySelector("#stabilityFrames");
  const scanToast = document.querySelector("#scanToast");
  const lockedBanner = document.querySelector("#lockedBanner");

  const toggleLockBtn = document.querySelector("#toggleLock");
  const toggleRevealBtn = document.querySelector("#toggleReveal");
  const prevQuestionBtn = document.querySelector("#prevQuestion");
  const nextQuestionBtn = document.querySelector("#nextQuestion");
  const resetAnswersBtn = document.querySelector("#resetAnswers");
  const exportResultsBtn = document.querySelector("#exportResults");

  const scannerStatus = document.querySelector("#scannerStatus");
  const libraryStatus = document.querySelector("#libraryStatus");
  const correctAnswerSelect = document.querySelector("#correctAnswer");
  const manualStudentSelect = document.querySelector("#manualStudent");
  const manualAnswerSelect = document.querySelector("#manualAnswer");
  const addManualBtn = document.querySelector("#addManual");

  const studentRows = document.querySelector("#studentRows");
  const answeredCountEl = document.querySelector("#answeredCount");
  const answeredCountCardEl = document.querySelector("#answeredCountCard");
  const accuracyEl = document.querySelector("#accuracy");
  const totalCountEl = document.querySelector("#totalCount");
  const screenRevealStateEl = document.querySelector("#screenRevealState");
  const distributionEl = document.querySelector("#distribution");
  const questionProgressEl = document.querySelector("#questionProgress");
  const questionTextEl = document.querySelector("#questionText");
  const questionOptionsEl = document.querySelector("#questionOptions");

  // 房间配对 & 自定义设置 DOM
  const roomBadgeBtn = document.querySelector("#roomBadgeBtn");
  const roomStatusText = document.querySelector("#roomStatusText");
  const openSettingsBtn = document.querySelector("#openSettings");
  const openProjectionBtn = document.querySelector("#openProjection");
  const roomBar = document.querySelector("#roomBar");
  const roomInput = document.querySelector("#roomInput");
  const connectRoomBtn = document.querySelector("#connectRoomBtn");
  const closeRoomBarBtn = document.querySelector("#closeRoomBarBtn");

  // 设置弹窗 DOM
  const settingsModal = document.querySelector("#settingsModal");
  const closeSettingsModalBtn = document.querySelector("#closeSettingsModal");
  const modalTabs = document.querySelectorAll(".seg-tab");
  const tabClass = document.querySelector("#tabClass");
  const tabQuestions = document.querySelector("#tabQuestions");
  const classCountInput = document.querySelector("#classCountInput");
  const countMinusBtn = document.querySelector("#countMinusBtn");
  const countPlusBtn = document.querySelector("#countPlusBtn");
  const presetChips = document.querySelectorAll(".preset-chip");
  const generateByCountBtn = document.querySelector("#generateByCountBtn");
  const studentsTextarea = document.querySelector("#studentsTextarea");
  const rosterLineCount = document.querySelector("#rosterLineCount");
  const saveStudentsBtn = document.querySelector("#saveStudentsBtn");
  const resetStudentsBtn = document.querySelector("#resetStudentsBtn");
  const questionCountHint = document.querySelector("#questionCountHint");
  const questionManagerList = document.querySelector("#questionManagerList");
  const qEditorTitle = document.querySelector("#qEditorTitle");
  const qEditIndex = document.querySelector("#qEditIndex");
  const qStemInput = document.querySelector("#qStemInput");
  const qOptA = document.querySelector("#qOptA");
  const qOptB = document.querySelector("#qOptB");
  const qOptC = document.querySelector("#qOptC");
  const qOptD = document.querySelector("#qOptD");
  const qCorrectInput = document.querySelector("#qCorrectInput");
  const ansPickBtns = document.querySelectorAll(".ans-pick-btn");
  const saveQuestionBtn = document.querySelector("#saveQuestionBtn");
  const cancelEditQuestionBtn = document.querySelector("#cancelEditQuestionBtn");
  const resetQuestionsBtn = document.querySelector("#resetQuestionsBtn");

  // 状态
  let students = [];
  let questions = [];
  let currentQuestionIndex = 0;
  let answersByQuestion = new Map();
  let answersByStudentId = new Map();

  let isRevealed = false;
  let isLocked = false;
  let soundEnabled = true;
  let requiredStableFrames = Number(stabilitySelect.value) || 3;

  // 防抖候选缓存：studentId -> { answer, streak, lastSeen }
  const stabilityBuffer = new Map();
  const STABILITY_EXPIRE_MS = 900;

  // 摄像头状态
  let detector = null;
  let activeStream = null;
  let scanning = false;
  let rafId = null;
  let facingMode = "environment";
  let zoomLevels = [1, 1.5, 2];
  let zoomIndex = 0;
  const scanCanvas = document.createElement("canvas");
  const scanContext = scanCanvas.getContext("2d", { willReadFrequently: true });

  // 音效 & 提示
  let audioCtx = null;
  let toastTimer = null;

  // 同步通道
  let roomCode = getRoomFromUrl() || sessionStorage.getItem("abcd-room-code") || "";
  let sync = null;
  let screenOnline = false;

  // 初始化数据
  students = await loadStudents();
  questions = await loadQuestions();
  initStudents();
  initQuestions();
  renderLibraryStatus();

  if (roomCode) {
    setupRoomSync(roomCode);
  } else {
    updateRoomBadge("offline", "未连接大屏");
  }

  render("init");

  // --- 事件绑定 ---
  startCameraBtn.addEventListener("click", () => {
    if (scanning) stopScanning();
    else startScanning();
  });

  switchCameraBtn.addEventListener("click", async () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    if (scanning) {
      stopScanning();
      await startScanning();
    }
  });

  zoomCameraBtn.addEventListener("click", applyNextZoom);

  toggleSoundBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    toggleSoundBtn.textContent = soundEnabled ? "🔊 音效开" : "🔇 音效关";
    toggleSoundBtn.classList.toggle("active", soundEnabled);
    if (soundEnabled) playBeep(880, 0.08);
  });

  stabilitySelect.addEventListener("change", () => {
    requiredStableFrames = Number(stabilitySelect.value) || 3;
    stabilityBuffer.clear();
  });

  toggleLockBtn.addEventListener("click", () => {
    isLocked = !isLocked;
    if (isLocked) stabilityBuffer.clear();
    updateRemoteButtons();
    render("lock");
  });

  toggleRevealBtn.addEventListener("click", () => {
    isRevealed = !isRevealed;
    // 揭晓答案时自动锁定本题，避免讲评时误扫改动统计
    if (isRevealed && !isLocked) {
      isLocked = true;
      stabilityBuffer.clear();
    }
    updateRemoteButtons();
    render("reveal");
  });

  prevQuestionBtn.addEventListener("click", () => goToQuestion(currentQuestionIndex - 1));
  nextQuestionBtn.addEventListener("click", () => goToQuestion(currentQuestionIndex + 1));

  resetAnswersBtn.addEventListener("click", () => {
    if (answersByStudentId.size > 0 && !confirm("确定清空当前题目的所有已扫记录吗？")) {
      return;
    }
    answersByQuestion.set(currentQuestionIndex, new Map());
    answersByStudentId = answersByQuestion.get(currentQuestionIndex);
    stabilityBuffer.clear();
    isRevealed = false;
    isLocked = false;
    updateRemoteButtons();
    render("reset");
  });

  correctAnswerSelect.addEventListener("change", () => {
    if (questions[currentQuestionIndex]) {
      questions[currentQuestionIndex].correct = correctAnswerSelect.value;
    }
    render("answer-change");
  });

  addManualBtn.addEventListener("click", () => {
    if (isLocked) {
      showToast("本题已锁定，请先解锁再录入", "warn");
      return;
    }
    recordAnswer(Number(manualStudentSelect.value), manualAnswerSelect.value, true);
  });

  exportResultsBtn.addEventListener("click", exportCsv);

  // 房间配对交互
  roomBadgeBtn.addEventListener("click", () => {
    roomBar.hidden = !roomBar.hidden;
    if (!roomBar.hidden) {
      roomInput.value = roomCode;
      roomInput.focus();
    }
  });

  closeRoomBarBtn.addEventListener("click", () => {
    roomBar.hidden = true;
  });

  connectRoomBtn.addEventListener("click", () => {
    const code = normalizeRoomCode(roomInput.value);
    if (code.length < 4) {
      showToast("请输入大屏上的房间号", "warn");
      return;
    }
    setupRoomSync(code);
    roomBar.hidden = true;
  });

  roomInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") connectRoomBtn.click();
  });

  openProjectionBtn.addEventListener("click", () => {
    if (!roomCode) {
      setupRoomSync(generateRoomCode());
    }
    const targetUrl = `./projection.html?room=${encodeURIComponent(roomCode)}`;
    // 手机端直接当前页跳转（大屏页顶部有「← 返回扫码端」按钮），桌面端新标签打开
    if (window.innerWidth <= 768) {
      window.location.href = targetUrl;
    } else {
      window.open(targetUrl, "_blank");
    }
  });

  // --- 自定义题目与班级人数弹窗交互 ---
  openSettingsBtn.addEventListener("click", () => {
    syncSettingsModalData();
    settingsModal.hidden = false;
  });

  closeSettingsModalBtn.addEventListener("click", () => {
    settingsModal.hidden = true;
  });

  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) settingsModal.hidden = true;
  });

  modalTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      modalTabs.forEach((b) => b.classList.toggle("active", b === btn));
      tabClass.hidden = target !== "class";
      tabQuestions.hidden = target !== "questions";
    });
  });

  function setPickedAnswer(letter) {
    qCorrectInput.value = letter;
    ansPickBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.pick === letter);
    });
  }

  function updateRosterLineCount() {
    const count = studentsTextarea.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean).length;
    if (rosterLineCount) rosterLineCount.textContent = `当前 ${count} 人`;
  }

  function fillStudentsByCount(n) {
    const count = Math.max(1, Math.min(120, Number(n) || 1));
    classCountInput.value = String(count);
    const lines = [];
    for (let i = 1; i <= count; i++) {
      lines.push(`${i}号同学`);
    }
    studentsTextarea.value = lines.join("\n");
    updateRosterLineCount();
  }

  countMinusBtn?.addEventListener("click", () => {
    const next = Math.max(1, (Number(classCountInput.value) || 1) - 1);
    classCountInput.value = String(next);
  });

  countPlusBtn?.addEventListener("click", () => {
    const next = Math.min(120, (Number(classCountInput.value) || 1) + 1);
    classCountInput.value = String(next);
  });

  presetChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      fillStudentsByCount(Number(chip.dataset.count));
    });
  });

  generateByCountBtn.addEventListener("click", () => {
    fillStudentsByCount(classCountInput.value);
  });

  studentsTextarea.addEventListener("input", updateRosterLineCount);

  ansPickBtns.forEach((btn) => {
    btn.addEventListener("click", () => setPickedAnswer(btn.dataset.pick));
  });

  saveStudentsBtn.addEventListener("click", () => {
    const names = studentsTextarea.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (names.length === 0) {
      showToast("请至少输入 1 名学生或按人数生成", "warn");
      return;
    }
    students = names.map((name, idx) => ({ id: idx + 1, name }));
    localStorage.setItem(CUSTOM_STUDENTS_KEY, JSON.stringify(students));
    initStudents();
    render("students-updated");
    showToast(`✓ 已更新班级人数：${students.length} 人`, "good");
    settingsModal.hidden = true;
  });

  resetStudentsBtn.addEventListener("click", async () => {
    localStorage.removeItem(CUSTOM_STUDENTS_KEY);
    students = await loadStudents();
    initStudents();
    syncSettingsModalData();
    render("students-reset");
    showToast("已恢复默认名单", "good");
  });

  saveQuestionBtn.addEventListener("click", () => {
    const stem = qStemInput.value.trim();
    if (!stem) {
      showToast("请填写题干内容", "warn");
      return;
    }
    const newQ = {
      id: Date.now(),
      question: stem,
      options: {
        A: qOptA.value.trim() || "选项 A",
        B: qOptB.value.trim() || "选项 B",
        C: qOptC.value.trim() || "选项 C",
        D: qOptD.value.trim() || "选项 D",
      },
      correct: qCorrectInput.value,
    };
    const editIdx = Number(qEditIndex.value);
    if (editIdx >= 0 && editIdx < questions.length) {
      questions[editIdx] = newQ;
      showToast(`✓ 已更新第 ${editIdx + 1} 题`, "good");
    } else {
      questions.push(newQ);
      answersByQuestion.set(questions.length - 1, new Map());
      showToast(`✓ 已添加第 ${questions.length} 题`, "good");
    }
    localStorage.setItem(CUSTOM_QUESTIONS_KEY, JSON.stringify(questions));
    resetQuestionForm();
    renderQuestionManagerList();
    updateQuestionUI();
    render("questions-updated");
  });

  cancelEditQuestionBtn.addEventListener("click", resetQuestionForm);

  resetQuestionsBtn.addEventListener("click", async () => {
    if (!confirm("确定恢复为默认示例题目吗？你自定义的题目将被清空。")) return;
    localStorage.removeItem(CUSTOM_QUESTIONS_KEY);
    questions = await loadQuestions();
    initQuestions();
    resetQuestionForm();
    renderQuestionManagerList();
    render("questions-reset");
    showToast("已恢复默认示例题", "good");
  });

  function syncSettingsModalData() {
    classCountInput.value = String(students.length);
    studentsTextarea.value = students.map((s) => s.name).join("\n");
    updateRosterLineCount();
    renderQuestionManagerList();
  }

  function resetQuestionForm() {
    qEditIndex.value = "-1";
    qEditorTitle.textContent = "添加新题目";
    qStemInput.value = "";
    qOptA.value = "";
    qOptB.value = "";
    qOptC.value = "";
    qOptD.value = "";
    setPickedAnswer("A");
    cancelEditQuestionBtn.hidden = true;
  }

  function renderQuestionManagerList() {
    if (questionCountHint) questionCountHint.textContent = `共 ${questions.length} 题`;
    questionManagerList.innerHTML = questions
      .map(
        (q, i) => `
        <div class="q-card">
          <div class="q-card-badge">${q.correct || "A"}</div>
          <div class="q-card-main">
            <div class="q-card-title">第 ${i + 1} 题</div>
            <p class="q-card-stem">${escapeHtml(q.question)}</p>
          </div>
          <div class="q-card-actions">
            <button type="button" class="q-act-btn" data-edit-q="${i}">编辑</button>
            <button type="button" class="q-act-btn danger" data-del-q="${i}" ${questions.length <= 1 ? "disabled" : ""}>删除</button>
          </div>
        </div>
      `
      )
      .join("");

    questionManagerList.querySelectorAll("[data-edit-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.editQ);
        const q = questions[idx];
        if (!q) return;
        qEditIndex.value = String(idx);
        qEditorTitle.textContent = `编辑第 ${idx + 1} 题`;
        qStemInput.value = q.question;
        qOptA.value = q.options?.A || "";
        qOptB.value = q.options?.B || "";
        qOptC.value = q.options?.C || "";
        qOptD.value = q.options?.D || "";
        setPickedAnswer(q.correct || "A");
        cancelEditQuestionBtn.hidden = false;
        qStemInput.scrollIntoView({ behavior: "smooth", block: "center" });
        qStemInput.focus();
      });
    });

    questionManagerList.querySelectorAll("[data-del-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (questions.length <= 1) return;
        const idx = Number(btn.dataset.delQ);
        questions.splice(idx, 1);
        localStorage.setItem(CUSTOM_QUESTIONS_KEY, JSON.stringify(questions));
        // 重建答案 Map
        const newMap = new Map();
        for (let i = 0; i < questions.length; i++) {
          newMap.set(i, new Map());
        }
        answersByQuestion = newMap;
        currentQuestionIndex = Math.min(currentQuestionIndex, questions.length - 1);
        answersByStudentId = answersByQuestion.get(currentQuestionIndex);
        renderQuestionManagerList();
        updateQuestionUI();
        render("questions-updated");
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  // 页面从后台切回时自动确保同步
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && sync && !sync.connected) {
      sync.connect();
    }
  });

  // --- 房间同步 ---
  function setupRoomSync(code) {
    roomCode = normalizeRoomCode(code);
    sessionStorage.setItem("abcd-room-code", roomCode);
    const url = new URL(window.location.href);
    url.searchParams.set("room", roomCode);
    window.history.replaceState({}, "", url.toString());

    if (sync) sync.destroy();
    screenOnline = false;

    sync = new RoomSync({
      role: "phone",
      room: roomCode,
      onStatus: (status) => {
        if (status === "connected") {
          updateRoomBadge("connected", `已连通道 · ${roomCode}`);
          pushProjectionState("sync");
        } else if (status === "connecting" || status === "reconnecting") {
          updateRoomBadge("connecting", `重连中 · ${roomCode}`);
        } else {
          updateRoomBadge("offline", "仅本机同步");
        }
      },
      onHello: (msg) => {
        if (msg?.from === "screen") {
          screenOnline = true;
          updateRoomBadge("connected", `大屏在线 · ${roomCode}`);
          pushProjectionState("sync");
        }
      },
    });
    sync.connect();
  }

  function updateRoomBadge(state, text) {
    roomBadgeBtn.className = `room-pill ${state}`;
    roomStatusText.textContent = text;
  }

  // --- 数据加载（优先读取浏览器内自定义设置） ---
  async function loadStudents() {
    try {
      const raw = localStorage.getItem(CUSTOM_STUDENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    const response = await fetch("./data/students.json");
    return response.json();
  }

  async function loadQuestions() {
    try {
      const raw = localStorage.getItem(CUSTOM_QUESTIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    try {
      const response = await fetch("./data/questions.json");
      const data = await response.json();
      if (!Array.isArray(data) || data.length === 0) throw new Error("空题库");
      return data;
    } catch {
      return [
        { id: 1, question: "默认题目", options: { A: "A", B: "B", C: "C", D: "D" }, correct: "A" },
      ];
    }
  }

  function initStudents() {
    totalCountEl.textContent = String(students.length);
    manualStudentSelect.innerHTML = students
      .map((s) => `<option value="${s.id}">${s.id} · ${s.name}</option>`)
      .join("");
  }

  function initQuestions() {
    if (questions.length === 0) return;
    currentQuestionIndex = 0;
    for (let i = 0; i < questions.length; i++) {
      answersByQuestion.set(i, new Map());
    }
    answersByStudentId = answersByQuestion.get(0);
    updateQuestionUI();
    updateRemoteButtons();
  }

  function updateQuestionUI() {
    const q = questions[currentQuestionIndex];
    if (!q) return;
    questionProgressEl.textContent = `第 ${currentQuestionIndex + 1} / ${questions.length} 题`;
    questionTextEl.textContent = q.question;
    questionOptionsEl.innerHTML = ANSWERS.map(
      (letter) => `<span class="option-item">${letter}. ${q.options[letter] || ""}</span>`
    ).join("");
    correctAnswerSelect.value = q.correct;
    prevQuestionBtn.disabled = currentQuestionIndex === 0;
    nextQuestionBtn.disabled = currentQuestionIndex === questions.length - 1;
  }

  function updateRemoteButtons() {
    toggleLockBtn.textContent = isLocked ? "🔓 继续扫码" : "🔒 锁定本题";
    toggleLockBtn.classList.toggle("is-active", isLocked);
    lockedBanner.hidden = !isLocked;

    toggleRevealBtn.textContent = isRevealed ? "🙈 隐藏答案" : "👁️ 揭晓答案";
    toggleRevealBtn.classList.toggle("is-active", isRevealed);

    if (isRevealed) {
      screenRevealStateEl.textContent = "已揭晓";
      screenRevealStateEl.style.color = "var(--good)";
    } else if (isLocked) {
      screenRevealStateEl.textContent = "已锁定";
      screenRevealStateEl.style.color = "var(--warn)";
    } else {
      screenRevealStateEl.textContent = "扫码中";
      screenRevealStateEl.style.color = "var(--brand)";
    }
  }

  function goToQuestion(index) {
    if (index < 0 || index >= questions.length) return;
    answersByQuestion.set(currentQuestionIndex, answersByStudentId);
    currentQuestionIndex = index;
    if (!answersByQuestion.has(index)) {
      answersByQuestion.set(index, new Map());
    }
    answersByStudentId = answersByQuestion.get(index);

    // 切题自动重置为「隐藏答案 + 解锁扫码」，防讲课比赛误剧透
    isRevealed = false;
    isLocked = false;
    stabilityBuffer.clear();

    updateQuestionUI();
    updateRemoteButtons();
    render("nav");
  }

  // --- 摄像头与防抖识别 ---
  function renderLibraryStatus() {
    if (window.AR?.Detector && window.CV?.Image) {
      libraryStatus.textContent = "识别库：本地已就绪";
      libraryStatus.className = "status library-status ready";
      return;
    }
    libraryStatus.textContent = "识别库未加载，可使用下方手动模拟体验。";
    libraryStatus.className = "status library-status warning";
  }

  async function startScanning() {
    if (!window.AR?.Detector) {
      scannerStatus.textContent = "识别库未加载，无法启动扫码。";
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      scannerStatus.textContent = "当前环境无法调用摄像头，请使用 HTTPS（如 GitHub Pages）或 localhost 打开。";
      return;
    }

    try {
      detector = new window.AR.Detector();
      activeStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      video.srcObject = activeStream;
      await video.play();
      emptyCamera.hidden = true;
      scanning = true;
      startCameraBtn.textContent = "⏹ 关闭摄像头";
      startCameraBtn.classList.add("danger");
      switchCameraBtn.disabled = false;
      setupZoomCapability();
      scannerStatus.textContent = `正在扫描（连续 ${requiredStableFrames} 帧稳定即锁定）。保持卡片平整、避免强反光。`;
      rafId = requestAnimationFrame(scanFrame);
    } catch (err) {
      scannerStatus.textContent = `打开摄像头失败：${err.message || err}`;
    }
  }

  function stopScanning() {
    scanning = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
      activeStream = null;
    }
    video.srcObject = null;
    emptyCamera.hidden = false;
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    startCameraBtn.textContent = "📷 打开摄像头";
    startCameraBtn.classList.remove("danger");
    switchCameraBtn.disabled = true;
    zoomCameraBtn.disabled = true;
    scannerStatus.textContent = "摄像头已关闭。";
  }

  function setupZoomCapability() {
    const track = activeStream?.getVideoTracks()?.[0];
    const caps = track?.getCapabilities?.();
    if (caps?.zoom && caps.zoom.max > caps.zoom.min) {
      const max = Math.min(caps.zoom.max, 3);
      zoomLevels = [1, Math.min(1.5, max), Math.min(2, max)].filter(
        (v, i, arr) => i === 0 || v > arr[i - 1]
      );
      zoomIndex = 0;
      zoomCameraBtn.disabled = zoomLevels.length <= 1;
      zoomCameraBtn.textContent = `🔍 ${zoomLevels[0].toFixed(1)}x`;
    } else {
      zoomCameraBtn.disabled = true;
      zoomCameraBtn.textContent = "🔍 1.0x";
    }
  }

  async function applyNextZoom() {
    const track = activeStream?.getVideoTracks()?.[0];
    if (!track?.applyConstraints || zoomLevels.length <= 1) return;
    zoomIndex = (zoomIndex + 1) % zoomLevels.length;
    const level = zoomLevels[zoomIndex];
    try {
      await track.applyConstraints({ advanced: [{ zoom: level }] });
      zoomCameraBtn.textContent = `🔍 ${level.toFixed(1)}x`;
    } catch {
      zoomCameraBtn.disabled = true;
    }
  }

  function scanFrame() {
    if (!scanning) return;
    if (!video.videoWidth || !video.videoHeight) {
      rafId = requestAnimationFrame(scanFrame);
      return;
    }

    syncCanvasSizes();
    scanContext.drawImage(video, 0, 0, scanCanvas.width, scanCanvas.height);
    const imageData = scanContext.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
    const markers = detector.detect(imageData);

    const now = Date.now();
    const frameVisuals = [];

    for (const marker of markers) {
      const student = students.find((s) => s.id === marker.id);
      const answer = markerToAnswer(marker);

      if (!student) {
        frameVisuals.push({ marker, label: `未知 ID ${marker.id}`, state: "unknown" });
        continue;
      }

      if (isLocked) {
        const existing = answersByStudentId.get(student.id);
        frameVisuals.push({
          marker,
          label: `🔒 ${student.id} · ${existing?.answer ?? answer}`,
          state: "locked",
        });
        continue;
      }

      // 多帧防抖投票
      const prev = stabilityBuffer.get(student.id);
      let streak = 1;
      if (prev && prev.answer === answer && now - prev.lastSeen <= STABILITY_EXPIRE_MS) {
        streak = Math.min(prev.streak + 1, requiredStableFrames);
      }
      stabilityBuffer.set(student.id, { answer, streak, lastSeen: now });

      if (streak >= requiredStableFrames) {
        recordAnswer(student.id, answer, false);
        frameVisuals.push({
          marker,
          label: `✓ ${student.id} ${student.name} · ${answer}`,
          state: "confirmed",
        });
      } else {
        frameVisuals.push({
          marker,
          label: `${student.id} · ${answer} (${streak}/${requiredStableFrames})`,
          state: "pending",
        });
      }
    }

    drawOverlay(frameVisuals);
    rafId = requestAnimationFrame(scanFrame);
  }

  function syncCanvasSizes() {
    if (scanCanvas.width !== video.videoWidth || scanCanvas.height !== video.videoHeight) {
      scanCanvas.width = video.videoWidth;
      scanCanvas.height = video.videoHeight;
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
    }
  }

  function drawOverlay(items) {
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    ctx.lineWidth = 4;
    ctx.font = "bold 26px system-ui, sans-serif";

    for (const { marker, label, state } of items) {
      const color =
        state === "confirmed"
          ? "#35ff9b"
          : state === "pending"
            ? "#ffd166"
            : state === "locked"
              ? "#94a3b8"
              : "#ff6b6b";

      ctx.strokeStyle = color;
      ctx.beginPath();
      marker.corners.forEach((corner, idx) => {
        if (idx === 0) ctx.moveTo(corner.x, corner.y);
        else ctx.lineTo(corner.x, corner.y);
      });
      ctx.closePath();
      ctx.stroke();

      const center = getCenter(marker.corners);
      const metrics = ctx.measureText(label);
      const padX = 10;
      const boxW = metrics.width + padX * 2;
      const boxH = 34;

      ctx.fillStyle = "rgba(15, 20, 34, 0.82)";
      ctx.fillRect(center.x - boxW / 2, center.y - boxH / 2, boxW, boxH);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, center.x, center.y);
    }
  }

  function markerToAnswer(marker) {
    const center = getCenter(marker.corners);
    const topEdge = {
      x: (marker.corners[0].x + marker.corners[1].x) / 2,
      y: (marker.corners[0].y + marker.corners[1].y) / 2,
    };
    const vector = { x: topEdge.x - center.x, y: topEdge.y - center.y };
    const angle = Math.atan2(vector.y, vector.x);
    const degrees = ((angle * 180) / Math.PI + 360) % 360;
    if (degrees >= 225 && degrees < 315) return "A";
    if (degrees >= 135 && degrees < 225) return "B";
    if (degrees >= 45 && degrees < 135) return "C";
    return "D";
  }

  function getCenter(corners) {
    const total = corners.reduce(
      (sum, corner) => ({ x: sum.x + corner.x, y: sum.y + corner.y }),
      { x: 0, y: 0 }
    );
    return { x: total.x / corners.length, y: total.y / corners.length };
  }

  function recordAnswer(studentId, answer, isManual) {
    const previous = answersByStudentId.get(studentId);
    if (previous?.answer === answer) return;

    answersByStudentId.set(studentId, { answer, recordedAt: Date.now() });
    const student = students.find((s) => s.id === studentId);
    const name = student ? `${student.id}号 ${student.name}` : `ID ${studentId}`;
    const actionText = previous ? `改为 ${answer}` : `选 ${answer}`;

    showToast(`✓ ${name} · ${actionText}`, "good");
    if (!isManual) {
      if (soundEnabled) playBeep(previous ? 660 : 980, 0.09);
      if (navigator.vibrate) navigator.vibrate(35);
    }
    render("scan");
  }

  function showToast(message, type = "good") {
    scanToast.textContent = message;
    scanToast.className = `scan-toast ${type}`;
    scanToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      scanToast.hidden = true;
    }, 1500);
  }

  function playBeep(freq = 880, duration = 0.08) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // 忽略音频限制
    }
  }

  // --- 渲染与推送大屏 ---
  function render(eventType = "update") {
    const q = questions[currentQuestionIndex];
    const correct = q?.correct || correctAnswerSelect.value;
    const answered = students.filter((s) => answersByStudentId.has(s.id));
    const correctCount = answered.filter((s) => answersByStudentId.get(s.id).answer === correct).length;
    const pct = answered.length === 0 ? 0 : Math.round((correctCount / answered.length) * 100);

    answeredCountEl.textContent = String(answered.length);
    answeredCountCardEl.textContent = String(answered.length);
    accuracyEl.textContent = `${pct}%`;

    renderDistribution(correct);
    renderStudentRows(correct);
    pushProjectionState(eventType, { answeredCount: answered.length, accuracy: pct });
  }

  function computeCounts() {
    const counts = { A: 0, B: 0, C: 0, D: 0 };
    for (const entry of answersByStudentId.values()) {
      if (counts[entry.answer] !== undefined) counts[entry.answer] += 1;
    }
    return counts;
  }

  function renderDistribution(correct) {
    const counts = computeCounts();
    const max = Math.max(1, ...Object.values(counts));
    distributionEl.innerHTML = ANSWERS.map((letter) => {
      const width = Math.round((counts[letter] / max) * 100);
      const isCorrectClass = letter === correct ? " is-correct" : "";
      return (
        `<div class="bar-row${isCorrectClass}">` +
        `<strong>${letter}</strong>` +
        `<div class="bar-track"><div class="bar-fill" style="width:${width}%"></div></div>` +
        `<span>${counts[letter]}</span>` +
        `</div>`
      );
    }).join("");
  }

  function renderStudentRows(correct) {
    studentRows.innerHTML = students
      .map((student) => {
        const entry = answersByStudentId.get(student.id);
        const result = !entry
          ? '<span class="pill waiting">等待</span>'
          : entry.answer === correct
            ? '<span class="pill good">正确</span>'
            : '<span class="pill bad">错误</span>';
        return (
          `<tr>` +
          `<td>${student.id}</td>` +
          `<td>${student.name}</td>` +
          `<td>${entry?.answer ?? "未识别"}</td>` +
          `<td>${result}</td>` +
          `</tr>`
        );
      })
      .join("");
  }

  function pushProjectionState(eventType, summary) {
    const q = questions[currentQuestionIndex];
    if (!q) return;

    const counts = computeCounts();
    const answered = summary?.answeredCount ?? Object.values(counts).reduce((a, b) => a + b, 0);
    const correctCount = counts[q.correct] || 0;
    const accuracyPct = answered === 0 ? 0 : Math.round((correctCount / answered) * 100);

    // 仅推送完全匿名数据给大屏（不含任何学生姓名）
    const payload = {
      version: 2,
      room: roomCode || "LOCAL",
      timestamp: Date.now(),
      questionIndex: currentQuestionIndex,
      totalQuestions: questions.length,
      question: {
        id: q.id,
        question: q.question,
        options: q.options,
        correct: q.correct,
      },
      revealed: isRevealed,
      locked: isLocked,
      totalStudents: students.length,
      answeredCount: answered,
      counts,
      accuracy: accuracyPct,
      lastEvent: { type: eventType, at: Date.now() },
    };

    if (sync) {
      sync.publishState(payload);
    } else {
      saveLocalState(payload);
    }
  }

  // --- CSV 导出 ---
  function exportCsv() {
    if (questions.length === 0) return;
    const headers = ["纸卡ID", "姓名"];
    for (let i = 0; i < questions.length; i++) {
      headers.push(`Q${i + 1}答案`, `Q${i + 1}结果`);
    }
    const rows = [headers];
    for (const student of students) {
      const row = [student.id, student.name];
      for (let i = 0; i < questions.length; i++) {
        const qAnswers = answersByQuestion.get(i) || new Map();
        const entry = qAnswers.get(student.id);
        const correct = questions[i].correct;
        const result = !entry ? "未作答" : entry.answer === correct ? "正确" : "错误";
        row.push(entry?.answer ?? "", result);
      }
      rows.push(row);
    }
    const summaryRow = ["", "正确率"];
    for (let i = 0; i < questions.length; i++) {
      const qAnswers = answersByQuestion.get(i) || new Map();
      const answered = [...qAnswers.entries()].filter(([sid]) =>
        students.some((s) => s.id === sid)
      );
      const correctCount = answered.filter(([, v]) => v.answer === questions[i].correct).length;
      const rate = answered.length === 0 ? "-" : `${Math.round((correctCount / answered.length) * 100)}%`;
      summaryRow.push(rate, "");
    }
    rows.push(summaryRow);
    const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `课堂成绩-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function escapeCsvCell(value) {
    const text = String(value);
    if (!/[",\n]/.test(text)) return text;
    return `"${text.replaceAll('"', '""')}"`;
  }
})();
