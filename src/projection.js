(function () {
  const ANSWERS = ["A", "B", "C", "D"];

  const projStatus = document.querySelector("#projStatus");
  const projProgress = document.querySelector("#projProgress");
  const projQuestion = document.querySelector("#projQuestion");
  const projOptions = document.querySelector("#projOptions");
  const projAnswered = document.querySelector("#projAnswered");
  const projTotal = document.querySelector("#projTotal");
  const projAccuracy = document.querySelector("#projAccuracy");
  const projDistribution = document.querySelector("#projDistribution");
  const projLeaderboard = document.querySelector("#projLeaderboard");
  const projFullscreen = document.querySelector("#projFullscreen");

  let lastData = null;

  // 全屏按钮
  projFullscreen.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  });

  // 定时从 localStorage 读取数据
  setInterval(loadAndRender, 500);
  loadAndRender();

  function loadAndRender() {
    try {
      const raw = localStorage.getItem("abcd-projection-data");
      if (!raw) {
        projStatus.textContent = "● 等待数据...";
        projStatus.className = "proj-status waiting";
        return;
      }

      const data = JSON.parse(raw);
      if (!data || !data.questions || data.questions.length === 0) return;

      lastData = data;
      projStatus.textContent = "● 已连接 更新于 " + new Date(data.timestamp).toLocaleTimeString("zh-CN");
      projStatus.className = "proj-status connected";

      renderQuestion(data);
      renderDistribution(data);
      renderLeaderboard(data);
    } catch (e) {
      // ignore parse errors during transition
    }
  }

  function renderQuestion(data) {
    const q = data.questions[data.currentIndex];
    if (!q) return;

    projProgress.textContent = "第 " + (data.currentIndex + 1) + " / " + data.questions.length + " 题";
    projQuestion.textContent = q.question;

    // 渲染选项卡片
    projOptions.innerHTML = ANSWERS.map(function (letter) {
      const correctClass = letter === q.correct ? " correct" : "";
      return (
        '<div class="proj-option' + correctClass + '">' +
          '<span class="proj-option-letter">' + letter + "</span>" +
          '<span class="proj-option-text">' + (q.options[letter] || "") + "</span>" +
        "</div>"
      );
    }).join("");

    // 统计数据
    const answers = data.answers[data.currentIndex] || {};
    const studentIds = data.students.map(function (s) { return String(s.id); });
    const answered = studentIds.filter(function (id) { return answers[id]; });
    const correctCount = answered.filter(function (id) {
      return answers[id].answer === q.correct;
    }).length;

    projAnswered.textContent = String(answered.length);
    projTotal.textContent = String(data.students.length);
    projAccuracy.textContent = answered.length === 0 ? "0%" : Math.round((correctCount / answered.length) * 100) + "%";
  }

  function renderDistribution(data) {
    const answers = data.answers[data.currentIndex] || {};
    const counts = {};
    ANSWERS.forEach(function (a) { counts[a] = 0; });

    for (const key in answers) {
      const entry = answers[key];
      if (counts[entry.answer] !== undefined) {
        counts[entry.answer] += 1;
      }
    }

    const max = Math.max(1, Math.max.apply(null, Object.values(counts)));
    const q = data.questions[data.currentIndex];
    if (!q) return;

    projDistribution.innerHTML = ANSWERS.map(function (letter) {
      const count = counts[letter];
      const width = Math.round((count / max) * 100);
      const isCorrect = letter === q.correct;
      return (
        '<div class="proj-bar-row ' + (isCorrect ? "correct" : "") + '">' +
          '<strong class="proj-bar-label">' + letter + "</strong>" +
          '<div class="proj-bar-track">' +
            '<div class="proj-bar-fill" style="width: ' + width + '%"></div>' +
          "</div>" +
          '<span class="proj-bar-count">' + count + " 人</span>" +
        "</div>"
      );
    }).join("");
  }

  function renderLeaderboard(data) {
    const students = data.students;
    const answersByQuestion = data.answers;

    // 计算每个学生的总正确数和总数
    var scores = students.map(function (student) {
      var sid = String(student.id);
      var correct = 0;
      var total = 0;

      for (var qi = 0; qi < data.questions.length; qi++) {
        var qAnswers = answersByQuestion[qi];
        if (!qAnswers || !qAnswers[sid]) continue;
        total++;
        if (qAnswers[sid].answer === data.questions[qi].correct) {
          correct++;
        }
      }

      return {
        id: student.id,
        name: student.name,
        correct: correct,
        total: total,
        accuracy: total === 0 ? 0 : Math.round((correct / total) * 100),
      };
    });

    // 按正确数降序排列（相同正确数按总答题数降序）
    scores.sort(function (a, b) {
      if (b.correct !== a.correct) return b.correct - a.correct;
      return b.total - a.total;
    });

    if (scores.length === 0 || scores.every(function (s) { return s.total === 0; })) {
      projLeaderboard.innerHTML = '<div class="proj-empty">⏳ 等待学生答题...</div>';
      return;
    }

    // 前三名奖牌
    var medals = ["🥇", "🥈", "🥉"];

    projLeaderboard.innerHTML = scores.map(function (s, i) {
      var rank = i + 1;
      var medal = rank <= 3 ? medals[rank - 1] : String(rank);
      var barWidth = Math.round((s.correct / Math.max(1, scores[0].correct)) * 100);
      var correctDots = "";
      var wrongDots = "";
      var maxDots = Math.max(s.total, 1);
      var dotLimit = Math.min(maxDots, 8); // 最多显示8个点

      for (var j = 0; j < dotLimit; j++) {
        if (j < Math.round((s.correct / maxDots) * dotLimit)) {
          correctDots += "✅";
        } else {
          wrongDots += "❌";
        }
      }

      return (
        '<div class="proj-rank-row">' +
          '<span class="proj-rank-medal">' + medal + "</span>" +
          '<span class="proj-rank-name">' + s.name + "</span>" +
          '<span class="proj-rank-dots">' + correctDots + wrongDots + "</span>" +
          '<span class="proj-rank-score">' + s.correct + "/" + s.total + "</span>" +
          '<span class="proj-rank-pct">' + s.accuracy + "%</span>" +
          '<div class="proj-rank-bar">' +
            '<div class="proj-rank-fill" style="width: ' + barWidth + '%"></div>' +
          "</div>" +
        "</div>"
      );
    }).join("");
  }
})();
