// What the window says about its background service: on the starting screen, and in the one line while it
// is away. The reason is the window's words; the service's last lines are its own.

import type { ServiceDown } from "../../lib/daemon";
import { said } from "../locale/said";
import { t } from "../locale/t";

/** The starting screen waits this long before it says the start is slow. */
export const SLOW_AFTER_MS = 20_000;
/** Events have been gone this long before the line says so. */
export const LINE_AFTER_MS = 3_000;
/** She said that she starts again as another version: so long her absence is that, and nothing broke. */
export const RENEWING_MAX_MS = 5 * 60_000;

/** What the service said itself about the data it would not open comes first; a code this window does not know is
 *  the general reason. */
export const whyOf = (down: ServiceDown): string => said("", down.code) || t(`service.why.${down.why}`);
