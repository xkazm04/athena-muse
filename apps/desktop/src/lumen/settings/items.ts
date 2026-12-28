// Every item of Settings, in ITEMS' order, for each page that shows them. Hooks, so each item reads and follows its
// own part of the daemon. A new item is added here and to ITEMS; the pages find it by themselves.

import { useAccountsItem } from "./accounts";
import { useCostsItem } from "./costs";
import { useDataItem } from "./data";
import { useDevicesItem } from "./devices/item";
import { useEngineItem } from "./engine";
import { useLabItem } from "./lab";
import { useLinksItem } from "./links";
import { useLookItem } from "./look";
import { useMannerItem } from "./manner";
import { usePeopleItem } from "./people/item";
import { useSpendItem } from "./spend";
import { ITEMS, type ItemDef } from "./types";
import { useVersionItem } from "./version";
import { useVoiceItem } from "./voice";

export function useItems(): ItemDef[] {
  const items = [
    useEngineItem(),
    useSpendItem(),
    useLookItem(),
    useMannerItem(),
    useVoiceItem(),
    useAccountsItem(),
    useLinksItem(),
    useDevicesItem(),
    usePeopleItem(),
    useLabItem(),
    useCostsItem(),
    useDataItem(),
    useVersionItem(),
  ];
  return ITEMS.map((id) => items.find((i) => i.id === id)!);
}
