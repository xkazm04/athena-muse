// Both pages: the look the window asks for, and a paper drawn from its blocks, the same for every arm.
document.documentElement.dataset.look = new URLSearchParams(location.search).get("look") ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
function draw(into, blocks) {
  into.replaceChildren();
  let table = null;
  for (const b of blocks) {
    if (b.k !== "row") table = null;
    if (b.k === "row") {
      table ??= into.appendChild(document.createElement("table"));
      const row = table.insertRow();
      for (const c of b.cells) row.insertCell().textContent = c;
      continue;
    }
    const el = into.appendChild(document.createElement(b.k === "h" ? "h3" : "p"));
    if (b.k === "li") el.className = "li";
    el.textContent = b.t;
  }
  if (!blocks.length) into.appendChild(document.createElement("p")).textContent = "There is nothing on it.";
}
