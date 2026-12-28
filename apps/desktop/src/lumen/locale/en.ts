// Lumen's English catalog: every word Lumen shows. Another locale's catalog may leave a key out and reads
// this one. Each wave 1 track keeps its words in its own file so parallel work never edits one list; a
// key prefixed with the track's name ("setup.", "journey.", ...) belongs to that file.

import { avatar } from "./en.avatar";
import { character } from "./en.character";
import { codes } from "./en.codes";
import { once } from "./en.once";
import { develop } from "./en.develop";
import { figures } from "./en.figures";
import { golden } from "./en.golden";
import { journey } from "./en.journey";
import { settings } from "./en.settings";
import { settingsDevices } from "./en.settings.devices";
import { settingsPeople } from "./en.settings.people";
import { places } from "./en.places";
import { runs } from "./en.runs";
import { lab } from "./en.lab";
import { consult } from "./en.consult";
import { locale } from "./en.locale";
import { meeting } from "./en.meeting";
import { partner } from "./en.partner";
import { openwork } from "./en.openwork";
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

export const en = { ...shell, ...setup, ...journey, ...use, ...develop, ...voice, ...settings, ...settingsDevices, ...settingsPeople, ...twins, ...places, ...golden, ...locale, ...figures, ...standing, ...once, ...runs, ...openwork, ...threads, ...character, ...gaps, ...decision, ...detail, ...overview, ...service, ...lab, ...consult, ...meeting, ...home, ...around, ...partner, ...codes, ...avatar } as const;

export type MessageKey = keyof typeof en;
/** One English entry: plain words, or a form per plural category with "other" always. */
export type Entry = string | { one?: string; other: string };
