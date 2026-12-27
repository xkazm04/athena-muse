import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Card, SpaceSummary } from "../lib/contract";
import { DaemonError } from "../lib/daemon";
import { CardView } from "./CardView";
import { Ledger } from "./Ledger";
import { ProjectPill } from "./ProjectPill";
import { StatStrip } from "./StatStrip";

afterEach(cleanup);

const card: Card = {
  id: "card_1",
  space_id: "spc_1",
  action: "propose_brief",
  label: "Change this project's brief to: file by April",
  args: { brief: "file by April" },
  state: "waiting",
  created: "2026-10-26T12:00:00Z",
};

const space = (id: string, name: string): SpaceSummary => ({
  id, name, brief: "", apps: [], hue: 210, created: "", updated: "", counts: { episodes: 0, facts: 0 },
});

describe("CardView", () => {
  it("signs once and reports the resolved card", async () => {
    const decided = { ...card, state: "approved" as const };
    const onDecide = vi.fn().mockResolvedValue(decided);
    const onResolved = vi.fn();
    render(<CardView card={card} onDecide={onDecide} onResolved={onResolved} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign" })));
    expect(onDecide).toHaveBeenCalledWith("approve");
    expect(onResolved).toHaveBeenCalledWith(decided);
  });

  it("shows a resolved card without buttons", () => {
    render(<CardView card={{ ...card, state: "approved" }} onDecide={vi.fn()} />);
    expect(screen.getByText("Signed, ran once")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows what is there now after a signature was refused because it changed", () => {
    const { rerender } = render(<CardView card={{ ...card, args: { brief: "file by April", was: "file by June", moved: true } }} onDecide={vi.fn()} />);
    expect(screen.getByText("The brief now: file by June")).toBeTruthy();
    rerender(<CardView card={{ ...card, action: "record_put", args: { kind: "request", body: { due: "2026-12-24" }, named: { due: "2026-12-30" }, moved: true } }} onDecide={vi.fn()} />);
    expect(screen.getByText("due: now 2026-12-30; signing makes it 2026-12-24")).toBeTruthy();
  });

  it("says a card that may already have run is a second try", () => {
    const { rerender } = render(<CardView card={{ ...card, args: { ...card.args, interrupted: { at: "2026-12-23T10:00:00Z" } } }} onDecide={vi.fn()} />);
    expect(screen.getByRole("note").textContent).toContain("signing tries it a second time");
    rerender(<CardView card={card} onDecide={vi.fn()} />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("shows a task handed to a project whole, and what it was written after reading", () => {
    const task = `Rewrite the reconnect step. ${"Keep the old test. ".repeat(30)}Stop when it passes.`;
    const handed: Card = { ...card, action: "hand_over", label: "Hand this to Relay: Rewrite the reconnect step…", args: { space_id: "spc_2", name: "Relay", task } };
    const { rerender } = render(<CardView card={handed} onDecide={vi.fn()} />);
    expect(screen.getByText(task)).toBeTruthy();
    expect(screen.queryByText(/Written after reading/)).toBeNull();
    rerender(<CardView card={{ ...handed, args: { ...handed.args, read: "Relay's conversation" } }} onDecide={vi.fn()} />);
    expect(screen.getByText("Written after reading: Relay's conversation")).toBeTruthy();
  });

  it("gives an ordinary card no text to edit", () => {
    render(<CardView card={card} onDecide={vi.fn()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

describe("CardView on a twin's draft", () => {
  const draft: Card = {
    ...card,
    action: "twin_send",
    label: "Send a reply to Lumen Vale as you",
    args: { text: "You'd get a free visualizer and a credit.", to: "lumen@vale.example" },
  };

  it("signs the draft as it is without an edit", async () => {
    const onDecide = vi.fn().mockResolvedValue({ ...draft, state: "approved" });
    render(<CardView card={draft} onDecide={onDecide} />);
    const field = screen.getByRole("textbox", { name: /The message/ }) as HTMLTextAreaElement;
    expect(field.value).toBe("You'd get a free visualizer and a credit.");
    fireEvent.change(field, { target: { value: "You'd get a free visualizer and a credit.  " } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign" })));
    expect(onDecide).toHaveBeenCalledWith("approve");
  });

  it("sends the person's words only when they changed them", async () => {
    const onDecide = vi.fn().mockResolvedValue({ ...draft, state: "approved" });
    render(<CardView card={draft} onDecide={onDecide} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " A visualizer and a credit. Friday? " } });
    expect(screen.getByText("Your words: they are sent as the message")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign your words" })));
    expect(onDecide).toHaveBeenCalledWith("approve", { text: "A visualizer and a credit. Friday?" });
  });

  it("puts its words back, never signs an empty message, and declines without the edit", async () => {
    const onDecide = vi.fn().mockResolvedValue({ ...draft, state: "declined" });
    render(<CardView card={draft} onDecide={onDecide} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "   " } });
    expect((screen.getByRole("button", { name: "Sign your words" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Put its words back" }));
    expect(field.value).toBe(draft.args.text);
    fireEvent.change(field, { target: { value: "Something else" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Decline" })));
    expect(onDecide).toHaveBeenCalledWith("decline");
  });

  it("keeps the words and shows the problem when the send failed", async () => {
    const onDecide = vi.fn().mockRejectedValue(new DaemonError(400, "bad_request", "Gmail did not send it: it said no"));
    render(<CardView card={draft} onDecide={onDecide} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "My words" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign your words" })));
    expect(screen.getByRole("alert").textContent).toBe("Gmail did not send it: it said no");
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("My words");
    expect(screen.getByText("Needs your signature")).toBeTruthy();
  });

  it("shows a sent draft's text without a field, in plain words", () => {
    render(<CardView card={{ ...draft, state: "approved" }} onDecide={vi.fn()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText(draft.args.text as string)).toBeTruthy();
    expect(screen.getByText("Send this email")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b(token|connector|oauth|api|prompt|node|slot)s?\b/i);
  });
});

describe("CardView on a twin's message on a web channel", () => {
  // the args the daemon files a twin_send_web card with (twins/web.py draft)
  const web = (channel: string, label: string, to: string): Card => ({
    ...card,
    action: "twin_send_web",
    label,
    args: { twin_id: "tw_1", channel, creator_key: "https://youtube.example/@paper-orbit-sim", to, text: "Loved Tidepool. Open to a feature?", purpose: "offer" },
  });

  it("says where it goes on each channel", () => {
    render(<CardView card={web("mail_web", "Send to Paper Orbit by mail", "paper@orbit.example")} onDecide={vi.fn()} />);
    expect(document.querySelector('[data-role="web-channel"]')!.textContent).toBe("By mail in her browser");
    expect(screen.getByText("Send this message")).toBeTruthy();
    cleanup();
    render(<CardView card={web("comment", "Comment on Tidepool (sim)", "https://youtube.example/watch?v=sim1")} onDecide={vi.fn()} />);
    expect(document.querySelector('[data-role="web-channel"]')!.textContent).toBe("As a comment on Tidepool (sim)");
    cleanup();
    render(<CardView card={web("bio", "Message Paper Orbit through their bio link", "https://bio.example/paper")} onDecide={vi.fn()} />);
    expect(document.querySelector('[data-role="web-channel"]')!.textContent).toBe("Through their bio link - you will send it yourself");
    cleanup();
    render(<CardView card={card} onDecide={vi.fn()} />);
    expect(document.querySelector('[data-role="web-channel"]')).toBeNull();
  });

  it("is edited as a twin's draft is: the person's words go as edited.text", async () => {
    const c = web("mail_web", "Send to Paper Orbit by mail", "paper@orbit.example");
    const onDecide = vi.fn().mockResolvedValue({ ...c, state: "approved" });
    render(<CardView card={c} onDecide={onDecide} />);
    const field = screen.getByRole("textbox", { name: /The message/ }) as HTMLTextAreaElement;
    expect(field.value).toBe(c.args.text);
    fireEvent.change(field, { target: { value: " Loved Tidepool. Could we feature it on Friday? " } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign your words" })));
    expect(onDecide).toHaveBeenCalledWith("approve", { text: "Loved Tidepool. Could we feature it on Friday?" });
  });
});

describe("ProjectPill", () => {
  it("names the active project and switches through the menu", () => {
    const onSelect = vi.fn();
    render(<ProjectPill spaces={[space("spc_1", "Taxes"), space("spc_2", "Garden")]} activeId="spc_1" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Taxes/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Garden/ }));
    expect(onSelect).toHaveBeenCalledWith("spc_2");
  });

  it("reads Core when no project is active and says when a switch waits", () => {
    render(<ProjectPill spaces={[space("spc_1", "Taxes")]} activeId="" pendingId="spc_1" onSelect={vi.fn()} />);
    expect(screen.getByText("Core")).toBeTruthy();
    expect(screen.getByText("switches after this reply")).toBeTruthy();
  });
});

describe("StatStrip", () => {
  it("shows an unmeasured value as a dash, never 0", () => {
    render(
      <StatStrip
        label="At a glance"
        tiles={[
          { key: "a", label: "Sent this week", value: 23, unit: "14 on their own" },
          { key: "b", label: "Held back" },
          { key: "c", label: "Live", value: 0 },
        ]}
      />,
    );
    const tiles = screen.getAllByText(/Sent this week|Held back|Live/).map((l) => l.parentElement!);
    expect(tiles.map((t) => t.querySelector("b")!.textContent)).toEqual(["23", "-", "0"]);
    expect(tiles[0]!.getAttribute("data-role")).toBe("stat-tile");
  });

  it("reads as quiet placeholders while busy, with no numbers", () => {
    const { container } = render(<StatStrip label="At a glance" tiles={[]} busy={3} />);
    expect(container.querySelectorAll(".ui-stat--wait")).toHaveLength(3);
    expect(container.textContent).toBe("");
  });
});

describe("Ledger", () => {
  it("puts the totals line in the foot and a full-width line when empty", () => {
    const cols = [
      { key: "n", head: "Name", cell: (r: { n: string }) => r.n },
      { key: "m", head: "More", cell: () => "x" },
    ];
    const { container, rerender } = render(<Ledger label="Things" columns={cols} rows={[{ n: "a" }]} rowKey={(r) => r.n} totals={["1 thing", "est. $0.10"]} totalsCellClassNames={[undefined, "wide"]} />);
    expect(container.querySelector("tfoot td.wide")!.textContent).toBe("est. $0.10");
    rerender(<Ledger label="Things" columns={cols} rows={[]} rowKey={(r) => r.n} empty="Nothing yet" emptyClassName="none" />);
    const td = container.querySelector("tbody tr.none td")!;
    expect(td.getAttribute("colspan")).toBe("2");
    expect(td.textContent).toBe("Nothing yet");
  });
});
