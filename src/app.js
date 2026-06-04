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
const addManual = document.querySelector("#addManual");
const resetAnswers = document.querySelector("#resetAnswers");
const exportResults = document.querySelector("#exportResults");
const studentRows = document.querySelector("#studentRows");
const answeredCount = document.querySelector("#answeredCount");
const accuracy = document.querySelector("#accuracy");
const totalCount = document.querySelector("#totalCount");
const distribution = document.querySelector("#distribution");

let students = [];
let answersByStudentId = new Map();
let detector = null;
let scanCanvas = document.createElement("canvas");
let scanContext = scanCanvas.getContext("2d");

students = await loadStudents();
initStudents();
renderLibraryStatus();
render();

startCamera.addEventListener("click", startScanning);
correctAnswer.addEventListener("change", render);
addManual.addEventListener("click", () => {
  recordAnswer(Number(manualStudent.value), manualAnswer.value);
});
resetAnswers.addEventListener("click", () => {
  answersByStudentId = new Map();
  render();
});
exportResults.addEventListener("click", exportCsv);

async function loadStudents() {
  const response = await fetch("./data/students.json");
  return response.json();
}

function initStudents() {
  totalCount.textContent = String(students.length);

  manualStudent.innerHTML = students
    .map((student) => `<option value="${student.id}">${student.id} · ${student.name}</option>`)
    .join("");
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
    scannerStatus.textContent =
      "识别库还没加载成功。请确认网络能访问 jsDelivr，或先用手动录入体验统计。";
    return;
  }

  detector = new window.AR.Detector();

  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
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
    context.fillText(`ID ${marker.id} · ${answer}`, center.x - 56, center.y);
  }
}

function markerToAnswer(marker) {
  const center = getCenter(marker.corners);
  const topEdge = {
    x: (marker.corners[0].x + marker.corners[1].x) / 2,
    y: (marker.corners[0].y + marker.corners[1].y) / 2,
  };

  const vector = {
    x: topEdge.x - center.x,
    y: topEdge.y - center.y,
  };

  const angle = Math.atan2(vector.y, vector.x);
  const degrees = ((angle * 180) / Math.PI + 360) % 360;

  if (degrees >= 225 && degrees < 315) return "A";
  if (degrees >= 135 && degrees < 225) return "B";
  if (degrees >= 45 && degrees < 135) return "C";
  return "D";
}

function getCenter(corners) {
  const total = corners.reduce(
    (sum, corner) => ({
      x: sum.x + corner.x,
      y: sum.y + corner.y,
    }),
    { x: 0, y: 0 },
  );

  return {
    x: total.x / corners.length,
    y: total.y / corners.length,
  };
}

function recordAnswer(studentId, answer) {
  const previous = answersByStudentId.get(studentId);

  if (previous?.answer === answer) {
    return;
  }

  answersByStudentId.set(studentId, {
    answer,
    recordedAt: Date.now(),
  });

  render();
}

function render() {
  const correct = correctAnswer.value;
  const answered = students.filter((student) => answersByStudentId.has(student.id));
  const correctCount = answered.filter(
    (student) => answersByStudentId.get(student.id).answer === correct,
  ).length;

  answeredCount.textContent = String(answered.length);
  accuracy.textContent = answered.length === 0 ? "0%" : `${Math.round((correctCount / answered.length) * 100)}%`;

  renderDistribution();
  renderStudentRows(correct);
}

function renderDistribution() {
  const counts = Object.fromEntries(ANSWERS.map((answer) => [answer, 0]));

  for (const entry of answersByStudentId.values()) {
    counts[entry.answer] += 1;
  }

  const max = Math.max(1, ...Object.values(counts));
  distribution.innerHTML = ANSWERS.map((answer) => {
    const width = Math.round((counts[answer] / max) * 100);
    return `
      <div class="bar-row">
        <strong>${answer}</strong>
        <div class="bar-track"><div class="bar-fill" style="width: ${width}%"></div></div>
        <span>${counts[answer]}</span>
      </div>
    `;
  }).join("");
}

function renderStudentRows(correct) {
  studentRows.innerHTML = students
    .map((student) => {
      const entry = answersByStudentId.get(student.id);
      const result = getResult(entry, correct);

      return `
        <tr>
          <td>${student.id}</td>
          <td>${student.name}</td>
          <td>${entry?.answer ?? "未识别"}</td>
          <td>${result}</td>
        </tr>
      `;
    })
    .join("");
}

function getResult(entry, correct) {
  if (!entry) return '<span class="pill waiting">等待</span>';
  if (entry.answer === correct) return '<span class="pill good">正确</span>';
  return '<span class="pill bad">错误</span>';
}

function exportCsv() {
  const correct = correctAnswer.value;
  const rows = [
    ["纸卡ID", "姓名", "答案", "正确答案", "结果", "记录时间"],
    ...students.map((student) => {
      const entry = answersByStudentId.get(student.id);
      const result = !entry ? "未作答" : entry.answer === correct ? "正确" : "错误";

      return [
        student.id,
        student.name,
        entry?.answer ?? "",
        correct,
        result,
        entry ? new Date(entry.recordedAt).toLocaleString("zh-CN") : "",
      ];
    }),
  ];

  const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `课堂纸卡成绩-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value) {
  const text = String(value);
  if (!/[",\n]/.test(text)) return text;
  return `"${text.replaceAll('"', '""')}"`;
}
