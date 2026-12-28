// A project's sites (ADR 0014): each site Athena opens on her own here, with what the last look found, and
// "Check again"; one the person is signed out of says what it blocks and offers "Sign in again": her
// browser opens it in front, the person signs in, and she looks again when the page moves on (the `wheel`
// event) or when they say they are done. A site is trusted by a signed schedule that
// reads it (standing/trust.py).

import { useEffect, useRef, useState } from "react";
import * as api from "../../../lib/api";
import type { Site, SpaceSummary } from "../../../lib/contract";
import { reasonOf, useMain } from "../../../main/store";
import { comma } from "../../locale/format";
import { t } from "../../locale/t";
import type { PanelDef } from "../../shell/types";
import { ago } from "../load";
import { Refusal } from "../parts";

const NO_SITES: Site[] = [];

export const hostOf = (origin: string): string => origin.replace(/^https?:\/\//, "");

/** What the last look found. A site not looked at yet reads "checking", never fine. */
export function siteState(site: Site): { tone: "good" | "warn" | "quiet"; words: string } {
  if (site.access === "signed_in") return { tone: "good", words: t("places.sites.in") };
  if (site.access === "signed_out") return { tone: "warn", words: t("places.sites.out") };
  return site.reason ? { tone: "quiet", words: t("places.sites.unknown") } : { tone: "quiet", words: t("places.sites.checking") };
}

export function useSitesPanel(project: SpaceSummary): PanelDef {
  const sites = useMain((s) => s.sites[project.id]) ?? NO_SITES;
  const loadSites = useMain((s) => s.loadSites);
  const [load, setLoad] = useState<"reading" | "ready" | "problem">("reading");
  const [problem, setProblem] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    loadSites(project.id).then(
      () => {
        if (!live) return;
        setLoad("ready");
        setProblem("");
      },
      (e: unknown) => {
        if (!live) return;
        setLoad("problem");
        setProblem(reasonOf(e, t("places.sites.problem")));
      },
    );
    return () => {
      live = false;
    };
  }, [project.id, loadSites, n]);

  const out = sites.filter((s) => s.access === "signed_out").length;
  return {
    id: "sites",
    title: t("places.sites"),
    sub: out ? t("places.sites.blocked", { n: out }) : sites.length ? t("places.sites.n", { n: sites.length }) : undefined,
    span: 4,
    state: load === "reading" && !sites.length ? "loading" : load === "problem" && !sites.length ? "error" : sites.length ? "ready" : "empty",
    wait: t("places.sites.reading"),
    problem,
    retry: () => setN((x) => x + 1),
    empty: t("places.sites.none"),
    body: (
      <ul className="lm-pl-sites">
        {sites.map((s) => (
          <SiteRow key={s.origin} spaceId={project.id} site={s} />
        ))}
      </ul>
    ),
    more: () => (
      <div className="lm-pl-stack">
        <p className="lm-lead">{t("places.sites.lead")}</p>
        {sites.map((s) => (
          <div key={s.origin} className="lm-pl-stack">
            <b dir="auto">{s.label}</b>
            <dl className="lm-fields">
              <div>
                <dt>{t("places.sites.f.address")}</dt>
                <dd>{hostOf(s.origin)}</dd>
              </div>
              <div>
                <dt>{t("places.sites.f.state")}</dt>
                <dd>{siteState(s).words}</dd>
              </div>
              <div>
                <dt>{t("places.sites.f.checked")}</dt>
                <dd>{s.checked_at ? ago(s.checked_at) : t("places.sites.never")}</dd>
              </div>
              <div>
                <dt>{t("places.sites.f.blocks")}</dt>
                <dd>{s.blocks.length ? s.blocks.join(comma()) : t("places.sites.blocks.none")}</dd>
              </div>
              {s.reason ? (
                <div>
                  <dt>{t("places.sites.f.found")}</dt>
                  <dd dir="auto">{s.reason}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ))}
      </div>
    ),
  };
}

type Phase = { at: "idle" } | { at: "signing"; tab: number } | { at: "checking" };

/** "Sign in again" and "Check again" on one site. */
function useSite(spaceId: string, origin: string) {
  const putSite = useMain((s) => s.putSite);
  const wheel = useMain((s) => s.wheel);
  const [phase, setPhase] = useState<Phase>({ at: "idle" });
  const [problem, setProblem] = useState("");
  const seen = useRef(wheel?.n ?? 0);

  const check = async () => {
    setPhase({ at: "checking" });
    setProblem("");
    try {
      putSite(spaceId, await api.siteCheck(spaceId, origin));
    } catch (e) {
      setProblem(reasonOf(e, t("places.sites.check.problem")));
    }
    setPhase({ at: "idle" });
  };

  const start = async () => {
    setProblem("");
    try {
      const started = await api.siteSignIn(spaceId, origin);
      seen.current = useMain.getState().wheel?.n ?? 0;
      setPhase({ at: "signing", tab: started.tab });
    } catch (e) {
      setProblem(reasonOf(e, t("places.sites.signIn.problem")));
    }
  };

  useEffect(() => {
    if (!wheel || wheel.n === seen.current) return;
    seen.current = wheel.n;
    if (phase.at === "signing" && wheel.tab === phase.tab) void check();
    // check is recreated each render; the wheel event alone decides when to look
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel, phase]);

  return { phase, problem, start, check };
}

function SiteRow({ spaceId, site }: { spaceId: string; site: Site }) {
  const { phase, problem, start, check } = useSite(spaceId, site.origin);
  const state = siteState(site);
  const out = site.access === "signed_out";
  return (
    <li className="lm-pl-site" data-tone={state.tone}>
      <div>
        <b dir="auto">{site.label}</b>
        <small>
          {hostOf(site.origin)} · <span className="lm-pl-state">{state.words}</span>
        </small>
        {out ? <small>{t("places.sites.blocks", { what: site.blocks.length ? site.blocks.join(comma()) : t("places.sites.blocks.none") })}</small> : null}
        {phase.at === "signing" ? <small>{t("places.sites.signing")}</small> : null}
      </div>
      <div className="lm-pl-actions">
        {out && phase.at !== "signing" ? (
          <button type="button" className="lm-btn" data-primary="" disabled={phase.at === "checking"} onClick={() => void start()}>
            {t("places.sites.signIn")}
          </button>
        ) : null}
        {phase.at === "signing" ? (
          <button type="button" className="lm-btn" data-primary="" onClick={() => void check()}>
            {t("places.sites.signedIn")}
          </button>
        ) : (
          <button type="button" className="lm-btn" disabled={phase.at === "checking"} onClick={() => void check()}>
            {phase.at === "checking" ? t("places.sites.looking") : t("places.sites.check")}
          </button>
        )}
      </div>
      <Refusal text={problem} />
    </li>
  );
}
