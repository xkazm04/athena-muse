// When a report came, in words.
import { daysApart, dayWord } from "../home/words";
import { clockOf } from "../locale/format";
import { t } from "../locale/t";

export function cameWord(received: string, now: number): string {
  const at = Date.parse(received);
  return daysApart(at, now) === 0 ? t("home.on", { day: t("home.today"), time: clockOf(at) }) : dayWord(at, now);
}
/** The first letter of a name, whatever it is written in. */
export const letterOf = (name: string): string => [...name.trim()][0]?.toUpperCase() ?? "";
