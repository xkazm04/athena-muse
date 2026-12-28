// Which processor a Windows program is for, read from its own header: a file's name and the folder it came in are
// claims, and only the bytes are true.

import { openSync, readSync, closeSync, fstatSync } from "node:fs";
import { join } from "node:path";
import { filesIn } from "./cells.mjs";

const MACHINES = { 0x8664: "x64", 0xaa64: "arm64", 0x14c: "x86" };
const PROGRAMS = /\.(exe|dll|pyd)$/i;

/** "x64", "arm64", "x86" or another number; throws when the file is no Windows program that can be read. */
export function machineOf(file) {
  const fd = openSync(file, "r");
  try {
    const head = Buffer.alloc(64);
    if (readSync(fd, head, 0, 64, 0) < 64 || head.toString("latin1", 0, 2) !== "MZ") throw new Error("it does not begin as a program");
    const at = head.readUInt32LE(0x3c);
    const pe = Buffer.alloc(6);
    if (at > fstatSync(fd).size - 6 || readSync(fd, pe, 0, 6, at) < 6 || pe.toString("latin1", 0, 4) !== "PE\0\0") throw new Error("it has no program header");
    const machine = pe.readUInt16LE(4);
    return MACHINES[machine] ?? `machine 0x${machine.toString(16)}`;
  } finally {
    closeSync(fd);
  }
}

const isProgram = (file) => {
  const fd = openSync(file, "r");
  try {
    const two = Buffer.alloc(2);
    return readSync(fd, two, 0, 2, 0) === 2 && two.toString("latin1") === "MZ";
  } finally {
    closeSync(fd);
  }
};

/** The machine of every program under `dir`, by its place: by its name's ending, and by its first bytes when it
 *  has another ending. `wrong` says in words what is not for `machine`, or could not be read. */
export function machinesIn(dir, machine) {
  const found = {};
  const wrong = [];
  for (const f of filesIn(dir)) {
    const file = join(dir, f);
    if (!PROGRAMS.test(f) && !isProgram(file)) continue;
    try {
      found[f] = machineOf(file);
      if (found[f] !== machine) wrong.push(`${f} is for ${found[f]}, not ${machine}`);
    } catch (e) {
      wrong.push(`${f} could not be read: ${e.message}`);
    }
  }
  return { found, wrong };
}
