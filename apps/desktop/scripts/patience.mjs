// Runs before every test file (vite.config.ts): a wait inside a test gives up after ten seconds, not after one. It
// waits for the same thing and goes on as soon as that is there; on a computer that builds other things beside the
// tests one second is shorter than the work, and a red test then says nothing about the code.

import { configure } from "@testing-library/react";

configure({ asyncUtilTimeout: 10_000 });

// jsdom lays nothing out, and where the words of a range stand it cannot even be asked. A timer that asks (`follow` in
// lumen/her/written.ts) then throws beside the tests, and only when the computer is slow enough for it to come round.
// Here such words stand nowhere, as every element does; a test that needs a place says which.
if (typeof Range !== "undefined") Range.prototype.getBoundingClientRect ??= () => new DOMRect();
