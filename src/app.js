(async function () {
const ANSWERS = ["A", "B", "C", "D"];
const video = document.querySelector("#video");
const overlay = document.querySelector("#overlay");
const emptyCamera = document.querySelector("#emptyCamera");
const startCamera = document.querySelector("#startCamera");
const scannerStatus = document.querySelector("#scannerStatus");
const libraryStatus = document.querySelector("#libraryStatus");
const correctAnswer = document.querySelector("#correctAnswer");
const manualStudent = document.querySelector("#manualStudent");
const manualAnswer = document.querySelector("#manualAnswer");
const addManualBtn = document.querySelector("#addManual");
const resetAnswers = document.querySelector("#resetAnswers");
const exportResults = document.querySelector("#exportResults");
const studentRows = document.querySelector("#studentRows");
const answeredCount = document.querySelector("#answeredCount");
const accuracy = document.querySelector("#accuracy");
const totalCount = document.querySelector("#totalCount");
const distribution = document.querySelector("#distribution");
const questionProgress = document.querySelector("#questionProgress");
const questionText = document.querySelector("#questionText");
const questionOptions = document.querySelector("#questionOptions");
const prevQuestion = document.querySelector("#prevQuestion");
const nextQuestion = document.querySelector("#nextQuestion");

let students = [];
let questions = [];
let currentQuestionIndex = 0;
let answersByQuestion = new Map();
let answersByStudentId = new Map();
let detector = null;
let scanCanvas = document.createElement("canvas");
let scanContext = scanCanvas.getContext("2d");

students = await loadStudents();
questions = await loadQuestions();
initStudents();
initQuestions();
renderLibraryStatus();
render();

// --- 事件绑定 ---
startCamera.addEventListener("click", startScanning);
addManualBtn.addEventListener("click", () => {
  recordAnswer(Number(manualStudent.value), manualAnswer.value);
});
resetAnswers.addEventListener("click", () => {
  if (currentQuestionIndex >= 0) {
    answersByQuestion.set(currentQuestionIndex, new Map());
    answersByStudentId = answersByQuestion.get(currentQuestionIndex);
    render();
  }
});
exportResults.addEventListener("click", exportCsv);
prevQuestion.addEventListener("click", () => goToQuestion(currentQuestionIndex - 1));
nextQuestion.addEventListener("click", () => goToQuestion(currentQuestionIndex + 1));
correctAnswer.addEventListener("change", () => {
  if (questions.length > 0 && currentQuestionIndex >= 0) {
    questions[currentQuestionIndex].correct = correctAnswer.value;
  }
  render();
});

// --- 数据加载 ---
async function loadStudents() {
  const response = await fetch("./data/students.json");
  return response.json();
}

async function loadQuestions() {
  try {
    const response = await fetch("./data/questions.json");
    const data = await response.json();
    if (data.length === 0) throw new Error("没有题目");
    return data;
  } catch {
    return [{ id: 0, question: "默认题目", options: { A: "A", B: "B", C: "C", D: "D" }, correct: "A" }];
  }
}

function initStudents() {
  totalCount.textContent = String(students.length);
  manualStudent.innerHTML = students
    .map((student) => `<option value="${student.id}">${student.id} · ${student.name}</option>`)
    .join("");
}

function initQuestions() {
  if (questions.length === 0) return;
  currentQuestionIndex = 0;
  for (let i = 0; i < questions.length; i++) {
    if (!answersByQuestion.has(i)) {
      answersByQuestion.set(i, new Map());
    }
  }
  answersByStudentId = answersByQuestion.get(0);
  updateQuestionUI();
}

function updateQuestionUI() {
  if (questions.length === 0) return;
  const q = questions[currentQuestionIndex];
  questionProgress.textContent = "第 " + (currentQuestionIndex + 1) + " / " + questions.length + " 题";
  questionText.textContent = q.question;
  questionOptions.innerHTML = ANSWERS.map(
    (letter) => '<span class="option-item">' + letter + ". " + (q.options[letter] || "") + "</span>"
  ).join("");
  correctAnswer.value = q.correct;
  prevQuestion.disabled = currentQuestionIndex === 0;
  nextQuestion.disabled = currentQuestionIndex === questions.length - 1;
}

function goToQuestion(index) {
  if (index < 0 || index >= questions.length) return;

  // 保存当前题目的答案
  answersByQuestion.set(currentQuestionIndex, answersByStudentId);

  // 切换到新题目
  currentQuestionIndex = index;
  if (!answersByQuestion.has(index)) {
    answersByQuestion.set(index, new Map());
  }
  answersByStudentId = answersByQuestion.get(index);

  updateQuestionUI();
  render();
  saveToProjection();
}

function renderLibraryStatus() {
  if (window.AR?.Detector && window.CV?.Image) {
    libraryStatus.textContent = "识别库状态：已从本地加载，可以尝试打开摄像头。";
    libraryStatus.className = "status library-status ready";
    return;
  }
  libraryStatus.textContent = "识别库状态：未加载成功；统计功能可用，但扫码功能暂不可用。";
  libraryStatus.className = "status library-status warning";
}

async function startScanning() {
  if (!window.AR?.Detector) {
    scannerStatus.textContent = "识别库还没加载成功。请确认网络能访问 jsDelivr，或先用手动录入体验统计。";
    return;
  }
  detector = new window.AR.Detector();
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = stream;
  emptyCamera.hidden = true;
  scannerStatus.textContent = "正在扫描。把纸卡放进画面，保持标记清晰、不要反光。";
  requestAnimationFrame(scanFrame);
}

function scanFrame() {
  if (!video.videoWidth || !video.videoHeight) {
    requestAnimationFrame(scanFrame);
    return;
  }
  syncCanvasSizes();
  scanContext.drawImage(video, 0, 0, scanCanvas.width, scanCanvas.height);
  const imageData = scanContext.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
  const markers = detector.detect(imageData);
  drawOverlay(markers);
  for (const marker of markers) {
    if (students.some((student) => student.id === marker.id)) {
      recordAnswer(marker.id, markerToAnswer(marker));
    }
  }
  requestAnimationFrame(scanFrame);
}

function syncCanvasSizes() {
  scanCanvas.width = video.videoWidth;
  scanCanvas.height = video.videoHeight;
  overlay.width = video.videoWidth;
  overlay.height = video.videoHeight;
}

function drawOverlay(markers) {
  const context = overlay.getContext("2d");
  context.clearRect(0, 0, overlay.width, overlay.height);
  context.lineWidth = 4;
  context.font = "bold 28px system-ui";
  for (const marker of markers) {
    const answer = markerToAnswer(marker);
    context.strokeStyle = "#35ff9b";
    context.fillStyle = "#35ff9b";
    context.beginPath();
    marker.corners.forEach((corner, index) => {
      if (index === 0) context.moveTo(corner.x, corner.y);
      else context.lineTo(corner.x, corner.y);
    });
    context.closePath();
    context.stroke();
    const center = getCenter(marker.corners);
    context.fillText("ID " + marker.id + " · " + answer, center.x - 56, center.y);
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

function recordAnswer(studentId, answer) {
  const previous = answersByStudentId.get(studentId);
  if (previous?.answer === answer) return;
  answersByStudentId.set(studentId, { answer, recordedAt: Date.now() });
  render();
}

function render() {
  const correct = correctAnswer.value;
  const answered = students.filter((student) => answersByStudentId.has(student.id));
  const correctCount = answered.filter(
    (student) => answersByStudentId.get(student.id).answer === correct
  ).length;

  answeredCount.textContent = String(answered.length);
  accuracy.textContent = answered.length === 0 ? "0%" : Math.round((correctCount / answered.length) * 100) + "%";

  renderDistribution();
  renderStudentRows(correct);
  renderLeaderboard();
  saveToProjection();
}

function renderDistribution() {
  const counts = Object.fromEntries(ANSWERS.map((answer) => [answer, 0]));
  for (const entry of answersByStudentId.values()) {
    counts[entry.answer] += 1;
  }
  const max = Math.max(1, ...Object.values(counts));
  distribution.innerHTML = ANSWERS.map((answer) => {
    const width = Math.round((counts[answer] / max) * 100);
    return (
      '<div class="bar-row">' +
        "<strong>" + answer + "</strong>" +
        '<div class="bar-track"><div class="bar-fill" style="width: ' + width + '%"></div></div>' +
        "<span>" + counts[answer] + "</span>" +
      "</div>"
    );
  }).join("");
}

function renderStudentRows(correct) {
  studentRows.innerHTML = students
    .map((student) => {
      const entry = answersByStudentId.get(student.id);
      const result = getResult(entry, correct);
      return (
        "<tr>" +
          "<td>" + student.id + "</td>" +
          "<td>" + student.name + "</td>" +
          "<td>" + (entry?.answer ?? "未识别") + "</td>" +
          "<td>" + result + "</td>" +
        "</tr>"
      );
    })
    .join("");
}

function getResult(entry, correct) {
  if (!entry) return '<span class="pill waiting">等待</span>';
  if (entry.answer === correct) return '<span class="pill good">正确</span>';
  return '<span class="pill bad">错误</span>';
}

// --- 保存数据到 localStorage（投屏页面使用） ---
function saveToProjection() {
  var data = {
    questions: questions,
    students: students,
    currentIndex: currentQuestionIndex,
    correctAnswer: correctAnswer.value,
    answers: {},
    timestamp: Date.now(),
  };

  for (var qi = 0; qi < questions.length; qi++) {
    var answerMap = answersByQuestion.get(qi);
    if (answerMap) {
      data.answers[qi] = {};
      // 转换为普通对象
      answerMap.forEach(function (entry, sid) {
        data.answers[qi][sid] = { answer: entry.answer, recordedAt: entry.recordedAt };
      });
    }
  }

  try {
    localStorage.setItem("abcd-projection-data", JSON.stringify(data));
  } catch (e) {
    // localStorage 写满或不可用，静默忽略
  }
}

// --- 排行榜 ---
function renderLeaderboard() {
  var lb = document.querySelector("#leaderboardContent");
  if (!lb) return;

  // 计算每个学生所有题目的累计正确数
  var scores = students.map(function (student) {
    var correct = 0;
    var total = 0;
    for (var qi = 0; qi < questions.length; qi++) {
      var qAnswers = answersByQuestion.get(qi);
      if (!qAnswers) continue;
      var entry = qAnswers.get(student.id);
      if (!entry) continue;
      total++;
      if (entry.answer === questions[qi].correct) {
        correct++;
      }
    }
    return {
      name: student.name,
      id: student.id,
      correct: correct,
      total: total,
      accuracy: total === 0 ? 0 : Math.round((correct / total) * 100),
    };
  });

  // 按正确数降序
  scores.sort(function (a, b) {
    if (b.correct !== a.correct) return b.correct - a.correct;
    return b.total - a.total;
  });

  var hasData = scores.some(function (s) { return s.total > 0; });
  if (!hasData) {
    lb.innerHTML = '<div class="leaderboard-empty">⏳ 等待学生答题...</div>';
    return;
  }

  var medals = ["🥇", "🥈", "🥉"];
  var maxCorrect = Math.max(1, scores[0].correct);

  lb.innerHTML =
    '<div class="leaderboard-header-row">' +
      '<span class="lb-rank">排名</span>' +
      '<span class="lb-name">姓名</span>' +
      '<span class="lb-correct">答对</span>' +
      '<span class="lb-total">总题</span>' +
      '<span class="lb-pct">正确率</span>' +
      '<span class="lb-bar"></span>' +
    '</div>' +
    scores.map(function (s, i) {
      var rank = i + 1;
      var medal = rank <= 3 ? medals[rank - 1] : String(rank);
      var barWidth = Math.round((s.correct / maxCorrect) * 100);
      return (
        '<div class="lb-row">' +
          '<span class="lb-rank">' + medal + "</span>" +
          '<span class="lb-name">' + s.name + "</span>" +
          '<span class="lb-correct">' + s.correct + "</span>" +
          '<span class="lb-total">' + s.total + "</span>" +
          '<span class="lb-pct">' + s.accuracy + "%</span>" +
          '<span class="lb-bar"><span class="lb-bar-fill" style="width:' + barWidth + '%"></span></span>' +
        "</div>"
      );
    }).join("");
}

function exportCsv() {
  if (questions.length === 0) return;
  const headers = ["纸卡ID", "姓名"];
  for (let i = 0; i < questions.length; i++) {
    headers.push("Q" + (i + 1) + "答案", "Q" + (i + 1) + "结果");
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
    const rate = answered.length === 0 ? "-" : Math.round((correctCount / answered.length) * 100) + "%";
    summaryRow.push(rate, "");
  }
  rows.push(summaryRow);
  const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([String.fromCharCode(0xFEFF) + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "课堂成绩-" + new Date().toISOString().slice(0, 10) + ".csv";
  link.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value) {
  const text = String(value);
  if (!/[",\n]/.test(text)) return text;
  return '"' + text.replaceAll('"', '""') + '"';
}
})();
