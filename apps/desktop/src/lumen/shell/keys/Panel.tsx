// A key, step by step, over the question box (ADR 0223). It has the material and the line of what waits for a
// signature (ADR 0218): what is said stands above the line, what the person does on it. Every word here is ours; what
// Athena asked for only says whose key it is and what for.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { KEY_HOSTS, type KeyKind, type KeyList, type KeyOwner, type KeyProvider, type KeyRef, type KeyRow, type KeyTried } from "../../../lib/contract";
import { setUsageSetting } from "../../../lib/api";
import { useMain } from "../../../main/store";
import { money } from "../../locale/cost";
import { andList, dateFormat } from "../../locale/format";
import { t } from "../../locale/t";
import { Icon } from "../parts";
import { writeAsk } from "../state";
import { KeyInput, takeFrom } from "./KeyInput";
import { addKey, askSure, closeKeys, dropKey, keepKey, keysMoved, removable, removeKey, takeCaught, tryKey, useKeys, type Step } from "./store";
import "./keys.css";

const ORDER: readonly KeyProvider[] = ["anthropic", "openai", "meta"];
const DRAWERS: readonly KeyOwner[] = ["leonardo"];
/** So long the window may be hidden before an open field is put away. */
const HIDDEN_MS = 60_000;

const whose = (p: KeyOwner) => t(`settings.key.provider.${p}`);
const nameOf = ({ provider, kind }: KeyRef) => t(kind === "admin" ? "keys.name.admin" : "keys.name", { provider: whose(provider) });

/** Goes to Settings, where the way she thinks is chosen. */
function toEngine(): void {
  closeKeys();
  useMain.getState().navigate({ view: "settings", item: "engine" });
}

/** The key is there to draw with: from now on it does. */
async function draws(): Promise<void> {
  closeKeys();
  await setUsageSetting("pictures_generator", "leonardo").catch(() => undefined);
}

// ---------- the steps ----------

/** One of a few, as beads on the line. */
function Beads<T>({ label, of, name, note, onPick }: { label: string; of: readonly T[]; name: (x: T) => string; note?: (x: T) => string; onPick: (x: T) => void }) {
  return (
    <div className="lm-ky-beads" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      {of.map((x) => (
        <button key={name(x)} type="button" onClick={() => onPick(x)}>
          <i aria-hidden="true" data-lit={note?.(x) ? "" : undefined} />
          {name(x)}
          {note?.(x) ? <small>{note(x)}</small> : null}
        </button>
      ))}
    </div>
  );
}

function Pick({ kind, list }: { kind?: KeyKind; list: KeyList | null }) {
  const there = (k: KeyKind) => (p: KeyOwner) => (list?.keys.some((r) => r.kind === k && r.provider === p && r.source !== "absent") ? t("keys.there") : "");
  return (
    <>
      <Title says={t("keys.pick")} />
      {kind !== "admin" && kind !== "drawing" ? <Beads label={t("keys.pick.model")} of={ORDER} name={whose} note={there("model")} onPick={(p) => addKey(p, "model")} /> : null}
      {!kind || kind === "drawing" ? <Beads label={t("keys.pick.drawing")} of={DRAWERS} name={whose} note={there("drawing")} onPick={(p) => addKey(p, "drawing")} /> : null}
      {!kind || kind === "admin" ? <Beads label={t("keys.pick.admin")} of={ORDER.slice(0, 2)} name={whose} note={there("admin")} onPick={(p) => addKey(p, "admin")} /> : null}
    </>
  );
}

/** A key that this computer's environment holds: it wins over any kept here, and is not Athena's to change. */
const Outside = ({ row }: { row: KeyRow }) => (
  <>
    <Title says={t("keys.outside")} />
    <p className="lm-ky-says">{t("keys.outside.says", { variable: `\u2066${row.variable}\u2069` })}</p>
    <Line />
    <Acts>
      <Act main onClick={closeKeys}>
        {t("keys.done")}
      </Act>
    </Acts>
  </>
);

function FieldStep({ step, list }: { step: Extract<Step, { at: "field" | "asking" }>; list: KeyList | null }) {
  const { ref } = step;
  const asking = step.at === "asking";
  const input = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(false);
  useLayoutEffect(() => {
    const key = takeCaught();
    if (!key || !input.current) return;
    input.current.value = key;
    setFilled(true);
  }, [step]);
  const why = asking ? undefined : step.why;
  const row = list?.keys.find((r) => r.kind === ref.kind && r.provider === ref.provider);
  if (row?.source === "env") return <Outside row={row} />; // what is typed here would be used by nobody
  return (
    <>
      <Title says={t(ref.kind === "admin" ? "keys.field.admin" : "keys.field", { provider: whose(ref.provider) })} over={why === "caught" ? t("keys.caught") : why === "hers" ? t("keys.hers") : undefined} />
      <p className="lm-ky-says" id="lm-ky-goes">
        {list?.local_only ? t("keys.goes.nowhere") : t("keys.goes", { host: `\u2066${KEY_HOSTS[ref.provider]}\u2069` })} {t(list?.sealed === false ? "keys.rests.file" : "keys.rests")}{" "}
        {row && row.source !== "absent" ? t("keys.replaces") : ""}
      </p>
      <form
        className="lm-ky-line"
        data-asking={asking ? "" : undefined}
        aria-busy={asking || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          const key = takeFrom(input.current);
          setFilled(false);
          if (key) void tryKey(ref, key);
        }}
      >
        {asking ? (
          <p>{t("keys.asking", { provider: whose(ref.provider) })}</p>
        ) : (
          <>
            <KeyInput ref={input} data-lm-first="" aria-label={nameOf(ref)} aria-describedby="lm-ky-goes" aria-invalid={step.problem ? true : undefined} placeholder={t("keys.paste")} onFilled={setFilled} />
            <button type="submit" disabled={!filled}>
              {t(list?.local_only ? "keys.go.local" : "keys.go")}
            </button>
          </>
        )}
      </form>
      {step.at === "field" && step.problem ? (
        <p className="lm-ky-bad" role="alert">
          {step.problem}
        </p>
      ) : null}
      {asking ? null : (
        <div className="lm-ky-acts" data-quiet="">
          <Act onClick={() => addKey()}>{t("keys.other")}</Act>
        </div>
      )}
    </>
  );
}

const UNSURE = { no_answer: "keys.unsure.no_answer", local_only: "keys.unsure.local_only", unclear: "keys.unsure.unclear" } as const;

function Told({ tried, list }: { tried: KeyTried; list: KeyList | null }) {
  const provider = whose(tried.provider);
  const row = list?.keys.find((r) => r.kind === tried.kind && r.provider === tried.provider);
  const over = tried.simulated ? t("keys.simulated") : undefined;
  const again = (main: boolean) => (
    <Act main={main} onClick={() => addKey(tried.provider, tried.kind)}>
      {t("keys.again")}
    </Act>
  );
  if (tried.check === "refused")
    return (
      <>
        <Title says={t("keys.refused", { provider })} over={over} how="bad" />
        <p className="lm-ky-says">{t("keys.refused.kept")}</p>
        <Line />
        <Acts>{again(true)}</Acts>
      </>
    );
  if (!tried.kept)
    return (
      <>
        <Title says={t("keys.unsure")} over={over} />
        <p className="lm-ky-says">{t(UNSURE[tried.why ?? "unclear"], { provider })}</p>
        <Line />
        <Acts>
          <Act main onClick={() => void keepKey(tried)}>
            {t("keys.keep")}
          </Act>
          {again(false)}
        </Acts>
      </>
    );
  const spent = tried.kind === "admin" ? row?.real?.usd : undefined;
  return (
    <>
      <Title says={t(tried.check === "works" ? "keys.works" : "keys.kept")} over={over} how="good" />
      <p className="lm-ky-says">
        {tried.check === "unchecked" ? t("keys.kept.says") : spent !== undefined ? t("keys.works.spent", { sum: money(spent) }) : t("keys.works.says", { provider })} {row?.source === "sealed" ? t("keys.rested") : ""}
      </p>
      <Line lit />
      <Acts>
        <Act main onClick={closeKeys}>
          {t("keys.done")}
        </Act>
        {tried.kind === "drawing" ? <Act onClick={() => void draws()}>{t("keys.draw", { provider })}</Act> : null}
        {tried.kind === "model" && !row?.engine ? <Act onClick={toEngine}>{t("keys.think")}</Act> : null}
      </Acts>
    </>
  );
}

const day = (stamp: string) => dateFormat({ day: "numeric", month: "long" }).format(Date.parse(stamp));

/** Where a key rests, and since when. */
function rests(row: KeyRow): string {
  if (row.source === "env") return t("keys.at.env", { variable: `\u2066${row.variable}\u2069` });
  if (row.source === "locked") return t("keys.at.locked");
  if (row.source === "memory") return t("keys.at.memory");
  const where = t(row.source === "file" ? "keys.at.file" : "keys.at.sealed");
  return row.saved ? t("keys.at.since", { where, day: day(row.saved) }) : where;
}

/** What went on it this month: Athena's own calls, or with an admin key everything the organisation spent. */
function Spent({ row }: { row: KeyRow }) {
  if (row.kind === "admin")
    return (
      <span className="lm-ky-sum">
        <b>{row.real?.usd !== undefined ? money(row.real.usd) : "–"}</b>
        <small>{t(row.real?.usd !== undefined || row.real?.state === "ok" ? "keys.spent.all" : row.real?.state === "refused" ? "keys.spent.refused" : row.real?.state === "local_only" ? "keys.unsure.local_only" : "keys.spent.unread")}</small>
      </span>
    );
  return (
    <span className="lm-ky-sum">
      <b>{money(row.spent_usd ?? 0)}</b>
      <small>{t(row.kind === "drawing" ? "keys.spent.drawn" : "keys.spent.hers")}</small>
    </span>
  );
}

function View({ list }: { list: KeyList }) {
  const there = list.keys.filter((r) => r.source !== "absent");
  const none = [...ORDER, ...DRAWERS].flatMap((p) => list.keys.filter((r) => r.provider === p && r.source === "absent")).map(nameOf);
  return (
    <>
      <Title says={there.length ? t("keys.view") : t("keys.view.none")} over={list.simulated ? t("chip.simulated") : undefined} />
      {there.length ? (
        <ul className="lm-ky-rows">
          {there.map((r) => (
            <li key={r.kind + r.provider} data-locked={r.source === "locked" ? "" : undefined}>
              <i aria-hidden="true" />
              <span>
                <b>{nameOf(r)}</b>
                <small>{rests(r)}</small>
              </span>
              <Spent row={r} />
            </li>
          ))}
        </ul>
      ) : null}
      {there.length && none.length ? <p className="lm-ky-says">{t("keys.view.not", { keys: andList(none) })}</p> : null}
      <Acts>
        <Act main onClick={() => addKey()}>
          {t("keys.view.add")}
        </Act>
        {there.some(removable) ? <Act onClick={() => void dropKey()}>{t("keys.view.remove")}</Act> : null}
      </Acts>
    </>
  );
}

function Choose({ rows }: { rows: KeyRow[] }) {
  const mine = rows.filter(removable);
  const outside = rows.filter((r) => !removable(r));
  return (
    <>
      <Title says={mine.length ? t("keys.remove") : t("keys.remove.none")} />
      {mine.length ? <Beads label={t("keys.remove.of")} of={mine} name={nameOf} onPick={askSure} /> : null}
      {outside.map((r) => (
        <p key={r.kind + r.provider} className="lm-ky-says">
          {nameOf(r)}: {rests(r)}
        </p>
      ))}
    </>
  );
}

/** What goes with a key, in the order it matters. */
function goesWith(row: KeyRow): string {
  if (row.kind === "admin") return t("keys.sure.admin");
  if (row.kind === "drawing") return t("keys.sure.drawing");
  const said = [row.engine ? t("keys.sure.engine") : "", row.projects ? t("keys.sure.projects", { n: row.projects }) : ""].filter(Boolean);
  return said.join(" ") || t("keys.sure.nothing");
}

function Sure({ row, problem }: { row: KeyRow; problem?: string }) {
  const [going, setGoing] = useState(false);
  useEffect(() => setGoing(false), [problem]);
  if (!removable(row)) return <Outside row={row} />;
  return (
    <>
      <Title says={t("keys.sure", { key: nameOf(row) })} />
      <p className="lm-ky-says">{goesWith(row)}</p>
      <Line />
      {problem ? (
        <p className="lm-ky-bad" role="alert">
          {problem}
        </p>
      ) : null}
      <Acts>
        <Act main onClick={closeKeys}>
          {t("keys.sure.no")}
        </Act>
        <Act
          bad
          disabled={going}
          onClick={() => {
            setGoing(true);
            void removeKey(row);
          }}
        >
          {t("keys.sure.yes")}
        </Act>
      </Acts>
    </>
  );
}

// ---------- what they are made of ----------

function Title({ says, over, how }: { says: string; over?: string; how?: "good" | "bad" }) {
  return (
    <header>
      {over ? <p className="lm-ky-over">{over}</p> : null}
      <h2 className="lm-ky-title" id="lm-ky-title" data-how={how}>
        {says}
      </h2>
    </header>
  );
}

const Line = ({ lit = false }: { lit?: boolean }) => <i className="lm-ky-string" data-lit={lit ? "" : undefined} aria-hidden="true" />;
const Acts = ({ children }: { children: ReactNode }) => <div className="lm-ky-acts">{children}</div>;

/** `main` has the focus when its step comes. */
function Act({ main = false, bad = false, disabled, onClick, children }: { main?: boolean; bad?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="lm-ky-act" data-main={main ? "" : undefined} data-bad={bad ? "" : undefined} data-lm-first={main ? "" : undefined} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function Body({ step, list, problem }: { step: Step; list: KeyList | null; problem: string }) {
  switch (step.at) {
    case "pick":
      return <Pick kind={step.kind} list={list} />;
    case "field":
    case "asking":
      return <FieldStep key={step.ref.kind + step.ref.provider} step={step} list={list} />;
    case "told":
      return <Told tried={step.tried} list={list} />;
    case "sure":
      return <Sure row={step.row} problem={step.problem} />;
    case "gone":
      return (
        <>
          <Title says={t("keys.gone")} how="good" />
          <p className="lm-ky-says">{t("keys.gone.says", { provider: whose(step.ref.provider) })}</p>
          <Line lit />
          <Acts>
            <Act main onClick={closeKeys}>
              {t("keys.done")}
            </Act>
          </Acts>
        </>
      );
    default:
      if (!list) return <Title says={problem || t("keys.reading")} />;
      return step.at === "view" ? <View list={list} /> : <Choose rows={step.rows} />;
  }
}

const STOPS = "button:not(:disabled), input:not(:disabled), a[href]";

/** Whether the panel may take the keyboard. What the person opened may; a field Athena opened takes it from nobody
 *  who is writing, or the rest of their sentence would go into it. */
function mayTake(step: Step, now: Element | null): boolean {
  if (step.at !== "field" || step.why !== "hers" || !now || now === document.body) return true;
  return now.closest("[data-lm-ask]") !== null && !(now instanceof HTMLInputElement && now.value);
}

function Open({ step }: { step: Step }) {
  const me = useRef<HTMLElement>(null);
  const opener = useRef(document.activeElement);
  const list = useKeys((s) => s.list);
  const problem = useKeys((s) => s.problem);
  // each step puts the keyboard where it goes on; the last one gives it back to the question box
  const where = step.at === "told" ? step.tried : step.at === "choose" ? step.rows : step.at;
  const ready = list !== null;
  useLayoutEffect(() => {
    const node = me.current;
    if (!node || !mayTake(step, document.activeElement)) return;
    (node.querySelector<HTMLElement>("[data-lm-first]") ?? node.querySelector<HTMLElement>(".lm-ky-beads button") ?? node).focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per step, not with each word of it
  }, [where, ready]);
  useLayoutEffect(() => {
    const node = me.current;
    const from = opener.current;
    return () => {
      if (useKeys.getState().step) return; // only drawn anew
      if (document.activeElement && document.activeElement !== document.body && !node?.contains(document.activeElement)) return;
      if (from instanceof HTMLElement && from !== document.body && from.isConnected && !from.closest("[data-lm-dock]")) from.focus({ preventScroll: true });
      else writeAsk();
    };
  }, []);
  // a field is not left standing behind a hidden window
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      if (document.hidden) timer = setTimeout(closeKeys, HIDDEN_MS);
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") closeKeys();
    else if (e.key === "Tab") {
      const all = [...me.current!.querySelectorAll<HTMLElement>(STOPS)];
      const [first, last] = [all[0], all[all.length - 1]];
      const now = document.activeElement;
      if (e.shiftKey && (now === first || now === me.current)) last?.focus();
      else if (!e.shiftKey && now === last) first?.focus();
      else return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
  };
  return (
    <section ref={me} className="lm-keys" role="dialog" aria-modal="true" aria-labelledby="lm-ky-title" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="lm-ky-step" key={step.at === "asking" ? "field" : step.at}>
        <Body step={step} list={list} problem={problem} />
      </div>
      {/* last in the order of the keyboard: what the step asks for comes first */}
      <button type="button" className="lm-ky-shut" aria-label={t("pop.close")} onClick={closeKeys}>
        {Icon.x}
      </button>
    </section>
  );
}

/** In words for who cannot see it: what the step says, once. */
function spoken(step: Step | null): string {
  if (step?.at === "asking") return t("keys.asking", { provider: whose(step.ref.provider) });
  if (step?.at === "told") return step.tried.check === "refused" ? t("keys.refused", { provider: whose(step.tried.provider) }) : t(!step.tried.kept ? "keys.unsure" : step.tried.check === "works" ? "keys.works" : "keys.kept");
  if (step?.at === "gone") return t("keys.gone");
  return step?.at === "field" && step.why ? t(step.why === "caught" ? "keys.caught" : "keys.hers") : "";
}

export function KeysPanel() {
  const step = useKeys((s) => s.step);
  const moved = useMain((s) => s.keysRev);
  useEffect(() => {
    if (moved) void keysMoved();
  }, [moved]);
  return (
    <>
      <span className="lm-announce" aria-live="polite">
        {spoken(step)}
      </span>
      {step ? <Open step={step} /> : null}
    </>
  );
}
