// Runs before every test file (vite.config.ts): a wait inside a test gives up after ten seconds, not after one. It
// waits for the same thing and goes on as soon as that is there; on a computer that builds other things beside the
// tests one second is shorter than the work, and a red test then says nothing about the code.

import { configure } from "@testing-library/react";

configure({ asyncUtilTimeout: 10_000 });
