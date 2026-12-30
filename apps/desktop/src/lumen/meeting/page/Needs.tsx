// What an engine still needs before it can think: a program or a sign-in that only the person can take care of,
// or a key that is typed by hand. A key is handed on as it was typed and forgotten here; the page never sees
// it again.

import { useEffect, useRef, useState } from "react";
import { t } from "../../locale/t";
import { CODE_LIKE } from "../../trial/words";
import type { Meeting } from "../talk";
import type { Deck } from "../view";
import { Mark } from "./marks";
import { dirFor, nth, useReady } from "./part";

const COPIED_MS = 1800;

/** Text with the commands in it set as such: the daemon puts them between backticks. */
function Reason({ text }: { text: string }) {
  return (
    <p className="lm-mt-need__reason" dir={dirFor(text)}>
      {text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}
    </p>
  );
}

function Command({ command }: { command: string }) {
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  useEffect(() => {
    if (!copied) return;
    const back = setTimeout(() => setCopied(""), COPIED_MS);
    return () => clearTimeout(back);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  return (
    <div className="lm-mt-need__command">
      <code dir="ltr">{command}</code>
      <button type="button" className="lm-mt-go" data-plain="" aria-label={t("meet.ready.copyOf", { command })} onClick={() => void copy()}>
        <span aria-live="polite">{copied === "yes" ? t("meet.ready.copied") : copied === "no" ? t("meet.ready.copyFailed") : t("meet.ready.copy")}</span>
      </button>
    </div>
  );
}

export function Ready({ deck, meeting }: { deck: Extract<Deck, { kind: "ready" }>; meeting: Meeting | null }) {
  return (
    <section className="lm-mt-card lm-mt-need" style={nth(0)} aria-label={deck.title}>
      <header className="lm-mt-need__head">
        <span className="lm-mt-card__mark">
          <Mark id={deck.mark} />
        </span>
        <h2 className="lm-mt-card__title">{deck.title}</h2>
        <p className="lm-mt-need__state" role="status" data-found={deck.found ? "" : undefined} data-looking={deck.checking ? "" : undefined}>
          <i aria-hidden="true" />
          {deck.found ? t("meet.ready.found") : deck.checking ? t("meet.ready.checking") : t("meet.ready.watching")}
        </p>
      </header>
      {deck.reason ? <Reason text={deck.reason} /> : null}
      {deck.commands.length ? (
        <div className="lm-mt-need__commands" role="group" aria-label={t("meet.ready.how")}>
          {deck.commands.map((c) => (
            <Command key={c} command={c} />
          ))}
        </div>
      ) : null}
      <div className="lm-mt-does">
        <button type="button" className="lm-mt-go" disabled={deck.checking || deck.found} onClick={() => meeting?.deck({ do: "check" })}>
          {t("meet.ready.check")}
        </button>
        <button type="button" className="lm-mt-go" data-plain="" onClick={() => meeting?.deck({ do: "other" })}>
          {t("meet.ready.other")}
        </button>
      </div>
    </section>
  );
}

/** An invitation: its page is open in the browser, and the code it shows is the second way. */
export function InviteIn({ deck, meeting }: { deck: Extract<Deck, { kind: "invite" }>; meeting: Meeting | null }) {
  const [code, setCode] = useState("");
  return (
    <form
      className="lm-mt-card lm-mt-need"
      data-need="invite"
      style={nth(0)}
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim() && !deck.busy) meeting?.deck({ do: "code", code: code.trim() });
      }}
    >
      <header className="lm-mt-need__head">
        <span className="lm-mt-card__mark">
          <Mark id="theta" />
        </span>
        <h2 className="lm-mt-card__title">{t("meet.invite.title")}</h2>
        <p className="lm-mt-need__state" role="status" data-looking={deck.waiting ? "" : undefined}>
          {deck.waiting ? <i aria-hidden="true" /> : null}
          {deck.waiting ? t("meet.invite.waiting") : ""}
        </p>
      </header>
      {/* what went wrong stands in the place of what is to be done, so nothing under it moves out of sight */}
      {deck.problem ? (
        <p className="lm-mt-problem" role="alert" dir={dirFor(deck.problem)}>
          {deck.problem}
        </p>
      ) : (
        <p className="lm-mt-need__reason">{t(deck.waiting ? "meet.invite.there" : "meet.invite.how")}</p>
      )}
      <div className="lm-mt-need__code">
        <label htmlFor="lm-mt-code">{t("meet.invite.code")}</label>
        <input
          id="lm-mt-code"
          className="lm-mt-need__key"
          dir="ltr"
          value={code}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={CODE_LIKE}
          disabled={deck.busy}
          onChange={(e) => setCode(e.target.value)}
        />
        <button type="submit" className="lm-mt-go" disabled={deck.busy || !code.trim()}>
          {t(deck.busy ? "meet.invite.using" : "meet.invite.use")}
        </button>
      </div>
      <div className="lm-mt-does">
        <button type="button" className="lm-mt-go" data-plain={deck.waiting ? "" : undefined} onClick={() => meeting?.deck({ do: "open" })}>
          {t(deck.waiting ? "meet.invite.again" : "meet.invite.open")}
        </button>
        <button type="button" className="lm-mt-go" data-plain="" onClick={() => meeting?.deck({ do: "other" })}>
          {t("meet.ready.other")}
        </button>
      </div>
    </form>
  );
}

const PROVIDER = { anthropic: "meet.engine.key.anthropic", openai: "meet.engine.key.openai" } as const;

export function KeyIn({ deck, down, meeting }: { deck: Extract<Deck, { kind: "key" }>; down: boolean; meeting: Meeting | null }) {
  const field = useRef<HTMLInputElement>(null);
  // and ready again when one was refused
  useReady(field, down && !deck.kept && !deck.busy);
  const [some, setSome] = useState(false);
  const provider = t(PROVIDER[deck.provider]);
  const save = () => {
    const key = field.current?.value.trim() ?? "";
    if (!key || deck.busy) return;
    // it leaves the page at the moment it is handed on, whatever becomes of it
    field.current!.value = "";
    setSome(false);
    meeting?.deck({ do: "save", key });
  };
  return (
    <form
      className="lm-mt-card lm-mt-need"
      data-need="key"
      style={nth(0)}
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <header className="lm-mt-need__head">
        <span className="lm-mt-card__mark">
          <Mark id="key" />
        </span>
        <h2 className="lm-mt-card__title">
          <label htmlFor="lm-mt-key">{deck.kept ? t("meet.key.other") : t("meet.key.label", { provider })}</label>
        </h2>
        {deck.kept ? <p className="lm-mt-need__state">{t("meet.key.kept")}</p> : null}
      </header>
      <input
        ref={field}
        id="lm-mt-key"
        type="password"
        className="lm-mt-need__key"
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        disabled={deck.busy}
        aria-describedby="lm-mt-key-note"
        onInput={(e) => setSome(e.currentTarget.value.trim() !== "")}
      />
      {deck.problem ? (
        <p className="lm-mt-problem" role="alert" dir={dirFor(deck.problem)}>
          {deck.problem}
        </p>
      ) : null}
      <div className="lm-mt-does">
        <button type="submit" className="lm-mt-go" disabled={deck.busy || !some}>
          {deck.busy ? t("meet.key.saving") : t("meet.key.save")}
        </button>
        {deck.kept ? (
          <button type="button" className="lm-mt-go" onClick={() => meeting?.deck({ do: "keep" })}>
            {t("meet.key.keep")}
          </button>
        ) : null}
        <button type="button" className="lm-mt-go" data-plain="" onClick={() => meeting?.deck({ do: "other" })}>
          {t("meet.ready.other")}
        </button>
        <p id="lm-mt-key-note" className="lm-mt-card__sub">
          {t("meet.key.note", { provider })}
        </p>
      </div>
    </form>
  );
}
