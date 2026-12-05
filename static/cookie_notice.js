// static/cookie_notice.js

(function () {
  function hasNoticeCookie() {
    return document.cookie.split(";").some((c) => c.trim().startsWith("wtp_cookie_notice=1"));
  }


  function clearNoticeCookie() {
    document.cookie = "wtp_cookie_notice=; Max-Age=0; path=/; SameSite=Lax";
  }


  if (!hasNoticeCookie()) {
    return;
  }

  try {
    if (localStorage.getItem("wtp_cookies_ack") === "1") {
      clearNoticeCookie();
      return;
    }
  } catch {
    return;
  }

  const banner = document.createElement("div");
  banner.className = "cookie-banner";

  const text = document.createElement("span");
  text.textContent =
    "Для работы групп и сохранения анонимной сессии сайт использует технические файлы cookie.";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-salad small";
  btn.textContent = "Понятно";
  btn.addEventListener("click", () => {
    clearNoticeCookie();
    try {
      localStorage.setItem("wtp_cookies_ack", "1");
    } catch {
      banner.remove();
      return;
    }
    banner.remove();
  });

  banner.appendChild(text);
  banner.appendChild(btn);
  document.body.appendChild(banner);
})();
