// The Use workspace's owners: its stage and a renderer for every kind of report part (registerBlock).
// `src/lumen/stages.tsx` calls this in place of the shell's stand-in.

import type { BlockKind } from "../../lib/contract";
import { PAGES } from "../shell/pages";
import { registerBlock, registerStage } from "../shell/registry";
import { RENDERERS } from "./parts";
import { LifeStage } from "./LifeStage";
import "./use.css";
import "./figures.css";
import "./lines.css";
import "./workspace.css";

/** Registers the Use stage and every part's renderer; answers the function that takes them back. */
export function registerUse(): () => void {
  const undo = [
    registerStage({ key: "use", ...PAGES.use, Component: LifeStage }),
    ...(Object.keys(RENDERERS) as BlockKind[]).map((kind) => registerBlock(kind, RENDERERS[kind])),
  ];
  return () => undo.reverse().forEach((u) => u());
}
