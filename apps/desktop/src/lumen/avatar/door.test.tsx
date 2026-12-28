// The ways to her page, and what every form of hers has to give the app (ADR 0127, ADR 0128).
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { ALL_FORMS } from "../meeting/forms";
import type { Light } from "../meeting/types";
import { Bar } from "../shell/Bar";
import type { StageKey } from "../shell/types";
import { TONES } from "./tones";

vi.mock("../../lib/api");

const bar = (stage: StageKey) =>
  render(<Bar project={null} stage={stage} reply="float" palette="lumen" seal="waiting" blueprint="none" onBlueprintKey={() => undefined} />);

beforeEach(() => {
  setLocale("en");
  resetMain();
});
tidy();

describe("the bar", () => {
  it.each(["home", "settings"] as const)("has the seal on %s, and leads to her page", (stage) => {
    bar(stage);
    // she stands at home herself, or in the corner: the mark of the app is one, and leads home
    expect(document.querySelectorAll(".lm-seal")).toHaveLength(1);
    expect(document.querySelector(".lm-brand")!.getAttribute("href")).toBe("#home");
    expect(document.querySelector(".lm-brand .lm-seal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    fireEvent.click(screen.getByRole("button", { name: "Theming" }));
    expect(useMain.getState().route).toEqual({ view: "avatar", step: null });
  });
});

it("every form has a light to give in every light", () => {
  for (const form of ALL_FORMS)
    for (const light of ["night", "dusk", "day"] as Light[]) {
      const [a, b, c, strength] = TONES[form][light];
      for (const hue of [a, b, c]) expect(hue >= 0 && hue < 360, `${form} ${light}`).toBe(true);
      expect(strength > 0 && strength <= 1, `${form} ${light}`).toBe(true);
    }
});
