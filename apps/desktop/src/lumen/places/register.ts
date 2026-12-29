// The places (ADR 0099): home, every project, a project's own page, memory, her book and Think
// lab. A place owns the stage like a phase does; none has a blueprint of its own.

import { HomePlace } from "../home/Home";
import { LabPlace } from "../lab/LabPlace";
import { withProto } from "../proto/Switch";
import { registerStage } from "../shell/registry";
import { BookPlace } from "./Book";
import { DevicesPlace } from "./devices/DevicesPlace";
import { MemoryPlace } from "./Memory";
import { MonitoringPlace } from "./monitoring/Page";
import { ProjectPlace } from "./project/ProjectPlace";
import { ProjectsPlace } from "./Projects";
import "./places.css";

export function registerPlaces(): void {
  registerStage({ key: "home", Component: HomePlace, blueprint: "none" });
  registerStage({ key: "projects", Component: withProto("projects", ProjectsPlace), blueprint: "none" });
  registerStage({ key: "project", Component: ProjectPlace, blueprint: "none" });
  registerStage({ key: "memory", Component: MemoryPlace, blueprint: "none" });
  registerStage({ key: "book", Component: withProto("book", BookPlace), blueprint: "none" });
  registerStage({ key: "monitoring", Component: MonitoringPlace, blueprint: "none", open: true });
  registerStage({ key: "devices", Component: DevicesPlace, blueprint: "none", open: true });
  registerStage({ key: "lab", Component: LabPlace, blueprint: "none" });
}
