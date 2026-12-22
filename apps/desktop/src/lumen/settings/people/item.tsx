// Settings · People (ADR 0066, ADR 0070): a project shared with another person's Athena. This person's
// code, read aloud; the invitations they were given (read from a file, said yes to with a name, declined);
// a project shared and a person invited by a single-use file; every shared project and every invitation
// nobody used, as the daemon lists them; the people of each share, removed with what they already hold
// stated; and where each person's copy stands, with a bundle file to carry the rest when the two computers
// share no network. Nothing of a project leaves this computer until the person signs the admit card in the
// trusted frame. An invitation's contents are never shown, only saved for the person to send.
//
// The overview never reads `/people/self`: its first read mints the install's key, so it waits for the page
// itself. Delivery runs in the background and no event tells of it, so each opening of the page reads the
// shares again.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import {
  FILE_MAX_BYTES,
  INVITE_MAX_DAYS,
  NAME_MAX,
  type Card,
  type InviteAnswer,
  type InviteItem,
  type MemberItem,
  type MemberState,
  type MembersAnswer,
  type OfferItem,
  type PeopleRole,
  type PersonSync,
  type RemoveAnswer,
  type SharedProject,
  type SyncState,
} from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { andList, comma, numberFormat } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { openSheet } from "../../shell/state";
import { Glyph } from "../../setup/marks";
import { CopyButton, Field, Glance, Options, Refused, Section, Switch, saveFile, when } from "../parts";
import { createRead, panelState, reasonOf, useWrites, type Read } from "../reads";
import type { ItemDef, Standing } from "../types";
import { fromB64url, invitationFile, readBytes, readPeopleFile } from "./files";
import "./people.css";

// ---------- reads ----------

/** This computer's code. Its first read mints the install's key, so only the page itself asks. */
export const useSelf = createRead(() => api.peopleSelf());
export const useOffers = createRead(() => api.peopleOffers());
export const useProjects = createRead(() => api.peopleProjects());
export const useInvites = createRead(() => api.peopleInvites());

interface MembersState {
  reads: Record<string, Read<MembersAnswer>>;
  load: (shareId: string) => Promise<void>;
  reset: () => void;
}

/** The people in each share, read when the person opens it. */
export const useMembers = create<MembersState>()((set, get) => ({
  reads: {},
  load: async (shareId) => {
    const at = (r: Read<MembersAnswer>) => set({ reads: { ...get().reads, [shareId]: r } });
    const before = get().reads[shareId]?.value ?? null;
    at({ state: "loading", value: before, problem: "" });
    try {
      at({ state: "ready", value: await api.peopleMembers(shareId), problem: "" });
    } catch (e) {
      at({ state: "error", value: before, problem: reasonOf(e) });
    }
  },
  reset: () => set({ reads: {} }),
}));

/** Reads again whatever was read: the offers and the shares always, the rest when the page asked for them. */
export function reloadPeople(): Promise<unknown> {
  const jobs: Promise<unknown>[] = [useOffers.getState().load(), useProjects.getState().load()];
  if (useSelf.getState().state !== "idle") jobs.push(useSelf.getState().load());
  if (useInvites.getState().state !== "idle") jobs.push(useInvites.getState().load());
  for (const id of Object.keys(useMembers.getState().reads)) jobs.push(useMembers.getState().load(id));
  return Promise.all(jobs);
}

/** Tests start from nothing read. */
export function resetPeople(): void {
  useSelf.getState().reset();
  useOffers.getState().reset();
  useProjects.getState().reset();
  useInvites.getState().reset();
  useMembers.getState().reset();
}

// ---------- words ----------

const ROLE: Record<PeopleRole, [MessageKey, MessageKey]> = {
  viewer: ["settings.people.role.viewer", "settings.people.role.viewer.hint"],
  contributor: ["settings.people.role.contributor", "settings.people.role.contributor.hint"],
};
const ROLES: readonly PeopleRole[] = ["viewer", "contributor"];
type Tone = "good" | "warn" | "bad" | undefined;
const OFFER_STATE: Record<MemberState, [MessageKey, Tone]> = {
  invited: ["settings.people.offers.state.invited", "warn"],
  pending: ["settings.people.offers.state.pending", undefined],
  active: ["settings.people.offers.state.active", "good"],
  removed: ["settings.people.offers.state.removed", "bad"],
  left: ["settings.people.offers.state.left", undefined],
};
const MEMBER_STATE: Record<MemberState, [MessageKey, Tone]> = {
  invited: ["settings.people.member.state.invited", undefined],
  pending: ["settings.people.member.state.pending", "warn"],
  active: ["settings.people.member.state.active", "good"],
  removed: ["settings.people.member.state.removed", "bad"],
  left: ["settings.people.member.state.left", undefined],
};
/** Where a person's copy stands against this one, in a word. */
const SYNC: Record<SyncState, [MessageKey, Tone]> = {
  up_to_date: ["settings.people.sync.upToDate", "good"],
  waiting: ["settings.people.sync.waiting", "warn"],
  handed_over: ["settings.people.sync.handedOver", undefined],
  unreachable: ["settings.people.sync.unreachable", "warn"],
  refused: ["settings.people.sync.refused", "bad"],
  never: ["settings.people.sync.never", undefined],
};

const ranOut = (stamp: string) => {
  const at = Date.parse(stamp);
  return !Number.isNaN(at) && at < Date.now();
};
/** A name fit for a file's name. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "project";
const today = () => new Date().toISOString().slice(0, 10);

/** "3 changes and 1 file"; empty when there is neither. */
function counted(changes: number, files: number): string {
  return andList([
    ...(changes ? [t("settings.people.sync.changes", { n: changes })] : []),
    ...(files ? [t("settings.people.sync.files", { n: files })] : []),
  ]);
}

/** How much is still to go to a person; after a bundle, how much they have not confirmed. */
function toGo(p: PersonSync): string {
  const what = counted(p.waiting, p.files_waiting);
  if (!what) return t("settings.people.sync.nothingToGo");
  return t(p.state === "handed_over" ? "settings.people.sync.unconfirmed" : "settings.people.sync.toGo", { what });
}

/** A file's size in the reader's locale ("1.5 MB"). */
function sizeWords(bytes: number): string {
  const [unit, per] = bytes >= 1e9 ? ["gigabyte", 1e9] : bytes >= 1e6 ? ["megabyte", 1e6] : bytes >= 1e3 ? ["kilobyte", 1e3] : ["byte", 1];
  return numberFormat({ style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short", maximumFractionDigits: 1 }).format(bytes / per);
}

/** This computer is still in it: neither left nor removed. */
const inIt = (s: SharedProject) => s.state !== "left" && s.state !== "removed";

const admitCards = (waiting: readonly Card[]) => waiting.filter((c) => c.action === "people_admit");

// ---------- the item ----------

/** The overview's two reads as one: shown once both answered, refused when either was. */
function bothRead(a: Read<unknown>, b: Read<unknown>): Read<true> {
  const value = a.value !== null && b.value !== null ? true : null;
  const failed = [a, b].find((r) => r.state === "error");
  return { value, state: failed ? "error" : value ? "ready" : "loading", problem: failed?.problem ?? "" };
}

export function usePeopleItem(): ItemDef {
  const offersRead = useOffers();
  const projects = useProjects();
  const self = useSelf((s) => s.value);
  const waiting = useMain((s) => s.waiting);
  useEffect(() => {
    if (offersRead.state === "idle") void useOffers.getState().load();
  }, [offersRead.state]);
  useEffect(() => {
    if (projects.state === "idle") void useProjects.getState().load();
  }, [projects.state]);
  const r = bothRead(offersRead, projects);
  const offers = offersRead.value ?? [];
  const open = offers.filter((o) => o.state === "invited" && !ranOut(o.expires)).length;
  const admits = admitCards(waiting).length;
  const shares = (projects.value ?? []).filter(inIt).length;
  const nothing = !projects.value?.length && offers.length === 0 && admits === 0;
  const standing: Standing | undefined = !r.value ? undefined : admits || open ? "missing" : shares ? "done" : "todo";
  const word = admits
    ? t("settings.people.standing.admit", { n: admits })
    : open
      ? t("settings.people.standing.offers", { n: open })
      : shares
        ? t("settings.people.standing.shared")
        : t("settings.people.standing.none");
  return {
    id: "people",
    title: t("settings.people.title"),
    sub: t("settings.people.sub"),
    question: t("settings.people.question"),
    span: 4,
    state: panelState(r, r.value !== null && nothing),
    problem: r.problem,
    retry: () => void reloadPeople(),
    empty: t("settings.people.emptyShort"),
    standing,
    word: r.value ? word : undefined,
    glance:
      r.value && !nothing ? (
        <Glance
          figure={
            <>
              <b>{shares ? t("settings.people.glance.shares", { n: shares }) : t("settings.people.glance.none")}</b>
              {self ? <small className="lm-st-mono">{self.code}</small> : null}
            </>
          }
          line={
            admits
              ? t("settings.people.glance.admit", { n: admits })
              : open
                ? t("settings.people.glance.offers", { n: open })
                : t("settings.people.glance.quiet")
          }
        />
      ) : null,
    detail: () => <PeopleDetail />,
    about: () => <PeopleAbout />,
  };
}

function PeopleDetail() {
  const self = useSelf((s) => s.state);
  useEffect(() => {
    if (self === "idle") void useSelf.getState().load();
  }, [self]);
  useEffect(() => {
    void useProjects.getState().load();
    void useInvites.getState().load();
  }, []);
  return (
    <>
      <SelfSection />
      <OffersSection />
      <ReadFileSection />
      <ShareSection />
      <InviteSection />
      <SharesSection />
      <SyncSection />
    </>
  );
}

// ---------- small parts ----------

/** One read inside the page: reading, refused with a retry, or shown (and "as last read" when a later read failed). */
function Reading<T>({ read, retry, children }: { read: Read<T> | undefined; retry: () => void; children: (value: T) => ReactNode }) {
  if (!read || read.value === null) {
    if (read?.state === "error")
      return (
        <div className="lm-problem" role="alert">
          <p>{read.problem}</p>
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" onClick={retry}>
              {t("settings.people.retry")}
            </button>
          </div>
        </div>
      );
    return (
      <p className="lm-st-hint" role="status">
        {t("settings.reading")}
      </p>
    );
  }
  return (
    <>
      {children(read.value)}
      {read.state === "error" ? (
        <p className="lm-partial">
          <span>{t("settings.people.lastRead", { why: read.problem })}</span>
          <button type="button" className="lm-link" onClick={retry}>
            {t("settings.people.retry")}
          </button>
        </p>
      ) : null}
    </>
  );
}

function Chip({ words, tone }: { words: string; tone?: Tone }) {
  return (
    <span className="lm-st-state" data-s={tone}>
      {words}
    </span>
  );
}

/** A destructive act asked once, in place. */
function Ask({ label, why, yes, no, busy, onYes, onNo }: { label: string; why: string; yes: string; no: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="lm-st-item__more" role="group" aria-label={label}>
      <p className="lm-st-hint">{why}</p>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-danger="" disabled={busy} onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="lm-btn lm-st-mini" onClick={onNo}>
          {no}
        </button>
      </div>
    </div>
  );
}

// ---------- your code ----------

function SelfSection() {
  const r = useSelf();
  return (
    <Section title={t("settings.people.self.title")} hint={t("settings.people.self.hint")}>
      <Reading read={r} retry={() => void useSelf.getState().load()}>
        {(me) => (
          <>
            <p className="lm-pp-code">{me.code}</p>
            <p className="lm-st-hint">{me.name ? t("settings.people.self.name", { name: me.name }) : t("settings.people.self.noName")}</p>
            <dl className="lm-st-facts">
              <dt>{t("settings.people.self.fp")}</dt>
              <dd className="lm-st-mono">{me.fp}</dd>
            </dl>
            <p className="lm-st-hint">{t("settings.people.self.sealed")}</p>
            <div className="lm-st-acts">
              <CopyButton text={me.code} label={t("settings.people.self.copy")} />
            </div>
          </>
        )}
      </Reading>
    </Section>
  );
}

// ---------- invitations given to this person ----------

function OffersSection() {
  const r = useOffers();
  return (
    <Section title={t("settings.people.offers.title")} hint={t("settings.people.offers.hint")}>
      <Reading read={r} retry={() => void useOffers.getState().load()}>
        {(items) =>
          items.length ? (
            <ul className="lm-st-list">
              {items.map((o) => (
                <OfferRow key={o.invite_id} offer={o} />
              ))}
            </ul>
          ) : (
            <p className="lm-st-hint">{t("settings.people.offers.empty")}</p>
          )
        }
      </Reading>
    </Section>
  );
}

function OfferRow({ offer }: { offer: OfferItem }) {
  const me = useSelf((s) => s.value);
  const writes = useWrites();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState(false);
  const [name, setName] = useState("");
  const [stateWord, tone] = OFFER_STATE[offer.state];
  const expired = offer.state === "invited" && ranOut(offer.expires);
  const accept = () =>
    void writes.run("accept", async () => {
      await api.acceptOffer(offer.invite_id, name.trim());
      setSaid(true);
      setOpen(false);
      await Promise.all([useOffers.getState().load(), useProjects.getState().load()]);
    });
  const decline = () =>
    void writes.run("decline", async () => {
      await api.declineOffer(offer.invite_id);
      setAsking(false);
      await Promise.all([useOffers.getState().load(), useProjects.getState().load()]);
    });
  return (
    <li className="lm-st-item" data-open={open ? "" : undefined}>
      <span className="lm-st-mark">{Glyph.mail}</span>
      <span className="lm-st-item__words">
        <b>
          {offer.project_name}
          <Chip words={t(ROLE[offer.role][0])} />
          <Chip words={expired ? t("settings.people.invite.state.ranOut") : t(stateWord)} tone={expired ? undefined : tone} />
        </b>
        <small>{t("settings.people.offers.from", { owner: offer.owner_name, code: offer.owner_code })}</small>
        {offer.state === "invited" ? <small>{t("settings.people.offers.until", { when: when(offer.expires) })}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        {offer.state === "invited" && !expired ? (
          <button
            type="button"
            className="lm-btn lm-st-mini"
            data-primary=""
            aria-expanded={open}
            onClick={() => {
              if (!open && !name) setName(me?.name ?? "");
              setOpen(!open);
            }}
          >
            {t("settings.people.offers.accept")}
          </button>
        ) : null}
        {offer.state === "invited" || offer.state === "pending" ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.people.offers.decline")}
          </button>
        ) : null}
      </span>
      {asking ? (
        <Ask
          label={t("settings.people.offers.declineAsk", { project: offer.project_name })}
          why={t("settings.people.offers.declineWhy")}
          yes={t("settings.people.offers.declineYes")}
          no={t("settings.people.offers.keep")}
          busy={writes.busy === "decline"}
          onYes={decline}
          onNo={() => setAsking(false)}
        />
      ) : null}
      {open ? (
        <form
          className="lm-st-item__more"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) accept();
          }}
        >
          <p className="lm-st-warn">{t("settings.people.offers.check", { code: offer.owner_code })}</p>
          <Field label={t("settings.people.offers.name")}>
            {(p) => <input {...p} className="lm-st-input" maxLength={NAME_MAX} value={name} disabled={writes.busy === "accept"} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <div className="lm-st-acts">
            <button type="submit" className="lm-btn lm-st-mini" data-primary="" disabled={!name.trim() || writes.busy === "accept"}>
              {writes.busy === "accept" ? t("settings.saving") : t("settings.people.offers.yes")}
            </button>
            <button type="button" className="lm-btn lm-st-mini" onClick={() => setOpen(false)}>
              {t("settings.cancel")}
            </button>
          </div>
        </form>
      ) : null}
      {said ? (
        <div className="lm-st-item__more">
          <p className="lm-st-ok" role="status">
            {t("settings.people.offers.said", { owner: offer.owner_name })}
          </p>
        </div>
      ) : null}
      {writes.refused.accept || writes.refused.decline ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.accept ?? writes.refused.decline} what={t("settings.people.offers.what")} />
        </div>
      ) : null}
    </li>
  );
}

// ---------- a file someone sent ----------

function ReadFileSection() {
  const writes = useWrites();
  const input = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState("");
  const [result, setResult] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [refusals, setRefusals] = useState<string[]>([]);
  const choose = async (file: File) => {
    setLocal("");
    setResult("");
    setNotes([]);
    setRefusals([]);
    const bytes = await readBytes(file).catch(() => null);
    const what = bytes ? readPeopleFile(bytes) : ({ kind: "notFile" } as const);
    if (what.kind === "notFile") return setLocal(t("settings.people.read.notFile"));
    if (what.kind === "tooLarge") return setLocal(t("settings.people.read.tooLarge"));
    if (what.kind === "invite") {
      await writes.run("read", async () => {
        await api.importOffer(what.envelope);
        setResult(t("settings.people.read.offer"));
        await useOffers.getState().load();
      });
      return;
    }
    await writes.run("read", async () => {
      const got = await api.importPeopleBundle(what.b64);
      setResult(t("settings.people.read.bundle", { read: got.envelopes, skipped: got.skipped, refused: got.refused.length }));
      setNotes([
        ...(got.held ? [t("settings.people.read.held", { n: got.held })] : []),
        ...(got.files ? [t("settings.people.read.files", { n: got.files })] : []),
      ]);
      setRefusals(got.refused.map((r) => r.reason));
      await reloadPeople();
    });
  };
  return (
    <Section title={t("settings.people.read.title")} hint={t("settings.people.read.hint")}>
      <input
        ref={input}
        type="file"
        accept=".bundle,.json,application/json"
        hidden
        aria-label={t("settings.people.read.choose")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void choose(file);
        }}
      />
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === "read"} onClick={() => input.current?.click()}>
          {writes.busy === "read" ? t("settings.people.read.reading") : t("settings.people.read.choose")}
        </button>
      </div>
      {result ? (
        <p className="lm-st-ok" role="status">
          <span>{result}</span>
          {notes.map((note) => (
            <span key={note} className="lm-pp-more">
              {note}
            </span>
          ))}
        </p>
      ) : null}
      {refusals.map((reason, i) => (
        <Refused key={i} reason={reason} />
      ))}
      <Refused reason={local || writes.refused.read} what={t("settings.people.read.what")} />
    </Section>
  );
}

// ---------- sharing a project, inviting a person ----------

function ShareSection() {
  const all = useMain((s) => s.spaces);
  const spaces = all.filter((s) => s.id && s.id !== "core");
  const me = useSelf((s) => s.value);
  const writes = useWrites();
  const [space, setSpace] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const shown = name ?? me?.name ?? "";
  if (!spaces.length)
    return (
      <Section title={t("settings.people.share.title")}>
        <p className="lm-st-hint">{t("settings.people.share.noProjects")}</p>
      </Section>
    );
  const go = () =>
    void writes.run("share", async () => {
      const s = spaces.find((x) => x.id === space);
      if (!s) return;
      await api.shareProject(s.id, shown.trim());
      setDone(t("settings.people.share.done", { project: s.name }));
      void useSelf.getState().load();
      await useProjects.getState().load();
    });
  return (
    <Section title={t("settings.people.share.title")} hint={t("settings.people.share.hint")}>
      <Field label={t("settings.people.share.project")}>
        {(p) => (
          <select {...p} className="lm-st-select" value={space} onChange={(e) => setSpace(e.target.value)}>
            <option value="">{t("settings.people.share.pick")}</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t("settings.people.share.name")}>
        {(p) => <input {...p} className="lm-st-input" maxLength={NAME_MAX} value={shown} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={!space || !shown.trim() || writes.busy === "share"} onClick={go}>
          {writes.busy === "share" ? t("settings.saving") : t("settings.people.share.go")}
        </button>
      </div>
      {done ? (
        <p className="lm-st-ok" role="status">
          {done}
        </p>
      ) : null}
      <Refused reason={writes.refused.share} what={t("settings.people.share.what")} />
    </Section>
  );
}

function InviteSection() {
  const projects = useProjects();
  const invites = useInvites();
  // Nobody new is invited to a project that is closed, or to one that is not this person's.
  const mine = (projects.value ?? []).filter((s) => s.owner && inIt(s) && !s.closed);
  const writes = useWrites();
  const [share, setShare] = useState("");
  const [role, setRole] = useState<PeopleRole>("viewer");
  const [days, setDays] = useState(INVITE_MAX_DAYS);
  // The invitation made in this session, kept in memory only so the file can be saved again.
  const [made, setMade] = useState<InviteAnswer | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const chosen = mine.some((s) => s.share_id === share) ? share : (mine[0]?.share_id ?? "");
  const project = (id: string) => projects.value?.find((s) => s.share_id === id)?.name ?? "";
  const save = (a: InviteAnswer) => saveFile(`athena-invitation-${slug(project(a.share_id))}-${today()}.json`, invitationFile(a.envelope));
  const go = () =>
    void writes.run("invite", async () => {
      const a = await api.invitePerson({ share_id: chosen, role, days });
      save(a);
      setMade(a);
      setWithdrawn(false);
      await useInvites.getState().load();
    });
  return (
    <Section title={t("settings.people.invite.title")} hint={t("settings.people.invite.hint")}>
      <Reading read={projects} retry={() => void useProjects.getState().load()}>
        {() =>
          mine.length ? (
            <>
              {mine.length > 1 ? (
                <Field label={t("settings.people.invite.share")}>
                  {(p) => (
                    <select {...p} className="lm-st-select" value={chosen} onChange={(e) => setShare(e.target.value)}>
                      {mine.map((s) => (
                        <option key={s.share_id} value={s.share_id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              ) : (
                <p className="lm-st-now">
                  <b>{project(chosen)}</b>
                </p>
              )}
              <Options
                label={t("settings.people.invite.role")}
                value={role}
                cols={2}
                options={ROLES.map((r) => ({ value: r, label: t(ROLE[r][0]), hint: t(ROLE[r][1]) }))}
                onChoose={setRole}
              />
              <Field label={t("settings.people.invite.days")}>
                {(p) => (
                  <select {...p} className="lm-st-select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                    {Array.from({ length: INVITE_MAX_DAYS }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {t("settings.people.invite.daysN", { n })}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div className="lm-st-acts">
                <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={!chosen || writes.busy === "invite"} onClick={go}>
                  {writes.busy === "invite" ? t("settings.saving") : t("settings.people.invite.go")}
                </button>
              </div>
            </>
          ) : (
            <p className="lm-st-hint">{t("settings.people.invite.noShares")}</p>
          )
        }
      </Reading>
      {made ? (
        <>
          <p className="lm-st-ok" role="status">
            {t("settings.people.invite.made", { when: when(made.expires) })}
          </p>
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" onClick={() => save(made)}>
              {t("settings.people.invite.saveAgain")}
            </button>
          </div>
        </>
      ) : null}
      {withdrawn ? (
        <p className="lm-st-ok" role="status">
          {t("settings.people.invite.withdrawn")}
        </p>
      ) : null}
      <Refused reason={writes.refused.invite} what={t("settings.people.invite.what")} />
      <Reading read={invites} retry={() => void useInvites.getState().load()}>
        {(items) =>
          items.length ? (
            <>
              <p className="lm-st-hint">{t("settings.people.invite.list")}</p>
              <ul className="lm-st-list">
                {items.map((i) => (
                  <InviteRow
                    key={i.invite_id}
                    invite={i}
                    project={project(i.share_id)}
                    onWithdrawn={() => {
                      if (made?.invite_id === i.invite_id) setMade(null);
                      setWithdrawn(true);
                    }}
                  />
                ))}
              </ul>
            </>
          ) : null
        }
      </Reading>
    </Section>
  );
}

function InviteRow({ invite, project, onWithdrawn }: { invite: InviteItem; project: string; onWithdrawn: () => void }) {
  const writes = useWrites();
  const [asking, setAsking] = useState(false);
  const expired = ranOut(invite.expires);
  const withdraw = () =>
    void writes.run("withdraw", async () => {
      await api.withdrawInvite(invite.invite_id);
      setAsking(false);
      onWithdrawn();
      await useInvites.getState().load();
    });
  return (
    <li className="lm-st-item">
      <span className="lm-st-mark">{Glyph.mail}</span>
      <span className="lm-st-item__words">
        <b>
          {project}
          <Chip words={t(expired ? "settings.people.invite.state.ranOut" : "settings.people.invite.state.open")} tone={expired ? undefined : "warn"} />
        </b>
        <small>{t("settings.people.invite.until", { role: t(ROLE[invite.role][0]), when: when(invite.expires) })}</small>
      </span>
      <span className="lm-st-item__acts">
        {expired ? null : (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.people.invite.withdraw")}
          </button>
        )}
      </span>
      {asking ? (
        <Ask
          label={t("settings.people.invite.withdrawAsk", { project })}
          why={t("settings.people.invite.withdrawWhy")}
          yes={t("settings.people.invite.withdrawYes")}
          no={t("settings.people.invite.keep")}
          busy={writes.busy === "withdraw"}
          onYes={withdraw}
          onNo={() => setAsking(false)}
        />
      ) : null}
      {writes.refused.withdraw ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.withdraw} what={t("settings.people.invite.what")} />
        </div>
      ) : null}
    </li>
  );
}

// ---------- every shared project ----------

function SharesSection() {
  const r = useProjects();
  return (
    <Section title={t("settings.people.shares.title")} hint={t("settings.people.shares.hint")}>
      <Reading read={r} retry={() => void useProjects.getState().load()}>
        {(items) =>
          items.length ? (
            <ul className="lm-st-list">
              {items.map((s) => (
                <ShareRow key={s.share_id} share={s} />
              ))}
            </ul>
          ) : (
            <p className="lm-st-hint">{t("settings.people.shares.empty")}</p>
          )
        }
      </Reading>
    </Section>
  );
}

function ShareRow({ share }: { share: SharedProject }) {
  const read = useMembers((s) => s.reads[share.share_id]);
  const writes = useWrites();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (open && !read) void useMembers.getState().load(share.share_id);
  }, [open, read, share.share_id]);
  const leave = () =>
    void writes.run("leave", async () => {
      await api.leaveShare(share.share_id);
      setAsking(false);
      await Promise.all([useOffers.getState().load(), useProjects.getState().load()]);
    });
  const whose =
    share.state === "left"
      ? "settings.people.shares.left"
      : share.state === "removed"
        ? "settings.people.shares.removed"
        : share.owner
          ? "settings.people.shares.mine"
          : "settings.people.shares.joined";
  return (
    <li className="lm-st-item" data-open={open ? "" : undefined}>
      <span className="lm-st-mark">{Glyph.layers}</span>
      <span className="lm-st-item__words">
        <b>
          {share.name}
          <Chip words={t(whose)} tone={inIt(share) ? "good" : undefined} />
          {share.closed ? <Chip words={t("settings.people.shares.closed")} /> : null}
        </b>
        {share.owner ? null : <small>{t("settings.people.shares.from", { owner: share.owner_name })}</small>}
        {share.state === "left" ? <small>{t("settings.people.shares.leftHint")}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        <button type="button" className="lm-btn lm-st-mini" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("settings.people.shares.hide") : t("settings.people.shares.show")}
        </button>
        {!share.owner && share.state === "active" ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.people.leave")}
          </button>
        ) : null}
      </span>
      {share.missing_files.length ? (
        <div className="lm-st-item__more">
          <p className="lm-st-hint">{t("settings.people.shares.missing")}</p>
          {share.missing_files.map((f, i) => (
            <p key={i} className="lm-st-hint">
              {t("settings.people.shares.missingFile", { name: f.name, here: sizeWords(f.here), size: sizeWords(f.size) })}
            </p>
          ))}
        </div>
      ) : null}
      {share.left_out?.length ? (
        <div className="lm-st-item__more">
          <p className="lm-st-warn">{t("settings.people.shares.leftOut", { size: sizeWords(FILE_MAX_BYTES), names: share.left_out.join(comma()) })}</p>
        </div>
      ) : null}
      {asking ? (
        <Ask
          label={t("settings.people.leave.ask", { project: share.name })}
          why={t("settings.people.leave.why")}
          yes={t("settings.people.leave.yes")}
          no={t("settings.people.leave.keep")}
          busy={writes.busy === "leave"}
          onYes={leave}
          onNo={() => setAsking(false)}
        />
      ) : null}
      {open ? (
        <div className="lm-st-item__more">
          <Reading read={read} retry={() => void useMembers.getState().load(share.share_id)}>
            {(m) => <Members share={share} answer={m} />}
          </Reading>
          {share.owner ? <p className="lm-st-hint">{t("settings.people.shares.erase")}</p> : null}
        </div>
      ) : null}
      {writes.refused.leave ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.leave} what={t("settings.people.leave.what")} />
        </div>
      ) : null}
    </li>
  );
}

function Members({ share, answer }: { share: SharedProject; answer: MembersAnswer }) {
  const me = useSelf((s) => s.value);
  const waiting = useMain((s) => s.waiting);
  const others = answer.members.filter((m) => m.fp !== me?.fp);
  if (!others.length) return <p className="lm-st-hint">{t("settings.people.shares.noMembers")}</p>;
  const cardOf = (m: MemberItem) => admitCards(waiting).find((c) => c.args.share_id === share.share_id && c.args.fp === m.fp);
  return (
    <ul className="lm-st-list">
      {answer.members.map((m) => (
        <MemberRow key={m.fp} share={share} member={m} owner={answer.owner} you={m.fp === me?.fp} card={cardOf(m)} />
      ))}
    </ul>
  );
}

function MemberRow({ share, member, owner, you, card }: { share: SharedProject; member: MemberItem; owner: boolean; you: boolean; card?: Card }) {
  const writes = useWrites();
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState<RemoveAnswer | null>(null);
  const [stateWord, tone] = MEMBER_STATE[member.state];
  const live = member.state !== "removed" && member.state !== "left";
  const remove = () =>
    void writes.run("remove", async () => {
      const answer = await api.removeMember(share.share_id, member.fp);
      setGone(answer);
      setAsking(false);
      await Promise.all([useMembers.getState().load(share.share_id), useProjects.getState().load()]);
    });
  return (
    <li className="lm-st-item">
      <span className="lm-st-mark">{Glyph.you}</span>
      <span className="lm-st-item__words">
        <b>
          {member.name}
          {you ? <Chip words={t("settings.people.member.you")} /> : null}
          <Chip words={t(stateWord)} tone={tone} />
        </b>
        <small>{t("settings.people.member.as", { role: t(ROLE[member.role][0]), when: when(member.added, false) })}</small>
      </span>
      <span className="lm-st-item__acts">
        {card ? (
          <button type="button" className="lm-btn lm-st-mini" data-primary="" onClick={() => openSheet(card.id)}>
            {t("settings.people.member.letIn")}
          </button>
        ) : null}
        {owner && !you && live ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.people.member.remove")}
          </button>
        ) : null}
      </span>
      {asking ? (
        <Ask
          label={t("settings.people.member.removeAsk", { name: member.name, project: share.name })}
          why={t("settings.people.member.removeWhy")}
          yes={t("settings.people.member.removeYes")}
          no={t("settings.people.member.keep")}
          busy={writes.busy === "remove"}
          onYes={remove}
          onNo={() => setAsking(false)}
        />
      ) : null}
      {gone ? (
        <div className="lm-st-item__more">
          <p className="lm-st-ok" role="status">
            {t("settings.people.member.removed", { name: member.name, records: gone.holds.records, files: gone.holds.files, reports: gone.holds.reports })}
          </p>
        </div>
      ) : null}
      {writes.refused.remove ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.remove} what={t("settings.people.member.what")} />
        </div>
      ) : null}
    </li>
  );
}

// ---------- where each copy stands ----------

/**
 * The people whose standing is told: none once removed, and none once left. Nothing more of the project
 * goes then, and the daemon keeps counting what they never sent this computer as waiting.
 */
const followed = (s: SharedProject) => (inIt(s) ? s.people : []);

function SyncSection() {
  const r = useProjects();
  const writes = useWrites();
  const [again, setAgain] = useState(false);
  const [saved, setSaved] = useState<{ text: string; more: boolean } | null>(null);
  const exportFor = (to?: string) =>
    void writes.run("export", async () => {
      const got = await api.exportPeopleBundle({ ...(to ? { to_fp: to } : {}), ...(again ? { again: true } : {}) });
      if (!got.bundle_b64) {
        setSaved({ text: t("settings.people.bundle.nothing"), more: false });
        return;
      }
      saveFile(`athena-people-${today()}${to ? `-${to.slice(0, 8)}` : ""}.bundle`, fromB64url(got.bundle_b64), "application/octet-stream");
      // A bundle with neither still asks for a file, or settles a difference between two copies.
      const what = counted(got.envelopes, got.files);
      setSaved({ text: what ? t("settings.people.bundle.saved", { what }) : t("settings.people.bundle.asks"), more: !!got.more });
      setAgain(false);
      await useProjects.getState().load();
    });
  return (
    <Section title={t("settings.people.sync.title")} hint={t("settings.people.sync.hint")}>
      <Reading read={r} retry={() => void useProjects.getState().load()}>
        {(shares) => {
          const rows = shares.flatMap((share) => followed(share).map((person) => ({ share, person })));
          const explain = rows.some(({ person }) => person.state === "handed_over" || person.state === "unreachable" || person.state === "refused");
          return (
            <>
              {rows.length ? (
                <ul className="lm-st-list">
                  {rows.map(({ share, person }) => (
                    <li key={`${share.share_id} ${person.fp}`} className="lm-st-item">
                      <span className="lm-st-mark">{Glyph.up}</span>
                      <span className="lm-st-item__words">
                        <b>
                          {person.name}
                          <Chip words={t(SYNC[person.state][0])} tone={SYNC[person.state][1]} />
                        </b>
                        <small>{share.name}</small>
                        <small>{toGo(person)}</small>
                      </span>
                      <span className="lm-st-item__acts">
                        {again || (person.state !== "handed_over" && person.waiting + person.files_waiting > 0) ? (
                          <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === "export"} onClick={() => exportFor(person.fp)}>
                            {t("settings.people.bundle.one")}
                          </button>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="lm-st-hint">{t("settings.people.sync.empty")}</p>
              )}
              {explain ? <p className="lm-st-hint">{t("settings.people.sync.note")}</p> : null}
            </>
          );
        }}
      </Reading>
      <Switch on={again} label={t("settings.people.bundle.again")} hint={t("settings.people.bundle.again.hint")} onChange={setAgain} />
      <p className="lm-st-hint">{t("settings.people.bundle.disclose")}</p>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={writes.busy === "export"} onClick={() => exportFor()}>
          {t("settings.people.bundle.all")}
        </button>
      </div>
      {saved ? (
        <p className="lm-st-ok" role="status">
          <span>{saved.text}</span>
          {saved.more ? <span className="lm-pp-more">{t("settings.people.bundle.more")}</span> : null}
        </p>
      ) : null}
      <Refused reason={writes.refused.export} what={t("settings.people.bundle.what")} />
    </Section>
  );
}

function PeopleAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.people.about.lead")}</p>
      <p>{t("settings.people.about.code")}</p>
      <p>{t("settings.people.about.outside")}</p>
      <p>{t("settings.people.about.remove")}</p>
    </>
  );
}
