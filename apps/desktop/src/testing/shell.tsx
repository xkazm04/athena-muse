// The whole window, opened at an address. The test file itself mocks what the window reaches (testing/quiet.ts).

import { act, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { Shell } from "../main/App";
import { resetMain, useMain } from "../main/store";
import { engine } from "./made";

export type MainState = Partial<ReturnType<typeof useMain.getState>>;

/** Opens the window at `hash`: no project, everything loaded and nothing waiting, but for what `over` says. */
export async function openShell(hash: string, over: MainState = {}, ui: ReactElement = <Shell />) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [], spacesLoad: "ready", engine, active: "", waiting: [], ...over });
  await act(async () => {
    render(ui);
  });
}
