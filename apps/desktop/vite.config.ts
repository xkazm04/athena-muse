import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { contentPolicy, pageDoor } from "./scripts/policy.mjs";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Two entries: the main window (index.html) and her window (athena.html).
// Port 1420 is the Tauri dev URL and one of the daemon's allowed origins.
export default defineConfig({
  plugins: [react(), pageDoor(), contentPolicy()],
  clearScreen: false,
  // src-tauri is cargo's: watching its target/ dir crashes Vite with EBUSY while Rust compiles.
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  build: {
    target: "es2022",
    rollupOptions: {
      input: { main: at("index.html"), athena: at("athena.html") },
    },
  },
  test: {
    // A test sees every language and every page at once; the two files that bring them later have tests of their own.
    alias: [
      { find: /^\.\/catalogs$/, replacement: at("src/testing/catalogs.ts") },
      { find: /^\.\.\/(?:lumen\/)?stages$/, replacement: at("src/testing/stages.ts") },
    ],
    environment: "jsdom",
    pool: "threads", // each file still has a window of its own; a thread starts sooner than a process (27 s to 22)
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["scripts/patience.mjs"],
    testTimeout: 30_000, // and a test after thirty, for the same reason
    hookTimeout: 30_000,
  },
});
