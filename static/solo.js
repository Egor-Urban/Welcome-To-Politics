// static/solo.js

(function () {
  const quizProgress = document.getElementById("quiz-progress");
  const quizCategory = document.getElementById("quiz-category");
  const quizQuestion = document.getElementById("quiz-question");
  const quizNote = document.getElementById("quiz-note");
  const quizAnswers = document.getElementById("quiz-answers");
  const btnQuizPrev = document.getElementById("btn-quiz-prev");
  const btnExitSolo = document.getElementById("btn-exit-solo");

  let questions = [];
  let currentIdx = 0;
  let answers = {};
  let isTransitioning = false;


  function renderQuestion() {
    if (!questions.length) return;
    const q = questions[currentIdx];
    const isLast = currentIdx === questions.length - 1;

    quizProgress.textContent = `Вопрос ${currentIdx + 1} из ${questions.length}`;
    quizCategory.textContent = q.category_label ? `Категория: ${q.category_label}` : "";
    quizQuestion.textContent = q.question;

    if (q.note) {
      quizNote.textContent = q.note;
      quizNote.classList.remove("hidden");
    } else {
      quizNote.classList.add("hidden");
    }

    quizAnswers.innerHTML = "";
    const selectedIdx = answers[q.id];
    const hasKey = Object.prototype.hasOwnProperty.call(answers, q.id);

    function handleChoice(value, btnEl) {
      if (isTransitioning) return;
      isTransitioning = true;
      quizAnswers.querySelectorAll("button").forEach((b) => b.classList.remove("selected", "pressed"));
      btnEl.classList.add("selected", "pressed");
      answers[q.id] = value;

      setTimeout(() => {
        isTransitioning = false;
        if (!isLast) {
          currentIdx += 1;
          renderQuestion();
        } else {
          submitSolo();
        }
      }, 140);
    }

    function makeAnswerBtn(ans) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        `quiz-answer-btn ans-${ans.index}` + (selectedIdx === ans.index ? " selected" : "");
      btn.textContent = ans.text;
      btn.addEventListener("click", () => handleChoice(ans.index, btn));
      return btn;
    }

    function makeSkipBtn() {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "quiz-answer-btn ans-skip" + (hasKey && selectedIdx === null ? " selected" : "");
      btn.textContent = "Пропустить";
      btn.addEventListener("click", () => handleChoice(null, btn));
      return btn;
    }

    if (q.answers[0]) quizAnswers.appendChild(makeAnswerBtn(q.answers[0]));
    if (q.answers[1]) quizAnswers.appendChild(makeAnswerBtn(q.answers[1]));
    quizAnswers.appendChild(makeSkipBtn());
    if (q.answers[2]) quizAnswers.appendChild(makeAnswerBtn(q.answers[2]));
    if (q.answers[3]) quizAnswers.appendChild(makeAnswerBtn(q.answers[3]));

    btnQuizPrev.disabled = currentIdx === 0;
  }


  async function submitSolo() {
    btnQuizPrev.disabled = true;
    const res = await fetch("/api/solo/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: answers }),
    });
    if (!res.ok) {
      await window.WTPModal.alert("Ошибка при отправке ответов.");
      btnQuizPrev.disabled = currentIdx === 0;
      return;
    }
    window.location.href = "/";
  }


  btnQuizPrev.addEventListener("click", () => {
    if (currentIdx > 0 && !isTransitioning) {
      currentIdx -= 1;
      renderQuestion();
    }
  });


  btnExitSolo.addEventListener("click", () => {
    window.location.href = "/";
  });


  fetch("/api/questions")
    .then((r) => r.json())
    .then((data) => {
      questions = data.questions || [];
      renderQuestion();
    });
})();
