// What gives way in the conversation's panel so that the question and all its answers stand in sight (ADR
// 0101): first the words about the last round, then what only explains the question. Each step is tried on
// the page as it stands, the most said first, and nothing given up is lost: "More" shows it whole, and then
// the panel scrolls. The sheet (lab.css, `data-less`) says how each looks.

/** What is given up, by name: `did` the person's own words past one line, `what` the list of what changed past
 *  one line, `reply` her answer past the lines there is room for, `close` the air between the parts; then
 *  `nowhat` and `noreply` whole; then, past the lines there is room for, the question's `why`, the `because` of
 *  her advice and the `notes` of the options. */
export type Given = "did" | "what" | "reply" | "close" | "nowhat" | "noreply" | "why" | "because" | "notes";

const ONE_LINE: readonly Given[] = ["did", "nowhat", "noreply"];
/** The steps, the most said first. */
export const STEPS: readonly (readonly Given[])[] = [
  [],
  ["did"],
  ["did", "what"],
  ["did", "what", "reply"],
  ["did", "what", "reply", "close"],
  ["did", "nowhat", "reply", "close"],
  ["did", "what", "noreply", "close"],
  [...ONE_LINE, "close"],
  [...ONE_LINE, "close", "why"],
  [...ONE_LINE, "close", "why", "because"],
  [...ONE_LINE, "close", "why", "because", "notes"],
];
/** What is cut to lines and not left out, what was given up last first; and the fewest lines each keeps: one line
 *  of her reply, or of an option, says nothing. */
const LINES: readonly { given: Given; of: string; least: number }[] = [
  { given: "notes", of: ".lm-lab-opt .lm-dc-opt__note", least: 2 },
  { given: "because", of: ".lm-lab-opt__why", least: 1 },
  { given: "why", of: ".lm-dc-q__why", least: 1 },
  { given: "reply", of: ".lm-lab-told__reply", least: 2 },
];

/** What the person opened with "More": nothing of it gives way, and the other part stays as short as it can. */
export type Opened = "told" | "ask";
const stepsWith = (opened: string | undefined): readonly (readonly Given[])[] => (opened === "told" ? [[]] : opened === "ask" ? [ONE_LINE] : STEPS);

/** Nothing gives way: what has no room scrolls. */
export function staysWhole(body: HTMLElement): void {
  delete body.dataset.less;
  for (const el of body.querySelectorAll<HTMLElement>("[data-more-of]")) el.hidden = true;
}

const cut = (el: Element) => el.scrollHeight > el.clientHeight + 1;

/** Sets the body of the panel to the first step at which all of it stands in its place, the last one when none
 *  does, and shows "More" where something was given up. */
export function giveWay(body: HTMLElement): void {
  // tried without a scroll bar: one that came with a try that was too long takes its width from every line,
  // and then stays, since what had fitted no longer does
  body.style.overflowY = "hidden";
  // to the pixel: one too many already brings the bar
  const fits = () => body.scrollHeight <= body.clientHeight;
  const all = (sel: string) => [...body.querySelectorAll<HTMLElement>(sel)];
  const mores = all("[data-more-of]");
  const opened = body.dataset.opened;
  for (const el of mores) el.hidden = el.dataset.moreOf !== opened;
  const set = (step: readonly Given[]) => {
    if (step.length) body.dataset.less = step.join(" ");
    else delete body.dataset.less;
  };
  const lines = (name: Given, n: number) => body.style.setProperty(`--lm-lab-${name}`, String(n));
  for (const l of LINES) lines(l.given, l.least);
  let at: readonly Given[] = [];
  for (at of stepsWith(opened)) {
    set(at);
    if (fits()) break;
  }
  // the room that is left goes back into what was cut, line by line
  if (fits())
    for (const { given, of, least } of LINES) {
      if (!at.includes(given)) continue;
      for (let n = least + 1; all(of).some(cut); n++) {
        lines(given, n);
        if (fits()) continue;
        lines(given, n - 1);
        break;
      }
    }
  body.style.overflowY = "";
  const short = (of: string, gone: Given) => all(of).some((el) => at.includes(gone) || cut(el));
  const gone = {
    told: short(".lm-lab-told__reply", "noreply") || short(".lm-lab-told__what", "nowhat"),
    ask: LINES.some((l) => l.given !== "reply" && all(l.of).some(cut)),
  };
  for (const el of mores) if (el.dataset.moreOf !== opened) el.hidden = !gone[el.dataset.moreOf as Opened];
}
