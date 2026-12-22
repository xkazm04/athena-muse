import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HoldButton } from "./parts";

// Calm motion: a hold signs on its first frame, so the test needs no long press.
vi.mock("../../ui/look", () => ({ motionStilled: () => true }));

afterEach(cleanup);

const hold = async (name: string) => {
  await act(async () => {
    fireEvent.pointerDown(screen.getByRole("button", { name }));
    await new Promise((r) => setTimeout(r, 40));
  });
  await act(async () => {
    fireEvent.pointerUp(screen.getByRole("button", { name }));
    await new Promise((r) => setTimeout(r, 0));
  });
};

describe("hold to sign", () => {
  it("can be held again after an action that was refused", async () => {
    const onDone = vi.fn().mockRejectedValueOnce(new Error("refused")).mockResolvedValueOnce(undefined);
    render(<HoldButton onDone={onDone}>Erase</HoldButton>);
    await hold("Erase");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Erase" }).hasAttribute("data-held")).toBe(false);
    await hold("Erase");
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it("is done once when its action answers nothing, until the caller arms it again", async () => {
    const onDone = vi.fn();
    render(<HoldButton onDone={onDone}>Sign</HoldButton>);
    await hold("Sign");
    expect(screen.getByRole("button", { name: "Sign" }).hasAttribute("data-held")).toBe(true);
    await hold("Sign");
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
