// The daemon as the meeting asks it (talk/meet.ts): every call of the first meeting that leaves the window
// stands here, on the same stores Settings and the setup use, so nothing the person decides here has to be
// told to the rest of the app.

import * as api from "../../../lib/api";
import type { LiveStatus, SettingsView, TwinDetail } from "../../../lib/contract";
import { showcase } from "../../../lib/dev/devModes";
import { DaemonError } from "../../../lib/daemon";
import { openExternal } from "../../../lib/windows";
import { useMain } from "../../../main/store";
import { refusal } from "../../locale/said";
import { t } from "../../locale/t";
import { letGo } from "../../prefs";
import { useWalk } from "../../setup/walk";
import { chooseVoice, installSide, loadVoice, onLiveStatus, useVoiceStatus } from "../../voice/status";
import type { Daemon, Mailbox, TwinDesk } from "../talk/meet";
import { cap } from "../understand/sentence";

const MAILBOXES: readonly string[] = ["gmail", "outlook", "slack"] satisfies readonly Mailbox[];
const isMailbox = (kind: string): kind is Mailbox => MAILBOXES.includes(kind);

/** A provider, a plan or a cap that has had enough for now says so in words of its own: there is no code for
 *  it. These are the daemon's own sentences and those of the two programs, read in their files on 27 Dec
 *  2026. It only decides which sentence she says; the reason itself is shown as it came. */
const ENOUGH = /(hit|reached) your [\w' ]{0,40}\blimit|limit (is )?reached|pass (the|this project's) monthly limit|rate limit|overloaded|used up|out of credits|no credit left/i;

const settings = () => useMain.getState().settings;
/** The answer to a write is the settings as they are now: every part of the window reads them from the store. */
const kept = (view: SettingsView) => useMain.getState().putSettings(view);

/** The twin of the first run: the page of the setup and the meeting work on the same one. */
const twin: TwinDesk = {
  async mailboxes() {
    const all = await api.connections();
    return all.flatMap((c) => (c.status === "connected" && isMailbox(c.kind) ? [{ kind: c.kind, account: c.account ?? "" }] : []));
  },
  works: async () => (await api.twins()).twins.some((x) => x.state !== "setting_up"),
  async read(): Promise<TwinDetail | null> {
    const id = useWalk.getState().walk.twinId;
    if (!id) return null;
    try {
      return await api.twin(id);
    } catch (e) {
      // erased in the meantime: there is none
      if (e instanceof DaemonError && e.error === "unknown_ref") return null;
      throw e;
    }
  },
  async mind() {
    const there = await twin.read();
    return (there && (await api.spaces()).find((s) => s.id === there.space_id)?.engine) ?? null;
  },
  async make() {
    // a second try goes on with the same twin: each new one would be a project of its own
    const there = await twin.read();
    if (there) return there;
    const made = await api.createTwin("");
    useWalk.getState().set((w) => {
      w.twinId = made.id;
    });
    return made;
  },
  paste: (id, text) => api.twinPaste(id, { text }),
  unpaste: (id, sample) => api.twinUnpaste(id, sample),
  sent: (from) => api.sentMessages(from),
  list: (id, from) => api.twinChannel(id, from),
  learn: (id, samples) => api.twinSamples(id, [...samples], false),
  keep: (id, pieces) => api.twinConfirm(id, [...pieces]),
  drop: (id, pieces) => api.twinDrop(id, [...pieces]),
  dial: (id, dials) => api.twinDials(id, { dials: { ...dials } }),
  preview: (id) => api.twinPreview(id),
};

export const daemon: Daemon = {
  practice: () => showcase(),
  settings,
  async read() {
    await useMain.getState().loadSettings();
    return settings();
  },
  preview: (engine, text, model) => api.probeCandidate(engine, { preview: true, ...(text === undefined ? {} : { text }), ...(model ? { model } : {}) }),
  send: (engine, text, model, signal) => api.probeCandidate(engine, { text, ...(model ? { model } : {}) }, signal),
  models: (engine) => api.engineModels(engine),
  async choose(engine, { model, insist }) {
    kept(await api.chooseEngine(engine, insist || undefined, model || undefined));
    await useMain.getState().loadEngine();
  },
  async saveKey(provider, key) {
    useMain.getState().setEngine(await api.saveKey(key, provider));
    // which engines can think now stands in the settings
    await useMain.getState().loadSettings();
  },
  trial: {
    read: () => api.trial(),
    async ask() {
      const now = await api.askTrial();
      if (now.asking) await openExternal(now.asking.url);
      return now;
    },
    unask: () => api.unaskTrial(),
    code: (code) => api.trialCode(code),
  },
  cap: async () => (await api.globalSpend()).month_usd ?? null,
  async setCap(usd) {
    await api.setGlobalSpend(usd);
  },
  async setLook(body) {
    kept(await api.setLook(body));
    // what was chosen in this window before gives way to what is chosen now
    if (body.palette || body.light_by) letGo("palette");
  },
  setTone: async (body) => kept(await api.setTone(body)),
  setPerson: async (name) => kept(await api.setPerson({ name })),
  ask: (body, signal) => api.askInMeeting(body, signal),
  live: () => api.liveStatus(),
  installLive: (part, size_mb) => api.installLive({ part, size_mb }),
  onLive: (tell: (status: LiveStatus) => void) => onLiveStatus(tell),
  async voice() {
    await loadVoice();
    return useVoiceStatus.getState().status;
  },
  onVoice: (tell) =>
    useVoiceStatus.subscribe((now, was) => {
      if (now.status && now.status !== was.status) tell(now.status);
    }),
  setVoice: (body) => chooseVoice(body),
  installVoice: (side, size_mb) => installSide(side, size_mb),
  twin,
  why: (e) => cap(e instanceof DaemonError ? refusal(e, e.reason) : t("meet.wrong")),
  is: (e, code) => e instanceof DaemonError && e.error === code,
  limit: (e) => e instanceof DaemonError && ENOUGH.test(e.reason),
};
