// What a test of the window leaves behind, taken away: one call at the top of a test file.

import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { setLocale } from "../lumen/locale/t";

/** After each test: the page gone, the mocks as they were declared, real time, English, and motion as the system has it. */
export function tidy(): void {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    vi.useRealTimers();
    setLocale("en");
    document.documentElement.removeAttribute("data-motion");
  });
}
