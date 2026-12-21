// Looks: themes for the first-run setup, made for viewers in the UAE (prototype). A Look chip in the header,
// shown while the setup is on the stage, switches Lumen (the default), Pearl (the secondary look) and Dune; the
// choice is kept on this computer. looks.css holds the looks; this file only sets .frame[data-look] and draws the chip.
(() => {
  const { h } = L;
  const KEY = "athena-next:lumen:look";
  const LOOKS = {
    lumen: ["Lumen", "", "The default: deep blue night, cyan blueprint", ["#9db9ff", "#86e3cf", "#18244f"]],
    pearl: ["Pearl", "لؤلؤ", "Daylight: ivory, sea teal, bronze gold", ["#0f5a53", "#b48a45", "#f3eee4"]],
    dune: ["Dune", "كثبان", "Desert at night: gold, turquoise, a serif greeting", ["#e8c07a", "#7fd3c0", "#4a2a12"]],
  };
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return LOOKS[v] ? v : "lumen"; } catch { return "lumen"; } };
  let look = read(), popEl = null;
  const frame = document.querySelector(".frame"), status = document.querySelector(".bar .status");
  if (!frame || !status) return;

  const chip = h("button.chip.lookchip", { type: "button", "aria-haspopup": "dialog", on: { click: e => { e.stopPropagation(); popEl ? close() : open(); } } });
  const reply = status.querySelector(".replychip");
  reply ? reply.after(chip) : status.append(chip);

  function apply() {
    if (look === "lumen") delete frame.dataset.look; else frame.dataset.look = look;
    const [name, , , sw] = LOOKS[look];
    chip.innerHTML = `<span class="sw">${sw.map(c => `<i style="background:${c}"></i>`).join("")}</span><b>${name}</b>`;
    chip.title = `Look: ${name}. Themes for the setup (prototype)`;
    chip.setAttribute("aria-label", chip.title);
  }
  function set(v) { look = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} apply(); }

  function close() { popEl?.remove(); popEl = null; chip.setAttribute("aria-expanded", "false"); }
  function open() {
    close();
    popEl = h("div.pop.lookpop", { role: "dialog", "aria-label": "Look" },
      h("button.x", { type: "button", "aria-label": "Close", html: L.ICON.x, on: { click: close } }),
      h("h4", "Look of the setup"),
      h("div.muted", { style: { fontSize: "12px", marginBottom: "10px" } }, "Two themes for viewers in the UAE, beside the default: Pearl first, Dune to compare. The projects keep Lumen. Kept on this computer."),
      Object.entries(LOOKS).map(([k, [label, ar, sub]]) => h("button.replyopt", { type: "button", "aria-pressed": String(k === look), data: { v: k }, on: { click: () => { set(k); close(); } } },
        h("span.lki", { data: { v: k } }, h("i"), h("i")),
        h("span", h("b", label, ar ? h("span.ar", { lang: "ar", dir: "rtl" }, ar) : null), h("small", sub)))));
    popEl.addEventListener("click", e => e.stopPropagation());
    frame.append(popEl);
    // below the chip, its right edge on the chip's, in the frame's design pixels
    const fr = frame.getBoundingClientRect(), k = fr.height / frame.offsetHeight, r = chip.getBoundingClientRect();
    const x = Math.max(16, (r.right - fr.left) / k - popEl.offsetWidth), y = (r.bottom - fr.top) / k + 10;
    popEl.style.left = x + "px"; popEl.style.top = y + "px";
    chip.setAttribute("aria-expanded", "true");
  }
  document.addEventListener("click", () => popEl && close());
  document.addEventListener("keydown", e => { if (e.key === "Escape" && popEl) { e.stopPropagation(); close(); } }, true);
  window.addEventListener("hashchange", close);
  apply();
})();
