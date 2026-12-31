// The Claude accounts of this computer (ADR 0072): which one she works on, one more by its name and Claude Code's own
// sign-in, and one taken out. Adding one changes nothing about the one in use.

import { type FormEvent, useEffect, useRef, useState } from "react";
import * as api from "../../../lib/api";
import { USAGE_ACCOUNTS_MAX, type UsageAccount } from "../../../lib/contract";
import { readAgain } from "../../around/store";
import { t } from "../../locale/t";
import { useWrites } from "../../settings/reads";
import { readParts, useWatch } from "./store";
import { Group } from "./Whole";

const LABEL_MAX = 40;
const OWN = "acc_default";

const nameOf = (a: UsageAccount): string => (a.id === OWN ? t("monitoring.accounts.own") : a.label);
const stateOf = (a: UsageAccount): string => t(a.active ? "monitoring.accounts.active" : a.signing_in ? "monitoring.accounts.signing" : `monitoring.accounts.${a.state}`);
const keep = (accounts: UsageAccount[]): void => {
  useWatch.setState({ accounts });
  void readParts(); // its lane comes or goes
};

/** The accounts whose sign-in window was closed with nobody signed in, as seen while the page stands. */
function useGivenUp(accounts: readonly UsageAccount[]): ReadonlySet<string> {
  const were = useRef<ReadonlySet<string>>(new Set());
  const [gave, setGave] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const now = new Set(accounts.filter((a) => a.signing_in).map((a) => a.id));
    const closed = accounts.filter((a) => were.current.has(a.id) && !now.has(a.id) && a.state !== "signed_in").map((a) => a.id);
    were.current = now;
    setGave((g) => {
      const next = new Set([...g, ...closed].filter((id) => accounts.some((a) => a.id === id && a.state !== "signed_in" && !a.signing_in)));
      return next.size === g.size && [...next].every((id) => g.has(id)) ? g : next;
    });
  }, [accounts]);
  return gave;
}

export function Accounts() {
  const accounts = useWatch((s) => s.accounts);
  if (!accounts) return null;
  return <Listed accounts={accounts} />;
}

function Listed({ accounts }: { accounts: UsageAccount[] }) {
  const { busy, refused, run, clear } = useWrites();
  const gave = useGivenUp(accounts);
  const [byHand, setByHand] = useState<Record<string, string | undefined>>({}); // the window did not open: what to run, by account
  const [leaving, setLeaving] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null); // null: nothing is being added

  const signIn = async (id: string) => {
    const { started, command } = await api.signInUsageAccount(id);
    setByHand((h) => ({ ...h, [id]: started ? undefined : command }));
    keep(await api.usageAccounts());
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const label = name?.trim();
    if (!label || busy) return;
    void run("add", async () => {
      const now = await api.addUsageAccount({ label });
      keep(now);
      setName(null);
      const made = now.find((a) => !accounts.some((b) => b.id === a.id));
      if (made && made.state !== "signed_in") void run(made.id, () => signIn(made.id));
    });
  };
  return (
    <Group title={t("monitoring.accounts")}>
      <ul className="lm-monitoring__rows lm-monitoring__accounts">
        {accounts.map((a) => {
          const hand = a.state === "signed_in" || a.signing_in ? undefined : byHand[a.id];
          const other = a.id !== OWN;
          return (
            <li key={a.id} data-lit={a.active ? "" : undefined}>
              <i className="lm-monitoring__dot" data-lit={a.active ? "" : undefined} aria-hidden="true" />
              <div>
                <p>
                  <b><bdi>{nameOf(a)}</bdi></b> <span>{stateOf(a)}</span>
                </p>
                {a.signing_in ? <p role="status">{t("monitoring.accounts.wait")}</p> : gave.has(a.id) ? <p role="status">{t("monitoring.accounts.closed")}</p> : null}
                {hand ? (
                  <p role="status">
                    {t("monitoring.accounts.hand")} <code dir="ltr">{hand}</code>
                  </p>
                ) : null}
                {refused[a.id] ? (
                  <p role="alert" data-refused="" dir="auto">
                    {refused[a.id]}
                  </p>
                ) : null}
                {leaving === a.id ? (
                  <>
                    <p>{t(a.own_folder ? "monitoring.accounts.remove.ask" : "monitoring.accounts.remove.forget", { name: nameOf(a) })}</p>
                    <p className="lm-monitoring__acts">
                      <button
                        type="button"
                        className="lm-monitoring__link"
                        data-yours=""
                        disabled={busy !== null}
                        onClick={() =>
                          void run(a.id, async () => {
                            keep(await api.removeUsageAccount(a.id));
                            setLeaving(null);
                          })
                        }
                      >
                        {t("monitoring.accounts.remove.go")}
                      </button>
                      <button type="button" className="lm-monitoring__link" autoFocus onClick={() => setLeaving(null)}>
                        {t("monitoring.accounts.remove.no")}
                      </button>
                    </p>
                  </>
                ) : (
                  <p className="lm-monitoring__acts">
                    {!a.active && a.state === "signed_in" ? (
                      <button type="button" className="lm-monitoring__link" disabled={busy !== null} onClick={() => void run(a.id, async () => keep(await api.switchUsageAccount(a.id)))}>
                        {t("monitoring.accounts.use")}
                      </button>
                    ) : null}
                    {a.state === "signed_out" && !a.signing_in ? (
                      <button type="button" className="lm-monitoring__link" data-yours="" disabled={busy !== null} onClick={() => void run(a.id, () => signIn(a.id))}>
                        {t("monitoring.do.sign_in")}
                      </button>
                    ) : null}
                    {hand ? (
                      <button type="button" className="lm-monitoring__link" disabled={busy !== null} onClick={() => void run(a.id, async () => void (await readAgain(), keep(await api.usageAccounts())))}>
                        {t("monitoring.accounts.look")}
                      </button>
                    ) : null}
                    {other && !a.active ? (
                      <button type="button" className="lm-monitoring__link" disabled={busy !== null} onClick={() => (clear(a.id), setLeaving(a.id))}>
                        {t("monitoring.accounts.remove")}
                      </button>
                    ) : null}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {accounts.length >= USAGE_ACCOUNTS_MAX ? null : name === null ? (
        <button type="button" className="lm-monitoring__link" data-yours="" onClick={() => setName(t("monitoring.accounts.suggest", { n: accounts.length + 1 }))}>
          {t("monitoring.accounts.add")}
        </button>
      ) : (
        <form className="lm-monitoring__adding" onSubmit={add}>
          <label htmlFor="lm-monitoring-account">{t("monitoring.accounts.name")}</label>
          <input id="lm-monitoring-account" className="lm-pl-input" dir="auto" autoFocus onFocus={(e) => e.target.select()} value={name} maxLength={LABEL_MAX} autoComplete="off" spellCheck={false} disabled={busy !== null} onChange={(e) => setName(e.target.value)} />
          <p>{t("monitoring.accounts.stays")}</p>
          {refused.add ? (
            <p role="alert" data-refused="" dir="auto">
              {refused.add}
            </p>
          ) : null}
          <p className="lm-monitoring__acts">
            <button type="submit" className="lm-monitoring__link" data-yours="" disabled={busy !== null || !name.trim()}>
              {t("monitoring.accounts.go")}
            </button>
            <button type="button" className="lm-monitoring__link" onClick={() => (clear("add"), setName(null))}>
              {t("places.cancel")}
            </button>
          </p>
        </form>
      )}
    </Group>
  );
}
