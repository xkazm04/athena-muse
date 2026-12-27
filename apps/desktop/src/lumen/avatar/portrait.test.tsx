// Her at home (ADR 0116): she stands where the seal does elsewhere, and leads to the page where she is chosen. What
// she is made of asks for a graphics card; without one (here), and until she is there, she is the seal.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { ALL_FORMS } from "../meeting/forms";
import type { Light } from "../meeting/types";
import { Bar } from "../shell/Bar";
import type { StageKey } from "../shell/types";
import { FACE } from "./framing";
import { useKeeper } from "./keeper";
import { TONES } from "./tones";

vi.mock("../../lib/api");

const bar = (stage: StageKey) =>
  render(<Bar project={null} stage={stage} reply="float" palette="lumen" form="stone" seal="waiting" blueprint="none" onBlueprintKey={() => undefined} />);
const her = () => screen.queryByRole("link", { name: "Athena, as you see her" });

beforeEach(() => {
  setLocale("en");
  resetMain();
});
tidy();

describe("her on home", () => {
  it("stands in the bar's corner instead of the seal, and leads to her page", async () => {
    bar("home");
    expect(her()!.getAttribute("href")).toBe("#avatar");
    // the name still leads home, and there is one mark, not two
    expect(document.querySelector(".lm-brand")!.getAttribute("href")).toBe("#home");
    expect(document.querySelectorAll(".lm-seal")).toHaveLength(1);
    await act(async () => void (await new Promise((r) => setTimeout(r, 400))));
    expect(document.querySelector(".lm-her")!.getAttribute("data-state")).toBe("waiting");
    expect(document.querySelector(".lm-her")!.hasAttribute("data-here")).toBe(useKeeper.getState().here);
    expect(useKeeper.getState().here).toBe(false);
  });

  it("is the seal on every other page, whose bar leads to her too", () => {
    bar("settings");
    expect(her()).toBeNull();
    expect(document.querySelector(".lm-brand .lm-seal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Avatar" }));
    expect(useMain.getState().route).toEqual({ view: "avatar", step: null });
  });

  it("has a face to show and a light to give for every form", () => {
    for (const form of ALL_FORMS) {
      expect(FACE[form], form).toHaveLength(3);
      for (const light of ["night", "dusk", "day"] as Light[]) {
        const [a, b, c, strength] = TONES[form][light];
        for (const hue of [a, b, c]) expect(hue >= 0 && hue < 360, `${form} ${light}`).toBe(true);
        expect(strength > 0 && strength <= 1, `${form} ${light}`).toBe(true);
      }
    }
  });
});
