// The one form an account is connected with, as Settings and a twin's setup draw it.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Connection } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { ConnectForm } from "./connect";

vi.mock("../../lib/api");

const reread = vi.fn(async () => undefined);
const done = vi.fn();
const conn = (over: Partial<Connection>): Connection => ({ kind: "gmail", status: "disconnected", writes: false, ...over });
const go = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  setLocale("en");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("connecting an account", () => {
  it("asks for the person's own client first, waits for the sign-in, then goes on", async () => {
    vi.mocked(api.connect).mockResolvedValue({ state: "waiting", url: "https://accounts.example.test/" });
    vi.mocked(api.connectFlow).mockResolvedValue({ state: "done" });
    render(<ConnectForm kind="gmail" conn={conn({ guide: "1. Make a client." })} reread={reread} onDone={done} />);
    expect(screen.getByText("1. Make a client.")).toBeTruthy();
    expect(go("Sign in").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Client id"), { target: { value: " id " } });
    fireEvent.change(screen.getByLabelText("Client secret"), { target: { value: "not-a-real-one" } });
    await act(async () => void fireEvent.click(go("Sign in")));
    expect(api.connect).toHaveBeenCalledWith("gmail", { client_id: "id", client_secret: "not-a-real-one" });
    expect(screen.getByRole("link", { name: "Open the sign-in page" }).getAttribute("href")).toBe("https://accounts.example.test/");
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(reread).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("signs in again with the client it has, and says why it was refused", async () => {
    vi.mocked(api.connect).mockResolvedValue({ state: "failed", detail: "The sign-in was closed." });
    render(<ConnectForm kind="outlook" conn={conn({ kind: "outlook", status: "needs_sign_in" })} reread={reread} onDone={done} />);
    expect(screen.getByText("Leave empty to use the one already kept.")).toBeTruthy();
    await act(async () => void fireEvent.click(go("Sign in")));
    expect(api.connect).toHaveBeenCalledWith("outlook", {});
    expect(screen.getByRole("alert").textContent).toContain("The sign-in was closed.");
    expect(done).not.toHaveBeenCalled();
  });
});
