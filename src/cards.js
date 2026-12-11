import { drawArucoMarker } from "./marker.js";

const CUSTOM_STUDENTS_KEY = "abcd-custom-students";
const cardGrid = document.querySelector("#cardGrid");
const students = await loadStudents();

for (const student of students) {
  const card = document.createElement("article");
  card.className = "answer-card";
  card.innerHTML = `
    <div class="student-name">${student.name}</div>
    <div class="marker-id">ID ${student.id}</div>
    <div class="answer-label a">A</div>
    <div class="answer-label b">B</div>
    <div class="answer-label c">C</div>
    <div class="answer-label d">D</div>
    <canvas class="marker-canvas" aria-label="纸卡 ${student.id} 的视觉标记"></canvas>
  `;

  drawArucoMarker(card.querySelector("canvas"), student.id);
  cardGrid.append(card);
}

async function loadStudents() {
  try {
    const raw = localStorage.getItem(CUSTOM_STUDENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback to default JSON
  }
  const response = await fetch("./data/students.json");
  return response.json();
}
