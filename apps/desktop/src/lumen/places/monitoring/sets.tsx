// What can be set where it matters (ADR 0197): one sentence, its value in the person's colour, and the two ways it
// can go. Every one of them is a setting the daemon has, with its own range; a refusal stands beside it.

import { type ReactNode, useEffect, useState } from "react";
import * as api from "../../../lib/api";
import type { UsageSetting } from "../../../lib/contract";
import { numberFormat, wholeUsdOf } from "../../locale/format";
import { t } from "../../locale/t";
import { useWrites } from "../../settings/reads";
import { stepped } from "./model";
import { readParts, useWatch } from "./store";
import { shareWord } from "./words";

export function Row({ says, hint, refused, children }: { says: string; hint?: string; refused?: string; children: ReactNode }) {
  return (
    <div className="lm-monitoring__set" role="group" aria-label={says}>
      <span className="lm-monitoring__says">{says}</span>
      <span className="lm-monitoring__val">{children}</span>
      {refused ? (
        <small role="alert" data-refused="">
          {refused}
        </small>
      ) : hint ? (
        <small>{hint}</small>
      ) : null}
    </div>
  );
}

function valueWord(s: UsageSetting): string {
  if (typeof s.value !== "number") return "";
  if (s.unit === "percent" || s.unit === "%") return shareWord(s.value / 100);
  if (s.unit === "USD") return wholeUsdOf(s.value);
  if (s.unit === "hours") return numberFormat({ style: "unit", unit: "hour", unitDisplay: "short" }).format(s.value);
  return numberFormat().format(s.value);
}

const useSetting = (key: string): UsageSetting | undefined => useWatch((s) => s.settings)?.find((s) => s.key === key);

async function keep(key: string, value: number | boolean | string | null): Promise<void> {
  useWatch.setState({ settings: await api.setUsageSetting(key, value) });
}

export function Stepper({ of, says }: { of: string; says: string }) {
  const s = useSetting(of);
  const { busy, refused, run } = useWrites();
  if (!s || typeof s.value !== "number") return null;
  const go = (by: 1 | -1) => void run(of, () => keep(of, stepped(s, by)));
  return (
    <Row says={says} refused={refused[of]}>
      <button type="button" className="lm-monitoring__step" aria-label={t("monitoring.set.less")} disabled={busy !== null || s.value <= (s.min ?? -Infinity)} onClick={() => go(-1)}>
        −
      </button>
      <output>{valueWord(s)}</output>
      <button type="button" className="lm-monitoring__step" aria-label={t("monitoring.set.greater")} disabled={busy !== null || s.value >= (s.max ?? Infinity)} onClick={() => go(1)}>
        +
      </button>
    </Row>
  );
}

/** One of a few, in words; the chosen one is underlined as the version in the bar is. */
export function Picks<V extends string>({ says, value, all, disabled, refused, onPick }: { says: string; value: V; all: readonly { v: V; words: string }[]; disabled?: boolean; refused?: string; onPick(v: V): void }) {
  return (
    <Row says={says} refused={refused}>
      {all.map((o) => (
        <button key={o.v} type="button" className="lm-monitoring__pick" aria-pressed={o.v === value} disabled={disabled} onClick={() => onPick(o.v)}>
          {o.words}
        </button>
      ))}
    </Row>
  );
}

export function Flag({ of, says }: { of: string; says: string }) {
  const s = useSetting(of);
  const { busy, refused, run } = useWrites();
  if (typeof s?.value !== "boolean") return null;
  return (
    <Picks
      says={says}
      value={s.value ? "yes" : "no"}
      all={[
        { v: "yes", words: t("monitoring.set.yes") },
        { v: "no", words: t("monitoring.set.no") },
      ]}
      disabled={busy !== null}
      refused={refused[of]}
      onPick={(v) => void run(of, () => keep(of, v === "yes"))}
    />
  );
}

export function Watched({ of }: { of: string }) {
  const s = useSetting(of);
  const { busy, refused, run } = useWrites();
  if (typeof s?.value !== "string") return null;
  return (
    <Picks
      says={t("monitoring.set.watch")}
      value={s.value as "auto" | "on" | "off"}
      all={(["auto", "on", "off"] as const).map((v) => ({ v, words: t(`monitoring.set.watch.${v}`) }))}
      disabled={busy !== null}
      refused={refused[of]}
      onPick={(v) => void run(of, () => keep(of, v))}
    />
  );
}

/** A sum in dollars that is typed, kept, or taken away. */
function Sum({ says, hint, value, save }: { says: string; hint: string; value: number | undefined; save(usd: number | null): Promise<void> }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const { busy, refused, run } = useWrites();
  useEffect(() => setText(value === undefined ? "" : String(value)), [value]);
  const usd = Number(text.replace(",", "."));
  const changed = text.trim() !== "" && usd > 0 && usd !== value;
  return (
    <Row says={says} hint={hint} refused={refused.sum}>
      <form
        className="lm-monitoring__sum"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) void run("sum", () => save(usd));
        }}
      >
        <span aria-hidden="true">$</span>
        <input inputMode="decimal" aria-label={says} value={text} placeholder={t("monitoring.set.budget.none")} onChange={(e) => setText(e.target.value)} />
        {changed ? (
          <button type="submit" className="lm-monitoring__pick" data-yours="" disabled={busy !== null}>
            {t("monitoring.set.save")}
          </button>
        ) : value !== undefined ? (
          <button type="button" className="lm-monitoring__pick" disabled={busy !== null} onClick={() => void run("sum", () => save(null))}>
            {t("monitoring.set.clear")}
          </button>
        ) : null}
      </form>
    </Row>
  );
}

export function Budget({ provider }: { provider: string }) {
  const key = `budget_usd.${provider}`;
  const s = useSetting(key);
  if (!s) return null;
  return (
    <Sum
      says={t("monitoring.set.budget")}
      hint={t("monitoring.set.budget.hint")}
      value={typeof s.value === "number" ? s.value : undefined}
      save={async (usd) => {
        await keep(key, usd);
        void readParts();
      }}
    />
  );
}

export function Cap() {
  const spend = useWatch((s) => s.spend);
  if (!spend) return null;
  return <Sum says={t("monitoring.set.cap")} hint={t("monitoring.set.cap.hint")} value={spend.month_usd} save={async (usd) => useWatch.setState({ spend: await api.setGlobalSpend(usd) })} />;
}
