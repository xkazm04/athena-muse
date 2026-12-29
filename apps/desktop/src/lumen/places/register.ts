// The places (ADR 0099): home, every project, a project's own page, Athena's and Think
// lab. A place owns the stage like a phase does; none has a blueprint of its own.

import { HomePlace } from "../home/Home";
import { LabPlace } from "../lab/LabPlace";
import { ManyPlace } from "../many/ManyPlace";
import { withProto } from "../proto/Switch";
import { registerStage } from "../shell/registry";
import { AthenaPlace } from "./athena/Athena";
import { DevicesPlace } from "./devices/DevicesPlace";
import { MonitoringPlace } from "./monitoring/Page";
import { ProjectPlace } from "./project/ProjectPlace";
import { ProjectsPlace } from "./Projects";
import "./places.css";

export function registerPlaces(): void {
  registerStage({ key: "home", Component: HomePlace, blueprint: "none" });
  registerStage({ key: "projects", Component: withProto("projects", ProjectsPlace), blueprint: "none" });
  registerStage({ key: "many", Component: ManyPlace, blueprint: "none" });
  registerStage({ key: "project", Component: ProjectPlace, blueprint: "none" });
  registerStage({ key: "athena", Component: AthenaPlace, blueprint: "none", open: true });
  registerStage({ key: "monitoring", Component: MonitoringPlace, blueprint: "none", open: true });
  registerStage({ key: "devices", Component: DevicesPlace, blueprint: "none", open: true });
  registerStage({ key: "lab", Component: LabPlace, blueprint: "none" });
}
