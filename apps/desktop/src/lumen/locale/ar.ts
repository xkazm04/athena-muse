// Lumen's Arabic catalog (ADR 0089): a draft in Modern Standard Arabic for a native speaker to review
// before anyone outside the team sees it. One file per English file, joined here; a key left out reads
// the English (t.ts). `catalog.test.ts` holds every entry to a key English has and to its `{slots}`;
// `node apps/desktop/scripts/locale-missing.mjs` lists the keys Arabic does not have yet.

import { avatar } from "./ar.avatar";
import { character } from "./ar.character";
import { codes } from "./ar.codes";
import { once } from "./ar.once";
import { develop } from "./ar.develop";
import { figures } from "./ar.figures";
import { golden } from "./ar.golden";
import { journey } from "./ar.journey";
import { lab } from "./ar.lab";
import { consult } from "./ar.consult";
import { locale } from "./ar.locale";
import { meeting } from "./ar.meeting";
import { talk } from "./ar.talk";
import { partner } from "./ar.partner";
import { openwork } from "./ar.openwork";
import { setup } from "./ar.setup";
import { shell } from "./ar.shell";
import { places } from "./ar.places";
import { runs } from "./ar.runs";
import { settings } from "./ar.settings";
import { settingsDevices } from "./ar.settings.devices";
import { settingsPeople } from "./ar.settings.people";
import { standing } from "./ar.standing";
import { twins } from "./ar.twins";
import { use } from "./ar.use";
import { voice } from "./ar.voice";
import { threads } from "./ar.threads";
import { gaps } from "./ar.gaps";
import { decision } from "./ar.decision";
import { detail } from "./ar.detail";
import { overview } from "./ar.overview";
import { service } from "./ar.service";
import { home } from "./ar.home";
import { around } from "./ar.around";
// a page of her own (wave 1)
import { frame } from "./ar.frame";
import { bring } from "./ar.bring";
import { pages } from "./ar.pages";
import { say } from "./ar.say";
import { interview } from "./ar.interview";
import { fill } from "./ar.fill";
// the prototypes of the pages (lumen/proto)
import { proto } from "./ar.proto";
import { protoProjects } from "./ar.proto.projects";
import { protoBook } from "./ar.proto.book";
import { protoDevices } from "./ar.proto.devices";
import { protoMonitoring } from "./ar.proto.monitoring";
import { protoSettings } from "./ar.proto.settings";
import type { MessageKey } from "./en";
import type { ArEntry } from "./entry";

/** Each Arabic file, by the English file it mirrors (the catalog test and the missing-key list read it). */
export const AR_FILES = { shell, setup, journey, use, develop, voice, settings, settingsDevices, settingsPeople, twins, places, golden, locale, figures, standing, once, runs, openwork, threads, character, gaps, decision, detail, overview, service, lab, meeting, home, around, partner, codes, avatar,
  // a page of her own (wave 1)
  frame, bring, pages, say, interview, fill, consult, talk,
  // the prototypes of the pages
  proto, protoProjects, protoBook, protoDevices, protoMonitoring, protoSettings } as const;

export const ar: Partial<Record<MessageKey, ArEntry>> = {
  ...shell,
  ...setup,
  ...journey,
  ...use,
  ...develop,
  ...voice,
  ...settings,
  ...settingsDevices,
  ...settingsPeople,
  ...twins,
  ...places,
  ...golden,
  ...locale,
  ...figures,
  ...once,
  ...openwork,
  ...runs,
  ...standing,
  ...threads,
  ...character,
  ...gaps,
  ...decision,
  ...detail,
  ...overview,
  ...service,
  ...lab, ...consult,
  ...meeting,
  ...talk,
  ...partner,
  ...avatar,
  ...home,
  ...proto,
  ...protoProjects,
  ...protoBook,
  ...protoDevices,
  ...protoMonitoring,
  ...protoSettings,
  ...around,
  ...codes,
  // a page of her own (wave 1)
  ...frame,
  ...bring,
  ...pages,
  ...say,
  ...interview,
  ...fill,
};
