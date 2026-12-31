// What people say in their own words: their name. How the question itself is answered
// stands in the tables (testing/table.start.ts).

import { describe, expect, it } from "vitest";
import { cap, nameOf, read } from ".";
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

describe("the small helpers", () => {
  it("hears a question without its mark", () => {
    for (const text of ["is it safe", "could you go back", "what does it cost", "Radek?", "هل هذا آمن"]) expect(sentence(text).asks, text).toBe(true);
    for (const text of ["it is safe", "what a lovely bird", "do it", "have a nice day"]) expect(sentence(text).asks, text).toBe(false);
  });
  it("begins with a large letter", () => expect([cap("a card"), cap("éclair"), cap("")]).toEqual(["A card", "Éclair", ""]));
});
