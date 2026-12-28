// What the person adds to a need: read whole, or said how much of it was, to them and to her.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEXT_MAX } from "../../lib/contract";
import { runTurn } from "../shell/turn";
import { AddMaterial } from "./AddMaterial";

vi.mock("../shell/turn", () => ({ runTurn: vi.fn(() => Promise.resolve()) }));

const sent = () => String(vi.mocked(runTurn).mock.calls.at(-1)![0]);

function choose(name: string, text: string) {
  render(<AddMaterial spaceId="spc_n" disabled={false} />);
  const file = Object.assign(new Blob([text]), { name });
  Object.assign(file, { text: () => Promise.resolve(text), slice: () => ({ text: () => Promise.resolve(text) }) });
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [file] } });
}

describe("adding what one has", () => {
  afterEach(() => {
    cleanup();
    vi.mocked(runTurn).mockClear();
  });

  it("sends a short file whole and says nothing more", async () => {
    choose("list.txt", "milk\nbread");
    await waitFor(() => expect(runTurn).toHaveBeenCalled());
    expect(sent()).toBe("Here is what I have (from list.txt):\nmilk\nbread");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says of a long one how much was read, in the message and on the page", async () => {
    choose("diary.txt", "x".repeat(TEXT_MAX * 4));
    await waitFor(() => expect(runTurn).toHaveBeenCalled());
    expect(sent().length).toBeLessThanOrEqual(TEXT_MAX);
    const read = sent().split("\n")[1]!.length;
    const words = `${read.toLocaleString("en")} characters, about 25%`;
    expect(sent()).toContain(words);
    expect(screen.getByRole("status").textContent).toContain(words);
  });
});
