// The way she talks, for every place in the app. It is loaded when a talk begins and not before: import the talk from
// here, never from its page.

import { lazy } from "react";

/** `<Suspense fallback={null}><Talk next={...} light={...} /></Suspense>`; it fills the place it stands in. */
export const Talk = lazy(() => import("./page/Talk"));

export type { TalkProps } from "./page/Talk";
export type { Around, Course, Next, Reading, Voice } from "./play";
export type { By, Given, Kind, Option, Step, Turn, Value } from "./steps";
