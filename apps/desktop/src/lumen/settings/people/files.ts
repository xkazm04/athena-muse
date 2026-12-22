// The files people hand each other (ADR 0066, ADR 0070), as the daemon and its command line write them
// (src/athena/people/parcel.py), so a file made here reads there and the other way round. An invitation is
// the signed envelope as plain JSON. A bundle is binary: a magic line, then parcels sealed to their readers,
// which only the daemon opens. It crosses the loopback as base64url without padding, the wire's form.

import { BUNDLE_MAX_BYTES, type Envelope } from "../../../lib/contract";

/** How a bundle file begins, whatever its version: the daemon says when it cannot read one. */
export const BUNDLE_MAGIC = "ATHENA-PEOPLE ";

/** An invitation as the file the command line writes: the one envelope. */
export function invitationFile(envelope: Envelope): string {
  return `${JSON.stringify(envelope)}\n`;
}

export function toB64url(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(text: string): Uint8Array {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function readBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") return new Uint8Array(await file.arrayBuffer());
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(file);
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What a chosen file is, as the command line reads it: an invitation to keep as an offer, a bundle, or neither. */
export type FileRead = { kind: "invite"; envelope: Envelope } | { kind: "bundle"; b64: string } | { kind: "tooLarge" } | { kind: "notFile" };

export function readPeopleFile(bytes: Uint8Array): FileRead {
  if (bytes.length > BUNDLE_MAX_BYTES) return { kind: "tooLarge" };
  if (new TextDecoder().decode(bytes.subarray(0, BUNDLE_MAGIC.length)) === BUNDLE_MAGIC) return { kind: "bundle", b64: toB64url(bytes) };
  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { kind: "notFile" };
  }
  return isObj(doc) && doc.type === "invite" ? { kind: "invite", envelope: doc as unknown as Envelope } : { kind: "notFile" };
}
