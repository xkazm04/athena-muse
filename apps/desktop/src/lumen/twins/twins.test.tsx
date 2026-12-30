// A project's twin over a mocked daemon: found by its project, refused with a retry, begun where there is none, and the
// addresses from before it stood under its project; its setup answered by a suggestion and a piece kept;
// going live signed in the frame; its channels (Slack added with its token and read, WhatsApp at Review
// or Assist only, Slack's rules naming topics only, Auto held in the frame as a signed limit); a chat
// dropped in; its voice; a new mission from a conversation and her goal; a mission as a script; and a
// WhatsApp draft with Copy, signed in the frame as the person's to send.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, Connection, Mission, SpaceSummary, TwinChannel, TwinDetail, TwinDraft, TwinPage, TwinSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { toHash } from "../../main/route";
import { useMain } from "../../main/store";
import { space } from "../places/testing/spaces";
import { useLocalPrefs } from "../prefs";
import { resetShell, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { describeTwinCard } from "./card";
import { resetConverse } from "./converse";
import { resetTwinsData } from "./store";
import { panel } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api", async (real) => (await import("../../testing/quiet")).quietAll(await real(), "isNotBuilt"));
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const channel = (kind: TwinChannel["kind"], over: Partial<TwinChannel> = {}): TwinChannel => ({ kind, account: kind === "slack" ? "alex" : "alex@low-tide.example", status: "connected", autonomy: "assist", bar: 80, ...over });

const draft = (over: Partial<TwinDraft> = {}): TwinDraft => ({
  id: "dr_1",
  twin_id: "tw_1",
  channel: "gmail",
  to: "Lumen Vale",
  subject: "Feature on Friday?",
  text: "You'd get a free visualizer. Shall I go ahead for Friday?",
  confidence: 77,
  risks: ["Promises a credit"],
  decision: "waits",
  created: "2026-12-21T10:00:00Z",
  mission: "ms_1",
  reason: "below_bar",
  bar: 80,
  card_id: "card_1",
  answers: "What would I get out of it?",
  ...over,
});

const mission = (over: Partial<Mission> = {}): Mission => ({
  id: "ms_1",
  twin_id: "tw_1",
  title: "Lumen Vale's yes",
  with: "Lumen Vale",
  channel: "gmail",
  goal: "Get Lumen Vale's yes to feature Glass Harbor",
  state: "open",
  beats: [
    { label: "Ask", done: true },
    { label: "Answer what they ask", done: false },
  ],
  turns: [
    { id: "t1", side: "twin", text: "Up for a feature on Friday?", at: "2026-12-21T09:00:00Z", decision: "sent_alone", confidence: 91 },
    { id: "t2", side: "other", text: "What would I get out of it?", at: "2026-12-21T09:30:00Z" },
    { id: "t3", side: "twin", text: "You'd get a free visualizer.", at: "2026-12-21T10:00:00Z", decision: "waits", reason: "below_bar", confidence: 77, bar: 80, draft: "dr_1" },
  ],
  created: "2026-12-21T09:00:00Z",
  last_at: "2026-12-21T10:00:00Z",
  ...over,
});

const summary = (over: Partial<TwinSummary> = {}): TwinSummary => ({
  id: "tw_1",
  space_id: "spc_t",
  name: "Alex's twin",
  purpose: "Gets artists' yes to a feature",
  state: "live",
  channels: [channel("gmail"), channel("notion", { account: "Low Tide", scope: "practice page only" })],
  week: { sent: 4, sent_alone: 2 },
  readiness: 100,
  open_missions: 1,
  waiting_count: 1,
  missions: [mission()],
  waiting: [draft()],
  created: "2026-12-20T09:00:00Z",
  updated: "2026-12-21T10:00:00Z",
  since: "2026-12-20T12:00:00Z",
  ...over,
});

const detail = (over: Partial<TwinDetail> = {}): TwinDetail => ({
  ...summary(),
  pieces: [
    { id: "p1", place: "who", label: "Alex, who runs Low Tide", origin: "you", confirmed: true },
    { id: "p2", place: "voice", label: "Short and warm", origin: "athena", confirmed: true, evidence: ["s1"] },
  ],
  coverage: { who: 1, channels: 1, voice: 1, knowledge: 1, chores: 1, never: 1, autonomy: 1, memory: 1, mission: 1 },
  ready: true,
  dials: [{ id: "warmth", label: "Warmth", low: "cool", high: "warm", value: 4, source: "learned" }],
  style_presets: ["Friendly"],
  samples: [
    { id: "s1", to: "Kai", subject: "Re: mix", date: "2026-12-10", words: 40, excerpt: "Thanks so much, the mix is great.", suggest: true, picked: true },
    { id: "k1", to: "A direct message", subject: "Slack message", date: "2026-12-11", words: 12, excerpt: "On it, sending tonight.", suggest: true, picked: false, channel: "slack" },
  ],
  pages: [],
  chores: [],
  memory: [],
  ...over,
});

const PAGE: TwinPage = { twins: [summary()], stats: { live: 1, waiting_for_you: 1, missions_open: 1, sent_week: 4 } };

const twinCard = (over: Partial<Card> = {}): Card => ({
  id: "card_1",
  space_id: "spc_t",
  action: "twin_send",
  label: "Send a reply to Lumen Vale as you",
  args: { twin_id: "tw_1", to: "Lumen Vale", text: draft().text, confidence: 77, bar: 80, reason: "below_bar", risks: ["Promises a credit"], answers: "What would I get out of it?" },
  state: "waiting",
  created: "2026-12-21T10:00:00Z",
  ...over,
});

const gmail: Connection = { kind: "gmail", status: "connected", writes: true, account: "alex@low-tide.example" };

const NONE: TwinPage = { twins: [], stats: { live: 0, waiting_for_you: 0, missions_open: 0 } };

/** The page of the project's twin. */
const HERE = "#projects/spc_t/twin";

async function open(hash: string, { waiting = [] as Card[], project = {} as Partial<SpaceSummary> } = {}) {
  await openShell(hash, { active: undefined, waiting, spaces: [space({ id: "spc_t", ...project })] });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetTwinsData();
  resetConverse();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.connections).mockResolvedValue([gmail]);
  vi.mocked(api.twins).mockResolvedValue(PAGE);
  vi.mocked(api.twin).mockResolvedValue(detail());
  // what the project's own page reads, one step back
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_t", kept: [], stopped: [], elsewhere: "", erase: "" });
  for (const list of [api.twinThreads, api.spaceRoutines, api.spaceSites, api.spaceApps, api.listAgents]) vi.mocked(list).mockResolvedValue([]);
});

tidy();

describe("the twin of a project", () => {
  it("says why it could not be read, and reads again on retry; where there is none, one begins", async () => {
    vi.mocked(api.twins).mockRejectedValueOnce(new DaemonError(503, "bad_request", "The daemon is waking up."));
    await open(HERE);
    expect((await screen.findByRole("alert")).textContent).toContain("The daemon is waking up.");
    vi.mocked(api.twins).mockResolvedValue(NONE);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(panel("Who it speaks as")).toBeTruthy();
  });

  it("none begins in a project that is closed, nor beside one she proposed", async () => {
    vi.mocked(api.twins).mockResolvedValue(NONE);
    await open(HERE, { project: { phase: "closed" } });
    expect(await screen.findByText("This project is closed, and it has no twin.")).toBeTruthy();
    cleanup();
    await open(HERE, { waiting: [twinCard({ action: "twin_add", args: { why: "It would write to artists.", channels: [] } })] });
    expect(await screen.findByText("Athena proposes a twin for this project. It waits for your signature.")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "In your words" })).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back to Taxes" })));
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_t" });
  });

  it.each([
    ["signed", "approved", true],
    ["set aside", "superseded", false],
  ] as const)("a proposal that was %s leads to its setup with her only when it was signed", async (_, state, leads) => {
    const proposal = twinCard({ id: "card_2", action: "twin_add", args: { why: "It would write to artists.", channels: [] } });
    vi.mocked(api.twins).mockResolvedValue(NONE);
    vi.mocked(api.cards).mockResolvedValue([proposal]);
    vi.mocked(api.decide).mockResolvedValue({ ...proposal, state });
    await open("#projects/spc_t", { waiting: [proposal] });
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "Sign" })));
    vi.mocked(api.cards).mockResolvedValue([]);
    vi.mocked(api.twins).mockResolvedValue(PAGE);
    const sheet = screen.getByRole("dialog");
    await act(async () => void fireEvent.pointerDown(within(sheet).getByRole("button", { name: /Hold/ })));
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith("card_2", "approve", undefined));
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Close" })));
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(toHash(useMain.getState().route)).toBe(leads ? HERE : "#projects/spc_t");
    expect(vi.mocked(api.twinSay).mock.calls.map(([id]) => id)).toEqual(leads ? ["tw_1"] : []);
  });

  it("keeps the project on the bar and on the stepper, whose page is the way back", async () => {
    await open(HERE);
    expect(document.querySelector("[data-lm-bar]")!.textContent).toContain("Taxes");
    await act(async () => void fireEvent.click(within(screen.getByRole("navigation", { name: "Project phases" })).getByRole("button", { name: "Its page" })));
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_t" });
  });

  it.each([
    ["#twin/tw_1", "#projects/spc_t/twin"],
    ["#twin/tw_1/voice", "#projects/spc_t/twin/voice"],
    ["#twin/tw_1/entry", "#projects/spc_t/twin/entry"],
    ["#twin/tw_1/mission/ms_1", "#projects/spc_t/twin/mission/ms_1"],
    ["#twin/tw_1/draft/dr_1", "#projects/spc_t/twin/draft/dr_1"],
    ["#twin/tw_gone/voice", "#projects"],
    ["#twin/new", "#projects"],
    ["#twin", "#projects"],
    ["#twins", "#projects"],
  ])("%s, an address from before, leads to %s without a step in the history", async (from, to) => {
    await open(from);
    const steps = window.history.length;
    await waitFor(() => expect(window.location.hash).toBe(to));
    expect([toHash(useMain.getState().route), window.history.length]).toEqual([to, steps]);
  });
});

describe("a twin being set up", () => {
  const setting = () =>
    detail({
      state: "setting_up",
      readiness: 40,
      ready: false,
      channels: [channel("gmail")],
      pieces: [{ id: "p9", place: "never", label: "Never promise money", origin: "athena", confirmed: false }],
      ask: { place: "voice", text: "Which of your sent mails sound most like you?", suggestions: ["Pick for me"], follow_up: 0 },
    });

  it("begins with a press where she has asked nothing yet", async () => {
    vi.mocked(api.twin).mockResolvedValue({ ...setting(), ask: undefined });
    await open(HERE);
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "Let's set it up" })));
    expect(vi.mocked(api.twinSay).mock.calls[0]!.slice(0, 2)).toEqual(["tw_1", { text: "Let's set it up" }]);
  });

  it("asks her question, answers with a suggestion through her conversation, and keeps her pencil", async () => {
    vi.mocked(api.twin).mockResolvedValue(setting());
    vi.mocked(api.twinSay).mockImplementation(async (_id, _body, on) => {
      on({ type: "start", turn_id: "tt", engine: "scripted", simulated: true });
      on({ type: "text", delta: "Picked four." });
    });
    vi.mocked(api.twinConfirm).mockResolvedValue(setting());
    await open(HERE);
    expect(await screen.findByText("Which of your sent mails sound most like you?", { selector: "p" })).toBeTruthy();
    await act(async () => void fireEvent.click(within(panel("Her question")).getByRole("button", { name: "Pick for me" })));
    expect(api.twinSay).toHaveBeenCalledWith("tw_1", { text: "", choice: "Pick for me" }, expect.any(Function));
    await act(async () => void fireEvent.click(within(panel("The document")).getByRole("button", { name: "Keep" })));
    expect(api.twinConfirm).toHaveBeenCalledWith("tw_1", ["p9"]);
  });

  it("goes live only through the trusted frame, after a rehearsal", async () => {
    const ready = detail({ state: "setting_up", rehearsal: mission({ practice: true }) });
    vi.mocked(api.twin).mockResolvedValue(ready);
    vi.mocked(api.twinGoLive).mockResolvedValue(detail());
    await open(HERE);
    await act(async () => void fireEvent.click(within(panel("Dress rehearsal")).getByRole("button", { name: "Issue it" })));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    expect(within(sheet).getByText("Issue Alex's twin")).toBeTruthy();
    expect(api.twinGoLive).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.pointerDown(within(sheet).getByRole("button", { name: "Hold to issue" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    await waitFor(() => expect(api.twinGoLive).toHaveBeenCalledWith("tw_1"));
  });

  it("a new twin starts in her conversation with the person's words", async () => {
    vi.mocked(api.twins).mockResolvedValue(NONE);
    vi.mocked(api.createTwin).mockResolvedValue(detail({ id: "tw_9", state: "setting_up" }));
    vi.mocked(api.twinSay).mockResolvedValue(undefined);
    await open(HERE);
    const need = within(panel("Who it speaks as")).getByRole("textbox", { name: "In your words" });
    fireEvent.change(need, { target: { value: "Me, to the artists I feature" } });
    await act(async () => void fireEvent.click(within(panel("Who it speaks as")).getByRole("button", { name: "Start with Athena" })));
    expect(api.createTwin).toHaveBeenCalledWith("spc_t");
    expect(api.twinSay).toHaveBeenCalledWith("tw_9", { text: "Me, to the artists I feature" }, expect.any(Function));
    expect(useMain.getState().route).toEqual({ view: "twin", space: "spc_t" });
  });
});

describe("a twin's channels", () => {
  it("adds Slack with its token, then reads what the person sent there", async () => {
    vi.mocked(api.connect).mockResolvedValue({ state: "done" });
    vi.mocked(api.twinChannel).mockResolvedValue(detail({ channels: [channel("gmail"), channel("slack")] }));
    await open(HERE);
    const channels = await screen.findByRole("region", { name: "Channels" });
    await act(async () => void fireEvent.click(within(channels).getByRole("button", { name: "Add Slack" })));
    const token = within(screen.getByRole("region", { name: "Add Slack" })).getByPlaceholderText("xoxp-…");
    fireEvent.change(token, { target: { value: "slack-user-token-for-the-test" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Connect Slack" })));
    expect(api.connect).toHaveBeenCalledWith("slack", { key: "slack-user-token-for-the-test" });
    await waitFor(() => expect(api.twinChannel).toHaveBeenCalledWith("tw_1", "slack"));
  });

  it("a page opened from a focused panel starts with nothing focused", async () => {
    vi.mocked(api.twinThreads).mockResolvedValue([]);
    await open(HERE);
    const channels = await screen.findByRole("region", { name: "Channels" });
    await act(async () => void fireEvent.click(within(channels).getByRole("button", { name: /^Gmail as/ })));
    expect(screen.getByRole("region", { name: "Twin" }).hasAttribute("data-focusing")).toBe(true);
    await act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "Give it a mission" })[0]!));
    expect(useMain.getState().route).toEqual({ view: "twin_entry", space: "spc_t" });
    expect(screen.getByRole("region", { name: "Twin" }).hasAttribute("data-focusing")).toBe(false);
  });

  it("WhatsApp works at Review or Assist only; Slack's rules name topics, never people", async () => {
    vi.mocked(api.twin).mockResolvedValue(detail({ channels: [channel("whatsapp", { account: "Mara (chat)" }), channel("slack")] }));
    vi.mocked(api.twinRules).mockResolvedValue(detail());
    await open(HERE);
    const channels = await screen.findByRole("region", { name: "Channels" });
    await act(async () => void fireEvent.click(within(channels).getByRole("button", { name: /WhatsApp as Mara/ })));
    const wa = screen.getByRole("region", { name: "WhatsApp" });
    const level = within(wa).getByRole("group", { name: "Level" });
    expect(within(level).queryByRole("button", { name: "Auto" })).toBeNull();
    expect(within(wa).getByText(/never sends alone/)).toBeTruthy();

    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Back" })));
    await act(async () => void fireEvent.click(within(channels).getByRole("button", { name: /Slack as alex/ })));
    const slack = screen.getByRole("region", { name: "Slack" });
    expect(within(slack).queryByRole("textbox", { name: "It may write alone to" })).toBeNull();
    fireEvent.change(within(slack).getByRole("textbox", { name: "Topics it may handle alone" }), { target: { value: "the feature, dates" } });
    await act(async () => void fireEvent.click(within(slack).getByRole("button", { name: "Keep these rules" })));
    expect(api.twinRules).toHaveBeenCalledWith("tw_1", { channel: "slack", topics: ["the feature", "dates"], ask: [] });
  });

  it("Auto is a signed limit, held in the trusted frame", async () => {
    vi.mocked(api.twinAutonomy).mockResolvedValue(detail());
    await open(HERE);
    const channels = await screen.findByRole("region", { name: "Channels" });
    await act(async () => void fireEvent.click(within(channels).getByRole("button", { name: /^Gmail as/ })));
    await act(async () => void fireEvent.click(within(screen.getByRole("group", { name: "Level" })).getByRole("button", { name: "Auto" })));
    expect(api.twinAutonomy).not.toHaveBeenCalled();
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    expect(within(sheet).getByText("Let it send alone on Gmail")).toBeTruthy();
    await act(async () => {
      fireEvent.pointerDown(within(sheet).getByRole("button", { name: "Hold to sign the limit" }));
      await new Promise((r) => setTimeout(r, 40));
    });
    await waitFor(() => expect(api.twinAutonomy).toHaveBeenCalledWith("tw_1", { channel: "gmail", autonomy: "auto", bar: 80, hours: 24, sends: 10 }));
  });

  it("a WhatsApp chat dropped in: who is in it, which name is the person's, and what was kept", async () => {
    vi.mocked(api.importChat).mockImplementation(async (_id, body) => (body.me ? { names: ["Mara", "Sam"], messages: 42, chat: "chat_1", samples: 7 } : { names: ["Mara", "Sam"], messages: 42 }));
    await open(HERE);
    const channels = await screen.findByRole("region", { name: "Channels" });
    await act(async () => void fireEvent.click(within(channels).getByRole("button", { name: "Add WhatsApp" })));
    const form = screen.getByRole("region", { name: "Add WhatsApp" });
    const input = form.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(async () => void fireEvent.change(input, { target: { files: [new File(["20/12/2026, 10:00 - Sam: hi"], "chat.txt", { type: "text/plain" })] } }));
    await waitFor(() => expect(within(form).getByText("42 messages read.")).toBeTruthy());
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Sam" })));
    expect(api.importChat).toHaveBeenLastCalledWith("tw_1", { text: expect.stringContaining("Sam: hi"), me: "Sam" });
    expect(within(form).getByText("7")).toBeTruthy();
    expect(within(form).getByText(/send every message yourself/)).toBeTruthy();
  });
});

describe("its voice, a new mission, a mission and a draft", () => {
  it("shows how it sounds now, its traits and the samples per line", async () => {
    vi.mocked(api.twinPreview).mockResolvedValue({ inbound: "Can you send the stems?", text: "On it, tonight.", changed: [] });
    await open(`${HERE}/voice`);
    expect(await screen.findByText("On it, tonight.")).toBeTruthy();
    expect(within(panel("Traits")).getByText("Short and warm")).toBeTruthy();
    expect(within(panel("Messages it learns from")).getByText("Gmail")).toBeTruthy();
  });

  it("gives it a mission on a recent conversation with her goal", async () => {
    vi.mocked(api.twinThreads).mockResolvedValue([{ id: "th_1", with: "Lumen Vale", subject: "Feature", snippet: "Yes?", last_at: "2026-12-21T10:00:00Z", theirs_last: true }]);
    vi.mocked(api.twinGoals).mockResolvedValue(["Get their yes for Friday"]);
    vi.mocked(api.startMission).mockResolvedValue(mission({ id: "ms_2" }));
    vi.mocked(api.mission).mockResolvedValue(mission({ id: "ms_2" }));
    await open(`${HERE}/entry`);
    await act(async () => void fireEvent.click(await screen.findByRole("option", { name: /Lumen Vale/ })));
    expect(api.twinGoals).toHaveBeenCalledWith("tw_1", { thread: "th_1" });
    await act(async () => void fireEvent.click(await within(panel("The goal")).findByRole("button", { name: "Get their yes for Friday" })));
    await act(async () => void fireEvent.click(within(panel("The goal")).getByRole("button", { name: "Start the mission" })));
    expect(api.startMission).toHaveBeenCalledWith("tw_1", { thread: "th_1", goal: "Get their yes for Friday" });
    expect(useMain.getState().route).toEqual({ view: "twin_mission", space: "spc_t", mission: "ms_2" });
  });

  it("shows a mission as a script beside its conversation; a waiting draft opens in the frame", async () => {
    vi.mocked(api.mission).mockResolvedValue(mission());
    await open(`${HERE}/mission/ms_1`, { waiting: [twinCard()] });
    expect(await screen.findByText("Answer what they ask")).toBeTruthy();
    const conv = panel("The conversation");
    expect(within(conv).getByText("Sent alone")).toBeTruthy();
    await act(async () => void fireEvent.click(within(conv).getByRole("button", { name: "Sign in the trusted frame" })));
    expect(useSheet.getState()).toMatchObject({ open: true, at: "card_1" });
  });

  it("a WhatsApp draft offers Copy, says the person sends it, and signs in the frame without sending", async () => {
    const wa = draft({ channel: "whatsapp", reason: "by_hand", to: "Mara", bar: undefined, risks: [] });
    vi.mocked(api.twin).mockResolvedValue(detail({ waiting: [wa] }));
    const card = twinCard({ label: "Copy a reply to Mara and send it yourself in WhatsApp", args: { twin_id: "tw_1", to: "Mara", text: wa.text, channel: "whatsapp", reason: "by_hand", confidence: 77, risks: [] } });
    await open(`${HERE}/draft/dr_1`, { waiting: [card] });
    const d = await screen.findByRole("region", { name: "Its draft" });
    expect(within(d).getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(within(d).getByText(/send every message yourself/)).toBeTruthy();
    expect(within(panel("The message it answers")).getByText("What would I get out of it?")).toBeTruthy();
    await act(async () => void fireEvent.click(within(d).getByRole("button", { name: "Mark it as yours to send" })));
    const sheet = screen.getByRole("dialog", { name: "Review and sign" });
    expect(within(sheet).getByRole("list", { name: "What was checked" }).textContent).toContain("Signing sends nothing");
    expect(within(sheet).getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Hold: I send it myself" })).toBeTruthy();
  });
});

describe("the trusted frame's words for a twin's draft", () => {
  it("holds to send again where the send may already have gone", () => {
    for (const tried of [{ resend: true }, { pending: { key: "k" } }, { interrupted: { at: "2026-12-21T10:00:00Z" } }])
      expect(describeTwinCard(twinCard({ args: { to: "Mara", channel: "gmail", ...tried } }))!.action).toBe("Hold to send again");
  });

  it("names to whom, where, how sure against its bar, why it waits and each risk", () => {
    const v = describeTwinCard(twinCard())!;
    expect(v.fields).toEqual([
      ["To", "Lumen Vale"],
      ["Channel", "Gmail"],
      ["How sure", "77% sure, against a bar of 80"],
      ["Why it waits", "Less sure than its bar"],
      ["It answers", "What would I get out of it?"],
    ]);
    expect(v.checks?.map((c) => c.text)).toEqual(["The one send rule held it; signing sends it now, as you leave it.", "Its risk: Promises a credit"]);
    expect(v.copy).toBeUndefined();
  });
});
