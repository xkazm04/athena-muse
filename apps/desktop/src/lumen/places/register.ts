// The places (ADR 0099): home, every project, a project's own page, Athena's and Think
// lab. A place owns the stage like a phase does; none has a blueprint of its own.

import { HomePlace } from "../home/Home";
import { LabPlace } from "../lab/LabPlace";
import { ManyPlace } from "../many/ManyPlace";
import { withProto } from "../proto/Switch";
import { PAGES } from "../shell/pages";
import { registerStage } from "../shell/registry";
import { AthenaPlace } from "./athena/Athena";
import { DevicesPlace } from "./devices/DevicesPlace";
import { MonitoringPlace } from "./monitoring/Page";
import { ProjectPlace } from "./project/ProjectPlace";
import { ProjectsPlace } from "./Projects";
import "./places.css";

export function registerPlaces(): void {
  registerStage({ key: "home", ...PAGES.home, Component: HomePlace });
  registerStage({ key: "projects", ...PAGES.projects, Component: withProto("projects", ProjectsPlace) });
  registerStage({ key: "many", ...PAGES.many, Component: ManyPlace });
  registerStage({ key: "project", ...PAGES.project, Component: ProjectPlace });
  registerStage({ key: "athena", ...PAGES.athena, Component: AthenaPlace });
  registerStage({ key: "monitoring", ...PAGES.monitoring, Component: MonitoringPlace });
  registerStage({ key: "devices", ...PAGES.devices, Component: DevicesPlace });
  registerStage({ key: "lab", ...PAGES.lab, Component: LabPlace });
}
