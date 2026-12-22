import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DaemonError } from "../../../lib/daemon";
import { model } from "./fixtures";
import { DevicesDetail } from "./item";
import { SetupSection } from "./SetupSection";

afterEach(cleanup);

describe("Set up with Athena", () => {
  it("is at the end of the devices page, whatever is paired, and not before the list is read", () => {
    expect(renderToStaticMarkup(<DevicesDetail model={model()} />)).toContain("Set up with Athena");
    expect(renderToStaticMarkup(<DevicesDetail model={model({}, null)} />)).not.toContain("Set up with Athena");
  });

  it("says it changes nothing until a card is signed", () => {
    render(<SetupSection open={vi.fn()} hand={vi.fn()} />);
    expect(screen.getByText(/Nothing on this computer changes until you sign/)).toBeTruthy();
  });

  it("opens the conversation and hands it to her window on a press, and is busy while it does", async () => {
    let done: () => void = () => undefined;
    const open = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
    const hand = vi.fn(async () => true);
    render(<SetupSection open={open} hand={hand} />);
    fireEvent.click(screen.getByRole("button", { name: "Set up with Athena" }));
    expect(open).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => done());
    expect(hand).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the reason it could not open, in the daemon's words", async () => {
    render(<SetupSection open={async () => Promise.reject(new DaemonError(409, "bad_request", "devices are switched off on this computer"))} hand={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Set up with Athena" }));
    expect((await screen.findByRole("alert")).textContent).toContain("devices are switched off on this computer");
  });

  it("says so when this page is not running in the Athena app", async () => {
    render(<SetupSection open={async () => ({})} hand={async () => false} />);
    fireEvent.click(screen.getByRole("button", { name: "Set up with Athena" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Her window opens in the Athena app");
  });
});
