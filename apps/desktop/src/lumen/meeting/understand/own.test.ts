// What people say in their own words: their name, what they want off their mind, and what a sentence tells about a
// project. How the two questions themselves are answered stands in the tables (testing/table.start.ts).

import { describe, expect, it } from "vitest";
import { asks, cap, facts, nameOf, pictureOf, read, shorten, type Facts, type Project } from ".";
import { QUESTIONS } from "./testing/asked";

describe("a name", () => {
  it.each([
    ["Radek", "Radek"],
    ["RADEK", "Radek"],
    ["my name is Radek", "Radek"],
    ["I'm Radek, nice to meet you", "Radek"],
    ["hello Athena, I'm Radek", "Radek"],
    ["Yes, I'm Radek", "Radek"],
    ["It's Radek, not Radik", "Radek"],
    ["Christopher, but Chris is fine", "Chris"],
    ["My friends call me Bob", "Bob"],
    ["Dr. Smith", "Dr. Smith"],
    ["O'Brien", "O'Brien"],
    ["Jean-Luc", "Jean-Luc"],
    ["van der Berg", "van der Berg"],
    ["José", "José"],
    ["Łukasz", "Łukasz"],
    ["اسمي خالد", "خالد"],
    ["محمد", "محمد"],
    // written like the Arabic for "on"
    ["أنا علي", "علي"],
    ["ehm, Jana", "Jana"],
    ["don't call me Bob, call me Robert", "Robert"],
    ["김민수", "김민수"],
    ["山田太郎", "山田太郎"],
    ["Анна", "Анна"],
  ])("is found in %s", (text, name) => expect(nameOf(text)).toEqual({ name, spelled: false }));

  it.each([
    ["R, A, D, E, K", "Radek"],
    ["Radek, R-A-D-E-K", "Radek"],
    ["Radek with a k", "Radek"],
    ["Sarah without the h", "Sara"],
  ])("is written as it was spelled in %s", (text, name) => expect(nameOf(text)).toEqual({ name, spelled: true }));

  it("is not there yet while somebody is still saying it", () => {
    const HALF =
      "hi|hello|hey|oh|um|uh|well|my|my name|my name is|I|I'm|I am|it's|call|call me|you|you can|you can call|you can call me|the|the name|just|just call me|people call me|they call me|everybody calls me|this is|name";
    for (const text of HALF.split("|")) {
      expect(nameOf(text), text).toBeNull();
      expect(read(text, QUESTIONS.name).kind, text).not.toBe("name");
    }
  });
});

describe("what they want off their mind", () => {
  it.each([
    ["I want to sell my house", "Selling my house"],
    ["um, well, I think I need to finish my thesis by May, and I never find the time", "Finishing my thesis by May"],
    ["can you help me plan a birthday party for my son?", "Birthday party for my son"],
    ["my garden", "My garden"],
    ["ehm, it's about my garden", "My garden"],
    ["let us sell the house", "Selling the house"],
    ["do not forget her birthday", "Do not forget her birthday"],
    ["", ""],
  ])("fits on a label: %s", (text, short) => expect(shorten(text)).toBe(short));

  it("is cut between two words when it is long", () => {
    const long = "I have to organise everything for the move of my parents from their old house to a smaller flat closer to us and also sell what they cannot take with them";
    expect(shorten(long)).toBe("Everything for the move of my parents");
    expect(shorten("x".repeat(5000)).length).toBeLessThan(60);
  });

  it.each([
    ["wedding", "our wedding | my sister's wedding in May | a speech for my brother's wedding | we're getting married | زفاف أختي في مايو"],
    ["flat", "sell the flat | our flat is for sale | I want to sell my house | sell my mother's flat"],
    ["japan", "Japan in April | two weeks in Kyoto | my trip to Japan | رحلة إلى اليابان"],
    // the word is there, and it is about something else
    ["own", "my garden | I'm a wedding photographer | lose ten kilos before the wedding | sell my house plants | renovate the flat | learn Japanese | import a car from Japan"],
  ])("has the picture %s", (picture, texts) => {
    for (const text of texts.split(" | ")) expect(pictureOf(text), text).toBe(picture);
  });
});

describe("what a sentence tells about the project", () => {
  const TOLD: readonly (readonly [Project, string, Facts])[] = [
    ["japan", "in april, for the blossom", { when: "April" }],
    ["japan", "in the spring", { when: "Spring" }],
    ["japan", "in October", { when: "October" }],
    ["japan", "in April, me and my partner, and we'd rather skip Tokyo", { when: "April", who: "You and your partner", out: "Tokyo" }],
    ["japan", "Me and my partner, and we hate big crowds.", { who: "You and your partner" }],
    ["japan", "About five thousand euros.", { money: "About five thousand euros" }],
    ["japan", "We could happily leave out Tokyo.", { out: "Tokyo" }],
    ["japan", "ten days, maybe twelve", { length: "Ten days" }],
    ["japan", "I'd like to see Kyoto and Osaka", { where: "Kyoto and Osaka", place: "Kyoto and Osaka" }],
    ["wedding", "about eighty guests", { guests: "About eighty guests" }],
    ["wedding", "around eighty", { guests: "Around eighty" }],
    ["wedding", "My sister helps, and it is done when everybody has a seat.", { guests: "Your sister", done: "Everybody has a seat" }],
    ["wedding", "in my parents' garden", { place: "Your parents' garden", where: "Your parents' garden" }],
    ["flat", "at least 300 thousand euros", { money: "At least 300 thousand euros", price: "At least 300 thousand euros" }],
    ["flat", "I have to paint the kitchen first", { fix: "The kitchen" }],
    ["flat", "I already have photos", { photos: "there" }],
    ["flat", "I have no photos yet", { photos: "missing" }],
    ["own", "my brother helps, and it is done when the parents can take a bath", { who: "Your brother", done: "The parents can take a bath" }],
    ["own", "start with the tiles", { first: "The tiles" }],
    ["own", "by the end of March", { when: "By the end of March" }],
    // nothing is guessed: "march" and "may" are other words, too
    ["own", "march on", {}],
    ["own", "I may do it", {}],
    ["own", "I hate Mondays", {}],
    ["own", "I don't know yet", {}],
  ];
  it.each(TOLD)("%s: %s", (project, text, found) => expect(facts(text, project)).toEqual(found));

  it("is not held up by a pasted page", () => {
    const from = performance.now();
    facts("in April with my partner and about eighty guests, ".repeat(2000));
    expect(performance.now() - from).toBeLessThan(250);
  });
});

describe("the small helpers", () => {
  it("hears a question without its mark", () => {
    for (const text of ["is it safe", "could you go back", "what does it cost", "Radek?", "هل هذا آمن"]) expect(asks(text), text).toBe(true);
    for (const text of ["it is safe", "what a lovely bird", "do it", "have a nice day"]) expect(asks(text), text).toBe(false);
  });
  it("begins with a large letter", () => expect([cap("a card"), cap("éclair"), cap("")]).toEqual(["A card", "Éclair", ""]));
});
