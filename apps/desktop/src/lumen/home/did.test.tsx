// What she did: the receipts in plain words, the last of them on the thread, and all of them in one table.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Receipt } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { aProject } from "../../testing/made";
import { tidy } from "../../testing/tidy";
import { ALL, deedsOf, didWord, resetDid, sifted, useDid } from "./deeds";
import { DidAll, DidThread } from "./Did";
import { placesOf } from "./model";

vi.mock("../../lib/api");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const NOW = new Date(2026, 11, 31, 14).getTime();
let n = 0;
const receipt = (over: Partial<Receipt> = {}, hoursAgo = 1): Receipt => ({ id: `rcp_${++n}`, space_id: "spc_cafe", at: new Date(NOW - hoursAgo * 3_600_000).toISOString(), actor: "athena", action: "page_read", target: "https://a.example", summary: "Read The menu", outcome: "ok", ...over }) as Receipt;
const cafe = aProject({ id: "spc_cafe", name: "Café" });
const flat = aProject({ id: "spc_flat", name: "Flat" });

beforeEach(() => {
  n = 0;
  resetDid();
  resetMain();
  useMain.setState({ spaces: [cafe, flat] });
});
tidy();

describe("in words", () => {
  it("tells what was done as one would say it, and leaves the daemon's own words where they are", () => {
    const word = (action: string, summary: string, target = "") => didWord({ action, summary, target });
    expect(word("notion.append_to_page", "Notion: append to page", "aaaa")).toBe("Wrote on a page in Notion");
    expect(word("notion.create_page", "Notion: create page (Practice: Moss)")).toBe("Made a page in Notion: Practice: Moss");
    expect(word("gmail.send_mail", "Gmail: send mail (Re: Album)", "oren@a.example")).toBe("Wrote to oren@a.example: Re: Album");
    expect(word("run_merge", 'A finished piece: "Put the prices into one table"')).toBe("Put a finished piece in place: “Put the prices into one table”");
    expect(word("record_put", "Keep what Martin said")).toBe("Keep what Martin said");
  });

  it("tells the same thing of one day once, with how often; another day, hand or end is another deed", () => {
    const deeds = deedsOf([receipt(), receipt({}, 2), receipt({ actor: "routine" }, 3), receipt({ outcome: "failed", reason: "The site was down." }, 3), receipt({}, 30)]);
    expect(deeds.map((d) => [d.who, d.n, d.outcome])).toEqual([["athena", 2, "ok"], ["routine", 1, "ok"], ["athena", 1, "failed"], ["athena", 1, "ok"]]);
    expect(deeds[2]!.why).toBe("The site was down.");
    expect(sifted(deeds, { ...ALL, who: "routine" })).toHaveLength(1);
    expect(sifted(deeds, { ...ALL, oldest: true })[0]).toBe(deeds[3]);
  });
});

describe("on the page", () => {
  const show = async (receipts: Receipt[], next?: string) => {
    vi.mocked(api.receipts).mockResolvedValue({ receipts, next });
    await act(async () => void render(<><DidThread places={placesOf([cafe, flat], [])} now={NOW} /><DidAll now={NOW} /></>));
  };
  const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1, -1);

  it("hangs the last three from the line, whatever order they came in, and nothing where nothing was done", async () => {
    await show([]);
    expect(document.querySelector(".lm-did")).toBeNull();
    cleanup();
    resetDid();
    await show([receipt({ summary: "Read D" }, 9), receipt({ summary: "Read A" }, 1), receipt({ summary: "Read B" }, 2), receipt({ summary: "Read C" }, 3)]);
    expect([...document.querySelectorAll(".lm-did li p")].map((p) => p.textContent)).toEqual(["Read “A”", "Read “B”", "Read “C”"]);
  });

  it("opens into one table, sifted in its head, and Escape closes it", async () => {
    await show([receipt(), receipt({ actor: "agent:Claude", space_id: "spc_flat", action: "record_put", summary: "Keep the offer" }, 2), receipt({ space_id: "", action: "x", summary: "Sent it", outcome: "unknown" }, 26)]);
    fireEvent.click(screen.getByRole("button", { name: "Everything I did" }));
    expect(rows()).toHaveLength(3);
    expect(rows()[1]!.textContent).toContain("Claude");
    expect(rows()[2]!.textContent).toContain("Not confirmed");
    fireEvent.change(screen.getByRole("combobox", { name: "Where" }), { target: { value: "spc_flat" } });
    expect(rows().map((r) => r.querySelector("p")!.textContent)).toEqual(["Keep the offer"]);
    fireEvent.change(screen.getByRole("combobox", { name: "On whose word" }), { target: { value: "athena" } });
    expect(screen.getByText("There is nothing like that.")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("goes on with the older ones, and keeps what is there when they cannot be read", async () => {
    await show([receipt()], "rcp_1");
    act(() => useDid.setState({ open: true }));
    vi.mocked(api.receipts).mockRejectedValueOnce(new Error("no"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Older ones" })));
    expect(screen.getByRole("alert").textContent).not.toBe("");
    expect(rows()).toHaveLength(1);
    vi.mocked(api.receipts).mockResolvedValueOnce({ receipts: [receipt({ summary: "Read The past" }, 50)] });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Older ones" })));
    expect(api.receipts).toHaveBeenLastCalledWith({ limit: 60, before: "rcp_1" });
    expect(rows()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Older ones" })).toBeNull();
  });
});
