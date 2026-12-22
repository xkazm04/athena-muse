import { describe, expect, it } from "vitest";
import { develop } from "./en.develop";
import { golden } from "./en.golden";
import { journey } from "./en.journey";
import { settings } from "./en.settings";
import { settingsDevices } from "./en.settings.devices";
import { settingsPeople } from "./en.settings.people";
import { places } from "./en.places";
import { setup } from "./en.setup";
import { shell } from "./en.shell";
import { use } from "./en.use";
import { twins } from "./en.twins";
import { voice } from "./en.voice";

const FILES: Record<string, Record<string, unknown>> = { shell, setup, journey, use, develop, voice, settings, settingsDevices, settingsPeople, twins, places, golden };

describe("the English catalog's files", () => {
  it("never define one key twice, so no file silently overrides another", () => {
    const owner = new Map<string, string>();
    const twice: string[] = [];
    for (const [file, words] of Object.entries(FILES)) {
      for (const key of Object.keys(words)) {
        const first = owner.get(key);
        if (first) twice.push(`${key} (${first} and ${file})`);
        else owner.set(key, file);
      }
    }
    expect(twice).toEqual([]);
  });
});
