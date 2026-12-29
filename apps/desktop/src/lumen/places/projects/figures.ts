// The figures of the sky (ADR NEXT-sp): two dozen everyday things as constellations are drawn, a few lines with stars at
// their joints, and the breath of the thing itself, which is seen when one is pointed at. Pure data on a field of 120 by
// 100. The first joints are the ones that carry the figure: they get their stars first.

import { ringsOf, type Spot } from "./shape";

export const FIELD = { w: 120, h: 100 } as const;

interface Figure {
  /** Its joints, "x,y" each. */
  joints: string;
  /** Lines from joint to joint, by their number; a comma begins another line. */
  lines: string;
  /** The thing itself, as a path. */
  breath: string;
  /** Beginnings of everyday words that mean it, in the languages of the app. */
  words: string;
}

const FIGURES = {
  house: {
    joints: "60,8 14,46 106,46 26,94 94,94 50,64 70,64 86,8 26,56 94,56 50,94 70,94",
    lines: "0 1 8 3 10 5 6 11 4 9 2 0, 2 7",
    breath: "M60 8 8 51 14 57 24 49V94H50V66Q60 56 70 66V94H96V49L106 57 112 51 94 36V10H82V26Z",
    words: "home house flat household apartment room kitchen living moving بيت منزل دار شقة سكن مطبخ",
  },
  leaf: {
    joints: "14,94 108,8 30,46 84,66 68,14 104,42 46,66 76,36 52,86",
    lines: "0 6 7 1 4 2 0 8 3 5 1, 6 2, 7 3",
    breath: "M14 94C12 40 44 6 108 8C114 62 84 100 34 84C54 60 72 42 90 26C66 40 40 60 14 94Z",
    words: "garden plant nature green balcony allotment environment حديقة زرع نبات طبيعة",
  },
  ship: {
    joints: "60,4 8,68 112,68 60,58 90,94 30,94 102,54 20,54 60,68",
    lines: "0 3 6 0 7 3 8, 1 8 2 4 5 1",
    breath: "M58 2V58H18Q46 38 58 2ZM63 4Q74 40 106 56H63ZM6 66H114Q108 88 92 96H28Q12 88 6 66Z",
    words: "travel trip journey voyage holiday vacation abroad sail boat سفر رحل سياحة إجازة",
  },
  book: {
    joints: "60,22 60,92 8,14 112,14 8,80 112,80 34,10 86,10 34,78 86,78",
    lines: "0 6 2 4 8 1 9 5 3 7 0 1",
    breath: "M60 22Q36 4 8 14V82Q36 72 60 92Q84 72 112 82V14Q84 4 60 22ZM60 22V92",
    words: "book read literature library poem novel كتاب كتب قراءة أدب مكتبة",
  },
  lyre: {
    joints: "18,6 102,6 60,94 30,74 90,74 32,34 88,34 50,26 70,26 52,78 68,78",
    lines: "0 5 3 2 4 6 1, 5 7 8 6, 7 9 10 8",
    breath: "M18 4C38 14 14 40 22 62C28 80 42 90 60 96C78 90 92 80 98 62C106 40 82 14 102 4C88 6 80 18 86 34C94 58 78 74 60 80C42 74 26 58 34 34C40 18 32 6 18 4ZM32 26H88M50 26 53 78M60 26V80M70 26 67 78",
    words: "music song sing choir concert instrument band موسيقى غناء كورال جوقة",
  },
  scales: {
    joints: "60,6 14,24 106,24 60,90 2,66 118,66 28,66 92,66 36,94 84,94",
    lines: "1 0 2, 0 3, 8 3 9, 1 4 6 1, 2 7 5 2",
    breath: "M60 6V88M14 24 60 14 106 24M14 24 0 64H30ZM106 24 90 64H120ZM0 64Q14 84 30 64ZM90 64Q106 84 120 64ZM34 96Q60 78 86 96Z",
    words: "money finance tax bank budget insurance bill saving invest legal law مال مالية ضرائب بنك ميزانية تأمين قانون",
  },
  heart: {
    joints: "60,94 60,28 12,26 108,26 34,6 86,6 18,56 102,56 38,76 82,76",
    lines: "1 4 2 6 8 0 9 7 3 5 1",
    breath: "M60 96C20 66 4 48 8 26C14 0 48 0 60 28C72 0 106 0 112 26C116 48 100 66 60 96Z",
    words: "health body medical doctor fitness wellbeing love صحة طب جسم رياضة",
  },
  tree: {
    joints: "60,96 60,60 60,6 18,38 102,38 60,32 38,12 82,12 6,58 114,58 34,54 86,54",
    lines: "0 1 5 2, 1 10 3 6, 10 8, 1 11 4 7, 11 9",
    breath: "M54 98V74C30 84 4 74 4 54C-4 38 12 24 24 26C28 4 48 0 60 4C72 0 92 4 96 26C108 24 124 38 116 54C116 74 90 84 66 74V98Z",
    words: "family parent child kid relative ancestor genealogy عائلة أسرة أهل أطفال",
  },
  tower: {
    joints: "60,2 34,96 86,96 32,38 88,38 42,44 78,44 60,30 60,72 60,96",
    lines: "0 3 5 1 9 2 6 4 0, 3 7 4, 8 9",
    breath: "M60 0 28 38H36V96H52V76Q60 66 68 76V96H84V38H92ZM60 44A8 8 0 1 0 60 60A8 8 0 1 0 60 44Z",
    words: "town city community council neighbo civic village politic public مدينة بلدة مجتمع حي قرية",
  },
  owl: {
    joints: "60,26 30,6 90,6 60,94 18,54 102,54 44,36 76,36 60,48 32,84 88,84",
    lines: "1 0 2 5 10 3 9 4 1, 0 6 8 7 0",
    breath: "M28 4Q44 12 60 12Q76 12 92 4Q90 20 98 34C112 62 96 94 60 96C24 94 8 62 22 34Q30 20 28 4ZM44 24A13 13 0 1 0 44 50A13 13 0 1 0 44 24ZM76 24A13 13 0 1 0 76 50A13 13 0 1 0 76 24ZM55 46 60 58 65 46Z",
    words: "study learn school universit research science course language education thesis دراسة تعلم مدرسة جامعة بحث لغة",
  },
  hammer: {
    joints: "14,16 78,8 24,94 86,40 14,42 106,32 48,42 58,10 40,94",
    lines: "0 7 1 5 3 6 4 0, 7 6 8 2 4",
    breath: "M10 12H78Q104 12 112 38Q96 28 82 40H56L46 96H22L34 40H10Z",
    words: "work job business office client career company project عمل وظيفة شغل مكتب شركة",
  },
  scissors: {
    joints: "60,46 20,2 100,2 32,70 88,70 18,90 102,90 40,94 80,94",
    lines: "1 0 4 6 8 4, 2 0 3 5 7 3",
    breath: "M18 0Q46 16 66 52L78 64A17 17 0 1 1 66 78L60 58 54 78A17 17 0 1 1 42 64L54 52Q74 16 102 0Q90 26 66 48",
    words: "making craft sew handmade repair diy workshop art design صنع حرف خياطة أشغال فن تصميم",
  },
  bicycle: {
    joints: "24,70 96,70 44,28 82,22 54,72 24,48 4,72 26,94 96,48 116,72 94,94 72,10",
    lines: "0 2 4 0, 2 3 4, 11 3 1, 0 5, 5 6 7 0, 1 8 9 10 1",
    breath: "M24 48A23 23 0 1 0 24 94A23 23 0 1 0 24 48ZM96 48A23 23 0 1 0 96 94A23 23 0 1 0 96 48ZM24 70 44 30 82 24 54 72 24 70M44 30 54 72M36 24H54M96 70 80 10H68",
    words: "sport bike cycl run train hike outdoor رياضة دراجة جري",
  },
  key: {
    joints: "22,20 98,94 52,46 8,44 44,10 32,56 82,78 98,68 84,94 66,62",
    lines: "0 4 2 5 3 0, 2 9 6 1, 6 7, 1 8",
    breath: "M30 4A28 28 0 1 0 54 50L98 96 108 86 98 78 106 70 92 58 86 66 62 40A28 28 0 0 0 30 4ZM28 20A11 11 0 1 1 27 20Z",
    words: "security access account admin rent permit password مفتاح أمان حساب إدارة",
  },
  cup: {
    joints: "12,34 88,34 26,84 74,84 114,46 50,94 100,72 40,4 60,18 50,34",
    lines: "0 9 1 3 5 2 0, 1 4 6 3, 7 8 9",
    breath: "M10 34H90Q92 74 72 90Q50 100 28 90Q8 74 10 34ZM90 42Q116 36 114 56Q110 76 82 78M40 24Q30 14 40 4M60 24Q70 14 60 2",
    words: "food cook drink coffee meal recipe eat dinner طعام طبخ قهوة أكل وصفات",
  },
  bird: {
    joints: "60,44 4,10 116,10 60,94 34,28 86,28 44,58 76,58 46,94 74,94",
    lines: "1 4 0 5 2, 1 6 3, 2 7 3, 6 0 7, 6 8, 7 9",
    breath: "M60 38C48 22 26 8 2 6C14 34 34 52 50 58L40 98 60 80 80 98 70 58C86 52 106 34 118 6C94 8 72 22 60 38Z",
    words: "friend letter mail message news social post contact أصدقاء رسائل أخبار تواصل",
  },
  fish: {
    joints: "4,50 82,50 116,16 116,84 40,18 40,82 24,46 64,24 64,76",
    lines: "0 4 7 1 2 3 1 8 5 0, 6 4, 6 5",
    breath: "M2 50C22 14 60 10 86 46L118 12Q106 50 118 88L86 54C60 90 22 86 2 50ZM22 40A4 4 0 1 0 22 49A4 4 0 1 0 22 40Z",
    words: "sea water river lake swim aquari بحر ماء نهر سباحة",
  },
  mountains: {
    joints: "40,16 88,4 4,94 116,94 62,56 26,46 52,38 78,30 100,34",
    lines: "2 5 0 6 4 7 1 8 3 2, 5 6, 7 8",
    breath: "M2 96 40 12 62 54 88 2 118 96ZM28 40 36 46 42 38 50 46 53 36M77 24 84 34 90 26 98 36",
    words: "mountain climb adventure expedition ski جبل جبال تسلق مغامرة",
  },
  crown: {
    joints: "60,8 8,26 112,26 24,90 96,90 36,58 84,58 60,90",
    lines: "3 1 5 0 6 2 4 7 3",
    breath: "M22 92 6 24 36 56 60 6 84 56 114 24 98 92ZM24 80H96",
    words: "game play chess competition award club hobby لعب ألعاب شطرنج مسابقة هواي",
  },
  bell: {
    joints: "60,4 60,96 14,80 106,80 34,30 86,30 28,58 92,58 60,80",
    lines: "0 4 6 2 8 3 7 5 0, 8 1",
    breath: "M54 10A6 6 0 1 1 66 10C90 14 92 40 94 58Q96 72 110 80H10Q24 72 26 58C28 40 30 14 54 10ZM48 84A12 12 0 0 0 72 84Z",
    words: "event party celebration wedding festival birthday ceremony مناسبة حفل عرس عيد",
  },
  anchor: {
    joints: "60,28 60,94 10,58 110,58 60,6 38,40 82,40 24,82 96,82 60,40",
    lines: "4 0 9 1, 5 9 6, 2 7 1 8 3",
    breath: "M60 4A12 12 0 1 0 60 28A12 12 0 1 0 60 4ZM56 28V36H36V46H56V84Q32 82 24 66L32 62 8 50 6 78 14 72Q30 96 60 98Q90 96 106 72L114 78 112 50 88 62 96 66Q88 82 64 84V46H84V36H64V28Z",
    words: "plan base routine long-term safety خطة أساس روتين",
  },
  bulb: {
    joints: "60,4 60,96 20,36 100,36 46,72 74,72 32,12 88,12 48,46 72,46 60,58",
    lines: "0 6 2 4 1 5 3 7 0, 4 8 10 9 5",
    breath: "M60 2C24 2 6 34 28 58Q42 72 44 80H76Q78 72 92 58C114 34 96 2 60 2ZM46 86H74M50 94H70M48 46 60 58 72 46",
    words: "idea invention technology tech software code electronic digital فكرة أفكار تقنية تكنولوجيا برمجة",
  },
  kite: {
    joints: "84,2 48,20 108,42 56,64 38,78 20,72 8,94 76,32",
    lines: "0 1 3 2 0 7 3 4 5 6, 1 7 2",
    breath: "M86 0 46 18 54 66 112 44ZM86 0 54 66M46 18 112 44M54 66Q46 88 30 76Q16 66 6 96M34 70 44 82M18 74 24 84",
    words: "fun leisure weekend toy children free time dream wish ترفيه مرح عطلة حلم أحلام",
  },
  cat: {
    joints: "20,4 100,4 60,94 40,26 80,26 12,58 108,58 40,52 80,52 60,70 32,84 88,84",
    lines: "0 3 4 1 6 11 2 10 5 0, 7 9 8, 9 2",
    breath: "M18 2 44 22Q60 16 76 22L102 2Q112 26 110 54C108 84 84 96 60 96C36 96 12 84 10 54Q8 26 18 2ZM36 44A7 8 0 1 0 36 60A7 8 0 1 0 36 44ZM84 44A7 8 0 1 0 84 60A7 8 0 1 0 84 44ZM54 66H66L60 73Z",
    words: "animal pet cat dog vet حيوان قط كلب",
  },
} satisfies Record<string, Figure>;

export type FigureName = keyof typeof FIGURES;
export const FIGURE_NAMES = Object.keys(FIGURES) as FigureName[];
export const isFigure = (x: unknown): x is FigureName => typeof x === "string" && x in FIGURES;

export type Point = readonly [x: number, y: number];
export interface Drawn {
  /** On a field of 1 by 1. */
  joints: readonly Point[];
  /** From joint to joint, the longest first. */
  edges: readonly (readonly [number, number])[];
  /** Its lines on FIELD, and the thing itself. */
  path: string;
  breath: string;
  /** The outline of the thing, on a field of 1 by 1. */
  rings: readonly (readonly Spot[])[];
}

function drawn({ joints, lines, breath }: Figure): Drawn {
  const at = joints.split(" ").map((p) => p.split(",").map(Number) as unknown as Point);
  const ways = lines.split(",").map((l) => l.trim().split(" ").map(Number));
  const far = ([a, b]: readonly [number, number]) => Math.hypot(at[a]![0] - at[b]![0], at[a]![1] - at[b]![1]);
  return {
    joints: at.map(([x, y]) => [x / FIELD.w, y / FIELD.h]),
    edges: ways.flatMap((w) => w.slice(1).map((to, i) => [w[i]!, to] as const)).sort((a, b) => far(b) - far(a)),
    path: ways.map((w) => `M${w.map((i) => at[i]!.join(" ")).join("L")}`).join(""),
    breath,
    rings: ringsOf(breath).map((ring) => ring.map(([x, y]): Spot => [x / FIELD.w, y / FIELD.h])),
  };
}
const DRAWN = Object.fromEntries(FIGURE_NAMES.map((n) => [n, drawn(FIGURES[n])])) as Record<FigureName, Drawn>;
export const figureOf = (name: FigureName): Drawn => DRAWN[name];

const WORDS = FIGURE_NAMES.map((name) => [name, FIGURES[name].words.split(" ")] as const);
/** Arabic writes "and", "the" and both in front of a word. */
const FRONT = /^(وال|ال|و)(?=.{2})/u;
/** The figure an everyday word means, in English and Arabic; null for any other name. */
export function meant(kind: string): FigureName | null {
  for (const word of kind.toLowerCase().split(/[^\p{L}\p{M}]+/u)) {
    if (!word) continue;
    const bare = word.replace(FRONT, "");
    const found = WORDS.find(([, all]) => all.some((w) => (w.length < 4 ? bare === w || bare === `${w}s` : bare.startsWith(w))));
    if (found) return found[0];
  }
  return null;
}

/** Where `n` stars stand in a figure: at its joints as long as there are some, then along its lines, the longest first and
 *  each line in halves, thirds and so on. A star keeps its place when others come after it. */
export function starsIn({ joints, edges }: Pick<Drawn, "joints" | "edges">, n: number): Point[] {
  const out: Point[] = joints.slice(0, n);
  for (let cut = 2; out.length < n; cut++) {
    for (let i = 1; i < cut && out.length < n; i++) {
      if (cut > 2 && gcd(i, cut) > 1) continue; // a star stands there already
      for (const [a, b] of edges) {
        if (out.length >= n) break;
        const [[ax, ay], [bx, by], t] = [joints[a]!, joints[b]!, i / cut];
        out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      }
    }
  }
  return out;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
