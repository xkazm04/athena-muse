// What an item to sign is made of (ADR 0218): what kind of thing it is, its facts, its words, what was checked, and how
// it ends. Sheet.tsx places them; items.tsx has the items and decides them.

import { useState, type ReactNode } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { useMain, whereName } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { clock } from "./Dock";
import { Fixed } from "./fixed";
import { HoldButton, Icon } from "./parts";
import { decide, useSheetItems } from "./items";
import { Signed } from "./signed";
import { closeSheet, patchRun, receipt, setEdit, setRun, useSheet } from "./state";
import type { SheetItem } from "./types";

// ---------- what kind of thing it is ----------

type Kind = "send" | "web" | "memory" | "record" | "work" | "access" | "other";

const KIND: Readonly<Record<string, Kind>> = {
  twin_send: "send",
  twin_send_web: "send",
  twin_note: "send",
  page_open: "web",
  page_click: "web",
  page_fill: "web",
  page_select: "web",
  page_submit: "web",
  page_upload: "web",
  page_download: "web",
  wheel_handoff: "web",
  site_trust: "web",
  source_read: "web",
  schedule_fetch: "web",
  remember: "memory",
  forget: "memory",
  record_put: "record",
  propose_brief: "work",
  project_start: "work",
  run_merge: "work",
  hand_over: "work",
  goal_done: "work",
  page_tell: "work",
  twin_add: "work",
  add_app: "access",
  app_act: "access",
  agent_grant: "access",
  link_grant: "access",
  people_admit: "access",
  setup_act: "access",
  usage_set: "access",
};

const WORD: Record<Kind, MessageKey> = {
  send: "sign.kind.send",
  web: "sign.kind.web",
  memory: "sign.kind.memory",
  record: "sign.kind.record",
  work: "sign.kind.work",
  access: "sign.kind.access",
  other: "sign.kind.other",
};

const DRAWN: Record<Kind, ReactNode> = {
  send: <path d="M4 5.5h16v11H10l-4.5 4v-4H4ZM8 9.5h8M8 12.5h5" />,
  web: <path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM3.5 12h17M12 3.5c-5 5-5 12 0 17M12 3.5c5 5 5 12 0 17" />,
  memory: <path d="M6 4h12v16l-6-4-6 4Z" />,
  record: <path d="M4 6.5h16M4 12h16M4 17.5h10M4 4v16" />,
  work: <path d="M5 19 19 5M14 5h5v5M5 11V5h6M13 19h6v-6" />,
  access: <path d="M9 14a4.5 4.5 0 1 1 3.6-1.8L20 19.5V21h-3v-2h-2v-2h-2l-1.6-1.6A4.5 4.5 0 0 1 9 14ZM8 9h.01" />,
  other: <path d="M6 4h9l4 4v12H6ZM9 12h6M9 16h4" />,
};

const kindOf = (item: SheetItem): Kind => (item.act && KIND[item.act]) || "other";

function Mark({ item }: { item: SheetItem }) {
  return (
    <span className="lm-sg-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" focusable="false">
        {DRAWN[kindOf(item)]}
      </svg>
    </span>
  );
}

// ---------- the item being read ----------

export function useSigning(project: SpaceSummary | null) {
  const at = useSheetItems(project);
  const { items, item, run, done, gone } = at;
  const receipts = useSheet((s) => s.receipts);
  const spaces = useMain((s) => s.spaces);
  const edit = useSheet((s) => (item ? s.edits[item.id] : undefined));
  const body = item && edit && edit.base === item.body ? edit.text : (item?.body ?? "");
  const busy = run?.status === "running";
  const aside = run?.status === "aside" ? run.why : null;
  return {
    ...at,
    receipts,
    body,
    busy,
    slow: busy && !!run?.slow,
    problem: run?.status === "refused" && !gone ? run.why : "",
    aside,
    /** Nothing about it can be changed any more, or not while it is being decided. */
    fixed: !!done || aside !== null || gone || busy,
    over: !!done || aside !== null || gone,
    first: item?.after === undefined ? undefined : items.find((i) => i.id === item.after),
    /** What still waits, without the one being read. */
    others: items.filter((i) => !receipts[i.id] && i.id !== item?.id),
    where: (i: SheetItem) => (i.space === undefined ? "" : whereName(spaces, i.space)),
    finish: (how: "sign" | "decline") => {
      if (item) void decide(item, how, item.body !== undefined ? body : undefined);
    },
  };
}
export type Signing = ReturnType<typeof useSigning>;

export const goTo = (id: string) => useSheet.setState({ at: id });

/** What it is and where it belongs, over its title. */
export function Kicker({ s, item }: { s: Signing; item: SheetItem }) {
  const where = s.where(item);
  return (
    <p className="lm-sg-kicker">
      <Mark item={item} />
      <span>{t(WORD[kindOf(item)])}</span>
      {where ? (
        <span>
          <bdi>{where}</bdi>
        </span>
      ) : null}
    </p>
  );
}

/** What is signed, a row each; the project stands in the kicker. */
export function Facts({ s, item }: { s: Signing; item: SheetItem }) {
  const project = t("sheet.field.project");
  const fields = item.fields.filter(([k]) => k !== project);
  if (!fields.length) return null;
  return (
    <Fixed.Provider value={s.fixed}>
      <dl className="lm-sg-facts">
        {fields.map(([k, v], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd dir="auto">{v}</dd>
          </div>
        ))}
      </dl>
    </Fixed.Provider>
  );
}

/** The words that go out, which the person may change. */
export function Words({ s, item }: { s: Signing; item: SheetItem }) {
  const [copied, setCopied] = useState(false);
  if (item.body === undefined) return null;
  const edited = item.original !== undefined && s.body !== item.original;
  return (
    <div className="lm-sg-words">
      <textarea
        aria-label={t("sheet.body")}
        spellCheck={false}
        maxLength={item.limit}
        value={s.body}
        readOnly={s.fixed}
        onChange={(e) => setEdit(item.id, item.body!, e.target.value)}
      />
      {edited || item.copy ? (
        <p>
          {edited ? <span>{t("sheet.edited")}</span> : null}
          {edited && !s.fixed ? (
            <button type="button" className="lm-sg-link" onClick={() => setEdit(item.id, item.body!, item.original!)}>
              {t("sheet.edited.undo")}
            </button>
          ) : null}
          {item.copy ? (
            <button
              type="button"
              className="lm-sg-link"
              onClick={() =>
                void navigator.clipboard?.writeText(s.body).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? item.copy.done : item.copy.label}
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** What the person should know before anything else about it. */
export function Warned({ item }: { item: SheetItem }) {
  const warned = item.checks.filter((c) => c.warn);
  if (!warned.length) return null;
  return (
    <div className="lm-sg-checks">
      {warned.map((c, i) => (
        <div key={i} data-warn="">
          <p>{c.text}</p>
          {c.more}
        </div>
      ))}
    </div>
  );
}

/** What was simply in order is one line until it is asked for, and so are how it was made and what is signed as it stands. */
export function Checks({ item }: { item: SheetItem }) {
  const fine = item.checks.filter((c) => !c.warn);
  return (
    <div className="lm-sg-checks">
      {fine.length ? (
        <details>
          <summary>{t("sign.checked", { n: fine.length })}</summary>
          <ul aria-label={t("sheet.checks")}>
            {fine.map((c, i) => (
              <li key={i}>
                {c.text}
                {c.more}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {item.details ? (
        <details>
          <summary>{t("sheet.details")}</summary>
          <dl className="lm-sg-facts">
            {item.details.map(([k, v], i) => (
              <div key={i}>
                <dt>{k}</dt>
                <dd dir="auto">{v}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      {item.exact ? (
        <details>
          <summary>{t("sheet.exact")}</summary>
          <Signed value={item.exact} />
        </details>
      ) : null}
    </div>
  );
}

/** Why it did not go, what may be done about it, or that it may have happened already. Beside the button, never below the fold. */
export function Trouble({ s, item }: { s: Signing; item: SheetItem }) {
  return (
    <>
      {item.offers && !s.fixed ? (
        item.offers({
          code: s.problem ? s.run?.code : undefined,
          problem: s.problem,
          decline: () => s.finish("decline"),
          cleared: () => patchRun(item.id, { status: "cleared", why: "", code: undefined }),
          settled: (words) => {
            receipt(item.id, words, true);
            setRun(item.id, { item, how: "decline", status: "done", slow: false, why: "", seen: true, tries: 0 });
            void useMain.getState().loadCards();
          },
        })
      ) : s.problem ? (
        <p className="lm-sg-trouble" role="alert" dir="auto">
          {s.problem}
        </p>
      ) : null}
      {item.warning && !s.over ? (
        <p className="lm-sg-trouble" role="note" dir="auto">
          {item.warning}
        </p>
      ) : null}
    </>
  );
}

/** Yes, no and where a yes runs, or what came of it. */
export function End({ s, item }: { s: Signing; item: SheetItem }) {
  const next = s.others[0];
  const on = (
    <button type="button" className="lm-sg-quiet" onClick={() => (next ? goTo(next.id) : closeSheet())}>
      {t(next ? "sign.next" : "sign.done")}
    </button>
  );
  if (s.over) {
    const words = s.gone
      ? t("sheet.gone")
      : s.aside !== null
        ? t("sheet.receipt.aside", { why: s.aside })
        : t(s.done!.declined ? "sheet.receipt.declined" : "sheet.receipt", { when: clock(s.done!.at), words: s.done!.words });
    return (
      <footer className="lm-sg-end" data-over={s.done && !s.done.declined ? "signed" : "not"}>
        <p role="status">{words}</p>
        {on}
      </footer>
    );
  }
  if (s.slow)
    return (
      <footer className="lm-sg-end">
        <p role="status">{item.working ?? t("sheet.working")}</p>
      </footer>
    );
  return (
    <>
      <footer className="lm-sg-end">
        {item.decline ? (
          <button type="button" className="lm-sg-quiet" disabled={s.busy} onClick={() => s.finish("decline")}>
            {item.declineWords ?? t("sheet.decline")}
          </button>
        ) : null}
        {s.first ? (
          <>
            <p>{t("sheet.after")}</p>
            <button type="button" className="lm-sg-go" title={s.first.title} onClick={() => goTo(s.first!.id)}>
              {t("sheet.after.go")}
            </button>
          </>
        ) : (
          <HoldButton key={`${item.id}:${s.run?.tries ?? 0}`} disabled={s.busy} onDone={() => s.finish("sign")}>
            {item.action}
          </HoldButton>
        )}
      </footer>
      {s.first ? null : <p className="lm-sg-note">{item.note}</p>}
    </>
  );
}

export function Shut() {
  return (
    <button type="button" className="lm-sg-shut" aria-label={t("sheet.close")} onClick={closeSheet}>
      {Icon.x}
    </button>
  );
}

export const Nothing = () => <p className="lm-sg-none">{t("sheet.empty")}</p>;
