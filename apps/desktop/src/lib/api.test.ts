import { describe, expect, it } from "vitest";
import * as api from "./api";
import { called, caught, fetchMock } from "./testing/wire";

caught();

describe("api paths", () => {
  it("builds the simple routes", async () => {
    expect(await called(api.health)).toMatchObject({ method: "GET", url: "/health" });
    expect(await called(api.engine)).toMatchObject({ method: "GET", url: "/engine" });
    expect(await called(() => api.saveKey("k"))).toMatchObject({ method: "POST", url: "/engine/key", body: { key: "k" } });
    expect(await called(api.deleteKey)).toMatchObject({ method: "DELETE", url: "/engine/key" });
    expect(await called(api.probe)).toMatchObject({ method: "POST", url: "/engine/probe" });
    expect(await called(api.spaces)).toMatchObject({ url: "/spaces" });
  });

  it("puts the space id in the path", async () => {
    expect(await called(() => api.space("spc_1"))).toMatchObject({ method: "GET", url: "/spaces/spc_1" });
    expect(await called(() => api.updateSpace("spc_1", { name: "N" }))).toMatchObject({
      method: "POST",
      url: "/spaces/spc_1",
      body: { name: "N" },
    });
    expect(await called(() => api.eraseSpace("spc_1"))).toMatchObject({ method: "DELETE", url: "/spaces/spc_1" });
  });

  it("addresses core as 'core' and adds query only when given", async () => {
    expect((await called(() => api.memory(""))).url).toBe("/spaces/core/memory");
    expect((await called(() => api.memory("spc_1", "fact", 20))).url).toBe("/spaces/spc_1/memory?kind=fact&limit=20");
    expect((await called(() => api.makeCore("spc_1", "mem_9"))).url).toBe("/spaces/spc_1/memory/mem_9/core");
  });

  it("builds settings, conversation, cards, decision and ledger", async () => {
    expect(await called(api.activeSpace)).toMatchObject({ url: "/settings/active-space" });
    expect(await called(() => api.setActiveSpace("spc_2"))).toMatchObject({ method: "POST", body: { space_id: "spc_2" } });
    expect(await called(api.settings)).toMatchObject({ method: "GET", url: "/settings" });
    expect(await called(() => api.setLook({ theme: "light" }))).toEqual({
      method: "POST",
      url: "/settings/look",
      body: { theme: "light" },
    });
    expect(await called(() => api.chooseEngine("claude_code"))).toEqual({
      method: "POST",
      url: "/settings/engine",
      body: { engine: "claude_code" },
    });
    expect((await called(() => api.conversation("spc_1"))).url).toBe("/conversation?space_id=spc_1");
    expect((await called(() => api.cards("waiting"))).url).toBe("/cards?state=waiting");
    expect((await called(() => api.cards())).url).toBe("/cards");
    expect(await called(() => api.decide("crd_1", "approve"))).toMatchObject({
      method: "POST",
      url: "/decisions/crd_1",
      body: { verdict: "approve" },
    });
    expect((await called(() => api.ledger(50))).url).toBe("/ledger?limit=50");
  });

  it("builds the chore routes, escaping the id", async () => {
    expect(await called(() => api.chore("care-circle"))).toMatchObject({ method: "GET", url: "/chores/care-circle" });
    expect((await called(() => api.chore("a b"))).url).toBe("/chores/a%20b");
  });

  it("builds the routine routes and the twin's paste, with their bodies", async () => {
    expect(await called(() => api.spaceRoutines("spc_1"))).toMatchObject({ method: "GET", url: "/spaces/spc_1/routines" });
    expect(await called(() => api.changeRoutine("rtn_1", { state: "paused" }))).toEqual({
      method: "PATCH",
      url: "/routines/rtn_1",
      body: { state: "paused" },
    });
    expect(await called(() => api.runRoutine("rtn_1"))).toEqual({ method: "POST", url: "/routines/rtn_1/run" });
    expect(await called(() => api.routineRuns("rtn_1"))).toMatchObject({ method: "GET", url: "/routines/rtn_1/runs" });
    expect((await called(() => api.routineRuns("twin:tw_1"))).url).toBe("/routines/twin%3Atw_1/runs");
    expect(await called(() => api.twinPaste("tw_1", { text: "Hi", channel: "bio" }))).toEqual({
      method: "POST",
      url: "/twins/tw_1/paste",
      body: { text: "Hi", channel: "bio" },
    });
    // for the voice as a whole: no channel is named
    expect((await called(() => api.twinPaste("tw_1", { text: "Hi" }))).body).toEqual({ text: "Hi" });
    expect(await called(() => api.twinUnpaste("tw_1", "p/1"))).toMatchObject({ method: "DELETE", url: expect.stringContaining("/twins/tw_1/paste/p%2F1") as string });
    // what they write about themselves is only looked for where the page says so
    expect((await called(() => api.twinSamples("tw_1", ["s1"]))).body).toEqual({ ids: ["s1"] });
    expect((await called(() => api.twinSamples("tw_1", ["s1"], false))).body).toEqual({ ids: ["s1"], facts: false });
  });
});

describe("draft routes", () => {
  it("builds every draft route, with its body", async () => {
    expect(await called(() => api.createDraft("a need"))).toEqual({ method: "POST", url: "/drafts", body: { need: "a need" } });
    expect(await called(() => api.getDraft("drf_1"))).toMatchObject({ method: "GET", url: "/drafts/drf_1" });
    expect(await called(() => api.abandonDraft("drf_1"))).toMatchObject({ method: "DELETE", url: "/drafts/drf_1" });
    expect(await called(() => api.draftConfirm("drf_1", ["n2"]))).toEqual({
      method: "POST",
      url: "/drafts/drf_1/confirm",
      body: { node_ids: ["n2"] },
    });
    expect(await called(() => api.draftDrop("drf_1", ["n4"]))).toEqual({
      method: "POST",
      url: "/drafts/drf_1/drop",
      body: { node_ids: ["n4"] },
    });
    expect(await called(() => api.draftStopJob("drf_1"))).toEqual({ method: "POST", url: "/drafts/drf_1/job/stop" });
    const notes = { expect: ["a late fee"], never: ["pay"] };
    expect(await called(() => api.draftNotes("drf_1", notes))).toEqual({ method: "PUT", url: "/drafts/drf_1/notes", body: notes });
    const key = { marks: [{ expected_id: "e1", mark: "yes" as const }], missing: [], never: ["pay"] };
    expect(await called(() => api.draftKey("drf_1", key))).toEqual({ method: "PUT", url: "/drafts/drf_1/key", body: key });
    expect(await called(() => api.draftVerdict("drf_1", { verdict: "revise", note: "n" }))).toEqual({
      method: "POST",
      url: "/drafts/drf_1/verdict",
      body: { verdict: "revise", note: "n" },
    });
  });

  it("streams say, write and rehearse as NDJSON events", async () => {
    const lines = (...events: unknown[]) =>
      fetchMock.mockImplementationOnce(() =>
        Promise.resolve(new Response(events.map((e) => JSON.stringify(e)).join("\n"), { status: 200 })),
      );
    const seen: string[] = [];
    lines({ type: "start", turn_id: "t", engine: "scripted", simulated: true }, { type: "done", turn_id: "t", waiting: false });
    expect(
      await called(() => api.draftSay("drf_1", { text: "", choice: "Yes", view: "orbit" }, (e) => seen.push(e.type))),
    ).toEqual({ method: "POST", url: "/drafts/drf_1/say", body: { text: "", choice: "Yes", view: "orbit" } });
    lines({ type: "writing" }, { type: "written", chore_id: "c" });
    expect(await called(() => api.draftWrite("drf_1", (e) => seen.push(e.type)))).toEqual({
      method: "POST",
      url: "/drafts/drf_1/write",
    });
    lines({ type: "phase", index: 1, app: "mail", message: "m" });
    expect((await called(() => api.draftRehearse("drf_1", (e) => seen.push(e.type)))).url).toBe("/drafts/drf_1/rehearse");
    expect(seen).toEqual(["start", "done", "writing", "written", "phase"]);
  });
});

describe("api list routes", () => {
  it("unwraps the daemon's {spaces}, {turns} and {cards} answers", async () => {
    const answer = (body: unknown) =>
      fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200 })));
    answer({ spaces: [{ id: "spc_1" }] });
    expect(await api.spaces()).toEqual([{ id: "spc_1" }]);
    answer({ turns: [{ id: "turn_1" }] });
    expect(await api.conversation("")).toEqual([{ id: "turn_1" }]);
    answer({ cards: [{ id: "card_1" }] });
    expect(await api.cards("resolved")).toEqual([{ id: "card_1" }]);
    answer({ chores: [{ id: "care-circle" }] });
    expect(await api.chores()).toEqual([{ id: "care-circle" }]);
  });
});

describe("connected apps (ADR 0068)", () => {
  it("builds every link route, with its body, and unwraps the list", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(new Response(JSON.stringify({ links: [{ id: "lnk_1" }] }), { status: 200 })),
    );
    expect(await api.links()).toEqual([{ id: "lnk_1" }]);
    const link = { label: "Claude Desktop", tools: ["projects_list" as const], space_ids: ["spc_1"] };
    expect(await called(() => api.addLink(link))).toEqual({ method: "POST", url: "/links", body: link });
    expect(await called(() => api.revokeLink("lnk_1"))).toMatchObject({ method: "DELETE", url: "/links/lnk_1" });
    expect(await called(() => api.linkConfig("lnk 1"))).toMatchObject({ method: "GET", url: "/links/lnk%201/config" });
  });
});

describe("voice (ADR 0069)", () => {
  it("builds the voice settings and the download, both ways", async () => {
    expect(await called(api.voiceStatus)).toMatchObject({ method: "GET", url: "/voice" });
    const choice = { hear: "on_device" as const, speak: "off" as const, rate: 110 };
    expect(await called(() => api.setVoice(choice))).toEqual({ method: "POST", url: "/settings/voice", body: choice });
    const install = { side: "hear" as const, size_mb: 142 };
    expect(await called(() => api.installVoice(install))).toEqual({ method: "POST", url: "/voice/install", body: install });
    expect(await called(() => api.removeVoice("speak"))).toMatchObject({ method: "DELETE", url: "/voice/install?side=speak" });
  });

  it("hears a recording as its own bytes, and says her words as audio", async () => {
    await api.hear(new Blob([new Uint8Array([82, 73, 70, 70])]));
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect([url, init.method, headers["Content-Type"]]).toEqual(["http://127.0.0.1:1/voice/hear", "POST", "audio/wav"]);
    const sent = init.body as Blob;
    expect([sent instanceof Blob, sent.type, sent.size]).toEqual([true, "audio/wav", 4]);

    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(new Response(new Uint8Array([82, 73, 70, 70]), { status: 200, headers: { "Content-Type": "audio/wav" } })),
    );
    const audio = await api.say("Review moved to Thursday.");
    expect([audio.type, audio.size]).toEqual(["audio/wav", 4]);
    const [sayUrl, sayInit] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect([sayUrl, sayInit.method, JSON.parse(sayInit.body as string)]).toEqual([
      "http://127.0.0.1:1/voice/say",
      "POST",
      { text: "Review moved to Thursday." },
    ]);
  });

  it("a voice that cannot speak refuses as an error, never as audio", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: "engine_unavailable", reason: "Speaking is off." }), { status: 503 }),
      ),
    );
    await expect(api.say("Hi")).rejects.toMatchObject({ status: 503, error: "engine_unavailable", reason: "Speaking is off." });
  });

  it("builds the ChatGPT voice session's routes", async () => {
    const offer = { side: "speak" as const, sdp: "v=0" };
    expect(await called(() => api.openVoiceSession(offer))).toEqual({ method: "POST", url: "/voice/session", body: offer });
    expect(await called(() => api.sayInVoiceSession("vs_1", "Hello."))).toEqual({
      method: "POST",
      url: "/voice/session/vs_1/say",
      body: { text: "Hello." },
    });
    expect(await called(() => api.finishVoiceSession("vs_1"))).toMatchObject({ method: "POST", url: "/voice/session/vs_1/finish" });
    expect(await called(() => api.endVoiceSession("vs_1"))).toMatchObject({ method: "DELETE", url: "/voice/session/vs_1" });
  });
});

describe("the first meeting (ADR 0113, 0110, 0112)", () => {
  it("keeps the person's name, and an empty one takes it away", async () => {
    expect(await called(() => api.setPerson({ name: "Radek" }))).toEqual({ method: "POST", url: "/settings/person", body: { name: "Radek" } });
    expect((await called(() => api.setPerson({ name: "" }))).body).toEqual({ name: "" });
  });

  it("sends the first message through the engine's own try, and leaving ends it", async () => {
    const body = { text: "I want the garden off my mind." };
    const gone = new AbortController();
    expect(await called(() => api.probeCandidate("claude_code", body, gone.signal))).toEqual({ method: "POST", url: "/engines/claude_code/probe", body });
    expect((fetchMock.mock.calls.at(-1) as [string, RequestInit])[1].signal).toBe(gone.signal);
  });

  it("asks her during the meeting, and leaving ends the call", async () => {
    const answer = { text: "Yes, you can.", ms: 900, engine: "claude_code", model: "", simulated: false };
    fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(JSON.stringify(answer), { status: 200 })));
    const gone = new AbortController();
    const body = { text: "Can I change this later?", kind: "question" as const, about: "They chose the night." };
    expect(await api.askInMeeting(body, gone.signal)).toEqual(answer);
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(["http://127.0.0.1:1/meeting/ask", "POST", body]);
    expect(init.signal).toBe(gone.signal);
  });

  it("builds her ears and her quick voice: status, download, and one file's bytes", async () => {
    expect(await called(api.liveStatus)).toMatchObject({ method: "GET", url: "/voice/live" });
    const install = { part: "ears" as const, size_mb: 88 };
    expect(await called(() => api.installLive(install))).toEqual({ method: "POST", url: "/voice/live/install", body: install });
    expect(await called(() => api.removeLive("voice"))).toMatchObject({ method: "DELETE", url: "/voice/live/install?part=voice" });
    fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(new Uint8Array([8, 9]), { status: 200 })));
    expect((await api.liveFile("ears", "silero-vad.onnx")).size).toBe(2);
    expect((fetchMock.mock.calls.at(-1) as [string])[0]).toBe("http://127.0.0.1:1/voice/live/ears/silero-vad.onnx");
  });
});

describe("a page of her own", () => {
  it("builds each address and body", async () => {
    expect(await called(() => api.spacePage("spc_1"))).toMatchObject({ method: "GET", url: "/spaces/spc_1/page" });
    expect(await called(() => api.sayOnPage("spc_1", "the harness came"))).toEqual({ method: "POST", url: "/spaces/spc_1/page/say", body: { words: "the harness came" } });
    expect(await called(() => api.carryOnPage("spc_1", [3, 4]))).toEqual({ method: "POST", url: "/spaces/spc_1/page/carry", body: { changes: [3, 4] } });
    expect(await called(() => api.undoOnPage("spc_1", 7))).toMatchObject({ method: "POST", url: "/spaces/spc_1/page/changes/7/undo" });
    expect(await called(() => api.pageChanges("spc_1", "exam:law"))).toMatchObject({ method: "GET", url: "/spaces/spc_1/page/changes?record=exam%3Alaw" });
    expect(await called(() => api.showPage("spc_1", { look: "dark", trial: "two weeks" }))).toEqual({ method: "POST", url: "/spaces/spc_1/page/show", body: { look: "dark", trial: "two weeks" } });
  });

  it("sends a file as its bytes, under the name it had", async () => {
    await api.bringFile("spc_1", "offer & plan.pdf", new Blob([new Uint8Array([37, 80])], { type: "application/pdf" }));
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect([url, init.method, (init.body as Blob).size]).toEqual(["http://127.0.0.1:1/spaces/spc_1/files?name=offer+%26+plan.pdf", "POST", 2]);
  });
});
