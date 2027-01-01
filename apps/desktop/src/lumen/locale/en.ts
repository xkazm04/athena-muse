// Lumen's English catalog: every word Lumen shows. Another locale's catalog may leave a key out and reads
// this one. Each wave 1 track keeps its words in its own file so parallel work never edits one list; a
// key prefixed with the track's name ("setup.", "journey.", ...) belongs to that file.

import { athenas } from "./en.athenas";
import { avatar } from "./en.avatar";
import { character } from "./en.character";
import { codes } from "./en.codes";
import { once } from "./en.once";
import { develop } from "./en.develop";
import { figures } from "./en.figures";
import { golden } from "./en.golden";
import { journey } from "./en.journey";
import { settings } from "./en.settings";
import { settingsAsk } from "./en.settings.ask";
import { settingsDevices } from "./en.settings.devices";
import { settingsPeople } from "./en.settings.people";
import { places } from "./en.places";
import { athena } from "./en.athena";
import { runs } from "./en.runs";
import { lab } from "./en.lab";
import { consult } from "./en.consult";
import { making } from "./en.making";
import { locale } from "./en.locale";
import { meeting } from "./en.meeting";
import { talk } from "./en.talk";
import { partner } from "./en.partner";
import { openwork } from "./en.openwork";
import { both } from "./en.both";
import { renewal } from "./en.renewal";
import { swarm } from "./en.swarm";
import { setup } from "./en.setup";
import { shell } from "./en.shell";
import { use } from "./en.use";
import { standing } from "./en.standing";
import { twins } from "./en.twins";
import { voice } from "./en.voice";
import { threads } from "./en.threads";
import { gaps } from "./en.gaps";
import { decision } from "./en.decision";
import { detail } from "./en.detail";
import { overview } from "./en.overview";
import { service } from "./en.service";
import { home } from "./en.home";
import { around } from "./en.around";
// a page of her own (wave 1)
import { frame } from "./en.frame";
import { bring } from "./en.bring";
import { front } from "./en.front";
import { many } from "./en.many";
import { pages } from "./en.pages";
import { say } from "./en.say";
import { interview } from "./en.interview";
import { fill } from "./en.fill";
import { monitoring } from "./en.monitoring";
import { devices } from "./en.devices";
import { portfolio } from "./en.portfolio";
import { trial } from "./en.trial";
import { notices } from "./en.notices";
import { sent } from "./en.sent";
import { small } from "./en.small";
import { keeps } from "./en.keeps";
import { keys } from "./en.keys";

export const en = { ...shell, ...setup, ...journey, ...use, ...develop, ...voice, ...settings, ...settingsAsk, ...settingsDevices, ...settingsPeople, ...twins, ...places, ...athena, ...golden, ...locale, ...figures, ...standing, ...once, ...runs, ...openwork, ...swarm, ...threads, ...character, ...gaps, ...decision, ...detail, ...overview, ...service, ...lab, ...meeting, ...home, ...around, ...partner, ...codes, ...avatar, ...athenas, ...making,
  // a page of her own (wave 1)
  ...frame, ...front, ...bring, ...pages, ...say, ...interview, ...fill, ...consult, ...talk, ...monitoring, ...devices, ...many,
  ...portfolio, ...trial, ...both, ...renewal, ...sent, ...notices, ...keys, ...small, ...keeps } as const;

export type MessageKey = keyof typeof en;
