// What a few words mean, and how long she waits after them. The numbers are those that were measured.

import { describe, expect, it } from "vitest";
import { type Pause, patience } from "./patience";
import { brokenOff, differentWords, endsInNod, goesOn, isComplete, joined, nods, saysName } from "./phrases";

const wait = (text: string, more: Partial<Pause> = {}) => patience({ text, whole: 0.95, sure: 0.9, since: 1500, ...more });

describe("how long she waits", () => {
  it("is shorter the more complete it sounded", () => {
    const text = "I would like to plan a trip.";
    expect([0.9, 0.6, 0.3, 0.1].map((whole) => wait(text, { whole }))).toEqual([380, 520, 950, 1500]);
  });

  it("is not decided before it was judged", () => {
    expect(wait("Yes.", { whole: null })).toBe(900);
  });

  it("is short after a whole answer, however it sounded", () => {
    expect(wait("Later.", { whole: 0.1 })).toBe(420);
    expect(wait("the first one", { whole: 0.1, counts: (t) => /first/.test(t) })).toBe(420);
    expect(wait("Yes,", { whole: 0.1 })).toBe(640); // "Yes, but" may follow
  });

  it("is long where something is missing, even when it sounded like an end", () => {
    expect(wait("My brother and I are going to.")).toBe(1300);
    expect(wait("I want to sell the flat,")).toBe(640); // only the scribe's comma, after a clear end
    expect(wait("I want to sell the flat,", { whole: 0.7 })).toBe(1300);
  });

  it("is longest for somebody who broke off, because they are thinking", () => {
    expect(wait("I want to sell the flat, and", { whole: 0.01 })).toBe(3200);
    expect(wait("Um, I think we should.", { whole: 0.13 })).toBe(3200);
  });

  it("is as long for an answer that stops at an \"and\"", () => {
    const counts = (text: string) => /short|yes/i.test(text);
    expect(wait("Keep it short and.", { whole: 0.02, counts })).toBe(3200);
    expect(wait("Yes, but.", { whole: 0.1, counts })).toBe(3200);
    expect(wait("Keep it short.", { whole: 0.1, counts })).toBe(420);
  });

  it("is not longer where nothing is missing", () => {
    expect(wait("Yes, I think we should.")).toBe(380);
    expect(wait("Yes, I think we should.", { whole: 0.4 })).toBe(950);
    expect(wait("Show me more.", { whole: 0.1 })).toBe(850); // so few words always sound unfinished
    expect(wait("What do you need?", { whole: 0.1 })).toBe(850);
    expect(wait("Please send it to Will.", { whole: 0.1 })).toBe(1500);
  });

  it("is shorter for a few words and for a question, which sound unfinished to Smart Turn", () => {
    expect(wait("The blue one.", { whole: 0.1 })).toBe(850);
    expect(wait("Where do we have to go now?", { whole: 0.1 })).toBe(850);
    expect(wait("Where do we have to go now?", { whole: 0.1, sure: 0.5 })).toBe(1500);
  });

  it("ends once the name is there, when she asked for one", () => {
    expect(wait("Hi, I'm Radek.", { whole: 0.1, person: true })).toBe(520);
    expect(wait("Radek with an R.", { whole: 0.1, person: true })).toBe(800);
    expect(wait("My name is", { whole: 0.1, person: true })).toBe(3200);
  });

  it("is a little longer for somebody who tells something long", () => {
    expect(wait("I would like to plan a trip.", { since: 8000 })).toBe(580);
  });
});

describe("a few words", () => {
  it.each(["Mm-hmm.", "Yeah.", "Okay, right.", "I see.", "Mhm, mhm.", "Mum."])("%s is a nod", (text) => expect(nods(text)).toBe(true));
  it.each(["No.", "Wait.", "Okay, but why?", "Right and left", "Yes, use Claude"])("%s is none", (text) => expect(nods(text)).toBe(false));

  it("may end in a nod", () => {
    expect(endsInNod("the station. Okay")).toBe(true);
    expect(endsInNod("okay the station")).toBe(false);
  });

  it("may be all there is to say", () => {
    for (const text of ["Yes.", "Not now, thanks.", "You decide, please.", "Go back.", "I think so."]) expect(isComplete(text)).toBe(true);
    for (const text of ["Yes and", "The first one", "I think so and", "I have two kids, so"]) expect(isComplete(text)).toBe(false);
  });

  it("may ask for more", () => {
    for (const text of ["I want to", "because", "one,", "well..."]) expect(goesOn(text)).toBe(true);
    for (const text of ["I want it.", "Japan"]) expect(goesOn(text)).toBe(false);
  });

  it.each(["Radek.", "Hi, I'm Radek.", "My name is Jana Nováková.", "It's Zdeněk", "Okay, call me Al."])("%s says a name", (text) => expect(saysName(text)).toBe(true));
  it.each(["I am", "What do you mean?", "my name is", "Hi, I'm Radek and"])("%s does not", (text) => expect(saysName(text)).toBe(false));

  it("are counted once each, and not when they were cut off", () => {
    expect(differentWords("right and right and")).toBe(2);
    expect(differentWords("I don't I don")).toBe(2);
    expect(differentWords("w w w")).toBe(0);
    expect(differentWords("use Claude now")).toBe(3);
  });
});

describe("a sentence that was left in the middle", () => {
  // what it sounded like is what Smart Turn really said about these on the bench
  it.each([
    ["I want to sell the flat, and", 0.01],
    ["I need a.", 0.93],
    ["Um, I think we should.", 0.13],
    ["Maybe you could,", 0.15],
    ["I'd like to plan,", 0.9],
    ["My plan is to,", 0.12],
    ["Could you help me with?", 0.01],
    ["Can you find a?", 0.74],
    ["I would like to have some", 0.2],
    ["The problem is that,", 0.02],
    ["I need some one who,", 0.01],
  ])("%s (%d)", (text, whole) => expect(brokenOff(text, whole)).toBe(true));

  it.each([
    ["Yes, I think we should.", 0.41],
    ["If you want, you can.", 0.01],
    ["That is all I want.", 0.5],
    ["This is the one I was looking for.", 0.09],
    ["I think so.", 0.01],
    ["I like this.", 0.37],
    ["I don't want that.", 0.09],
    ["We could do it together,", 0.26],
    ["That's what I need.", 0.4],
    ["It is not too bad, not really.", 0.03],
    ["What are you waiting for?", 0.42],
    ["Skip the twin for now,", 0.03],
    ["I have a flat to sell.", 0.4],
    ["I will take plan A.", 0.2],
    ["Say hello to Will.", 0.1],
  ])("is not this one: %s (%d)", (text, whole) => expect(brokenOff(text, whole)).toBe(false));
});

describe("two parts of one thought", () => {
  it("are two sentences where the first one sounded complete", () => {
    expect(joined("It is in June.", "I have no idea.", 0.9)).toBe("It is in June. I have no idea.");
    expect(joined("It is in June.", "I have no idea.", null)).toBe("It is in June. I have no idea.");
  });
  it("are one where it went on", () => {
    expect(joined("It is in June.", "And I have to help.", 0.2)).toBe("It is in June and I have to help.");
    expect(joined("It is in June.", "The whole evening.", 0.2)).toBe("It is in June, the whole evening.");
    expect(joined("We use", "ChatGPT. For now.", 0.2)).toBe("We use, ChatGPT. For now.");
    expect(joined("We go to", "New York", 0.2)).toBe("We go to, New York");
  });
  it("may be only one", () => {
    expect([joined("", "Yes.", null), joined("Yes.", "", 0.9)]).toEqual(["Yes.", "Yes."]);
  });
});
