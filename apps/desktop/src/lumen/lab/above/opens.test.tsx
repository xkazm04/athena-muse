// When something new opens the view from above by itself, and when it leaves the person where they are.

import { act, cleanup, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { Lab } from "../../../lib/contract";
import { useLeading } from "../mind/leading";
import { LABS, withOffer } from "../testing/variants";
import { show, useView } from "../views/Switch";
import { useOpening } from "./opens";

const plain = LABS.whole;
const offered = withOffer(plain);
/** The same offer as she writes it again after the next words: new ids, the same thing. */
const again: Lab = { ...offered, offer: { ...offered.offer!, id: "f_2", parts: JSON.parse(JSON.stringify(offered.offer!.parts).replaceAll("p_van", "p_van_2").replaceAll("p_box", "p_box_2")) } };
const other: Lab = { ...offered, offer: { ...offered.offer!, id: "f_3", parts: JSON.parse(JSON.stringify(offered.offer!.parts).replaceAll("p_van", "p_shop").replaceAll("p_box", "p_till").replace("A van", "A shop").replace("Boxes", "A till")) } };

const view = () => useView.getState().view;
const stand = (lab: Lab) => renderHook(({ lab: l }) => useOpening(l, useView((s) => s.view)), { initialProps: { lab } });
const walks = (on: boolean) => act(() => useLeading.setState({ walks: on }));

beforeEach(() => {
  cleanup();
  show("canvas");
  useLeading.setState({ walks: false });
});

describe("something new opens the view from above", () => {
  it("when it comes, and not when it was there already", () => {
    stand(offered);
    expect(view()).toBe("canvas");
    cleanup();
    stand(plain).rerender({ lab: offered });
    expect(view()).toBe("above");
  });
  it("once: written anew after other words it takes no view from anybody", () => {
    const on = stand(plain);
    on.rerender({ lab: offered });
    act(() => show("canvas"));
    on.rerender({ lab: again });
    expect(view()).toBe("canvas");
    on.rerender({ lab: other });
    expect(view()).toBe("above");
  });
  it("only when her way has come to its end", () => {
    const on = stand(plain);
    walks(true);
    on.rerender({ lab: offered });
    expect(view()).toBe("canvas");
    walks(false);
    expect(view()).toBe("above");
  });
  it("never over words that are being written, also not later", () => {
    const box = document.body.appendChild(document.createElement("input"));
    box.value = "And the";
    box.focus();
    const on = stand(plain);
    on.rerender({ lab: offered });
    box.remove();
    on.rerender({ lab: { ...offered } });
    expect(view()).toBe("canvas");
  });
});
