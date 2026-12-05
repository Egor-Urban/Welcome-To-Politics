// static/modal.js

window.WTPModal = (function () {
  function openDialog(message, buttons) {
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "wtp-modal-backdrop";

      const box = document.createElement("div");
      box.className = "wtp-modal-box";
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");

      const text = document.createElement("p");
      text.className = "wtp-modal-text";
      text.textContent = message;
      box.appendChild(text);

      const actions = document.createElement("div");
      actions.className = "wtp-modal-actions";

      function close(value) {
        document.removeEventListener("keydown", onKey);
        backdrop.remove();
        resolve(value);
      }

      function onKey(e) {
        if (e.key === "Escape") {
          close(false);
        }
      }

      buttons.forEach((btnDef) => {
        const btn = document.createElement("button");
        btn.type = "button";
        if (btnDef.className) btn.className = btnDef.className;
        btn.textContent = btnDef.label;
        btn.addEventListener("click", () => close(btnDef.value));
        actions.appendChild(btn);
      });

      box.appendChild(actions);
      backdrop.appendChild(box);
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) close(false);
      });
      document.addEventListener("keydown", onKey);
      document.body.appendChild(backdrop);
    });
  }


  function confirm(message, confirmLabel = "Удалить", confirmClass = "danger") {
    return openDialog(message, [
      { label: "Отмена", value: false, className: "" },
      { label: confirmLabel, value: true, className: confirmClass },
    ]);
  }


  function alert(message) {
    return openDialog(message, [
      { label: "ОК", value: true, className: "primary" },
    ]);
  }


  return { confirm, alert };
})();
