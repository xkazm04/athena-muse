// ADR 0212: Athena renewing herself, in Settings, as a notice and while her service is away, over what the daemon answers.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { RenewalView } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { DaemonError, type Link } from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { hold } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { clockOf } from "../locale/format";
import { setLocale } from "../locale/t";
import { Notices } from "../notices/Notices";
import { resetNotices } from "../notices/store";
import { useServiceNotice } from "../service/notice";
import { RENEWING_MAX_MS } from "../service/words";
import { useLabSettings } from "../settings/lab";
import { resetShell } from "../shell/state";
import { resetUpdates } from "../shell/updates";
import { at, NEWER, off, ORIGIN } from "./fixtures";
import { followRenewal, resetRenewal, useRenewal } from "./read";
import { DONE_MS, useRenewalNotice } from "./notice";
import { Renewal } from "./Renewal";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real(), "request", "requestBlob", "getLink"));

const Told = () => (useRenewalNotice(), <Notices />);
const Away = () => (useServiceNotice(), <Notices />);
const answers = (v: RenewalView) => vi.mocked(api.renewal).mockResolvedValue(v);
const moved = () => act(async () => useMain.getState().handleEvent({ type: "renewal" }));
const gone = () => new DaemonError(0, "bad_request", daemon.UNREACHABLE);

beforeEach(() => {
  localStorage.clear();
  setLocale("en");
  resetMain();
  resetShell();
  resetUpdates();
  resetRenewal();
  resetNotices();
  useLabSettings.getState().reset();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(daemon.getLink).mockReturnValue(null);
});
tidy();

describe("her part of Settings", () => {
  const show = async (v: RenewalView) => {
    answers(v);
    await act(async () => void render(<Follow />));
    return document.querySelector<HTMLElement>(".rn-box")!;
  };
  /** The page follows it through its item (settings/version.tsx). */
  const Follow = () => (
    <>
      <Told />
      <Renewal />
    </>
  );

  it("says what a yes means and the address before the hold, and sends the address that was read", async () => {
    const box = await show(off());
    for (const words of [/address she was fetched from/, /tries it apart first/, /waits for work to end, or pauses it/, /goes back to the one from before/, /lets code from this address run on this computer/]) expect(box.textContent).toMatch(words);
    const button = screen.getByRole("button", { name: "Hold to let her" });
    expect(screen.getByText(ORIGIN).compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(button);
    expect(api.changeRenewal).not.toHaveBeenCalled(); // a press is no hold
    vi.mocked(api.changeRenewal).mockResolvedValue(at("current"));
    answers(at("current"));
    await hold(button);
    expect(api.changeRenewal).toHaveBeenCalledExactlyOnceWith({ on: true, origin: ORIGIN });
    expect(box.textContent).toContain("Nothing newer is there.");
    expect(box.contains(document.activeElement) || document.activeElement === document.body).toBe(true);
  });

  it("begins the hold again when the address changes under it", async () => {
    await show(off());
    const button = screen.getByRole("button", { name: "Hold to let her" });
    document.documentElement.setAttribute("data-motion", "full");
    act(() => void fireEvent.pointerDown(button));
    answers(off({ origin: "https://example.test/other.git" }));
    await moved();
    await act(async () => void (await new Promise((r) => setTimeout(r, 1300))));
    expect(api.changeRenewal).not.toHaveBeenCalled();
    expect(screen.getByText("https://example.test/other.git")).toBeTruthy();
  });

  it("shows a refusal of the yes, and reads again what stands", async () => {
    await show(off());
    vi.mocked(api.changeRenewal).mockRejectedValue(new DaemonError(409, "bad_request", "The address is another one now."));
    vi.mocked(api.renewal).mockClear();
    await hold(screen.getByRole("button", { name: "Hold to let her" }));
    expect(screen.getByText("The address is another one now.").closest("[role=alert]")).toBeTruthy();
    expect(api.renewal).toHaveBeenCalled();
  });

  it("offers no yes where there is no address, or where this copy cannot be renewed", async () => {
    await show(off({ origin: undefined }));
    expect(screen.queryByRole("button", { name: "Hold to let her" })).toBeNull();
    expect(screen.getByText(/is not known/)).toBeTruthy();
    answers(off({ state: "cannot", reason: "This copy was installed." }));
    await moved();
    expect(screen.getByText("This copy was installed.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    ["current", {}, "Nothing newer is there.", true],
    ["trying", NEWER, "She is trying version 9f2e1ab apart", false],
    ["trying", {}, "She is trying a newer version apart", false],
    ["waiting", NEWER, "She starts again when this work has ended, and goes on with it.", false],
    ["switching", NEWER, "She ends now and starts again", false],
    ["held", { ...NEWER, reason: "Two versions here are not there." }, "Something stands in the way. She looks again by herself.", true],
    ["failed", { ...NEWER, reason: "Its window did not open." }, "Version 9f2e1ab did not work, so the one from before runs.", true],
    ["cannot", { reason: "Local-only is on." }, "Local-only is on.", false],
  ] as const)("says how it stands at %s, with a look where it helps, and always the way to end it", async (state, over, words, looks) => {
    const box = await show(at(state, { ...over, what: "what" in over ? [...(over.what ?? [])] : undefined }));
    expect(box.textContent).toContain(words);
    if ("reason" in over) expect(box.textContent).toContain(over.reason);
    expect(screen.queryByRole("button", { name: "Look now" }) !== null).toBe(looks);
    expect(screen.getByRole("button", { name: "Stop renewing herself" })).toBeTruthy();
  });

  it("shows the versions and their titles as text, and how many more there are", async () => {
    const box = await show(at("held", { ...NEWER, since: "2026-12-29T10:00:00Z", was: "d60f9fb" }));
    const list = within(box).getByRole("list", { name: /in the words of whoever made it/ });
    expect([...list.children].map((li) => li.textContent)).toEqual(["fix(night): one run", "feat: <b>bold</b>"]);
    expect(list.querySelector("b")).toBeNull();
    expect(box.textContent).toMatch(/Version 9f2e1ab is newer, by 3 changes:/);
    expect(box.textContent).toContain("and 1 more");
    expect(box.textContent).toMatch(/Version 4c5c5de runs since .*Before it: d60f9fb\..*Last looked/);
  });

  it("looks now, and ends with one press", async () => {
    await show(at("current"));
    vi.mocked(api.changeRenewal).mockResolvedValue(at("current"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Look now" })));
    expect(api.changeRenewal).toHaveBeenLastCalledWith({ now: true });
    vi.mocked(api.changeRenewal).mockResolvedValue(off());
    answers(off());
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stop renewing herself" })));
    expect(api.changeRenewal).toHaveBeenLastCalledWith({ on: false });
    expect(screen.getByRole("button", { name: "Hold to let her" })).toBeTruthy();
  });

  it("says that she starts with Windows, before the yes and after it, and not where Windows refused", async () => {
    await show(off());
    expect(document.body.textContent).toContain("She starts with Windows too");
    cleanup();
    await show(at("current"));
    expect(document.body.textContent).toContain("While nobody is signed in she does not run");
    cleanup();
    await show(at("current", { reason: "Windows did not take it.", reason_code: { code: "renewal.no_start", values: { why: "Access is denied" } } }));
    expect(document.body.textContent).toContain("Access is denied");
    expect(document.body.textContent).not.toContain("She starts with Windows");
  });

  it("tells a read under way from one that failed, and reads again", async () => {
    vi.mocked(api.renewal).mockReturnValue(new Promise(() => undefined));
    await act(async () => void render(<Renewal />));
    expect(screen.getByText("Reading whether she renews herself…")).toBeTruthy();
    vi.mocked(api.renewal).mockRejectedValue(new DaemonError(500, "bad_request", "It broke."));
    resetRenewal();
    let stop = () => undefined as void;
    await act(async () => void (stop = followRenewal()));
    expect(screen.getByRole("alert").textContent).toContain("It broke.");
    answers(off());
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(screen.getByRole("button", { name: "Hold to let her" })).toBeTruthy();
    stop();
  });

  it("reads in Arabic", async () => {
    setLocale("ar");
    const box = await show(at("failed", NEWER));
    expect(box.textContent).toMatch(/لم ينجح الإصدار .*9f2e1ab/);
    expect(box.textContent).not.toMatch(/Version|She /);
  });
});

describe("on the page of Settings", () => {
  const row = (id: string) => document.querySelector<HTMLElement>(`[data-id="${id}"]`);
  const open = async () => {
    vi.mocked(api.updates).mockResolvedValue({ version: "0.1.0", state: "development" });
    await openShell("#settings/version");
    await waitFor(() => expect(row("version")).toBeTruthy(), { timeout: 15_000 });
  };

  it("stands beside the version, and the version says no more that nobody is asked", async () => {
    answers(at("held"));
    await open();
    expect(row("renewal")!.textContent).toContain("On, something stands in the way");
    expect(row("version")!.textContent).not.toContain("nobody is asked");
    await act(async () => void fireEvent.click(within(row("renewal")!).getByRole("button")));
    expect(screen.getByRole("button", { name: "Stop renewing herself" })).toBeTruthy();
  });

  it.each([404, 501])("is not there with a daemon that answers %i, and nothing else is missing", async (status) => {
    const e = new DaemonError(status, status === 501 ? "not_built" : "bad_request", "No.");
    vi.mocked(api.isNotBuilt).mockImplementation((x): x is DaemonError => x instanceof DaemonError && x.status === 501);
    vi.mocked(api.renewal).mockRejectedValue(e);
    await open();
    expect(row("renewal")).toBeNull();
    expect(row("version")!.textContent).toContain("nobody is asked");
    expect(document.querySelector('[data-notice="renewal"]')).toBeNull();
  });
});

describe("the notice", () => {
  const bar = () => act(async () => void render(<Told />));
  const line = () => document.querySelector('[data-notice="renewal"]');

  it("says while she waits when she starts again, and leads to Settings", async () => {
    const until = "2026-12-30T13:20:00Z";
    answers(at("waiting", { until }));
    await bar();
    const whole = `A newer Athena is ready. She starts again when this work has ended, or at ${clockOf(until)}, and goes on with it.`;
    expect(line()!.textContent).toContain(whole);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Open it in Settings" })));
    expect(useMain.getState().route).toEqual({ view: "settings", item: "version" });
  });

  it.each([off(), at("current"), at("trying"), at("switching"), at("held"), at("failed"), at("cannot")])("is not there at $state", async (v) => {
    answers(v);
    await bar();
    expect(api.renewal).toHaveBeenCalled();
    expect(line()).toBeNull();
  });

  describe("after she renewed herself", () => {
    afterEach(() => vi.useRealTimers());
    const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const again = async () => {
      cleanup();
      resetRenewal();
      await bar();
    };

    it("says so once, puts it away by itself, and says it again only of the next one", async () => {
      vi.useFakeTimers();
      answers(at("current", { since: "2026-12-30T10:00:00Z" }));
      await bar();
      expect(line()!.textContent).toContain("Athena renewed herself");
      await later(DONE_MS - 500);
      expect(line()).toBeTruthy();
      await later(800);
      expect(line()).toBeNull();
      await again();
      expect(line()).toBeNull();
      answers(at("current", { since: "2026-12-30T18:00:00Z" }));
      await again();
      expect(line()).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(line()).toBeNull();
    });

    it("waits for a window that is seen", async () => {
      vi.useFakeTimers();
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      answers(at("current", { since: "2026-12-30T10:00:00Z" }));
      await bar();
      await later(DONE_MS * 3);
      expect(line()).toBeTruthy();
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await later(DONE_MS + 500);
      expect(line()).toBeNull();
      hidden.mockRestore();
    });
  });
});

describe("what is told while her service is away", () => {
  const RENEWING = "Athena is renewing herself. She will be back in a moment and goes on with her work.";
  const away = async (problem: Link["problem"] = null, ago = 4000) => {
    vi.mocked(daemon.getLink).mockReturnValue({ since: SINCE - ago, problem });
    await act(async () => void render(<Away />));
    await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
    return document.querySelector('[data-notice="service"] .lm-nt__says')!;
  };
  const SINCE = Date.now();
  const known = (v: RenewalView) => act(async () => useRenewal.setState({ state: "ready", value: v }));

  it("says that she renews herself, also when the shell calls the service stopped", async () => {
    await known(at("switching"));
    const line = await away({ why: "stopped", words: "" } as Link["problem"]);
    expect(line.textContent).toBe(RENEWING);
    expect(within(line as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("knows it too when she was gone before she could say that she starts again", async () => {
    answers(at("waiting"));
    const stop = followRenewal();
    await act(async () => undefined);
    vi.mocked(api.renewal).mockRejectedValue(gone());
    await moved();
    expect((await away()).textContent).toBe(RENEWING);
    stop();
  });

  it("does not take a look that got no answer for it, when nothing was said to move", async () => {
    answers(at("waiting"));
    const stop = followRenewal();
    await moved();
    vi.mocked(api.renewal).mockRejectedValue(gone());
    await act(async () => useMain.setState((s) => ({ updatesRev: s.updatesRev + 1 })));
    expect((await away()).textContent).toBe("Reconnecting to Athena. What you see may be out of date.");
    stop();
  });

  it("does not say it of a service that broke while she waited, or that stays away too long", async () => {
    await known(at("waiting"));
    expect((await away()).textContent).toBe("Reconnecting to Athena. What you see may be out of date.");
    cleanup();
    await known(at("switching"));
    expect((await away(null, RENEWING_MAX_MS + 1000)).textContent).toBe("Reconnecting to Athena. What you see may be out of date.");
  });

  it("says it in Arabic", async () => {
    setLocale("ar");
    await known(at("switching"));
    expect((await away()).textContent).toContain("تجدّد Athena نفسها");
  });
});
