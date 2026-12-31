// Loop Tide: what the windows import. `applyTheme()` is called once by each entry.
import "./tokens.css";
import "./base.css";

export { watchAway } from "./away";

export type ThemeChoice = "dark" | "light" | "auto";

/** Pin the theme (`dark` / `light`) or let the system decide (`auto`, the default). */
export function applyTheme(choice: ThemeChoice = "auto"): void {
  const root = document.documentElement;
  if (choice === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}
