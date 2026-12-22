// Who draws what: the owner of each stage (a phase of a project, the setup, the twins), the renderer of
// each kind of report part, and how the trusted frame shows a kind of card. `src/lumen/stages.tsx` registers the shell's stand-ins; a wave 1 track registers
// its own there in their place. A later registration for the same key wins.

import { create } from "zustand";
import type { BlockKind } from "../../lib/contract";
import type { BlockRenderer, CardDescriber, StageKey, StageOwner } from "./types";

interface Registry {
  stages: Partial<Record<StageKey, StageOwner>>;
  blocks: Partial<Record<BlockKind, BlockRenderer>>;
  /** How the trusted frame shows a card, by its action (a card no track describes shows its args). */
  cards: Partial<Record<string, CardDescriber>>;
}

export const useRegistry = create<Registry>()(() => ({ stages: {}, blocks: {}, cards: {} }));

/** Registers the owner of a stage; answers the function that takes it back (tests, hot reload). */
export function registerStage(owner: StageOwner): () => void {
  const before = useRegistry.getState().stages[owner.key];
  useRegistry.setState({ stages: { ...useRegistry.getState().stages, [owner.key]: owner } });
  return () => {
    if (useRegistry.getState().stages[owner.key] !== owner) return;
    useRegistry.setState({ stages: { ...useRegistry.getState().stages, [owner.key]: before } });
  };
}

/** Registers how the Use stage draws one kind of report part. */
export function registerBlock(kind: BlockKind, renderer: BlockRenderer): () => void {
  const before = useRegistry.getState().blocks[kind];
  useRegistry.setState({ blocks: { ...useRegistry.getState().blocks, [kind]: renderer } });
  return () => {
    if (useRegistry.getState().blocks[kind] !== renderer) return;
    useRegistry.setState({ blocks: { ...useRegistry.getState().blocks, [kind]: before } });
  };
}

/** Registers how the trusted frame shows one action's cards. */
export function registerCard(action: string, describe: CardDescriber): () => void {
  const before = useRegistry.getState().cards[action];
  useRegistry.setState({ cards: { ...useRegistry.getState().cards, [action]: describe } });
  return () => {
    if (useRegistry.getState().cards[action] !== describe) return;
    useRegistry.setState({ cards: { ...useRegistry.getState().cards, [action]: before } });
  };
}

export function useStageOwner(key: StageKey): StageOwner | undefined {
  return useRegistry((s) => s.stages[key]);
}

export function useBlockRenderer(kind: BlockKind): BlockRenderer | undefined {
  return useRegistry((s) => s.blocks[kind]);
}
