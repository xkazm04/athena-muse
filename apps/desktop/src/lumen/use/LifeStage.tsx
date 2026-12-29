// The Use stage by how the project lives (docs/concepts/next-gen-ui/LIFECYCLE.md): a need not kept yet and
// an open-ended project have their own compositions; a static project is its report, under what changed, and
// an open-ended one shows what changed above its own work too. An open-ended project kept from a need opens
// on its roadmap, and shows the page it was kept with when the person asks for it (openwork/view.tsx).

import { NeedStage } from "../needs/NeedStage";
import { useOnKeptPage } from "../openwork/view";
import { WorkStage } from "../openwork/WorkStage";
import { Page } from "../pages/Page";
import { usePageOf } from "../pages/here";
import { setDraft } from "../shell/drafts";
import { onWorkView } from "../shell/Head";
import type { StageProps } from "../shell/types";
import { SinceStrip } from "../standing/SinceStrip";
import { useOpens } from "./opens";
import { UseStage } from "./UseStage";

export function LifeStage(props: StageProps) {
  const page = useOnKeptPage(props.project);
  // a page of its own takes the place of the report (docs/features/pages.md)
  const own = usePageOf(props.project && props.project.life !== "once" ? props.project.id : "");
  const pressed = useOpens((s) => (s.space === props.project?.id ? s.opens : undefined));
  if (props.project?.life === "once") return <NeedStage {...props} />;
  if (own.waits) return <div className="lm-canvas" aria-busy="true" />;
  if (own.view && props.project) {
    const { id, name } = props.project;
    return <Page key={id} space={id} name={name} view={own.view} beat={own.beat} opens={pressed} onView={own.put} onAsk={(words) => setDraft(id, words)} />;
  }
  // one strip above either, in the same place, so changing between them is not leaving the project
  const work = !!props.project && onWorkView(props.project) && !page;
  return (
    <>
      <SinceStrip spaceId={props.project?.id ?? ""} offer={!work} />
      {work ? <WorkStage {...props} /> : <UseStage {...props} />}
    </>
  );
}
