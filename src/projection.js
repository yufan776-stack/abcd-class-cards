import {
  RoomSync,
  generateRoomCode,
  getRoomFromUrl,
  loadLocalState,
  normalizeRoomCode,
} from "./sync.js";

(function () {
  const ANSWERS = ["A", "B", "C", "D"];

  // DOM
  const projStatus = document.querySelector("#projStatus");
  const projRoomChip = document.querySelector("#projRoomChip");
  const backToScanner = document.querySelector("#backToScanner");
  const projShowQrBtn = document.querySelector("#projShowQr");
  const projFullscreenBtn = document.querySelector("#projFullscreen");

  const projProgress = document.querySelector("#projProgress");
  const projPhase = document.querySelector("#projPhase");
  const projQuestion = document.querySelector("#projQuestion");
  const projOptions = document.querySelector("#projOptions");
  const projChartHint = document.querySelector("#projChartHint");
  const projDistribution = document.querySelector("#projDistribution");
  const projAnswered = document.querySelector("#projAnswered");
  const projTotal = document.querySelector("#projTotal");
  const projAnsweredBar = document.querySelector("#projAnsweredBar");
  const projAccuracy = document.querySelector("#projAccuracy");
  const projAccuracySub = document.querySelector("#projAccuracySub");
  const projAccuracyCard = document.querySelector("#projAccuracyCard");

  // QR Modal DOM
  const qrModal = document.querySelector("#qrModal");
  const qrCanvasWrap = document.querySelector("#qrCanvasWrap");
  const qrRoomCode = document.querySelector("#qrRoomCode");
  const copyPhoneUrlBtn = document.querySelector("#copyPhoneUrl");
  const newRoomBtn = document.querySelector("#newRoomBtn");
  const dismissQrBtn = document.querySelector("#dismissQrBtn");
  const closeQrModalBtn = document.querySelector("#closeQrModal");
  const qrNetworkNote = document.querySelector("#qrNetworkNote");

  let roomCode =
    getRoomFromUrl() ||
    normalizeRoomCode(sessionStorage.getItem("abcd-room-code")) ||
    generateRoomCode();
  let sync = null;
  let phoneConnected = false;
  let lastTimestamp = 0;

  // 事件绑定
  projFullscreenBtn.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  document.addEventListener("fullscreenchange", () => {
    projFullscreenBtn.textContent = document.fullscreenElement ? "退出全屏" : "全屏";
  });

  projShowQrBtn.addEventListener("click", () => {
    qrModal.hidden = false;
  });

  closeQrModalBtn.addEventListener("click", () => {
    qrModal.hidden = true;
  });

  dismissQrBtn.addEventListener("click", () => {
    qrModal.hidden = true;
  });

  qrModal.addEventListener("click", (e) => {
    if (e.target === qrModal) qrModal.hidden = true;
  });

  copyPhoneUrlBtn.addEventListener("click", async () => {
    const url = buildPhoneUrl(roomCode);
    try {
      await navigator.clipboard.writeText(url);
      copyPhoneUrlBtn.textContent = "已复制链接";
      setTimeout(() => {
        copyPhoneUrlBtn.textContent = "复制手机链接";
      }, 1600);
    } catch {
      prompt("复制以下链接在手机浏览器打开：", url);
    }
  });

  newRoomBtn.addEventListener("click", () => {
    initRoom(generateRoomCode());
  });

  // 初始化房间
  initRoom(roomCode);

  // 本地同浏览器兜底轮询（单机离线也能用）
  setInterval(() => {
    const local = loadLocalState();
    if (!local || !local.timestamp || local.timestamp <= lastTimestamp) return;
    if (local.room && local.room !== "LOCAL" && local.room !== roomCode) return;
    applyState(local, "本机已连接");
  }, 500);

  function buildPhoneUrl(code) {
    const url = new URL("./index.html", window.location.href);
    url.searchParams.set("room", code);
    return url.toString();
  }

  function initRoom(code) {
    roomCode = normalizeRoomCode(code);
    sessionStorage.setItem("abcd-room-code", roomCode);
    const url = new URL(window.location.href);
    url.searchParams.set("room", roomCode);
    window.history.replaceState({}, "", url.toString());

    projRoomChip.textContent = `房间 ${roomCode}`;
    if (backToScanner) {
      backToScanner.href = `./index.html?room=${encodeURIComponent(roomCode)}`;
    }
    qrRoomCode.textContent = roomCode;
    renderQrCode(buildPhoneUrl(roomCode));
    updateNetworkNote();

    if (sync) sync.destroy();
    phoneConnected = false;

    sync = new RoomSync({
      role: "screen",
      room: roomCode,
      onStatus: (status) => {
        if (status === "connected") {
          setStatus(phoneConnected ? "connected" : "waiting", phoneConnected ? "手机已连接" : "等待手机扫码");
        } else if (status === "connecting" || status === "reconnecting") {
          setStatus("waiting", "连接同步通道中");
        } else {
          setStatus("waiting", "本机同步模式");
        }
      },
      onHello: (msg) => {
        if (msg?.from === "phone") {
          phoneConnected = true;
          qrModal.hidden = true;
          setStatus("connected", "手机已连接");
        }
      },
      onState: (state) => {
        phoneConnected = true;
        qrModal.hidden = true;
        applyState(state, "手机实时同步");
      },
    });
    sync.connect();

    const cached = loadLocalState();
    if (cached && (cached.room === roomCode || cached.room === "LOCAL")) {
      applyState(cached, "本机已连接");
    }
  }

  function renderQrCode(text) {
    qrCanvasWrap.innerHTML = "";
    if (!window.qrcode) {
      qrCanvasWrap.textContent = text;
      return;
    }
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    qrCanvasWrap.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }

  function updateNetworkNote() {
    const isHttps = window.location.protocol === "https:";
    const isLocalhost =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    if (isHttps) {
      qrNetworkNote.textContent = "HTTPS 环境已就绪，手机扫码后可直接调用摄像头。";
    } else if (isLocalhost) {
      qrNetworkNote.textContent = "当前为本机预览地址，手机跨设备扫码请使用 GitHub Pages 链接。";
    } else {
      qrNetworkNote.textContent = "提示：手机调用摄像头需要 HTTPS 链接。";
    }
  }

  function setStatus(cls, text) {
    projStatus.className = `proj-status ${cls}`;
    projStatus.textContent = text;
  }

  function applyState(state, sourceLabel) {
    if (!state || !state.question) return;
    lastTimestamp = Math.max(lastTimestamp, state.timestamp || 0);

    const timeStr = new Date(state.timestamp || Date.now()).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setStatus("connected", `${sourceLabel} ${timeStr}`);

    const q = state.question;
    const revealed = Boolean(state.revealed);
    const locked = Boolean(state.locked);

    projProgress.textContent = `第 ${(state.questionIndex ?? 0) + 1} / ${state.totalQuestions ?? 1} 题`;
    if (revealed) {
      projPhase.textContent = "答案已揭晓";
      projPhase.className = "proj-phase revealed";
    } else if (locked) {
      projPhase.textContent = "已锁定作答";
      projPhase.className = "proj-phase locked";
    } else {
      projPhase.textContent = "作答中";
      projPhase.className = "proj-phase scanning";
    }

    projQuestion.textContent = q.question || "";
    projOptions.innerHTML = ANSWERS.map((letter) => {
      const isCorrect = revealed && letter === q.correct;
      const isDimmed = revealed && letter !== q.correct;
      const cls = isCorrect ? " correct" : isDimmed ? " dimmed" : "";
      const tag = isCorrect ? '<span class="proj-correct-tag">正确答案</span>' : "";
      return (
        `<div class="proj-option${cls}">` +
        `<span class="proj-option-letter">${letter}</span>` +
        `<span class="proj-option-text">${escapeHtml(q.options?.[letter] || "")}</span>` +
        tag +
        `</div>`
      );
    }).join("");

    const answered = Number(state.answeredCount || 0);
    const total = Number(state.totalStudents || 0);
    const ratio = total > 0 ? Math.min(100, Math.round((answered / total) * 100)) : 0;
    projAnswered.textContent = String(answered);
    projTotal.textContent = String(total);
    projAnsweredBar.style.width = `${ratio}%`;

    if (revealed) {
      projAccuracy.textContent = answered === 0 ? "0%" : `${state.accuracy ?? 0}%`;
      projAccuracySub.textContent = `正确答案 ${q.correct}`;
      projAccuracyCard.classList.add("revealed");
      projChartHint.textContent = `正确答案：${q.correct}`;
    } else {
      projAccuracy.textContent = "—";
      projAccuracySub.textContent = "揭晓答案后显示";
      projAccuracyCard.classList.remove("revealed");
      projChartHint.textContent = locked ? "已锁定作答，等待揭晓" : "匿名统计，答案已隐藏";
    }

    const counts = state.counts || { A: 0, B: 0, C: 0, D: 0 };
    const maxCount = Math.max(1, ...ANSWERS.map((a) => counts[a] || 0));

    projDistribution.innerHTML = ANSWERS.map((letter) => {
      const count = counts[letter] || 0;
      const barWidth = answered === 0 ? 0 : Math.round((count / maxCount) * 100);
      const pct = answered === 0 ? 0 : Math.round((count / answered) * 100);
      const isCorrect = revealed && letter === q.correct;
      const rowCls = isCorrect ? " correct" : "";
      return (
        `<div class="proj-bar-row${rowCls}">` +
        `<strong class="proj-bar-label">${letter}</strong>` +
        `<div class="proj-bar-track"><div class="proj-bar-fill" style="width:${barWidth}%"></div></div>` +
        `<span class="proj-bar-count">${count} 人 <em>${pct}%</em></span>` +
        `</div>`
      );
    }).join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }
})();
