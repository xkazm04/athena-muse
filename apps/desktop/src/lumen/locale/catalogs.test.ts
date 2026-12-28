import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bringCatalog, CATALOGS } from "../locale/catalogs";
import { applyLocale, getLocale, setLocale, t } from "./t";

beforeEach(() => {
  setLocale("en");
  delete CATALOGS.ar; // the other tests have it from the start (vite.config.ts)
});
afterEach(async () => {
  await bringCatalog("ar");
  setLocale("en");
  applyLocale("en");
});

describe("a language that comes later", () => {
  it("leaves the window whole in the one it has until its words are here, then turns it all at once", async () => {
    const english = t("panel.retry");
    applyLocale("en");
    setLocale("ar");
    applyLocale("ar");
    expect([getLocale(), t("panel.retry"), document.documentElement.dir]).toEqual(["en", english, "ltr"]);
    await bringCatalog("ar");
    await Promise.resolve();
    expect(getLocale()).toBe("ar");
    expect(t("panel.retry")).not.toBe(english);
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("does not take over when another was chosen meanwhile", async () => {
    setLocale("ar");
    setLocale("en");
    await bringCatalog("ar");
    await Promise.resolve();
    expect(getLocale()).toBe("en");
  });
});
