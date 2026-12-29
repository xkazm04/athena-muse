// No way ends (ADR 0192): each reason has a sentence, and something to press that goes on.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/athenas";
import type { Making } from "../../lib/contract";
import { tidy } from "../../testing/tidy";
import { Alive } from "./Alive";
import { Round } from "./Round";
import { resetMaking, useMaking } from "./store";
import { makingOf, pictureOf } from "./testing";
import type { Waking } from "./useWaking";
import { whyWords, type Not } from "./whys";

vi.mock("../../lib/athenas");
vi.mock("./prints", async (real) => ({ ...(await real<object>()), usePrint: () => ({ url: "blob:x", failed: false }) }));

const FIRST: Not[] = ["bright", "edge", "surface", "sparse", "face", "unread", "slow"];
const SECOND: Not[] = ["other", "other_eyes", "face", "slow", "unread"];
const room = { width: 1280, line: 504, words: 110, top: 62, from: 186, to: 1256 };
const nothing = () => undefined;

tidy();
beforeEach(() => {
  resetMaking();
  vi.mocked(api.drawInMaking).mockResolvedValue(makingOf({ rev: 6 }));
  vi.mocked(api.keepPicture).mockResolvedValue(makingOf({ rev: 6 }));
});

function round(making: Making, whys: Record<string, Not> = {}, large: string | null = "pic_a") {
  useMaking.setState({ id: making.space_id, making });
  const does = { onAgain: vi.fn(), onBring: vi.fn(), onCopy: vi.fn(), onSettings: vi.fn() };
  render(<Round making={making} room={room} print={nothing as never} whys={whys} busy={false} large={large} copied={false} onLarge={nothing} {...does} />);
  return does;
}

describe("a picture nobody can come alive from", () => {
  it.each(FIRST)("%s: is told in a sentence, is not kept, and has a way on", (why) => {
    const does = round(makingOf(), { pic_a: why });
    const { says, does: label } = whyWords(why);
    expect(says).not.toBe("");
    expect(screen.getByText(says)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keep" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: label }));
    if (why === "slow") expect(does.onAgain).toHaveBeenCalledWith("pic_a");
    else if (why === "unread") expect(does.onBring).toHaveBeenCalled();
    else expect(api.drawInMaking).toHaveBeenCalledWith("spc_1", { like: "pic_a", wish: label });
  });

  it("is known by the daemon, too, after the window was closed", () => {
    round(makingOf({ rounds: [{ n: 1, at: "", pictures: [pictureOf("pic_a", {}, { fits: false, why_not: "edge" })] }] }));
    expect(screen.getByText(whyWords("edge").says)).toBeTruthy();
  });

  it("of one's own is answered with another one of one's own", () => {
    const does = round(makingOf({ rounds: [{ n: 1, at: "", pictures: [pictureOf("pic_a", {}, { own: true })] }] }), { pic_a: "bright" });
    fireEvent.click(screen.getByRole("button", { name: "Bring another one" }));
    expect(does.onBring).toHaveBeenCalled();
    expect(api.drawInMaking).not.toHaveBeenCalled();
  });
});

describe("a round", () => {
  it("with nobody to draw offers the words, one's own picture and Settings", () => {
    const does = round(makingOf({ draws: { by: "none", pictures: 4, left: 0, why: "None" } }), {}, null);
    for (const [name, run] of [["Copy the words", does.onCopy], ["Bring a picture", does.onBring], ["Open Settings", does.onSettings]] as const) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(run).toHaveBeenCalled();
    }
  });

  it("of which nothing came can be asked for again", () => {
    round(makingOf({ rounds: [{ n: 1, at: "", pictures: [], missing: 4 }] }), {}, null);
    expect(screen.getByText("4 pictures did not come.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(api.drawInMaking).toHaveBeenCalled();
  });

  it("says what a press costs before it", () => {
    round(makingOf({ draws: { by: "openai", pictures: 4, left: 3, usd: 0.28, usd_second: 0.07 } }));
    expect(document.querySelector(".lm-mk-under__more")!.textContent).toMatch(/\$0\.07.*\$0\.28/);
  });
});

describe("the second picture", () => {
  const kept = makingOf({ step: "alive", kept: { picture_id: "pic_a", lids: { src: "/pictures/pic_l" } as never } });
  const alive = (making: Making, waking: Partial<Waking>) => {
    useMaking.setState({ id: making.space_id, making });
    const wake = vi.fn();
    const onBring = vi.fn();
    render(
      <Alive making={making} waking={{ at: "waits", found: { x: 0, y: 0, w: 1, h: 1 } as never, not: null, ready: false, wake, ...waking }} drawn layers={{} as never} print={nothing as never} mood={null} busy={false} late={false} copied={false} name="" onName={nothing} onTyping={nothing} onMood={nothing} onBring={onBring} onCopy={nothing} />,
    );
    return { wake, onBring, row: within(document.querySelector<HTMLElement>(".lm-mk-under")!) };
  };

  it.each(SECOND)("%s: is told, and it is drawn or brought again", (why) => {
    const { row, onBring } = alive(makingOf({ step: "alive", kept: { picture_id: "pic_a" } }), { not: { why, of: "second", lids: "pic_l" } as never });
    expect(row.getByText(whyWords(why).says)).toBeTruthy();
    fireEvent.click(row.getByRole("button", { name: "Draw it again" }));
    expect(api.keepPicture).toHaveBeenCalledWith("spc_1", { picture_id: "pic_a" });
    fireEvent.click(row.getByRole("button", { name: "Bring it" }));
    expect(onBring).toHaveBeenCalled();
  });

  it("is looked at once more when it only took too long", () => {
    const { row, wake } = alive(kept, { ready: true, not: { why: "slow", of: "second", lids: "pic_l" } as never });
    fireEvent.click(row.getByRole("button", { name: "Try again" }));
    expect(wake).toHaveBeenCalled();
  });

  it("waits for a word when whoever woke was undone", () => {
    const { row, wake } = alive(kept, { ready: true });
    expect(wake).not.toHaveBeenCalled();
    fireEvent.click(row.getByRole("button", { name: "Wake up" }));
    expect(wake).toHaveBeenCalled();
  });
});
