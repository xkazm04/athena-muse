// The starting screen stands before the service has said which language the person reads and which light they
// chose, so the window keeps the last ones in its own storage, under the keys Lumen's preferences already use.

import { useEffect, useLayoutEffect } from "react";
import type { Look } from "../../lib/contract";
import { keepShelf, wears, whenSomebody } from "../athenas/shelf";
import { localKey } from "../../lib/local";
import { applyLocale, isLocale, setLocale } from "../locale/t";
import { keepHer, keepLight, PREF_KEYS, readLocalPrefs } from "../prefs";

export function useKeptLocale(fromSettings: unknown): void {
  useLayoutEffect(() => {
    const kept = readLocalPrefs().locale;
    if (!kept) return;
    setLocale(kept);
    applyLocale(kept);
  }, []);

  useLayoutEffect(() => {
    if (!isLocale(fromSettings)) return;
    try {
      window.localStorage.setItem(localKey(PREF_KEYS.locale), fromSettings);
    } catch {
      // storage blocked: the next start is in English until the service answers
    }
  }, [fromSettings]);
}

/** Ms the window has for itself after it opened before anything is made for the row of her forms. */
const FILMS_AFTER_MS = 8000;

/** Whichever way it was chosen: here, in the first meeting, or in another window. */
export function useKeptLook(look: Look | undefined): void {
  const palette = look?.palette;
  const by = look?.light_by;
  const form = look?.form;
  const accent = look?.accent ?? "own";
  useLayoutEffect(() => {
    if (palette && by) keepLight(palette, by);
  }, [palette, by]);
  useLayoutEffect(() => {
    if (form) keepHer(form, accent);
  }, [form, accent]);
  // who there is beside the fourteen is asked for once the service is there, and the one who is worn is kept ready for
  // the first picture of the next start
  useEffect(() => {
    if (form) wears(form);
  }, [form]);
  const there = look !== undefined;
  useEffect(() => {
    if (!there) return;
    const done = [keepShelf()];
    let gone = false;
    // her films are made when nobody needs the window (athenas/films.ts), and only when there is anybody to film
    const films = () => void import("../athenas/films").then((m) => gone || done.push(m.makeFilms())).catch(() => undefined);
    const soon = setTimeout(() => done.push(whenSomebody(films)), FILMS_AFTER_MS);
    return () => {
      gone = true;
      clearTimeout(soon);
      for (const end of done) end();
    };
  }, [there]);
}
