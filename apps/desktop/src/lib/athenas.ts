// Athenas beside the fourteen, the catalogue, the recipes and an Athena being made (ADR 0192). A making's `id`
// is its project; every change answers the whole making.

import {
  ROUTES,
  type AthenaCard,
  type AthenaOffer,
  type AthenaSend,
  type AthenaShelf,
  type Catalogue,
  type Making,
  type MakingChooseBody,
  type MakingDayBody,
  type MakingDrawBody,
  type MakingFinishBody,
  type MakingKeepBody,
  type MakingLookedBody,
  type MakingNew,
  type MakingSayBody,
  type RecipeList,
} from "./contract";
import { path } from "./api";
import { request, requestBlob } from "./daemon";

const PACKAGE = "application/zip";

export const athenas = () => request<AthenaShelf>("GET", ROUTES.athenas);
/** One file of a package: `manifest.json`, `look.webp`, `film-night.webp`, or a file its `code` names. */
export const athenaFile = (id: string, file: string, signal?: AbortSignal) =>
  requestBlob("GET", path(ROUTES.athena_file, { id, file }), undefined, signal);
/** The film this window made of her for one light. */
export const keepFilm = (id: string, light: "night" | "dusk" | "day", film: Blob) =>
  request<AthenaCard>("PUT", path(ROUTES.athena_film, { id, light }), film);
export const removeAthena = (id: string) => request<AthenaShelf>("DELETE", path(ROUTES.athena, { id }));
export const restoreAthena = (id: string) => request<AthenaShelf>("POST", path(ROUTES.athena_restore, { id }));
/** Her package as a file for somebody one knows. */
export const athenaPackage = (id: string) => requestBlob("GET", path(ROUTES.athena_package, { id }));
/** Writes the file and answers where it is and which form asks for it. Nothing is sent. */
export const sendAthena = (id: string) => request<AthenaSend>("POST", path(ROUTES.athena_send, { id }));
/** Reads and checks a file. Nothing is installed before `takeOffer`. */
export const openAthena = (file: Blob) =>
  request<AthenaOffer>("POST", ROUTES.athena_open, new Blob([file], { type: PACKAGE }));
export const takeOffer = (offer: string) => request<AthenaCard>("POST", path(ROUTES.athena_take, { offer }));

/** Reads the catalogue from its address: only when the person opened it. */
export const catalogue = () => request<Catalogue>("GET", ROUTES.catalogue);
export const offerOf = (id: string) => request<AthenaOffer>("POST", path(ROUTES.catalogue_offer, { id }));
export const cataloguePicture = (id: string, signal?: AbortSignal) =>
  requestBlob("GET", path(ROUTES.catalogue_picture, { id }), undefined, signal);

/** What can be made, and who would draw for one that begins now. */
export const recipes = () => request<RecipeList>("GET", ROUTES.recipes);
export const startMaking = (body: MakingNew) => request<Making>("POST", ROUTES.makings, body);
export const making = (id: string) => request<Making>("GET", path(ROUTES.making, { id }));
export const sayInMaking = (id: string, body: MakingSayBody) =>
  request<Making>("POST", path(ROUTES.making_say, { id }), body);
export const chooseInMaking = (id: string, body: MakingChooseBody) =>
  request<Making>("POST", path(ROUTES.making_choose, { id }), body);
/** Another round of pictures. */
export const drawInMaking = (id: string, body: MakingDrawBody = {}) =>
  request<Making>("POST", path(ROUTES.making_draw, { id }), body);
/** A picture the person brings; `as`: it is the second one of the picture that is kept. */
export const bringPicture = (id: string, picture: Blob, as?: "lids") =>
  request<Making>("POST", `${path(ROUTES.making_picture, { id })}${as ? `?as=${as}` : ""}`, picture);
export const lookedAt = (id: string, body: MakingLookedBody) =>
  request<Making>("POST", path(ROUTES.making_looked, { id }), body);
export const keepPicture = (id: string, body: MakingKeepBody) =>
  request<Making>("POST", path(ROUTES.making_keep, { id }), body);
/** She is alive: the package this window made of the picture that was kept. */
export const bringAlive = (id: string, made: Blob) =>
  request<Making>("POST", path(ROUTES.making_alive, { id }), new Blob([made], { type: PACKAGE }));
export const dayOfMaking = (id: string, body: MakingDayBody) =>
  request<Making>("POST", path(ROUTES.making_day, { id }), body);
export const finishMaking = (id: string, body: MakingFinishBody) =>
  request<Making>("POST", path(ROUTES.making_finish, { id }), body);
export const undoInMaking = (id: string) => request<Making>("POST", path(ROUTES.making_undo, { id }));
export const stopMaking = (id: string) => request<Making>("POST", path(ROUTES.making_stop, { id }));
