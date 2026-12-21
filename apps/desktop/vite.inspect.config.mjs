// Inspect mode (ADR 0065): the dev server of vite.config.ts with two additions. Every host element
// carries its source (scripts/inspect/source-loc.mjs), and each window mounts the inspector
// (src/lib/dev). Run with `pnpm dev:inspect`; `pnpm app:inspect` starts it through
// src-tauri/tauri.inspect.conf.json. A plain `pnpm dev` and every build carry neither.
import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import base from "./vite.config.ts";
import { sourceLoc } from "./scripts/inspect/source-loc.mjs";

const repo = fileURLToPath(new URL("../..", import.meta.url));

// The pass goes first: the React plugin's own Babel pass (Fast Refresh) also runs `pre` and reprints the
// module, so a pass after it would read the reprinted lines, not the file's. `mergeConfig` appends the
// second config's plugins, so the inspect config is the first argument here.
export default mergeConfig(
  {
    plugins: [sourceLoc({ base: repo })],
    define: { "import.meta.env.VITE_ATHENA_INSPECT": JSON.stringify("1") },
  },
  base,
);
