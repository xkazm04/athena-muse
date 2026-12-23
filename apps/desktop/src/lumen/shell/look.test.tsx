// The Look chip (ADR NEXT-a, docs/features/lumen.md "One look, worn per situation"): a page's character,
// who chose it and her why; a preset, an axis or the hue kept through POST /spaces/{id} as the person's,
// worn at once from the store the space is in; Athena's choice sends none; a change not kept goes back.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { CHARACTER_PRESETS, type Character, type SpacePatch, type SpaceSummary } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { resetNeeds, useNeeds } from "../needs/store";
import { LookChip } from "./Look";
import { resetShell } from "./state";

vi.mock("../../lib/api");

const space = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_w",
  name: "Wedding",
  brief: "",
  apps: [],
  hue: 120,
  created: "2026-12-22T10:00:00Z",
  updated: "2026-12-22T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  kinds: ["item"],
  ...over,
});

const ATHENAS: Character = { preset: "celebration", ...CHARACTER_PRESETS.celebration.axes, hue: 345, by: "athena", why: "A wedding: warm, unhurried, a little festive." };

/** The chip on the space as the store holds it now, drawn again as the store changes. */
function Chip({ from }: { from: "main" | "needs" }) {
  const main = useMain((s) => s.spaces.find((x) => x.id === "spc_w"));
  const need = useNeeds((s) => s.needs.find((x) => x.id === "spc_w"));
  const s = from === "main" ? main : need;
  return s ? <LookChip space={s} /> : null;
}

const stored = (from: "main" | "needs" = "main") => (from === "main" ? useMain.getState().spaces : useNeeds.getState().needs).find((x) => x.id === "spc_w")!;
const chip = () => screen.getByRole("button", { name: /^This page's look/ });
const dialog = () => screen.getByRole("dialog", { name: "This page's look" });

beforeEach(() => {
  setLocale("en");
  resetMain();
  resetNeeds();
  resetShell();
  // the daemon keeps what it is sent, as the person's
  vi.mocked(api.updateSpace).mockImplementation(async (id: string, patch: SpacePatch) => {
    const next = { ...stored(), id };
    if (patch.character) next.character = patch.character;
    else delete next.character;
    return next;
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("the Look chip", () => {
  it("says the core look stands when none is chosen, and keeps a preset as the person's", async () => {
    useMain.setState({ spaces: [space()] });
    render(<Chip from="main" />);
    expect(chip().textContent).toContain("Core");
    fireEvent.click(chip());
    expect(within(dialog()).getByText("The core look: no look chosen for this page yet.")).toBeTruthy();
    // an axis tunes a chosen look; with none chosen there is nothing to tune yet
    expect((within(dialog()).getByRole("button", { name: "Paper" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog()).getByRole("button", { name: /Athena's choice/ }) as HTMLButtonElement).disabled).toBe(true);
    const presets = within(dialog()).getByRole("group", { name: "Start from" });
    expect(within(presets).getAllByRole("button")).toHaveLength(10);
    await act(async () => fireEvent.click(within(presets).getByRole("button", { name: "Ledger" })));
    const sent = { preset: "ledger", ...CHARACTER_PRESETS.ledger.axes, hue: CHARACTER_PRESETS.ledger.hue, by: "person" };
    expect(api.updateSpace).toHaveBeenCalledWith("spc_w", { character: sent });
    expect(stored().character).toEqual(sent);
    expect(chip().textContent).toContain("Ledger");
    expect(within(presets).getByRole("button", { name: "Ledger" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(dialog()).getByText("You chose this look; Athena keeps it.")).toBeTruthy();
  });

  it("names Athena's choice and her why, and an axis tuned on it is the person's from then on, her why gone", async () => {
    useNeeds.setState({ needs: [space({ character: ATHENAS })] });
    render(<Chip from="needs" />);
    fireEvent.click(chip());
    expect(within(dialog()).getByText("Athena chose Celebration for this page.")).toBeTruthy();
    expect(within(dialog()).getByText(ATHENAS.why!)).toBeTruthy();
    const material = within(dialog()).getByRole("group", { name: "Material" });
    expect(within(material).getByRole("button", { name: "Velvet" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => fireEvent.click(within(material).getByRole("button", { name: "Paper" })));
    const sent = vi.mocked(api.updateSpace).mock.calls[0]![1].character!;
    expect(sent).toEqual({ ...ATHENAS, why: undefined, material: "paper", by: "person" });
    expect("why" in sent).toBe(false);
    expect(stored("needs").character?.material).toBe("paper");
    expect(within(dialog()).queryByText(ATHENAS.why!)).toBeNull();
  });

  it("moves the hue while it is dragged and keeps it once, when it is let go", async () => {
    useMain.setState({ spaces: [space({ character: { ...ATHENAS, by: "person" } })] });
    render(<Chip from="main" />);
    fireEvent.click(chip());
    const hue = within(dialog()).getByRole("slider");
    fireEvent.change(hue, { target: { value: "20" } });
    fireEvent.change(hue, { target: { value: "30" } });
    expect(stored().character?.hue).toBe(30); // worn at once
    expect(api.updateSpace).not.toHaveBeenCalled();
    await act(async () => fireEvent.pointerUp(hue));
    expect(api.updateSpace).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.updateSpace).mock.calls[0]![1].character).toMatchObject({ hue: 30, by: "person" });
  });

  it("sends none for Athena's choice, and the page wears the core look until she chooses", async () => {
    useMain.setState({ spaces: [space({ character: { ...ATHENAS, by: "person" } })] });
    render(<Chip from="main" />);
    fireEvent.click(chip());
    await act(async () => fireEvent.click(within(dialog()).getByRole("button", { name: /Athena's choice/ })));
    expect(api.updateSpace).toHaveBeenCalledWith("spc_w", { character: null });
    expect(stored().character).toBeUndefined();
    expect(chip().textContent).toContain("Core");
  });

  it("takes a change back and says so when it was not kept", async () => {
    vi.mocked(api.updateSpace).mockRejectedValue(new Error("down"));
    useMain.setState({ spaces: [space({ character: ATHENAS })] });
    render(<Chip from="main" />);
    fireEvent.click(chip());
    await act(async () => fireEvent.click(within(dialog()).getByRole("button", { name: "Journey" })));
    expect(stored().character).toEqual(ATHENAS);
    expect(within(dialog()).getByRole("alert")).toBeTruthy();
  });
});
