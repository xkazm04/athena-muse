// Every item Settings is made of, in ITEMS' order. Hooks, so each item reads and follows its own part of the daemon. A
// new item is added here and to ITEMS; the page finds it by itself. What was spent has a page of its own.

import { useAccountsItem } from "./accounts";
import { useDataItem } from "./data";
import { useDevicesItem } from "./devices/item";
import { useEngineItem } from "./engine";
import { useLabItem } from "./lab";
import { useLinksItem } from "./links";
import { useLookItem } from "./look";
import { useMannerItem } from "./manner";
import { usePeopleItem } from "./people/item";
import { ITEMS, type ItemDef } from "./types";
import { useVersionItem } from "./version";
import { useVoiceItem } from "./voice";

export function useItems(): ItemDef[] {
  const items = [
    useEngineItem(),
    useLookItem(),
    useMannerItem(),
    useVoiceItem(),
    useAccountsItem(),
    useLinksItem(),
    useDevicesItem(),
    usePeopleItem(),
    useLabItem(),
    useDataItem(),
    useVersionItem(),
  ];
  return ITEMS.flatMap((id) => items.find((i) => i.id === id) ?? []);
}
