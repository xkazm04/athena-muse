// The three questions of her page (ADR 0123), in the order they are asked. Each has its address, `#avatar/<step>`.

import type { MessageKey } from "../locale/t";
import type { PlaceId } from "../meeting/talk/places";

export type AvatarStep = "form" | "light" | "colour";

export const STEPS: readonly AvatarStep[] = ["form", "light", "colour"];

/** What she asks, what the step is called at the foot, and where she and the line stand for it. */
export const STEP: Record<AvatarStep, { asks: MessageKey; name: MessageKey; place: PlaceId }> = {
  form: { asks: "meet.line.form.q.s", name: "avatar.step.form", place: "seats" },
  light: { asks: "meet.line.l.q.s", name: "avatar.step.light", place: "ask" },
  colour: { asks: "avatar.line.colour", name: "avatar.step.colour", place: "field" },
};

/** An address that names none of them asks the first. */
export const stepOf = (v: string | null | undefined): AvatarStep => STEPS.find((s) => s === v) ?? "form";
