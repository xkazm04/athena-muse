// What was told once on this computer and is not told by itself again, by name.

const MAX = 40;

export const kept = (name: string): string[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(name) ?? "[]");
    return Array.isArray(all) ? all.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
export const keep = (name: string, all: string[]) => {
  try {
    localStorage.setItem(name, JSON.stringify(all.slice(-MAX)));
  } catch {
    // it is said once more the next time
  }
};

const TOLD = "athena.pages.unfolded";
export const wasTold = (id: string): boolean => kept(TOLD).includes(id);
export const keepTold = (id: string): void => {
  if (!wasTold(id)) keep(TOLD, [...kept(TOLD), id]);
};
