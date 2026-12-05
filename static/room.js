// static/room.js

(function () {
  const pathParts = window.location.pathname.split("/").filter(Boolean);
  const roomId = (pathParts[1] || "").toLowerCase();

  const stateLoading = document.getElementById("state-loading");
  const stateError = document.getElementById("state-error");
  const errorTitle = document.getElementById("error-title");
  const errorMessage = document.getElementById("error-message");
  const stateRoom = document.getElementById("state-room");
  const roomGrid = document.getElementById("room-grid");

  const roomTitleEl = document.getElementById("room-title");
  const roomMetaEl = document.getElementById("room-meta");
  const roomTechInfoEl = document.getElementById("room-tech-info");
  const btnTakeQuiz = document.getElementById("btn-take-quiz");
  const btnImportSolo = document.getElementById("btn-import-solo");
  const btnVerify = document.getElementById("btn-verify");
  const btnExitQuiz = document.getElementById("btn-exit-quiz");
  const btnDeleteRoom = document.getElementById("btn-delete-room");

  const verifyOverlay = document.getElementById("verify-overlay");
  const btnVerifyClose = document.getElementById("btn-verify-close");
  const verifyRoomId = document.getElementById("verify-room-id");
  const verifyUserId = document.getElementById("verify-user-id");

  const ownerInviteSection = document.getElementById("owner-invite-section");
  const roomQrImg = document.getElementById("room-qr");
  const roomCodeDisplay = document.getElementById("room-code-display");
  const joinUrlInput = document.getElementById("join-url-input");
  const btnCopyUrl = document.getElementById("btn-copy-url");
  const btnCopyCode = document.getElementById("btn-copy-code");
  const copyStatus = document.getElementById("copy-status");

  const quizSection = document.getElementById("quiz-section");
  const quizProgress = document.getElementById("quiz-progress");
  const quizCategory = document.getElementById("quiz-category");
  const quizQuestion = document.getElementById("quiz-question");
  const quizNote = document.getElementById("quiz-note");
  const quizAnswers = document.getElementById("quiz-answers");
  const btnQuizPrev = document.getElementById("btn-quiz-prev");

  const myResultSection = document.getElementById("my-result-section");
  const myQuadrantName = document.getElementById("my-quadrant-name");
  const myQuadrantDesc = document.getElementById("my-quadrant-desc");
  const myAxesSummary = document.getElementById("my-axes-summary");
  const myAnsweredSummary = document.getElementById("my-answered-summary");

  const sharedSection = document.getElementById("shared-section");
  const completedCountText = document.getElementById("completed-count-text");
  const compassContainer = document.getElementById("compass-container");
  const pieContainer = document.getElementById("pie-container");
  const groupProtestContainer = document.getElementById("group-protest-container");
  const groupLoyaltyContainer = document.getElementById("group-loyalty-container");
  const participantsTableWrap = document.getElementById("participants-table-wrap");
  const participantsTbody = document.getElementById("participants-tbody");
  const ownerActionsTh = document.getElementById("owner-actions-th");
  const blockedSection = document.getElementById("blocked-section");
  const blockedList = document.getElementById("blocked-list");

  let questions = [];
  let currentIdx = 0;
  let answers = {};
  let quizActive = false;
  let isTransitioning = false;
  let currentIsOwner = false;
  let pollTimer = null;
  let qrLoaded = false;
  let myParticipantNumber = null;
  const storageKey = `wtp_quiz_${roomId}`;


  function saveProgress() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          currentIdx,
          answers: answers,
          active: quizActive,
        })
      );
    } catch {
      return;
    }
  }


  function loadProgress() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          currentIdx: Number.isInteger(parsed.currentIdx) ? parsed.currentIdx : 0,
          answers: parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
          active: Boolean(parsed.active),
        };
      }
    } catch {
      return null;
    }
    return null;
  }


  function clearProgress() {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      return;
    }
  }


  function showError(title, msg) {
    stopPolling();
    stateLoading.classList.add("hidden");
    stateRoom.classList.add("hidden");
    errorTitle.textContent = title;
    errorMessage.textContent = msg;
    stateError.classList.remove("hidden");
  }


  function formatSigned(v) {
    const num = Number(v) || 0;
    return num > 0 ? `+${num}` : `${num}`;
  }


  async function ensureQuestions() {
    if (questions.length > 0) return;
    const res = await fetch("/api/questions");
    if (!res.ok) throw new Error("Failed to load questions");
    const data = await res.json();
    questions = data.questions || [];
  }


  function startQuiz(restoreSaved = false) {
    quizActive = true;
    const saved = restoreSaved ? loadProgress() : null;
    if (saved) {
      answers = saved.answers;
      currentIdx = Math.max(0, Math.min(questions.length - 1, saved.currentIdx));
    } else {
      currentIdx = 0;
      answers = {};
    }

    saveProgress();
    quizSection.classList.remove("hidden");
    roomGrid.classList.add("hidden");
    myResultSection.classList.add("hidden");
    btnTakeQuiz.classList.add("hidden");
    btnImportSolo.classList.add("hidden");
    btnExitQuiz.classList.remove("hidden");
    if (currentIsOwner) {
      btnDeleteRoom.classList.add("hidden");
    }
    renderQuestion();
    quizSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }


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
      saveProgress();

      setTimeout(() => {
        isTransitioning = false;
        if (!isLast) {
          currentIdx += 1;
          saveProgress();
          renderQuestion();
        } else {
          submitQuiz();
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


  async function submitQuiz() {
    btnQuizPrev.disabled = true;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answers }),
      });
      if (res.status === 403) {
        showError("Доступ запрещён", "Вы заблокированы владельцем комнаты.");
        return;
      }
      if (res.status === 404) {
        showError("Комната не найдена", "Комната была удалена или не существует.");
        return;
      }
      if (res.status === 409) {
        clearProgress();
        quizActive = false;
        quizSection.classList.add("hidden");
        btnExitQuiz.classList.add("hidden");
        await loadRoomState();
        return;
      }
      if (!res.ok) {
        await window.WTPModal.alert("Ошибка при отправке ответов.");
        return;
      }

      clearProgress();
      quizActive = false;
      quizSection.classList.add("hidden");
      btnExitQuiz.classList.add("hidden");
      await loadRoomState();
    } finally {
      btnQuizPrev.disabled = currentIdx === 0;
    }
  }


  function renderMyResult(result) {
    myQuadrantName.textContent = result.quadrant_name;
    myQuadrantName.style.color =
      window.WTPCompass.QUADRANT_HEX[result.quadrant_color] || "#1f2933";
    myQuadrantDesc.textContent = result.quadrant_desc;

    myAxesSummary.innerHTML =
      `<div class="axis-row"><div class="axis-label"><span>Экономика (Лево / Право)</span><strong>${formatSigned(result.econ)}</strong></div></div>` +
      `<div class="axis-row"><div class="axis-label"><span>Власть (Либерт. / Авторит.)</span><strong>${formatSigned(result.auth)}</strong></div></div>` +
      `<div class="axis-row"><div class="axis-label"><span>Протест (Лоялист / Активист)</span><strong>${formatSigned(result.protest)}</strong></div></div>` +
      `<div class="axis-row"><div class="axis-label"><span>Отношение к власти</span><strong>${formatSigned(result.loyalty)}</strong></div></div>`;

    myAnsweredSummary.textContent = `Отвечено на ${result.answered_count} из ${result.total_questions} вопросов.`;
    myResultSection.classList.remove("hidden");
  }


  function renderShared(data) {
    const isOwner = data.room.is_owner;
    completedCountText.textContent = `Прошли опрос: ${data.completed_count}`;
    window.WTPCompass.render(compassContainer, data.participants);
    window.WTPCompass.renderPie(pieContainer, data.participants);
    window.WTPCompass.renderGroupProtest(groupProtestContainer, data.participants);
    window.WTPCompass.renderGroupLoyalty(groupLoyaltyContainer, data.participants);

    participantsTbody.innerHTML = "";
    participantsTableWrap.classList.remove("hidden");

    if (isOwner) {
      ownerActionsTh.classList.remove("hidden");
    } else {
      ownerActionsTh.classList.add("hidden");
    }

    if (data.participants && data.participants.length > 0) {
      data.participants.forEach((p) => {
        const tr = document.createElement("tr");
        if (p.is_me) {
          tr.className = "is-me-row";
        }

        const tdLabel = document.createElement("td");
        const swatch = document.createElement("span");
        swatch.className = "dot-swatch";
        swatch.style.backgroundColor =
          p.is_me ? "#000000" : window.WTPCompass.QUADRANT_HEX[p.quadrant_color] || "#000000";
        tdLabel.appendChild(swatch);
        tdLabel.appendChild(document.createTextNode(p.label + (p.is_me ? " (Вы)" : "")));

        const tdQuad = document.createElement("td");
        tdQuad.textContent = p.quadrant_name;

        const tdEcon = document.createElement("td");
        tdEcon.textContent = formatSigned(p.econ);

        const tdAuth = document.createElement("td");
        tdAuth.textContent = formatSigned(p.auth);

        const tdProtest = document.createElement("td");
        tdProtest.textContent = formatSigned(p.protest);

        const tdLoyalty = document.createElement("td");
        tdLoyalty.textContent = formatSigned(p.loyalty);

        tr.appendChild(tdLabel);
        tr.appendChild(tdQuad);
        tr.appendChild(tdEcon);
        tr.appendChild(tdAuth);
        tr.appendChild(tdProtest);
        tr.appendChild(tdLoyalty);

        if (isOwner) {
          const tdAct = document.createElement("td");
          const row = document.createElement("div");
          row.className = "room-actions";

          const resetBtn = document.createElement("button");
          resetBtn.type = "button";
          resetBtn.className = "small";
          resetBtn.textContent = "Аннулировать";
          resetBtn.addEventListener("click", async () => {
            await fetch(
              `/api/rooms/${encodeURIComponent(roomId)}/participants/${p.participant_number}/reset`,
              { method: "POST" }
            );
            loadRoomState();
          });
          row.appendChild(resetBtn);

          const kickBtn = document.createElement("button");
          kickBtn.type = "button";
          kickBtn.className = "small";
          kickBtn.textContent = "Выгнать";
          kickBtn.addEventListener("click", async () => {
            await fetch(
              `/api/rooms/${encodeURIComponent(roomId)}/participants/${p.participant_number}/kick`,
              { method: "POST" }
            );
            loadRoomState();
          });
          row.appendChild(kickBtn);

          if (!p.is_me) {
            const blockBtn = document.createElement("button");
            blockBtn.type = "button";
            blockBtn.className = "danger small";
            blockBtn.textContent = "Заблокировать";
            blockBtn.addEventListener("click", async () => {
              await fetch(
                `/api/rooms/${encodeURIComponent(roomId)}/participants/${p.participant_number}/block`,
                { method: "POST" }
              );
              loadRoomState();
            });
            row.appendChild(blockBtn);
          }

          tdAct.appendChild(row);
          tr.appendChild(tdAct);
        }

        participantsTbody.appendChild(tr);
      });
    }

    if (isOwner && data.blocked_participants && data.blocked_participants.length > 0) {
      blockedSection.classList.remove("hidden");
      blockedList.innerHTML = "";
      data.blocked_participants.forEach((b) => {
        const li = document.createElement("li");
        li.className = "room-item";
        const span = document.createElement("span");
        span.textContent = b.label;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "small";
        btn.textContent = "Разблокировать";
        btn.addEventListener("click", async () => {
          await fetch(`/api/rooms/${encodeURIComponent(roomId)}/unblock/${b.id}`, {
            method: "POST",
          });
          loadRoomState();
        });
        li.appendChild(span);
        li.appendChild(btn);
        blockedList.appendChild(li);
      });
    } else {
      blockedSection.classList.add("hidden");
    }

    sharedSection.classList.remove("hidden");
  }


  async function loadRoomState() {
    if (!roomId) {
      showError("Комната не указана", "Неверный адрес комнаты.");
      return;
    }

    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, { cache: "no-store" });
      if (res.status === 404) {
        showError("Комната не найдена", "Комната была удалена владельцем или не существует.");
        return;
      }
      if (res.status === 403) {
        showError("Доступ запрещён", "Вы заблокированы владельцем этой комнаты.");
        return;
      }
      if (!res.ok) {
        showError("Ошибка", "Не удалось загрузить данные комнаты.");
        return;
      }

      const data = await res.json();
      stateLoading.classList.add("hidden");
      stateError.classList.add("hidden");
      stateRoom.classList.remove("hidden");

      const isOwner = data.room.is_owner;
      currentIsOwner = isOwner;
      const hasCompleted = data.my_status.has_completed;
      myParticipantNumber = data.my_status.participant_number;

      document.title = `${data.room.title} - Welcome To Politics`;
      roomTitleEl.textContent = data.room.title;
      if (isOwner) {
        roomMetaEl.innerHTML = `<span class="owner-text">Вы владелец комнаты</span>`;
      } else {
        roomMetaEl.textContent = "Вы участник комнаты";
      }
      roomTechInfoEl.textContent =
        `Техническая информация: ваш ID в комнате - #${data.my_status.participant_number}`;

      if (quizActive) {
        btnExitQuiz.classList.remove("hidden");
        btnTakeQuiz.classList.add("hidden");
        btnImportSolo.classList.add("hidden");
        btnVerify.classList.add("hidden");
        btnDeleteRoom.classList.add("hidden");
      } else {
        btnExitQuiz.classList.add("hidden");
        if (!hasCompleted) {
          btnTakeQuiz.classList.remove("hidden");
          btnVerify.classList.add("hidden");
          if (data.my_status.has_solo_result) {
            btnImportSolo.classList.remove("hidden");
          } else {
            btnImportSolo.classList.add("hidden");
          }
        } else {
          btnTakeQuiz.classList.add("hidden");
          btnImportSolo.classList.add("hidden");
          btnVerify.classList.remove("hidden");
        }

        if (isOwner) {
          btnDeleteRoom.classList.remove("hidden");
        } else {
          btnDeleteRoom.classList.add("hidden");
        }
      }

      if (isOwner) {
        ownerInviteSection.classList.remove("hidden");
        if (!qrLoaded) {
          roomQrImg.src = `/api/rooms/${encodeURIComponent(roomId)}/qr`;
          roomCodeDisplay.textContent = data.room.id;
          joinUrlInput.value = data.room.join_url;
          qrLoaded = true;
        }
      } else {
        ownerInviteSection.classList.add("hidden");
      }

      if (hasCompleted && !quizActive) {
        renderMyResult(data.my_status.result);
      } else if (!hasCompleted) {
        myResultSection.classList.add("hidden");
      }

      if (!quizActive) {
        roomGrid.classList.remove("hidden");
        renderShared(data);
      } else {
        roomGrid.classList.add("hidden");
        sharedSection.classList.add("hidden");
      }

      if (hasCompleted) {
        clearProgress();
      }
    } catch (err) {
      if (stateRoom.classList.contains("hidden")) {
        showError("Ошибка", "Не удалось подключиться к серверу.");
      }
    }
  }


  function startPolling() {
    stopPolling();
    pollTimer = setInterval(() => {
      if (!quizActive && !document.hidden) {
        loadRoomState();
      }
    }, 1500);
  }


  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }


  async function copyText(text, label) {
    let copied = false;
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      document.body.removeChild(ta);
    }

    if (copied) {
      copyStatus.textContent = label;
      copyStatus.classList.remove("hidden");
      setTimeout(() => copyStatus.classList.add("hidden"), 2500);
    }
  }


  btnQuizPrev.addEventListener("click", () => {
    if (currentIdx > 0 && !isTransitioning) {
      currentIdx -= 1;
      saveProgress();
      renderQuestion();
    }
  });


  btnTakeQuiz.addEventListener("click", async () => {
    await ensureQuestions();
    startQuiz(false);
  });


  btnImportSolo.addEventListener("click", async () => {
    btnImportSolo.disabled = true;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/import-solo`, {
        method: "POST",
      });
      if (!res.ok) {
        await window.WTPModal.alert("Не удалось подгрузить результат.");
        return;
      }
      await loadRoomState();
    } finally {
      btnImportSolo.disabled = false;
    }
  });


  btnVerify.addEventListener("click", () => {
    verifyRoomId.textContent = roomId;
    verifyUserId.textContent = myParticipantNumber !== null ? `#${myParticipantNumber}` : "";
    verifyUserId.classList.remove("revealed");
    verifyOverlay.classList.remove("hidden");
  });


  btnVerifyClose.addEventListener("click", () => {
    verifyOverlay.classList.add("hidden");
  });


  verifyUserId.addEventListener("click", () => {
    verifyUserId.classList.toggle("revealed");
  });


  btnExitQuiz.addEventListener("click", async () => {
    clearProgress();
    quizActive = false;
    answers = {};
    quizSection.classList.add("hidden");
    btnExitQuiz.classList.add("hidden");
    await loadRoomState();
  });


  btnCopyUrl.addEventListener("click", () => {
    copyText(joinUrlInput.value, "Ссылка скопирована.");
  });


  btnCopyCode.addEventListener("click", () => {
    copyText(roomId, "Код скопирован.");
  });


  roomQrImg.addEventListener("click", () => {
    if (joinUrlInput.value) {
      copyText(joinUrlInput.value, "Ссылка скопирована.");
    }
  });


  roomCodeDisplay.addEventListener("click", () => {
    copyText(roomId, "Код скопирован.");
  });


  btnDeleteRoom.addEventListener("click", async () => {
    const ok = await window.WTPModal.confirm("Удалить комнату?");
    if (!ok) return;
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      window.location.href = "/";
    }
  });


  loadRoomState().then(startPolling);
})();
