// The pages of the twin: the person's own messages, the habits that were found in them where they stand, and
// one draft beside a made-up message. What is pasted stays on this page until it is handed on.

import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent } from "react";
import { t } from "../../locale/t";
import type { Meeting } from "../talk";
import { lettersIn } from "../talk/letters";
import type { Deck, TwinPage } from "../view";
import { dirFor, nth, useReady } from "./part";

type Props<A extends TwinPage["at"]> = { page: Extract<TwinPage, { at: A }>; meeting: Meeting | null };

function Problem({ text }: { text: string }) {
  return text ? (
    <p className="lm-mt-problem" role="alert" dir={dirFor(text)}>
      {text}
    </p>
  ) : null;
}

/** Every paste is one message. What is typed becomes one, too, when it is sent off. */
function Paste({ page, down, meeting }: Props<"paste"> & { down: boolean }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useReady(field, down);
  const [lie, setLie] = useState<readonly string[]>(page.texts);
  const [typed, setTyped] = useState(false);
  const read = lie.length + (typed ? 1 : 0);
  const list = useRef<HTMLOListElement>(null);
  // one that was written into her line lies down with the others
  const given = useRef(page.texts);
  useEffect(() => {
    if (given.current === page.texts) return;
    given.current = page.texts;
    setLie((all) => [...all, ...page.texts.filter((x) => !all.includes(x))]);
  }, [page.texts]);
  /** What lies there is known to her, too: one that is taken out again does not stay with their twin. */
  const now = (texts: readonly string[]) => {
    setLie(texts);
    meeting?.deck({ do: "lie", texts });
  };
  // the newest one is in sight
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lie.length]);

  const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const more = lettersIn(e.clipboardData.getData("text/plain"));
    if (!more.length) return;
    // into the middle of something that is being written, it goes where the cursor is
    if (field.current?.value.trim()) return;
    e.preventDefault();
    now([...lie, ...more.filter((m) => !lie.includes(m))]);
  };
  const send = () => {
    const rest = lettersIn(field.current?.value ?? "");
    const texts = [...lie, ...rest.filter((m) => !lie.includes(m))];
    if (!texts.length) return field.current?.focus();
    meeting?.deck({ do: "texts", texts });
  };

  return (
    <div className="lm-mt-twin__paste">
      {lie.length ? (
        <ol ref={list} className="lm-mt-twin__lie">
          {lie.map((text, i) => (
            <li key={text} data-over={i >= page.most ? "" : undefined}>
              <span dir={dirFor(text)}>{text}</span>
              <button type="button" aria-label={t("meet.twin.drop", { text: text.slice(0, 40) })} onClick={() => now(lie.filter((x) => x !== text))}>
                <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                  <path d="M2 2l8 8M10 2l-8 8" />
                </svg>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <textarea
        ref={field}
        data-field="paste"
        dir="auto"
        aria-label={t("meet.twin.field")}
        placeholder={lie.length ? t("meet.twin.field.next") : t("meet.twin.field.hint")}
        onPaste={paste}
        onInput={(e) => setTyped(e.currentTarget.value.trim() !== "")}
      />
      <Problem text={page.problem} />
      <div className="lm-mt-does">
        <button type="button" className="lm-mt-go" disabled={!read} onClick={send}>
          {page.read}
        </button>
        <p className="lm-mt-twin__count" aria-live="polite">
          {read > page.most ? t("meet.twin.most", { n: page.most }) : read ? t("meet.twin.count", { n: read }) : null}
        </p>
        <p className="lm-mt-card__sub">{page.note}</p>
      </div>
    </div>
  );
}

/** What they sent last, before anything has read it: the letters hang on the line side by side, and one that is
 *  left out lets go of it. */
function Sent({ page, meeting }: Props<"sent">) {
  const n = page.items.filter((i) => i.on).length;
  return (
    <div className="lm-mt-twin__sent">
      <ol>
        {page.items.map((i, k) => {
          const to = t("meet.twin.to", { to: i.to, date: i.day });
          return (
            <li key={i.id} style={nth(k)}>
              <button
                type="button"
                aria-pressed={i.on}
                aria-label={t(i.on ? "meet.twin.keep" : "meet.twin.leave", { habit: [to, i.about, i.text].filter(Boolean).join(". ") })}
                onClick={() => meeting?.deck({ do: "letter", id: i.id })}
              >
                <small>{to}</small>
                {i.about ? <b dir="auto">{i.about}</b> : null}
                <span dir={dirFor(i.text)}>{i.text}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="lm-mt-does">
        <button type="button" className="lm-mt-go" disabled={!n} onClick={() => meeting?.deck({ do: "keep" })}>
          {page.read}
        </button>
        <button type="button" className="lm-mt-go" data-plain="" onClick={() => meeting?.deck({ do: "other" })}>
          {t("meet.twin.no")}
        </button>
        <p className="lm-mt-card__sub">
          <b className="lm-mt-twin__count" aria-live="polite">
            {t("meet.twin.count", { n })}
          </b>{" "}
          {page.note}
        </p>
      </div>
    </div>
  );
}

function Read({ page, meeting }: Props<"read">) {
  const [over, setOver] = useState<string | null>(null);
  const lit = new Set(page.habits.filter((h) => h.lit && h.on).map((h) => h.id));
  // the one under the pointer stands alone; one that is not theirs has nothing to show
  const on = over !== null && lit.has(over) ? over : null;
  return (
    <div className="lm-mt-twin__read">
      <div className="lm-mt-twin__mails" data-one={on ?? undefined}>
        {page.items.map((m) => (
          <p key={m.id} data-read={m.read ? "" : undefined} dir={dirFor(m.parts.map((p) => p.text).join(""))}>
            {m.parts.map((p, i) =>
              p.habit ? (
                <mark key={i} data-lit={lit.has(p.habit) && (!on || on === p.habit) ? "" : undefined}>
                  {p.text}
                </mark>
              ) : (
                p.text
              ),
            )}
          </p>
        ))}
      </div>
      <Problem text={page.problem} />
      {page.busy ? (
        <p className="lm-mt-twin__busy" role="status">
          {t("meet.twin.reading")}
        </p>
      ) : (
        <div className="lm-mt-twin__habits">
          {page.habits.map((h) => (
            <button
              key={h.id}
              type="button"
              className="lm-mt-habit"
              data-lit={h.lit ? "" : undefined}
              aria-pressed={h.on}
              aria-label={h.on ? t("meet.twin.keep", { habit: h.title }) : t("meet.twin.leave", { habit: h.title })}
              onClick={() => meeting?.deck({ do: "habit", id: h.id })}
              onPointerEnter={() => setOver(h.id)}
              onPointerLeave={() => setOver(null)}
              onFocus={() => setOver(h.id)}
              onBlur={() => setOver(null)}
            >
              <b dir={dirFor(h.title)}>{h.title}</b>
              <small dir={dirFor(h.words || h.seen)}>{h.words ? t("meet.twin.words", { words: h.words }) : h.seen}</small>
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <circle cx="8" cy="8" r="7" />
                <path d="M4.8 8.3l2.2 2.2 4.2-4.6" />
              </svg>
            </button>
          ))}
          <button type="button" className="lm-mt-go" onClick={() => meeting?.deck({ do: "keep" })}>
            {t("meet.twin.right")}
          </button>
        </div>
      )}
    </div>
  );
}

function Draft({ page, meeting }: Props<"draft">) {
  const change = (how: "short" | "warm") => meeting?.deck({ do: "draft", how });
  return (
    <div className="lm-mt-twin__draft" aria-busy={page.busy || undefined}>
      <div className="lm-mt-twin__two">
        <section>
          <h3>{t("meet.twin.them")}</h3>
          <p dir={dirFor(page.asks)}>{page.asks}</p>
        </section>
        {/* what can be done is done with the draft, so it stands under it */}
        <section data-mine="">
          <h3>
            {t("meet.twin.draft")} <b>{t("meet.twin.unsent")}</b>
          </h3>
          <p dir={dirFor(page.draft)}>{page.draft}</p>
          <div className="lm-mt-does">
            <button type="button" className="lm-mt-go" disabled={page.busy} onClick={() => meeting?.deck({ do: "keep" })}>
              {t("meet.twin.right")}
            </button>
            <button type="button" className="lm-mt-go" data-plain="" disabled={page.busy} onClick={() => change("short")}>
              {t("meet.twin.shorter")}
            </button>
            <button type="button" className="lm-mt-go" data-plain="" disabled={page.busy} onClick={() => change("warm")}>
              {t("meet.twin.warmer")}
            </button>
          </div>
        </section>
      </div>
      <Problem text={page.problem} />
    </div>
  );
}

export function Twin({ deck, down, meeting }: { deck: Extract<Deck, { kind: "twin" }>; down: boolean; meeting: Meeting | null }) {
  const { page } = deck;
  return (
    <section className="lm-mt-card lm-mt-twin" style={nth(0)} data-page={page.at} aria-label={t("meet.label.twin")}>
      {page.at === "paste" ? <Paste page={page} down={down} meeting={meeting} /> : null}
      {page.at === "sent" ? <Sent page={page} meeting={meeting} /> : null}
      {page.at === "read" ? <Read page={page} meeting={meeting} /> : null}
      {page.at === "draft" ? <Draft page={page} meeting={meeting} /> : null}
    </section>
  );
}
