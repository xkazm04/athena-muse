// The places (ADR 0099): home, every project, a project's own page, memory, her book, the chores and Think
// lab. A place owns the stage like a phase does; none has a blueprint of its own.

import { HomePlace } from "../home/Home";
import { LabPlace } from "../lab/LabPlace";
import { registerStage } from "../shell/registry";
import { BookPlace } from "./Book";
import { ChoresPlace } from "./Chores";
import { MemoryPlace } from "./Memory";
import { ProjectPlace } from "./project/ProjectPlace";
import { ProjectsPlace } from "./Projects";
import "./places.css";

export function registerPlaces(): void {
  registerStage({ key: "home", Component: HomePlace, blueprint: "none" });
  registerStage({ key: "projects", Component: ProjectsPlace, blueprint: "none" });
  registerStage({ key: "project", Component: ProjectPlace, blueprint: "none" });
  registerStage({ key: "memory", Component: MemoryPlace, blueprint: "none" });
  registerStage({ key: "book", Component: BookPlace, blueprint: "none" });
  registerStage({ key: "chores", Component: ChoresPlace, blueprint: "none" });
  registerStage({ key: "lab", Component: LabPlace, blueprint: "none" });
}
