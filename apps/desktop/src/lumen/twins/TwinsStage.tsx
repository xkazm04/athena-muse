// The twins stage (`#twins`, `#twin/...`): a twin speaks for the person on the lines they gave it, so it
// stands on a stage of its own rather than a project's phase. It reads the address and draws the page it
// names; the daemon's events read again what is on screen.

import { useEffect } from "react";
import { useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import { unfocus } from "../shell/state";
import { DraftPage } from "./Draft";
import { EntryPage } from "./Entry";
import { MissionPage } from "./Mission";
import { Overview } from "./Overview";
import { NewTwin } from "./Setup";
import { loadConnections, onTwinsEvent } from "./store";
import { TwinPage } from "./Twin";
import { VoicePage } from "./Voice";
import "./twins.css";

export function TwinsStage() {
  const route = useMain((s) => s.route);
  useAppEvents(onTwinsEvent);
  useEffect(() => {
    void loadConnections();
  }, []);
  // Every twin page is one stage to the shell, so a page opened from another starts with nothing focused.
  const at = JSON.stringify(route);
  useEffect(() => unfocus(), [at]);
  switch (route.view) {
    case "twins":
      return <Overview />;
    case "twin":
      return route.id === null ? <NewTwin /> : <TwinPage key={route.id} id={route.id} />;
    case "twin_voice":
      return <VoicePage key={route.id} id={route.id} />;
    case "twin_entry":
      return <EntryPage key={route.id} id={route.id} />;
    case "twin_mission":
      return <MissionPage key={route.mission} id={route.id} mid={route.mission} />;
    case "twin_draft":
      return <DraftPage key={route.draft} id={route.id} draft={route.draft} />;
    default:
      return null;
  }
}
