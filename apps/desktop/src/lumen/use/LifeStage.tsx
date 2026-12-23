// The Use stage by how the project lives (docs/concepts/next-gen-ui/LIFECYCLE.md): a need not kept yet and
// an open-ended project have their own compositions; a static project is its report, under what changed, and
// an open-ended one shows what changed above its own work too. An open-ended project kept from a need opens
// on its roadmap, and shows the page it was kept with when the person asks for it (openwork/view.tsx).

import { NeedStage } from "../needs/NeedStage";
import { useOnKeptPage } from "../openwork/view";
import { WorkStage } from "../openwork/WorkStage";
import { onWorkView } from "../shell/Head";
import type { StageProps } from "../shell/types";
import { SinceStrip } from "../standing/SinceStrip";
import { UseStage } from "./UseStage";

export function LifeStage(props: StageProps) {
  const page = useOnKeptPage(props.project);
  if (props.project?.life === "once") return <NeedStage {...props} />;
  // one strip above either, in the same place, so changing between them is not leaving the project
  const work = !!props.project && onWorkView(props.project) && !page;
  return (
    <>
      <SinceStrip spaceId={props.project?.id ?? ""} offer={!work} />
      {work ? <WorkStage {...props} /> : <UseStage {...props} />}
    </>
  );
}
