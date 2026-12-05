// static/index.js

(function () {
  const createForm = document.getElementById("create-room-form");
  const titleInput = document.getElementById("room-title");
  const joinForm = document.getElementById("join-room-form");
  const joinInput = document.getElementById("join-room-id");
  const roomsList = document.getElementById("rooms-list");
  const roomsLoading = document.getElementById("rooms-loading");
  const homeLogoImg = document.getElementById("home-logo-img");

  const soloCtaBox = document.getElementById("solo-cta-box");
  const btnSoloStart = document.getElementById("btn-solo-start");
  const soloResultPanel = document.getElementById("solo-result-panel");
  const soloCompassContainer = document.getElementById("solo-compass-container");
  const soloQuadrantName = document.getElementById("solo-quadrant-name");
  const soloQuadrantDesc = document.getElementById("solo-quadrant-desc");
  const soloAxesSummary = document.getElementById("solo-axes-summary");
  const soloAnsweredSummary = document.getElementById("solo-answered-summary");
  const btnSoloRetake = document.getElementById("btn-solo-retake");
  const btnSoloDelete = document.getElementById("btn-solo-delete");

  const btnOpenQr = document.getElementById("btn-open-qr");
  const btnCloseQr = document.getElementById("btn-close-qr");
  const qrModal = document.getElementById("qr-modal");
  const qrVideo = document.getElementById("qr-video");

  let qrStream = null;
  let qrScanActive = false;
  let qrRafId = null;


  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }


  function formatSigned(v) {
    const num = Number(v) || 0;
    return num > 0 ? `+${num}` : `${num}`;
  }


  function setLogoByLoyalty(isMaxLoyalty) {
    if (isMaxLoyalty) {
      homeLogoImg.onerror = () => {
        homeLogoImg.src = "/logo.svg";
      };
      homeLogoImg.src = "/putin.svg";
    } else {
      homeLogoImg.src = "/logo.svg";
    }
  }


  async function loadSolo() {
    try {
      const res = await fetch("/api/solo", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();

      if (!data.has_result || !data.result) {
        soloResultPanel.classList.add("hidden");
        soloCtaBox.classList.remove("hidden");
        return;
      }

      const r = data.result;
      if (Number(r.loyalty) === 100) {
        setLogoByLoyalty(true);
      }

      soloCtaBox.classList.add("hidden");
      soloResultPanel.classList.remove("hidden");

      window.WTPCompass.render(soloCompassContainer, [
        {
          participant_number: 1,
          label: "Вы",
          is_me: true,
          econ: r.econ,
          auth: r.auth,
          protest: r.protest,
          quadrant_color: r.quadrant_color,
        },
      ]);

      soloQuadrantName.textContent = r.quadrant_name;
      soloQuadrantName.style.color =
        window.WTPCompass.QUADRANT_HEX[r.quadrant_color] || "#1f2933";
      soloQuadrantDesc.textContent = r.quadrant_desc;

      soloAxesSummary.innerHTML =
        `<div class="axis-row"><div class="axis-label"><span>Экономика (Лево / Право)</span><strong>${formatSigned(r.econ)}</strong></div></div>` +
        `<div class="axis-row"><div class="axis-label"><span>Власть (Либерт. / Авторит.)</span><strong>${formatSigned(r.auth)}</strong></div></div>` +
        `<div class="axis-row"><div class="axis-label"><span>Протест (Лоялист / Активист)</span><strong>${formatSigned(r.protest)}</strong></div></div>` +
        `<div class="axis-row"><div class="axis-label"><span>Отношение к власти</span><strong>${formatSigned(r.loyalty)}</strong></div></div>`;

      soloAnsweredSummary.textContent = `Отвечено на ${r.answered_count} из ${r.total_questions} вопросов.`;
    } catch {
      return;
    }
  }


  async function loadRooms() {
    roomsLoading.classList.remove("hidden");
    roomsList.innerHTML = "";

    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load");
      const data = await res.json();
      roomsLoading.classList.add("hidden");
      if (data.max_loyalty_100) {
        setLogoByLoyalty(true);
      }

      if (!data.rooms || data.rooms.length === 0) {
        return;
      }

      data.rooms.forEach((room) => {
        const li = document.createElement("li");
        li.className = "room-item";

        const isOwner = room.role === "owner";
        const rolePart = isOwner
          ? `<span class="owner-label-salad">Владелец</span>`
          : `<span class="member-label-blue">Участник</span>`;
        const quizLabel = room.has_completed ? "опрос пройден" : "опрос не пройден";
        const infoText = isOwner
          ? `прошли: ${room.completed_count}`
          : `${quizLabel} - прошли: ${room.completed_count}`;

        const left = document.createElement("div");
        left.innerHTML =
          `<a href="/r/${encodeURIComponent(room.id)}"><strong>${escapeHtml(room.title)}</strong></a>` +
          rolePart +
          `<br><span class="muted">${escapeHtml(infoText)}</span>`;

        const actions = document.createElement("div");
        actions.className = "room-actions";

        const enterLink = document.createElement("a");
        enterLink.href = `/r/${encodeURIComponent(room.id)}`;
        const enterBtn = document.createElement("button");
        enterBtn.type = "button";
        enterBtn.className = "small";
        enterBtn.textContent = "Открыть";
        enterLink.appendChild(enterBtn);
        actions.appendChild(enterLink);

        if (isOwner) {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "danger small";
          delBtn.textContent = "Удалить";
          delBtn.addEventListener("click", async () => {
            const ok = await window.WTPModal.confirm(`Удалить «${room.title}»?`);
            if (!ok) return;
            const delRes = await fetch(`/api/rooms/${encodeURIComponent(room.id)}`, {
              method: "DELETE",
            });
            if (delRes.ok) {
              loadRooms();
            }
          });
          actions.appendChild(delBtn);
        } else {
          const leaveBtn = document.createElement("button");
          leaveBtn.type = "button";
          leaveBtn.className = "small";
          leaveBtn.textContent = "Выйти";
          leaveBtn.addEventListener("click", async () => {
            const leaveRes = await fetch(`/api/rooms/${encodeURIComponent(room.id)}/leave`, {
              method: "POST",
            });
            if (leaveRes.ok) {
              loadRooms();
            }
          });
          actions.appendChild(leaveBtn);
        }

        li.appendChild(left);
        li.appendChild(actions);
        roomsList.appendChild(li);
      });
    } catch (err) {
      roomsLoading.textContent = "Не удалось загрузить список комнат.";
    }
  }


  function extractCode(rawValue) {
    let val = String(rawValue || "").trim();
    const match = val.match(/\/r\/([A-Za-z0-9_-]+)/i);
    if (match) {
      val = match[1];
    }
    return val.toLowerCase();
  }


  function stopQrScanner() {
    qrScanActive = false;
    if (qrRafId) {
      cancelAnimationFrame(qrRafId);
      qrRafId = null;
    }
    if (qrStream) {
      qrStream.getTracks().forEach((t) => t.stop());
      qrStream = null;
    }
    qrVideo.srcObject = null;
    qrModal.classList.add("hidden");
  }


  async function startQrScanner() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      await window.WTPModal.alert("Камера недоступна в этом браузере (требуется HTTPS).");
      return;
    }

    qrModal.classList.remove("hidden");

    try {
      qrStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      qrVideo.srcObject = qrStream;
      await qrVideo.play();
      qrScanActive = true;

      const detector =
        "BarcodeDetector" in window
          ? new window.BarcodeDetector({ formats: ["qr_code"] })
          : null;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const scanFrame = async () => {
        if (!qrScanActive) return;
        if (qrVideo.readyState >= 2) {
          let foundRaw = null;
          if (detector) {
            try {
              const codes = await detector.detect(qrVideo);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                foundRaw = codes[0].rawValue;
              }
            } catch {
              foundRaw = null;
            }
          }
          if (!foundRaw && typeof window.jsQR === "function" && qrVideo.videoWidth > 0) {
            canvas.width = qrVideo.videoWidth;
            canvas.height = qrVideo.videoHeight;
            ctx.drawImage(qrVideo, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const res = window.jsQR(imgData.data, imgData.width, imgData.height);
            if (res && res.data) {
              foundRaw = res.data;
            }
          }

          if (foundRaw) {
            const code = extractCode(foundRaw);
            stopQrScanner();
            if (/^[a-z0-9_-]{4,32}$/.test(code)) {
              window.location.href = `/r/${encodeURIComponent(code)}`;
            } else {
              await window.WTPModal.alert("Неверный QR-код комнаты.");
            }
            return;
          }
        }
        qrRafId = requestAnimationFrame(scanFrame);
      };

      qrRafId = requestAnimationFrame(scanFrame);
    } catch {
      stopQrScanner();
      await window.WTPModal.alert("Не удалось получить доступ к камере.");
    }
  }


  createForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title || null }),
    });
    if (res.ok) {
      const data = await res.json();
      window.location.href = `/r/${encodeURIComponent(data.id)}`;
    }
  });


  joinForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = extractCode(joinInput.value);
    if (!code) return;
    window.location.href = `/r/${encodeURIComponent(code)}`;
  });


  btnSoloStart.addEventListener("click", () => {
    window.location.href = "/solo";
  });


  btnSoloRetake.addEventListener("click", () => {
    window.location.href = "/solo";
  });


  btnSoloDelete.addEventListener("click", async () => {
    const ok = await window.WTPModal.confirm("Удалить индивидуальный результат?");
    if (!ok) return;
    const res = await fetch("/api/solo", { method: "DELETE" });
    if (res.ok) {
      loadSolo();
    }
  });


  btnOpenQr.addEventListener("click", startQrScanner);
  btnCloseQr.addEventListener("click", stopQrScanner);
  qrModal.addEventListener("click", (e) => {
    if (e.target === qrModal) stopQrScanner();
  });


  loadSolo();
  loadRooms();
})();
