// Every stage at once, for the tests: a page is there as soon as the shell is drawn (vite.config.ts puts this in
// the place of `lumen/stages.tsx`, whose own test reads the real one: as this file does, by a path of its own).

import { bringRest } from "./../lumen/stages";

await bringRest(async () => undefined);
export * from "./../lumen/stages";
