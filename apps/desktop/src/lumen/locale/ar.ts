// Lumen's Arabic catalog (ADR 0089): a draft in Modern Standard Arabic for a native speaker to review
// before anyone outside the team sees it. One file per English file, joined here; a key left out reads
// the English (t.ts). `catalog.test.ts` holds every entry to a key English has and to its `{slots}`;
// `node apps/desktop/scripts/locale-missing.mjs` lists the keys Arabic does not have yet.

import { athenas } from "./ar.athenas";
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
import { both } from "./ar.both";
import { renewal } from "./ar.renewal";
import { swarm } from "./ar.swarm";
import { setup } from "./ar.setup";
import { shell } from "./ar.shell";
import { places } from "./ar.places";
import { athena } from "./ar.athena";
import { runs } from "./ar.runs";
import { settings } from "./ar.settings";
import { settingsAsk } from "./ar.settings.ask";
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
import { front } from "./ar.front";
import { many } from "./ar.many";
import { pages } from "./ar.pages";
import { say } from "./ar.say";
import { interview } from "./ar.interview";
import { fill } from "./ar.fill";
import { monitoring } from "./ar.monitoring";
import { devices } from "./ar.devices";
import { portfolio } from "./ar.portfolio";
import { making } from "./ar.making";
import { trial } from "./ar.trial";
import { notices } from "./ar.notices";
import { sent } from "./ar.sent";
import { small } from "./ar.small";
import { keeps } from "./ar.keeps";
import { keys } from "./ar.keys";
import type { MessageKey } from "./en";
import type { ArEntry } from "./entry";

/** Each Arabic file, by the English file it mirrors (the catalog test and the missing-key list read it). */
export const AR_FILES = { shell, setup, journey, use, develop, voice, settings, settingsAsk, settingsDevices, settingsPeople, twins, places, athena, golden, locale, figures, standing, once, runs, openwork, swarm, threads, character, gaps, decision, detail, overview, service, lab, meeting, home, around, partner, codes, avatar, athenas, making,
  // a page of her own (wave 1)
  frame, front, bring, pages, say, interview, fill, consult, talk, monitoring, devices, many,
  portfolio, trial, both, renewal, sent, notices, keys, small, keeps } as const;

export const ar: Partial<Record<MessageKey, ArEntry>> = {
  ...shell,
  ...setup,
  ...journey,
  ...use,
  ...develop,
  ...voice,
  ...settings,
  ...settingsAsk,
  ...settingsDevices,
  ...settingsPeople,
  ...twins,
  ...places,
  ...athena,
  ...golden,
  ...locale,
  ...figures,
  ...once,
  ...openwork,
  ...swarm,
  ...both,
  ...renewal,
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
  ...athenas,
  ...avatar,
  ...monitoring,
  ...home,
  ...devices,
  ...portfolio,
  ...around,
  ...sent,
  ...small,
  ...notices,
  ...keeps,
  ...making,
  ...trial,
  ...keys,
  ...codes,
  // a page of her own (wave 1)
  ...frame,
  ...front,
  ...bring,
  ...many,
  ...pages,
  ...say,
  ...interview,
  ...fill,
};
