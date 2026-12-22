// The files people hand each other (ADR 0066): an invitation and a bundle are the same JSON file, the
// daemon's `athena-people-bundle` (src/athena/people/bundle.py), so a file made here reads in the command
// line and the other way round. A bundle crosses the loopback as base64url without padding, the wire's form.

import { BUNDLE_MAX_BYTES, type Envelope } from "../../../lib/contract";

export const BUNDLE_KIND = "athena-people-bundle";

/** An invitation as the file the command line writes: a bundle holding the one envelope. */
export function invitationFile(envelope: Envelope): string {
  return JSON.stringify({ kind: BUNDLE_KIND, v: envelope.v, envelopes: [envelope] });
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

/** What a chosen file is, as the command line reads it: invitations to keep as offers, a bundle, or neither. */
export type FileRead = { kind: "invites"; envelopes: Envelope[] } | { kind: "bundle"; b64: string } | { kind: "tooLarge" } | { kind: "notFile" };

export function readPeopleFile(bytes: Uint8Array): FileRead {
  if (bytes.length > BUNDLE_MAX_BYTES) return { kind: "tooLarge" };
  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { kind: "notFile" };
  }
  if (!isObj(doc)) return { kind: "notFile" };
  if (doc.kind !== BUNDLE_KIND && doc.type === "invite") return { kind: "invites", envelopes: [doc as unknown as Envelope] };
  if (doc.kind !== BUNDLE_KIND || !Array.isArray(doc.envelopes)) return { kind: "notFile" };
  const all = doc.envelopes as unknown[];
  if (all.length > 0 && all.every((e) => isObj(e) && e.type === "invite")) return { kind: "invites", envelopes: all as Envelope[] };
  return { kind: "bundle", b64: toB64url(bytes) };
}
