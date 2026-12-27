// Every step of the meeting, by its name (kept.ts has their order).

import type { Meet } from "../talk/meet";
import type { Steps } from "../talk/walk";
import { candour } from "./candour";
import { ears } from "./ears";
import { engine } from "./engine";
import { form } from "./form";
import { hear } from "./hear";
import { light } from "./light";
import { manner } from "./manner";
import { name } from "./name";
import { next } from "./next";
import { pace } from "./pace";
import { sign } from "./sign";
import { summary } from "./summary";
import { twin } from "./twin";
import { voice } from "./voice";
import { wish } from "./wish";

export const steps = (m: Meet): Steps => ({
  ears: ears(m),
  name: name(m),
  wish: wish(m),
  engine: engine(m),
  sign: sign(m),
  pace: pace(m),
  voice: voice(m),
  light: light(m),
  form: form(m),
  manner: manner(m),
  candour: candour(m),
  hear: hear(m),
  twin: twin(m),
  summary: summary(m),
  next: next(m),
});
