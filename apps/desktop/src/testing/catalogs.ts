// Every language at once, for the tests: `setLocale("ar")` shows Arabic in the same moment (vite.config.ts puts
// this in the place of `lumen/locale/catalogs.ts`, whose own test reads the real one).

import { ar } from "../lumen/locale/ar";
import { CATALOGS } from "../lumen/locale/catalogs";

CATALOGS.ar = ar;
export * from "../lumen/locale/catalogs";
