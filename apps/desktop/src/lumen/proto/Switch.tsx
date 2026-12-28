// The versions of a page, chosen in the middle of the bar as the homes are (home/Distance.tsx), and drawn on its stage.

import { type ComponentType, lazy, type LazyExoticComponent, Suspense, useLayoutEffect } from "react";
import { t } from "../locale/t";
import type { StageProps } from "../shell/types";
import { KINDS, type New, type ProtoPage, useProto } from "./kind";

const NEW: Record<ProtoPage, Record<New, LazyExoticComponent<ComponentType<StageProps>>>> = {
  projects: { one: lazy(() => import("./projects/One")), two: lazy(() => import("./projects/Two")), three: lazy(() => import("./projects/Three")) },
  book: { one: lazy(() => import("./book/One")), two: lazy(() => import("./book/Two")), three: lazy(() => import("./book/Three")) },
  devices: { one: lazy(() => import("./devices/One")), two: lazy(() => import("./devices/Two")), three: lazy(() => import("./devices/Three")) },
  monitoring: { one: lazy(() => import("./monitoring/One")), two: lazy(() => import("./monitoring/Two")), three: lazy(() => import("./monitoring/Three")) },
  settings: { one: lazy(() => import("./settings/One")), two: lazy(() => import("./settings/Two")), three: lazy(() => import("./settings/Three")) },
};

/** The stage of a page with prototypes; `Now` is the page there was. */
export function withProto(page: ProtoPage, Now?: ComponentType<StageProps>): ComponentType<StageProps> {
  return function Proto(props: StageProps) {
    const kind = useProto((s) => s.kinds[page]);
    if (kind === "now") return Now ? <Now {...props} /> : null;
    const Page = NEW[page][kind];
    return (
      <Suspense fallback={<div className="lm-pp" aria-busy="true" />}>
        <Page key={kind} {...props} />
      </Suspense>
    );
  };
}

/** For a prototype that has a `<Seat id="home">` of its own: the dock's corner keeps no second place for her. */
export function useSeated(): void {
  useLayoutEffect(() => {
    useProto.setState((s) => ({ seated: s.seated + 1 }));
    return () => useProto.setState((s) => ({ seated: s.seated - 1 }));
  }, []);
}

export function Versions({ page }: { page: ProtoPage }) {
  const kind = useProto((s) => s.kinds[page]);
  const choose = useProto((s) => s.choose);
  return (
    <div className="lm-dist" role="group" aria-label={t("proto.pick")}>
      {KINDS[page].map((k) => (
        <button key={k} type="button" className={k === "now" ? "lm-dist__was" : undefined} aria-pressed={k === kind} onClick={() => choose(page, k)}>
          {k === "now" ? t("proto.now") : t(`proto.${page}.${k}`)}
        </button>
      ))}
    </div>
  );
}
