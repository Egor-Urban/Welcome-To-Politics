// static/compass.js

window.WTPCompass = (function () {
  const QUADRANT_HEX = {
    red: "#c62828",
    blue: "#1565c0",
    green: "#2e7d32",
    yellow: "#b28704",
  };


  function drawCompass(container, participants) {
    const size = 460;
    const pad = 44;
    const plot = size - pad * 2;
    const mid = size / 2;

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.setAttribute("class", "compass-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Политический компас");

    function el(tag, attrs, text) {
      const node = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        node.setAttribute(k, String(v));
      }
      if (text !== undefined) {
        node.textContent = text;
      }
      return node;
    }

    const half = plot / 2;
    svg.appendChild(el("rect", { x: pad, y: pad, width: half, height: half, fill: "#fceaea" }));
    svg.appendChild(el("rect", { x: mid, y: pad, width: half, height: half, fill: "#eaf0fc" }));
    svg.appendChild(el("rect", { x: pad, y: mid, width: half, height: half, fill: "#eaf7ed" }));
    svg.appendChild(el("rect", { x: mid, y: mid, width: half, height: half, fill: "#fcf6e3" }));

    const q1 = pad + half / 2;
    const q3 = mid + half / 2;
    [q1, q3].forEach((pos) => {
      svg.appendChild(
        el("line", {
          x1: pos,
          y1: pad,
          x2: pos,
          y2: pad + plot,
          stroke: "#d8d8d8",
          "stroke-width": 1,
        })
      );
      svg.appendChild(
        el("line", {
          x1: pad,
          y1: pos,
          x2: pad + plot,
          y2: pos,
          stroke: "#d8d8d8",
          "stroke-width": 1,
        })
      );
    });

    svg.appendChild(
      el("line", {
        x1: mid,
        y1: pad,
        x2: mid,
        y2: pad + plot,
        stroke: "#222222",
        "stroke-width": 1.5,
      })
    );
    svg.appendChild(
      el("line", {
        x1: pad,
        y1: mid,
        x2: pad + plot,
        y2: mid,
        stroke: "#222222",
        "stroke-width": 1.5,
      })
    );

    svg.appendChild(
      el(
        "text",
        {
          x: mid,
          y: 26,
          "text-anchor": "middle",
          "font-size": 13,
          "font-weight": "700",
          fill: "#000000",
        },
        "АВТОРИТАРИЗМ"
      )
    );
    svg.appendChild(
      el(
        "text",
        {
          x: mid,
          y: size - 16,
          "text-anchor": "middle",
          "font-size": 13,
          "font-weight": "700",
          fill: "#000000",
        },
        "ЛИБЕРТАРИЗМ"
      )
    );
    svg.appendChild(
      el(
        "text",
        {
          x: 12,
          y: mid,
          "text-anchor": "middle",
          "font-size": 13,
          "font-weight": "700",
          fill: "#000000",
          transform: `rotate(-90 12 ${mid})`,
        },
        "ЛЕВО"
      )
    );
    svg.appendChild(
      el(
        "text",
        {
          x: size - 12,
          y: mid,
          "text-anchor": "middle",
          "font-size": 13,
          "font-weight": "700",
          fill: "#000000",
          transform: `rotate(90 ${size - 12} ${mid})`,
        },
        "ПРАВО"
      )
    );

    const sorted = [...(participants || [])].sort(
      (a, b) => (a.is_me ? 1 : 0) - (b.is_me ? 1 : 0)
    );

    sorted.forEach((p) => {
      const econ = Math.max(-100, Math.min(100, Number(p.econ) || 0));
      const auth = Math.max(-100, Math.min(100, Number(p.auth) || 0));
      const px = mid + (econ / 100) * half;
      const py = mid - (auth / 100) * half;
      const color = QUADRANT_HEX[p.quadrant_color] || "#000000";

      const g = el("g", {});
      const title = el(
        "title",
        {},
        `${p.label}${p.is_me ? " (Вы)" : ""}: Экономика ${econ}, Власть ${auth}, Протест ${p.protest}`
      );
      g.appendChild(title);

      if (p.is_me) {
        g.appendChild(el("circle", { cx: px, cy: py, r: 8, fill: "#000000" }));
        g.appendChild(el("circle", { cx: px, cy: py, r: 3, fill: "#ffffff" }));
        g.appendChild(
          el(
            "text",
            {
              x: px + 10,
              y: py + 4,
              "font-size": 12,
              "font-weight": "700",
              fill: "#000000",
            },
            `Вы (#${p.participant_number})`
          )
        );
      } else {
        g.appendChild(el("circle", { cx: px, cy: py, r: 5.5, fill: color }));
        if (sorted.length <= 40) {
          g.appendChild(
            el(
              "text",
              {
                x: px + 7,
                y: py + 3.5,
                "font-size": 11,
                fill: "#222222",
              },
              `#${p.participant_number}`
            )
          );
        }
      }

      svg.appendChild(g);
    });

    container.innerHTML = "";
    container.appendChild(svg);
  }


  function renderPie(container, participants) {
    const quadrants = [
      { name: "Авторитарный Левый", color: QUADRANT_HEX.red },
      { name: "Авторитарный Правый", color: QUADRANT_HEX.blue },
      { name: "Либертарный Левый", color: QUADRANT_HEX.green },
      { name: "Либертарный Правый", color: QUADRANT_HEX.yellow },
    ];

    const counts = {};
    quadrants.forEach((q) => {
      counts[q.name] = 0;
    });
    (participants || []).forEach((p) => {
      if (counts[p.quadrant_name] !== undefined) {
        counts[p.quadrant_name] += 1;
      }
    });

    const total = (participants || []).length;
    const svgNS = "http://www.w3.org/2000/svg";
    const size = 150;
    const cx = size / 2;
    const cy = size / 2;
    const r = 68;

    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.setAttribute("class", "pie-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Распределение по политическим направлениям");

    function el(tag, attrs) {
      const node = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        node.setAttribute(k, String(v));
      }
      return node;
    }

    if (total === 0) {
      svg.appendChild(el("circle", { cx, cy, r, fill: "#e6e9ed" }));
    } else {
      let startAngle = -Math.PI / 2;
      quadrants.forEach((q) => {
        const count = counts[q.name];
        if (count === 0) return;
        if (count === total) {
          svg.appendChild(el("circle", { cx, cy, r, fill: q.color }));
          return;
        }
        const sliceAngle = (count / total) * Math.PI * 2;
        const endAngle = startAngle + sliceAngle;
        const x1 = cx + r * Math.cos(startAngle);
        const y1 = cy + r * Math.sin(startAngle);
        const x2 = cx + r * Math.cos(endAngle);
        const y2 = cy + r * Math.sin(endAngle);
        const largeArc = sliceAngle > Math.PI ? 1 : 0;
        const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
        svg.appendChild(el("path", { d, fill: q.color }));
        startAngle = endAngle;
      });
    }

    const legend = document.createElement("ul");
    legend.className = "pie-legend";
    quadrants.forEach((q) => {
      const count = counts[q.name];
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      const li = document.createElement("li");
      const sw = document.createElement("span");
      sw.className = "dot-swatch";
      sw.style.backgroundColor = q.color;
      li.appendChild(sw);
      li.appendChild(document.createTextNode(`${q.name}: ${count} (${pct}%)`));
      legend.appendChild(li);
    });

    container.innerHTML = "";
    container.appendChild(svg);
    container.appendChild(legend);
  }


  function renderGroupProtest(container, participants) {
    const list = participants || [];
    const avg =
      list.length > 0
        ? Math.round((list.reduce((acc, p) => acc + (Number(p.protest) || 0), 0) / list.length) * 10) / 10
        : 0;
    const clamped = Math.max(-100, Math.min(100, avg));
    const widthPct = Math.abs(clamped) / 2;

    let mood = "Нейтрально";
    if (clamped > 5) mood = "Активисты";
    else if (clamped < -5) mood = "Лоялисты";

    const signed = avg > 0 ? `+${avg}` : `${avg}`;
    const fillClass = clamped >= 0 ? "pos" : "neg";

    container.innerHTML =
      `<div class="protest-scale-labels"><span>Лоялисты (-100)</span><span>0</span><span>Активисты (+100)</span></div>` +
      `<div class="protest-scale-track">` +
      `<div class="protest-scale-fill ${fillClass}" style="width:${widthPct}%"></div>` +
      `<div class="protest-scale-center"></div>` +
      `</div>` +
      `<div class="protest-scale-value">Среднее по группе: ${signed} (${mood})</div>`;
  }


  function renderGroupLoyalty(container, participants) {
    const list = participants || [];
    const avg =
      list.length > 0
        ? Math.round((list.reduce((acc, p) => acc + (Number(p.loyalty) || 0), 0) / list.length) * 10) / 10
        : 0;
    const clamped = Math.max(-100, Math.min(100, avg));
    const widthPct = Math.abs(clamped) / 2;

    let label = "Нейтрально";
    if (clamped > 10) label = "Лояльность";
    else if (clamped < -10) label = "Недоверие";

    const signed = avg > 0 ? `+${avg}` : `${avg}`;
    const fillClass = clamped >= 0 ? "pos" : "neg";

    container.innerHTML =
      `<div class="protest-scale-labels"><span>Недоверие (-100)</span><span>0</span><span>Лояльность (+100)</span></div>` +
      `<div class="protest-scale-track">` +
      `<div class="protest-scale-fill loyalty-scale-fill ${fillClass}" style="width:${widthPct}%"></div>` +
      `<div class="protest-scale-center"></div>` +
      `</div>` +
      `<div class="protest-scale-value">Среднее по группе: ${signed} (${label})</div>`;
  }


  return {
    render: drawCompass,
    renderPie,
    renderGroupProtest,
    renderGroupLoyalty,
    QUADRANT_HEX,
  };
})();
