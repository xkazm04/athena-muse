// What is under way, in the corner of the page: what it is, how far she is, and the way there.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "../../locale/t";
import { quietMeeting } from "../testing/hands";
import type { WorkView } from "../view";
import { Corner } from "./Corner";

const ON: WorkView = { title: "Sell my car", at: "on", says: "I'm on it", shown: true };
const ROOM = { x: 1152, top: 50, high: 141, wide: 228 };
function show(work: WorkView | null, corner = ROOM) {
  const made = quietMeeting({ work });
  made.view.setState({ lay: { ...made.view.getState().lay, corner } });
  const { container } = render(<Corner view={made.view} meeting={made.meeting} />);
  return { ...made, box: container.firstElementChild as HTMLElement, set: (next: WorkView | null) => act(() => made.view.setState({ work: next })) };
}
afterEach(() => {
  cleanup();
  setLocale("en");
});

describe("what she works on", () => {
  it("says what it is and how far she is, and a touch goes there", () => {
    const { meeting, set } = show(ON);
    const button = screen.getByRole<HTMLButtonElement>("button", { name: /Sell my car.*I'm on it.*Go there now/ });
    fireEvent.click(button);
    expect(meeting.leave).toHaveBeenCalledOnce();
    // who does not see it hears what changes, once
    expect(screen.getByRole("status").textContent).toBe("I'm on it");
    set({ ...ON, at: "asks", says: "2 questions for you" });
    expect(screen.getByRole("status").textContent).toBe("2 questions for you");
  });

  it("steps back for something larger, keeps its words while it fades, and cannot be touched then", () => {
    const { box, set } = show(ON);
    expect(box.dataset.on).toBe("");
    set({ ...ON, shown: false });
    expect(box.dataset.on).toBeUndefined();
    const [button] = box.getElementsByTagName("button");
    expect([button!.disabled, button!.textContent]).toEqual([true, "Sell my carI'm on itGo there now"]);
    expect(screen.getByRole("status").textContent).toBe("");
    set(null);
    expect(box.dataset.on).toBeUndefined();
  });

  it("is on the hand's side of the line: a touch there is no pluck", () => {
    expect(show(ON).box.dataset.apart).toBe("");
  });

  it("is not there at all where even its words have no room", () => {
    expect(show(ON, { ...ROOM, high: 0, wide: 0 }).box.dataset.on).toBeUndefined();
  });

  it("stands in the same corner when the page reads from the right, and its words run their own way", () => {
    setLocale("ar");
    const ways = (title: string) => {
      const { box } = show({ ...ON, title, says: "أعمل عليه الآن" });
      return [...box.querySelectorAll<HTMLElement>("button > span")].map((x) => x.dir);
    };
    expect(ways("سيارتي")).toEqual(["rtl", "rtl"]);
    // a sentence of theirs that begins with a Latin name reads from the right all the same
    expect(ways("Tom وأنا")).toEqual(["rtl", "rtl"]);
    expect(ways("Sell my car")).toEqual(["auto", "rtl"]);
  });
});
