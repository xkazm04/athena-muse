// The one field for a key, under the makers' cards. The key is tried at its maker at once (docs/features/keys.md): one
// that works is kept, a refused one is not, and one that nobody could try may be kept anyway. It is handed on and
// forgotten here.

import { KEY_HOSTS, type KeyOwner, type KeyTried } from "../../../lib/contract";
import { t } from "../../locale/t";
import { keyIn } from "../../shell/keys/shape";
import type { Meet } from "../talk/meet";
import type { KeyView, MakerId } from "../view";

export interface KeyField<Id extends MakerId> {
  readonly view: KeyView | null;
  /** Whose key it takes. Null: nobody said, and its shape tells. */
  open(maker: Id | null): void;
  shut(): void;
  give(key: string): Promise<void>;
  anyway(): Promise<void>;
}

/** `of`: whose key a card takes, and what its maker is called where keys are given. `changed`: something shows
 *  differently. `kept`: that maker's key is sealed on this computer. `whose`: the shape did not tell. */
export function keyField<Id extends MakerId>(
  m: Meet,
  how: { makers: readonly Id[]; of(id: Id): { provider: KeyOwner; name: string }; changed(): void; kept(id: Id): void; whose(): void },
): KeyField<Id> {
  const { daemon } = m.out;
  let now: { maker: Id | null; busy: boolean; problem: string; held: string } | null = null;
  const put = (next: Partial<NonNullable<typeof now>>) => {
    if (now) now = { ...now, ...next };
    how.changed();
  };

  async function through(id: Id, ask: () => Promise<KeyTried>): Promise<void> {
    if (!now || now.busy) return;
    put({ maker: id, busy: true, problem: "" });
    try {
      const tried = await ask();
      if (tried.kept) {
        // which engines can think now stands in the settings
        await daemon.read().catch(() => null);
        now = null;
        return how.kept(id);
      }
      const { name: provider } = how.of(id);
      const problem =
        tried.check === "refused"
          ? `${t("keys.refused", { provider })} ${t("keys.refused.kept")}`
          : `${t("keys.unsure")} ${t(`keys.unsure.${tried.why ?? "unclear"}`, { provider })}`;
      put({ busy: false, problem, held: tried.held ?? "" });
    } catch (e) {
      put({ busy: false, problem: daemon.why(e), held: "" });
    }
  }

  return {
    get view() {
      if (!now) return null;
      const { maker, busy, problem, held } = now;
      const its = maker && how.of(maker);
      return {
        maker,
        label: its ? t("meet.maker.key.field", { provider: its.name }) : t("meet.maker.key.any"),
        note: its ? t("meet.maker.key.note", { host: KEY_HOSTS[its.provider] }) : t("meet.maker.key.any.note"),
        busy,
        problem,
        unsure: held !== "",
      };
    },
    open(maker) {
      now = { maker, busy: false, problem: "", held: "" };
      how.changed();
    },
    shut() {
      now = null;
      how.changed();
    },
    async give(key) {
      const shape = keyIn(key)?.ref.provider;
      const id = now?.maker ?? how.makers.find((x) => how.of(x).provider === shape) ?? null;
      if (!id) return how.whose();
      await through(id, () => daemon.tryKey(how.of(id).provider, key));
    },
    async anyway() {
      const { maker, held } = now ?? {};
      if (maker && held) await through(maker, () => daemon.keepKey(held));
    },
  };
}
