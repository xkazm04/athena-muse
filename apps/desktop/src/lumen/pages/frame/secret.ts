// Who must not know of something (ADR 0177): it is signed with what the page promises, it stands above whatever leaves the
// page, and a message to that person is not shown at all until the day has come.

import type { PageKeptFrom, PagePromise } from "../../../lib/contract";
import { t } from "../../locale/t";
import { dayWords } from "./Over";

/** Those who must not know on that day. */
export const secretsOn = (promise: PagePromise | undefined, day: string): PageKeptFrom[] => (promise?.kept_from ?? []).filter((k) => !k.until || day < k.until);

const named = (x: string) => x.replace(/\s+/g, " ").trim().toLowerCase();
/** Whether a message goes to them. Names are compared as they stand: nothing is guessed out of a text. */
export const goesTo = (to: string, who: string): boolean => to.split(/[,;&/\n\u060c\u061b]/).some((x) => named(x) === named(who));

/** "Grandma must not know of the book until 8 May 2027." The same words on the paper that is signed and above what leaves. */
export const secretWords = (k: PageKeptFrom): string => (k.until ? t("frame.secret.until", { who: k.who, what: k.what, day: dayWords(k.until) }) : t("frame.secret", { who: k.who, what: k.what }));
