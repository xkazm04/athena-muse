// What the window says about its background service: on the starting screen, and in the one line while it
// is away. The reason is the window's words; the service's last lines are its own.

import type { ServiceDown } from "../../lib/daemon";
import { t } from "../locale/t";

/** The starting screen waits this long before it says the start is slow. */
export const SLOW_AFTER_MS = 20_000;
/** Events have been gone this long before the line says so. */
export const LINE_AFTER_MS = 3_000;

export const whyOf = (down: ServiceDown): string => t(`service.why.${down.why}`);
