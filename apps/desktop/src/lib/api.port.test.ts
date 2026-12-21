// The client functions for the built routes the Lumen port wires (docs/concepts/next-gen-ui/PORT.md):
// each one's method, path and body, in the style of api.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./api";
import { resetConnection } from "./daemon";

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetConnection();
  sessionStorage.setItem("athena.connection", JSON.stringify({ url: "http://127.0.0.1:1", token: "t" }));
  fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response("{}", { status: 200 })));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

async function called(run: () => Promise<unknown>): Promise<{ method: string; url: string; body?: unknown }> {
  await run();
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  const out: { method: string; url: string; body?: unknown } = {
    method: init.method ?? "GET",
    url: url.replace("http://127.0.0.1:1", ""),
  };
  if (init.body) out.body = JSON.parse(init.body as string);
  return out;
}

const answer = (body: unknown) =>
  fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200 })));

describe("settings and engines", () => {
  it("sends override only when asked (ADR 0055)", async () => {
    expect(await called(() => api.chooseEngine("claude_api"))).toEqual({
      method: "POST",
      url: "/settings/engine",
      body: { engine: "claude_api" },
    });
    expect(await called(() => api.chooseEngine("claude_api", true))).toEqual({
      method: "POST",
      url: "/settings/engine",
      body: { engine: "claude_api", override: true },
    });
  });

  it("builds local-only, manner and memory retention", async () => {
    expect(await called(() => api.setLocalOnly(true))).toEqual({
      method: "POST",
      url: "/settings/local-only",
      body: { local_only: true },
    });
    expect(await called(() => api.setManner({ warmth: "warm" }))).toEqual({
      method: "POST",
      url: "/settings/manner",
      body: { warmth: "warm" },
    });
    expect(await called(() => api.setEpisodeDays(30))).toEqual({
      method: "POST",
      url: "/settings/memory",
      body: { episode_days: 30 },
    });
    expect((await called(() => api.setEpisodeDays(null))).body).toEqual({ episode_days: null });
  });

  it("sets and clears a project's own engine", async () => {
    expect(await called(() => api.setSpaceEngine("spc_1", { engine: "claude_api", model: "m" }))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/engine",
      body: { engine: "claude_api", model: "m" },
    });
    expect(await called(() => api.clearSpaceEngine("spc_1"))).toEqual({ method: "DELETE", url: "/spaces/spc_1/engine" });
    expect((await called(() => api.clearSpaceEngine("spc_1", true))).url).toBe("/spaces/spc_1/engine?override=true");
  });
});

describe("memory the person can correct", () => {
  it("adds, edits, deletes, moves, restores and lists the trash", async () => {
    expect(await called(() => api.addMemory("", "I take tea"))).toEqual({
      method: "POST",
      url: "/spaces/core/memory",
      body: { text: "I take tea" },
    });
    expect(await called(() => api.editMemory("spc_1", "mem_1", "new words"))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/memory/mem_1",
      body: { text: "new words" },
    });
    expect(await called(() => api.deleteMemory("spc_1", "mem_1"))).toEqual({
      method: "DELETE",
      url: "/spaces/spc_1/memory/mem_1",
    });
    expect(await called(() => api.moveMemory("mem_2", "spc_3"))).toEqual({
      method: "POST",
      url: "/spaces/core/memory/mem_2/move",
      body: { space_id: "spc_3" },
    });
    expect(await called(() => api.restoreMemory("", "mem_1"))).toEqual({
      method: "POST",
      url: "/spaces/core/forgotten/mem_1/restore",
    });
    answer({ rows: [{ id: "mem_1" }] });
    expect(await api.forgotten("spc_1")).toEqual([{ id: "mem_1" }]);
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("http://127.0.0.1:1/spaces/spc_1/forgotten");
    expect(await called(() => api.setCoreRecall("spc_1", false))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/core-recall",
      body: { on: false },
    });
  });
});

describe("a project's life", () => {
  it("builds phase, retention, review, pending, rules, spend and the composer's draft", async () => {
    expect(await called(() => api.setPhase("spc_1", "delivered"))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/phase",
      body: { phase: "delivered" },
    });
    expect(await called(() => api.retention("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/retention" });
    expect(await called(() => api.review("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/review" });
    const calls = { drop: ["mem_1"], revs: { mem_1: "abcd" } };
    expect(await called(() => api.applyReview("spc_1", calls))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/review",
      body: calls,
    });
    expect(await called(() => api.pending(""))).toEqual({ method: "GET", url: "/spaces/core/pending" });
    expect(await called(() => api.spaceRules("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/rules" });
    expect(await called(() => api.spaceSpend("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/spend" });
    expect(await called(() => api.setSpaceSpend("spc_1", { month_usd: 10, turn_usd: null }))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/spend",
      body: { month_usd: 10, turn_usd: null },
    });
    expect(await called(() => api.composerDraft(""))).toEqual({ method: "GET", url: "/spaces/core/draft" });
    expect(await called(() => api.saveComposerDraft("spc_1", { text: "half a thought" }))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/draft",
      body: { text: "half a thought" },
    });
  });

  it("pages receipts and scopes the ledger", async () => {
    expect((await called(() => api.receipts())).url).toBe("/receipts");
    expect((await called(() => api.receipts({ limit: 20, before: "rcp_9" }))).url).toBe("/receipts?limit=20&before=rcp_9");
    expect((await called(() => api.spaceReceipts("", { limit: 5 }))).url).toBe("/spaces/core/receipts?limit=5");
    expect((await called(() => api.ledger(10, "spc_1"))).url).toBe("/ledger?limit=10&space=spc_1");
    expect((await called(() => api.ledger(undefined, ""))).url).toBe("/ledger?space=core");
    expect((await called(() => api.ledger())).url).toBe("/ledger");
  });
});

describe("records and the report", () => {
  it("builds history, kinds and forgetting a source", async () => {
    answer({ records: [{ id: "rec_1" }] });
    expect(await api.recordHistory("rec_1")).toEqual([{ id: "rec_1" }]);
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("http://127.0.0.1:1/records/rec_1/history");
    expect(await called(() => api.setKinds("spc_1", ["creator", "track"]))).toEqual({
      method: "PUT",
      url: "/spaces/spc_1/kinds",
      body: { kinds: ["creator", "track"] },
    });
    const origin = { kind: "site" as const, ref: "example.com" };
    expect(await called(() => api.forgetSource("spc_1", origin))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/records/forget",
      body: { origin },
    });
  });

  it("builds versions, rollback, edit, patterns, rejections, pin-part, share and savings", async () => {
    expect(await called(() => api.composeReport("spc_1", { question: "Who replied?" }))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/report/compose",
      body: { question: "Who replied?" },
    });
    expect(await called(() => api.composeReport("spc_1"))).toEqual({ method: "POST", url: "/spaces/spc_1/report/compose" });
    expect(await called(() => api.reportVersions("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/report/versions" });
    expect(await called(() => api.rollbackReport("spc_1", 3))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/report/versions/3/rollback",
    });
    const spec = { title: "T", question: "Q?", blocks: [] } as unknown as Parameters<typeof api.editReport>[1];
    expect(await called(() => api.editReport("spc_1", spec))).toEqual({
      method: "PUT",
      url: "/spaces/spc_1/report/spec",
      body: { spec },
    });
    expect(await called(() => api.reportPatterns("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/report/patterns" });
    expect(await called(() => api.reportRejections("spc_1"))).toEqual({
      method: "GET",
      url: "/spaces/spc_1/report/rejections",
    });
    expect(await called(() => api.pinPart("spc_1", { turn_id: "turn_1", part_id: "part-1" }))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/report/pin-part",
      body: { turn_id: "turn_1", part_id: "part-1" },
    });
    expect(await called(() => api.reportShare("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/report/share" });
    expect(await called(() => api.setReportShare("spc_1", { blocks: ["b1"] }))).toEqual({
      method: "PUT",
      url: "/spaces/spc_1/report/share",
      body: { blocks: ["b1"] },
    });
    expect(await called(() => api.clearReportShare("spc_1"))).toEqual({ method: "DELETE", url: "/spaces/spc_1/report/share" });
    expect(await called(() => api.reportSavings("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/report/savings" });
  });

  it("lists and revokes an outside host's leases", async () => {
    answer({ leases: [{ id: "pl_1" }] });
    expect(await api.spaceLeases("spc_1")).toEqual([{ id: "pl_1" }]);
    expect(await called(() => api.revokeLease("spc_1", "pl_1"))).toEqual({ method: "DELETE", url: "/spaces/spc_1/leases/pl_1" });
  });
});

describe("examples, replays and the hold", () => {
  it("builds every route", async () => {
    answer({ examples: [{ id: "ex_1" }] });
    expect(await api.spaceExamples("spc_1")).toEqual([{ id: "ex_1" }]);
    expect(await called(() => api.spaceExample("spc_1", "ex_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/examples/ex_1" });
    expect(await called(() => api.deleteExample("spc_1", "ex_1"))).toEqual({
      method: "DELETE",
      url: "/spaces/spc_1/examples/ex_1",
    });
    const arms = { arms: [{ engine: "scripted" as const }, { engine: "claude_api" as const }], limit: 20 };
    expect(await called(() => api.startReplay("spc_1", arms))).toEqual({ method: "POST", url: "/spaces/spc_1/replays", body: arms });
    answer({ replays: [{ id: "rpl_1" }] });
    expect(await api.spaceReplays("spc_1")).toEqual([{ id: "rpl_1" }]);
    expect(await called(() => api.replay("rpl_1"))).toEqual({ method: "GET", url: "/replays/rpl_1" });
    expect(await called(() => api.replayHold("spc_1"))).toEqual({ method: "GET", url: "/spaces/spc_1/replay-hold" });
    expect(await called(() => api.setReplayHold("spc_1", { on: true, bar: 90 }))).toEqual({
      method: "POST",
      url: "/spaces/spc_1/replay-hold",
      body: { on: true, bar: 90 },
    });
  });
});

describe("twin rules, export, status, files and conflicts", () => {
  it("builds every route", async () => {
    expect(await called(() => api.twinRules("tw_1", { channel: "gmail", to: ["a@example.com"] }))).toEqual({
      method: "POST",
      url: "/twins/tw_1/rules",
      body: { channel: "gmail", to: ["a@example.com"] },
    });
    expect(await called(api.exportAll)).toEqual({ method: "GET", url: "/export" });
    expect(await called(api.exportLayouts)).toEqual({ method: "GET", url: "/export/layouts" });
    expect(await called(api.daemonStatus)).toEqual({ method: "GET", url: "/status" });
    answer({ files: [{ name: "a.pdf" }] });
    expect(await api.spaceFiles("spc_1")).toEqual([{ name: "a.pdf" }]);
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe("http://127.0.0.1:1/spaces/spc_1/files");
    expect(await called(api.memoryConflicts)).toEqual({ method: "GET", url: "/devices/memory/conflicts" });
  });
});

describe("people (ADR 0066)", () => {
  it("builds all fourteen routes", async () => {
    expect(await called(api.peopleSelf)).toEqual({ method: "GET", url: "/people/self" });
    expect(await called(() => api.shareProject("spc_1", "Ruth"))).toEqual({
      method: "POST",
      url: "/people/projects/spc_1/share",
      body: { name: "Ruth" },
    });
    expect(await called(() => api.invitePerson({ share_id: "shr_1", role: "viewer" }))).toEqual({
      method: "POST",
      url: "/people/invites",
      body: { share_id: "shr_1", role: "viewer" },
    });
    expect(await called(() => api.withdrawInvite("inv_1"))).toEqual({ method: "DELETE", url: "/people/invites/inv_1" });
    answer({ items: [{ invite_id: "inv_2" }] });
    expect(await api.peopleOffers()).toEqual([{ invite_id: "inv_2" }]);
    const envelope = { v: 1, id: "env_1", type: "invite" as const, share_id: "shr_1", author_fp: "fp", seq: 1, created: "c", body: {}, sig: "s" };
    expect(await called(() => api.importOffer(envelope))).toEqual({
      method: "POST",
      url: "/people/offers/import",
      body: { envelope },
    });
    expect(await called(() => api.acceptOffer("inv_2", "Jana"))).toEqual({
      method: "POST",
      url: "/people/offers/inv_2/accept",
      body: { name: "Jana" },
    });
    expect(await called(() => api.declineOffer("inv_2"))).toEqual({ method: "DELETE", url: "/people/offers/inv_2" });
    expect(await called(() => api.peopleMembers("shr_1"))).toEqual({ method: "GET", url: "/people/projects/shr_1/members" });
    expect(await called(() => api.removeMember("shr_1", "fp9"))).toEqual({
      method: "DELETE",
      url: "/people/projects/shr_1/members/fp9",
    });
    expect(await called(() => api.leaveShare("shr_1"))).toEqual({ method: "POST", url: "/people/projects/shr_1/leave" });
    expect(await called(api.peopleOutbox)).toEqual({ method: "GET", url: "/people/outbox" });
    expect(await called(() => api.exportPeopleBundle({ again: true }))).toEqual({
      method: "POST",
      url: "/people/bundles/export",
      body: { again: true },
    });
    expect(await called(() => api.exportPeopleBundle())).toEqual({ method: "POST", url: "/people/bundles/export", body: {} });
    expect(await called(() => api.importPeopleBundle("AAAA"))).toEqual({
      method: "POST",
      url: "/people/bundles/import",
      body: { bundle_b64: "AAAA" },
    });
  });

  it("throws a refusal of another person's message as a DaemonError with its words", async () => {
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: false, error: "expired", reason: "This invitation ran out." }), { status: 410 }),
      ),
    );
    await expect(api.acceptOffer("inv_3", "N")).rejects.toMatchObject({ status: 410, reason: "This invitation ran out." });
  });
});
