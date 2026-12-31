// Software that is not there yet (ADR 0104): the card that asks where it is built, the summary when nothing
// is left to ask, and the signature that makes its folder. Until that signature nothing of it is on the
// disk, so the name and the folder can change up to it. The questions between are the build-up's
// (journey/Stage.tsx); a folder that is there already is onboarded by onboard.tsx.

import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BUILDUP_TITLE_MAX, type BuildUp, type BuildUpFolderBody, type BuildUpSigned, type CodingAgent, type FolderAsk } from "../../lib/contract";
import { useAppEvents } from "../../ui";
import { placeSoftware, refreshBuildUp } from "../journey/session";
import { signId } from "../journey/sign";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { openSheet } from "../shell/state";
import type { SignItem } from "../shell/types";
import { ChooseFolder } from "./choose";
import { chosen, goalsFrom, labels, signs, unsandboxedOn, workRows } from "./onboard";
import "./openwork.css";

const PATH_MAX = 1000;

/** A project's folder beside the one she offered, by the same rule (buildup/idea.py, `suggested`). A name with
 *  no letter a folder is named with keeps the one she offered: she knows it is free. */
export function folderFor(offered: string, name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 40)
    .replace(/-$/, "");
  return slug ? offered.slice(0, Math.max(offered.lastIndexOf("/"), offered.lastIndexOf("\\")) + 1) + slug : offered;
}

/** Words typed at the dock that are a folder's full path, not something to say to her. */
export const isPath = (text: string): boolean => /^\s*"?([a-z]:[\\/]|\\\\\w|\/\w[^/]*\/)/i.test(text);

function Field({ label, path, choose, ...input }: { label: string; path?: boolean; choose?: ReactNode; value: string; max: number; busy: boolean; placeholder?: string; onChange: (v: string) => void }) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  // a path longer than its field shows its end, where the folder's own name stands
  useLayoutEffect(() => {
    if (path && ref.current && ref.current !== document.activeElement) ref.current.scrollLeft = ref.current.scrollWidth;
  }, [path, input.value]);
  return (
    <div className="lm-pl-field">
      <label className="lm-pl-label" htmlFor={id}>
        {label}
      </label>
      <div className="ow-form">
        <input
          id={id}
          ref={ref}
          className="lm-pl-input"
          dir={path ? "ltr" : "auto"}
          value={input.value}
          maxLength={input.max}
          autoComplete="off"
          spellCheck={false}
          disabled={input.busy}
          placeholder={input.placeholder}
          onChange={(e) => input.onChange(e.target.value)}
        />
        {choose}
      </div>
    </div>
  );
}

/** The name and the folder of what is made. The folder is named after the project until the person writes
 *  one of their own; what stands in the two fields is what is sent. */
function NewFolder({ from, busy, off, label, onMake, children }: { from: { name: string; folder: string }; busy: boolean; off?: boolean; label: string; onMake: (at: { name: string; folder: string }) => void; children?: ReactNode }) {
  const [name, setName] = useState(from.name);
  const [folder, setFolder] = useState(from.folder);
  const [own, setOwn] = useState(false);
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && folder.trim() && !busy && !off) onMake({ name: name.trim(), folder: folder.trim() });
  };
  return (
    <form className="ow-place" onSubmit={go}>
      <div className="ow-place__two">
        <Field
          label={t("openwork.place.name")}
          value={name}
          max={BUILDUP_TITLE_MAX}
          busy={busy}
          onChange={(v) => {
            setName(v);
            if (!own) setFolder(v.trim() === from.name ? from.folder : folderFor(from.folder, v));
          }}
        />
        <Field
          label={t("openwork.place.folder")}
          path
          value={folder}
          max={PATH_MAX}
          busy={busy}
          onChange={(v) => {
            setFolder(v);
            setOwn(true);
          }}
        />
      </div>
      <div className="jr-yn">
        <button type="submit" className="jr-go" disabled={busy || off || !name.trim() || !folder.trim()}>
          {label}
        </button>
        {children}
      </div>
    </form>
  );
}

/** Where the software she was asked for is built: in a new folder, in one that is there, or nowhere. */
export function PlaceCard({ place, busy, onPlace }: { place: FolderAsk; busy: boolean; onPlace: (body: BuildUpFolderBody) => void }) {
  const [there, setThere] = useState(!place.new);
  const [path, setPath] = useState("");
  const other = (words: string, title: string | undefined, run: () => void) => (
    <button type="button" className="jr-btn" title={title} disabled={busy} onClick={run}>
      {words}
    </button>
  );
  const none = other(t("openwork.place.none"), t("openwork.place.none.title"), () => onPlace({ how: "none" }));
  return (
    <div className="jr-qcard" aria-busy={busy || undefined}>
      <div className="jr-qhead">
        <div className="jr-qn">
          <span>{t("openwork.place.step")}</span>
        </div>
        <h3>{t(there ? "openwork.place.askThere" : "openwork.place.ask")}</h3>
        <p className="jr-why">{t(there ? "openwork.place.whyThere" : "openwork.place.why")}</p>
      </div>
      {there ? (
        <form
          className="ow-place"
          onSubmit={(e) => {
            e.preventDefault();
            if (path.trim() && !busy) onPlace({ how: "have", folder: path.trim() });
          }}
        >
          <Field label={t("openwork.place.folder")} path value={path} max={PATH_MAX} busy={busy} placeholder={t("openwork.adopt.placeholder")} onChange={setPath} choose={<ChooseFolder ask={t("openwork.place.askThere")} disabled={busy} onPick={setPath} />} />
          <div className="jr-yn">
            <button type="submit" className="jr-go" disabled={busy || !path.trim()}>
              {t("openwork.place.use")}
            </button>
            {other(t("openwork.place.new"), undefined, () => setThere(false))}
            {none}
          </div>
        </form>
      ) : (
        <NewFolder from={place} busy={busy} off={!place.git} label={t("openwork.place.make")} onMake={(at) => onPlace({ how: "make", ...at })}>
          {other(t("openwork.place.have"), undefined, () => setThere(true))}
          {none}
        </NewFolder>
      )}
      {place.git ? null : (
        <p className="ow-warn" role="note">
          {t("openwork.place.noGit")}{" "}
          <button type="button" className="lm-link" disabled={busy} onClick={() => void refreshBuildUp()}>
            {t("openwork.place.look")}
          </button>
        </p>
      )}
      {place.agents.length ? null : (
        <p className="ow-meta" role="note">
          {t("openwork.place.noAgent")}
        </p>
      )}
    </div>
  );
}

const AGENTS: Record<CodingAgent, MessageKey> = { claude_code: "openwork.onboard.part.claude", codex: "openwork.onboard.part.codex" };

/** Nothing left to ask about an idea: how much there is to build, its folder, and the way to the signature. */
export function IdeaReady({ b, wide, busy }: { b: BuildUp; wide: boolean; busy: boolean }) {
  const [moving, setMoving] = useState(false);
  const built = b.state === "signed";
  const makes = b.makes!;
  const pieces = b.signature?.work?.reduce((n, p) => n + p.goals.length, 0) ?? 0;
  // the goals are drafted from the answers in the background; an idea has no project yet that could say so
  useAppEvents((e) => {
    if (e.type === "buildup_changed" && e.buildup_id === b.id) void refreshBuildUp();
  }, !!b.drafting);
  return (
    <div className="jr-qcard jr-ready">
      <div className="jr-qhead">
        <div className="jr-qn">
          <span>{built ? t("openwork.ready.built") : t("openwork.ready.title")}</span>
        </div>
        <h3>{built ? t("openwork.idea.done") : b.drafting ? t("openwork.idea.drafting") : t("openwork.idea.pieces", { n: pieces })}</h3>
        {built ? null : <p className="jr-why">{wide ? t("openwork.ready.changeAbove") : t("openwork.ready.change")}</p>}
      </div>
      {moving ? (
        <NewFolder from={makes} busy={busy} label={t("openwork.idea.move.use")} onMake={(at) => void placeSoftware({ how: "make", ...at }).then((done) => done && setMoving(false))}>
          <button type="button" className="jr-btn" disabled={busy} onClick={() => setMoving(false)}>
            {t("openwork.roadmap.cancel")}
          </button>
        </NewFolder>
      ) : (
        <div className="ow-where">
          <span className="lm-pl-label">{t(built ? "openwork.place.folder" : "openwork.idea.where")}</span>
          <bdi className="ow-code" dir="ltr">
            {makes.folder}
          </bdi>
          {built ? null : (
            <button type="button" className="lm-link" onClick={() => setMoving(true)}>
              {t("openwork.idea.move")}
            </button>
          )}
        </div>
      )}
      {built || moving ? null : (
        <div className="jr-yn">
          <button type="button" className="jr-go" disabled={!b.signature} onClick={() => openSheet(signId(b))}>
            {b.signature ? t("openwork.ready.review") : b.drafting ? t("openwork.ready.drafting") : t("openwork.ready.preparing")}
          </button>
        </div>
      )}
    </div>
  );
}

/** What she says once an idea is signed: its folder is there, and what starts the work. It stays in sight
 *  while she works, so it says nothing that the first piece would make wrong. */
export function ideaSaid(b: BuildUp): string {
  const how = chosen(b, "autonomy")[0];
  const next = !b.makes?.agents.length ? "agent" : !unsandboxedOn(b) ? "consent" : how === "picks" || how === "written" ? how : "approves";
  return `${t("openwork.idea.signed")} ${t(`openwork.idea.next.${next}`)}`;
}

/** The signature of an idea, as the trusted frame shows it: the person's own words first, then the folder it
 *  makes and what is built in it, in which order. */
export function ideaItem(b: BuildUp, onSigned: (s: BuildUpSigned) => void, onStale: () => void): SignItem | null {
  const sig = b.signature;
  const makes = b.makes;
  if (!sig || !makes || b.state === "signed") return null;
  return {
    id: signId(b),
    title: t("openwork.idea.sign.title", { name: makes.name }),
    meta: t("openwork.idea.sign.meta"),
    fields: [
      [t("openwork.idea.sign.idea"), b.sentence],
      [t("openwork.sign.folder"), makes.folder],
      [t("openwork.idea.sign.inIt"), t("openwork.idea.sign.inIt.what")],
      ...workRows(sig),
      [t("openwork.idea.sign.when"), labels(b, "autonomy").join(comma())],
      [t("openwork.idea.sign.by"), makes.agents.map((a) => t(AGENTS[a])).join("\n") || t("openwork.idea.sign.by.none")],
      [t("openwork.idea.sign.checked"), t("openwork.idea.sign.checked.how")],
    ],
    checks: [
      { text: t("openwork.idea.sign.private") },
      { text: b.simulated ? t("openwork.idea.sign.byRule") : t("openwork.idea.sign.sent") },
      ...goalsFrom(b, "openwork.idea.sign.goalsDrafted"),
      { text: unsandboxedOn(b) ? t("openwork.idea.sign.mayRun") : t("openwork.idea.sign.mayNot"), warn: true },
      ...(makes.agents.length ? [] : [{ text: t("openwork.place.noAgent"), warn: true }]),
      ...sig.assumptions.map((a) => ({ text: t("journey.sign.assumed", { line: a.line }), warn: true })),
    ],
    action: t("openwork.sign.action"),
    simulated: b.simulated,
    onSign: signs(b, sig.rev, ideaSaid(b), onSigned, onStale),
  };
}
