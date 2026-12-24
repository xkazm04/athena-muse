// A number and its unit, a currency and its amount, a day and its month never split across lines where the
// window lays out her words or the person's (UI night: the flat's title broke "54 / m²").
import { describe, expect, it } from "vitest";
import { heldTogether } from "./format";

const NB = "\u00a0";

describe("heldTogether", () => {
  it("joins a number to its unit", () => {
    expect(heldTogether("2+kk, 54 m², Prague 7")).toBe(`2+kk, 54${NB}m², Prague 7`);
    expect(heldTogether("1.2 kg of chicken and 250 ml of cream")).toBe(`1.2${NB}kg of chicken and 250${NB}ml of cream`);
    expect(heldTogether("up 12 % on 3 km")).toBe(`up 12${NB}% on 3${NB}km`);
  });

  it("joins a currency to its amount, on either side", () => {
    expect(heldTogether("about CZK 11,100,000 or € 90")).toBe(`about CZK${NB}11,100,000 or €${NB}90`);
    expect(heldTogether("for 9 200 000 Kč and 18,000 EUR")).toBe(`for 9 200 000${NB}Kč and 18,000${NB}EUR`);
  });

  it("joins a day to its month, either way round", () => {
    expect(heldTogether("married on 12 September with 90 guests")).toBe(`married on 12${NB}September with 90 guests`);
    expect(heldTogether("before Apr 20, then Dec 24")).toBe(`before Apr${NB}20, then Dec${NB}24`);
  });

  it("leaves other words and a number with no unit as they are", () => {
    const plain = "Plan two weeks in Japan for our two kids, aged 7 and 10.";
    expect(heldTogether(plain)).toBe(plain);
    expect(heldTogether("Prague 7, 4th floor")).toBe("Prague 7, 4th floor");
    expect(heldTogether("a mile in 1 minute")).toBe("a mile in 1 minute"); // "m" inside a word is no unit
  });
});
