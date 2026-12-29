// The light of the window is borrowed while somebody wakes, and given back (ADR 0192).
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { tidy } from "../../testing/tidy";
import { LIGHT_OF } from "../meeting/lights";
import { useLocalPrefs } from "../prefs";
import { useBorrowedLight } from "./light";
import type { PlaceId } from "./places";

const her = { light: async (_to: unknown, _from: unknown, change: () => void) => change() } as never;
const palette = () => useLocalPrefs.getState().session.palette;
const at = (place: PlaceId) => renderHook(({ place }) => useBorrowedLight(her, place, LIGHT_OF[palette() ?? "pearl"]), { initialProps: { place } });

tidy();
beforeEach(() => useLocalPrefs.setState({ session: {} }));

it("is night, then day, and one's own again where the name is asked for", () => {
  const { rerender } = at("pictures");
  expect(palette()).toBeUndefined();
  rerender({ place: "alive" });
  expect(palette()).toBe("lumen");
  rerender({ place: "day" });
  expect(palette()).toBe("pearl");
  rerender({ place: "yours" });
  expect(palette()).toBeUndefined();
});

it("is given back when the page goes in the middle", async () => {
  const { unmount } = at("alive");
  expect(palette()).toBe("lumen");
  unmount();
  await waitFor(() => expect(palette()).toBeUndefined());
});

it("stays as the person chose it meanwhile", async () => {
  const { rerender, unmount } = at("alive");
  useLocalPrefs.setState({ session: { palette: "dune" } });
  rerender({ place: "yours" });
  unmount();
  await new Promise((done) => setTimeout(done, 5));
  expect(palette()).toBe("dune");
});
