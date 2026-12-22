// Settings · People (ADR 0066): a project shared with another person's Athena. This person's code, read
// aloud; the invitations they were given (read from a file, said yes to with a name, declined); a project
// shared and a person invited by a single-use file; the people in each share, removed with what they
// already hold stated; and what waits to be handed over, carried by a bundle file when the two computers
// share no network. Nothing of a project leaves this computer until the person signs the admit card in
// the trusted frame. An invitation's contents are never shown, only saved for the person to send.
//
// The daemon of this build cannot list a person's shares or their unused invitations (people phase 2
// adds both), so this window remembers the ids its own answers gave (known.ts) and says so. The overview
// never reads `/people/self`: its first read mints the install's key, so it waits for the page itself.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import {
  INVITE_MAX_DAYS,
  NAME_MAX,
  type Card,
  type InviteAnswer,
  type MemberItem,
  type MemberState,
  type MembersAnswer,
  type OfferItem,
  type OutboxState,
  type PeopleRole,
  type RemoveAnswer,
} from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { comma } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { openSheet } from "../../shell/state";
import { Glyph } from "../../setup/marks";
import { CopyButton, Field, Glance, Options, Refused, Section, Switch, saveFile, when } from "../parts";
import { createRead, panelState, reasonOf, useWrites, type Read } from "../reads";
import type { ItemDef, Standing } from "../types";
import { fromB64url, invitationFile, readBytes, readPeopleFile } from "./files";
import { useKnown, type KnownInvite, type KnownShare } from "./known";
import "./people.css";

// ---------- reads ----------

/** This computer's code. Its first read mints the install's key, so only the page itself asks. */
export const useSelf = createRead(() => api.peopleSelf());
export const useOffers = createRead(() => api.peopleOffers());
export const useOutbox = createRead(() => api.peopleOutbox());

interface MembersState {
  reads: Record<string, Read<MembersAnswer>>;
  load: (shareId: string) => Promise<void>;
  reset: () => void;
}

/** The people in each share this window knows, read when the person opens it. */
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

/** Reads again whatever was read: the offers always, the rest when the page has asked for them. */
export function reloadPeople(): Promise<unknown> {
  const jobs: Promise<unknown>[] = [useOffers.getState().load()];
  if (useSelf.getState().state !== "idle") jobs.push(useSelf.getState().load());
  if (useOutbox.getState().state !== "idle") jobs.push(useOutbox.getState().load());
  for (const id of Object.keys(useMembers.getState().reads)) jobs.push(useMembers.getState().load(id));
  return Promise.all(jobs);
}

/** Tests start from nothing read and what storage holds now. */
export function resetPeople(): void {
  useSelf.getState().reset();
  useOffers.getState().reset();
  useOutbox.getState().reset();
  useMembers.getState().reset();
  useKnown.getState().reread();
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
const INVITE_STATE: Record<"open" | "withdrawn" | "ranOut", MessageKey> = {
  open: "settings.people.invite.state.open",
  withdrawn: "settings.people.invite.state.withdrawn",
  ranOut: "settings.people.invite.state.ranOut",
};

const ranOut = (stamp: string) => {
  const at = Date.parse(stamp);
  return !Number.isNaN(at) && at < Date.now();
};
/** A fingerprint as a short mark, for someone whose name this window has not read. */
const shortFp = (fp: string) => `${fp.slice(0, 8)}…`;
/** A name fit for a file's name. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "project";
const today = () => new Date().toISOString().slice(0, 10);

/** The shares this window knows: the ones it remembers, and the ones its offers say it joined. */
export function sharesOf(known: readonly KnownShare[], offers: readonly OfferItem[]): KnownShare[] {
  const out = [...known];
  for (const o of offers) {
    if ((o.state === "pending" || o.state === "active") && !out.some((s) => s.share_id === o.share_id))
      out.push({ share_id: o.share_id, project: o.project_name, mine: false });
  }
  return out;
}

const admitCards = (waiting: readonly Card[]) => waiting.filter((c) => c.action === "people_admit");

// ---------- the item ----------

export function usePeopleItem(): ItemDef {
  const r = useOffers();
  const self = useSelf((s) => s.value);
  const known = useKnown((s) => s.shares);
  const waiting = useMain((s) => s.waiting);
  useEffect(() => {
    if (r.state === "idle") void useOffers.getState().load();
  }, [r.state]);
  const offers = r.value ?? [];
  const open = offers.filter((o) => o.state === "invited" && !ranOut(o.expires)).length;
  const admits = admitCards(waiting).length;
  const shares = sharesOf(known, offers).filter((s) => !s.left).length;
  const nothing = shares === 0 && offers.length === 0 && admits === 0;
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
  const outbox = useOutbox((s) => s.state);
  const self = useSelf((s) => s.state);
  useEffect(() => {
    if (self === "idle") void useSelf.getState().load();
    if (outbox === "idle") void useOutbox.getState().load();
  }, [self, outbox]);
  return (
    <>
      <SelfSection />
      <OffersSection />
      <ReadFileSection />
      <ShareSection />
      <InviteSection />
      <SharesSection />
      <OutboxSection />
    </>
  );
}

// ---------- small parts ----------

/** One read inside the page: reading, refused with a retry, or shown (and "as last read" when a later read failed). */
function Reading<T>({ read, retry, children, onError }: { read: Read<T> | undefined; retry: () => void; children: (value: T) => ReactNode; onError?: ReactNode }) {
  if (!read || read.value === null) {
    if (read?.state === "error")
      return (
        <div className="lm-problem" role="alert">
          <p>{read.problem}</p>
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" onClick={retry}>
              {t("settings.people.retry")}
            </button>
            {onError}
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
      useKnown.getState().share({ share_id: offer.share_id, project: offer.project_name, mine: false });
      setSaid(true);
      setOpen(false);
      await Promise.all([useOffers.getState().load(), useOutbox.getState().load()]);
    });
  const decline = () =>
    void writes.run("decline", async () => {
      await api.declineOffer(offer.invite_id);
      setAsking(false);
      await Promise.all([useOffers.getState().load(), useOutbox.getState().load()]);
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
  const [refusals, setRefusals] = useState<string[]>([]);
  const choose = async (file: File) => {
    setLocal("");
    setResult("");
    setRefusals([]);
    const bytes = await readBytes(file).catch(() => null);
    const what = bytes ? readPeopleFile(bytes) : ({ kind: "notFile" } as const);
    if (what.kind === "notFile") return setLocal(t("settings.people.read.notFile"));
    if (what.kind === "tooLarge") return setLocal(t("settings.people.read.tooLarge"));
    if (what.kind === "invites") {
      await writes.run("read", async () => {
        for (const envelope of what.envelopes) await api.importOffer(envelope);
        setResult(t("settings.people.read.offers", { n: what.envelopes.length }));
        await useOffers.getState().load();
      });
      return;
    }
    await writes.run("read", async () => {
      const got = await api.importPeopleBundle(what.b64);
      setResult(t("settings.people.read.bundle", { read: got.envelopes, skipped: got.skipped, refused: got.refused.length }));
      setRefusals(got.refused.map((r) => r.reason));
      await reloadPeople();
    });
  };
  return (
    <Section title={t("settings.people.read.title")} hint={t("settings.people.read.hint")}>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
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
          {result}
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
      const got = await api.shareProject(s.id, shown.trim());
      useKnown.getState().share({ share_id: got.share_id, space_id: s.id, project: s.name, mine: true });
      setDone(t("settings.people.share.done", { project: s.name }));
      void useSelf.getState().load();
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
  const known = useKnown((s) => s.shares);
  const invites = useKnown((s) => s.invites);
  const mine = known.filter((s) => s.mine && !s.left);
  const writes = useWrites();
  const [share, setShare] = useState("");
  const [role, setRole] = useState<PeopleRole>("viewer");
  const [days, setDays] = useState(INVITE_MAX_DAYS);
  // The invitation made in this session, kept in memory only so the file can be saved again.
  const [made, setMade] = useState<InviteAnswer | null>(null);
  const chosen = mine.some((s) => s.share_id === share) ? share : (mine[0]?.share_id ?? "");
  const project = (id: string) => known.find((s) => s.share_id === id)?.project ?? id;
  const save = (a: InviteAnswer) => saveFile(`athena-invitation-${slug(project(a.share_id))}-${today()}.json`, invitationFile(a.envelope));
  if (!mine.length)
    return (
      <Section title={t("settings.people.invite.title")}>
        <p className="lm-st-hint">{t("settings.people.invite.noShares")}</p>
      </Section>
    );
  const go = () =>
    void writes.run("invite", async () => {
      const a = await api.invitePerson({ share_id: chosen, role, days });
      useKnown.getState().invite({ invite_id: a.invite_id, share_id: a.share_id, role, expires: a.expires });
      save(a);
      setMade(a);
      void useOutbox.getState().load();
    });
  const ours = invites.filter((i) => mine.some((s) => s.share_id === i.share_id));
  return (
    <Section title={t("settings.people.invite.title")} hint={t("settings.people.invite.hint")}>
      {mine.length > 1 ? (
        <Field label={t("settings.people.invite.share")}>
          {(p) => (
            <select {...p} className="lm-st-select" value={chosen} onChange={(e) => setShare(e.target.value)}>
              {mine.map((s) => (
                <option key={s.share_id} value={s.share_id}>
                  {s.project}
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
      <Refused reason={writes.refused.invite} what={t("settings.people.invite.what")} />
      {ours.length ? (
        <>
          <p className="lm-st-hint">{t("settings.people.invite.list")}</p>
          <ul className="lm-st-list">
            {ours.map((i) => (
              <InviteRow key={i.invite_id} invite={i} project={project(i.share_id)} />
            ))}
          </ul>
        </>
      ) : null}
    </Section>
  );
}

function InviteRow({ invite, project }: { invite: KnownInvite; project: string }) {
  const writes = useWrites();
  const [asking, setAsking] = useState(false);
  const state = invite.withdrawn ? "withdrawn" : ranOut(invite.expires) ? "ranOut" : "open";
  const withdraw = () =>
    void writes.run("withdraw", async () => {
      await api.withdrawInvite(invite.invite_id);
      useKnown.getState().withdrawn(invite.invite_id);
      setAsking(false);
    });
  return (
    <li className="lm-st-item">
      <span className="lm-st-mark">{Glyph.mail}</span>
      <span className="lm-st-item__words">
        <b>
          {project}
          <Chip words={t(INVITE_STATE[state])} tone={state === "open" ? "warn" : undefined} />
        </b>
        <small>{t("settings.people.invite.until", { role: t(ROLE[invite.role][0]), when: when(invite.expires) })}</small>
      </span>
      <span className="lm-st-item__acts">
        {state === "open" ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.people.invite.withdraw")}
          </button>
        ) : null}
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

// ---------- the shares this window knows ----------

function SharesSection() {
  const known = useKnown((s) => s.shares);
  const offers = useOffers((s) => s.value);
  const list = sharesOf(known, offers ?? []);
  return (
    <Section title={t("settings.people.shares.title")} hint={t("settings.people.shares.hint")}>
      {list.length ? (
        <ul className="lm-st-list">
          {list.map((s) => (
            <ShareRow key={s.share_id} share={s} />
          ))}
        </ul>
      ) : (
        <p className="lm-st-hint">{t("settings.people.shares.empty")}</p>
      )}
    </Section>
  );
}

function ShareRow({ share }: { share: KnownShare }) {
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
      useKnown.getState().share({ ...share, left: true });
      setAsking(false);
      await Promise.all([useOffers.getState().load(), useOutbox.getState().load()]);
    });
  return (
    <li className="lm-st-item" data-open={open ? "" : undefined}>
      <span className="lm-st-mark">{Glyph.layers}</span>
      <span className="lm-st-item__words">
        <b>
          {share.project}
          <Chip
            words={share.left ? t("settings.people.shares.left") : share.mine ? t("settings.people.shares.mine") : t("settings.people.shares.joined")}
            tone={share.left ? undefined : "good"}
          />
        </b>
      </span>
      <span className="lm-st-item__acts">
        <button type="button" className="lm-btn lm-st-mini" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("settings.people.shares.hide") : t("settings.people.shares.show")}
        </button>
        {!share.mine && !share.left ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.people.leave")}
          </button>
        ) : null}
      </span>
      {asking ? (
        <Ask
          label={t("settings.people.leave.ask", { project: share.project })}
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
          <Reading
            read={read}
            retry={() => void useMembers.getState().load(share.share_id)}
            onError={
              <button type="button" className="lm-btn lm-st-mini" onClick={() => useKnown.getState().forget(share.share_id)}>
                {t("settings.people.shares.forget")}
              </button>
            }
          >
            {(m) => <Members share={share} answer={m} />}
          </Reading>
          {share.mine ? <p className="lm-st-hint">{t("settings.people.shares.erase")}</p> : null}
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

function Members({ share, answer }: { share: KnownShare; answer: MembersAnswer }) {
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

function MemberRow({ share, member, owner, you, card }: { share: KnownShare; member: MemberItem; owner: boolean; you: boolean; card?: Card }) {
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
      await useMembers.getState().load(share.share_id);
      void useOutbox.getState().load();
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
          label={t("settings.people.member.removeAsk", { name: member.name, project: share.project })}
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

// ---------- what waits to be handed over ----------

/** Every name this window has read, by fingerprint. */
function useNames(): Record<string, string> {
  const reads = useMembers((s) => s.reads);
  const out: Record<string, string> = {};
  for (const r of Object.values(reads)) for (const m of r.value?.members ?? []) out[m.fp] = m.name;
  return out;
}

const OUTBOX_STATES: readonly OutboxState[] = ["waiting", "unreachable", "delivered", "refused"];

function OutboxSection() {
  const r = useOutbox();
  const names = useNames();
  const writes = useWrites();
  const [again, setAgain] = useState(false);
  const [saved, setSaved] = useState<{ text: string; more: boolean } | null>(null);
  const exportFor = (to?: string) =>
    void writes.run("export", async () => {
      const got = await api.exportPeopleBundle({ ...(to ? { to_fp: to } : {}), ...(again ? { again: true } : {}) });
      if (!got.envelopes || !got.bundle_b64) {
        setSaved({ text: t("settings.people.bundle.nothing"), more: false });
        return;
      }
      saveFile(`athena-people-${today()}${to ? `-${to.slice(0, 8)}` : ""}.json`, fromB64url(got.bundle_b64));
      setSaved({ text: t("settings.people.bundle.saved", { n: got.envelopes }), more: !!got.more });
      setAgain(false);
      await useOutbox.getState().load();
    });
  return (
    <Section title={t("settings.people.outbox.title")} hint={t("settings.people.outbox.hint")}>
      <Reading read={r} retry={() => void useOutbox.getState().load()}>
        {(o) => {
          const groups = new Map<string, Record<OutboxState, number>>();
          for (const item of o.items) {
            const g = groups.get(item.to_fp) ?? { waiting: 0, unreachable: 0, delivered: 0, refused: 0 };
            g[item.state] += 1;
            groups.set(item.to_fp, g);
          }
          const troubled = o.items.some((i) => i.state === "refused" || i.state === "unreachable");
          return (
            <>
              {groups.size ? (
                <ul className="lm-st-list">
                  {[...groups].map(([fp, g]) => (
                    <li key={fp} className="lm-st-item">
                      <span className="lm-st-mark">{Glyph.up}</span>
                      <span className="lm-st-item__words">
                        <b>{t("settings.people.outbox.for", { who: names[fp] ?? shortFp(fp) })}</b>
                        <small>{t("settings.people.outbox.counts", Object.fromEntries(OUTBOX_STATES.map((s) => [s, g[s]])))}</small>
                      </span>
                      <span className="lm-st-item__acts">
                        {g.waiting + g.unreachable > 0 || again ? (
                          <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === "export"} onClick={() => exportFor(fp)}>
                            {t("settings.people.bundle.one")}
                          </button>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="lm-st-hint">{t("settings.people.outbox.empty")}</p>
              )}
              {troubled ? <p className="lm-st-hint">{t("settings.people.outbox.refusedNote")}</p> : null}
              {o.too_large?.length ? <p className="lm-st-warn">{t("settings.people.outbox.tooLarge", { names: o.too_large.join(comma()) })}</p> : null}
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
      <p>{t("settings.people.about.phase2")}</p>
    </>
  );
}
