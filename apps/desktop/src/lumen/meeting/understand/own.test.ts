// What people say in their own words: their name, what they want off their mind, and what a sentence tells about a
// project. How the two questions themselves are answered stands in the tables (testing/table.start.ts).

import { describe, expect, it } from "vitest";
import { cap, nameOf, pictureOf, read, shorten } from ".";
import { sentence } from "./sentence";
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

describe("the small helpers", () => {
  it("hears a question without its mark", () => {
    for (const text of ["is it safe", "could you go back", "what does it cost", "Radek?", "هل هذا آمن"]) expect(sentence(text).asks, text).toBe(true);
    for (const text of ["it is safe", "what a lovely bird", "do it", "have a nice day"]) expect(sentence(text).asks, text).toBe(false);
  });
  it("begins with a large letter", () => expect([cap("a card"), cap("éclair"), cap("")]).toEqual(["A card", "Éclair", ""]));
});
