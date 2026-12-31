// What can be typed after `/` in the question box. A command is one line here; it never goes to a model. Any other
// word after a slash goes to Athena like all the rest.

import type { KeyKind, KeyOwner } from "../../../lib/contract";
import type { MessageKey } from "../../locale/t";
import { addKey, dropKey, viewKeys } from "./store";

export interface Command {
  name: string;
  says: MessageKey;
  /** `rest`: what was typed after its name. */
  run: (rest: string) => void;
}

const PROVIDERS: Record<string, KeyOwner> = { anthropic: "anthropic", claude: "anthropic", openai: "openai", gpt: "openai", chatgpt: "openai", meta: "meta", muse: "meta", leonardo: "leonardo" };
const KINDS: Record<string, KeyKind> = { admin: "admin", model: "model", drawing: "drawing" };

/** Whose key and which, in whatever order it was typed. */
function said(rest: string): [KeyOwner | undefined, KeyKind | undefined] {
  const words = rest.toLowerCase().split(/\s+/);
  const of = <T,>(from: Record<string, T>) => words.map((w) => (Object.hasOwn(from, w) ? from[w] : undefined)).find((x) => x !== undefined);
  return [of(PROVIDERS), of(KINDS)];
}

export const COMMANDS: readonly Command[] = [
  { name: "/key-add", says: "keys.cmd.add", run: (rest) => addKey(...said(rest)) },
  { name: "/key-view", says: "keys.cmd.view", run: () => void viewKeys() },
  { name: "/key-remove", says: "keys.cmd.remove", run: (rest) => void dropKey(...said(rest)) },
];

/** What a text that begins with `/` may become: those that begin so, and none once a space is typed. */
export const offered = (text: string): readonly Command[] => (/^\/\S*$/.test(text) ? COMMANDS.filter((c) => c.name.startsWith(text.toLowerCase())) : []);

/** The command a text is, with what follows its name; null when it is something to say. */
export function commandIn(text: string): (() => void) | null {
  const [, name = "", rest = ""] = /^(\/\S+)\s*([\s\S]*)$/.exec(text.trim()) ?? [];
  const command = COMMANDS.find((c) => c.name === name.toLowerCase());
  return command ? () => command.run(rest) : null;
}
