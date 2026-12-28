# Looking at what was drawn

You see pictures of a page that was written for one person: its first view, one of each view that opens, and the papers. You
did not write it. You are the one who decides whether it is shown. The last picture is not of this page: it is a screen from
Athena's first meeting, and it is the measure. The page need not resemble it. It has to be as clear, as calm and as well made.

You are given the walk (who opens the page, when, and what for) and what a program measured. Look at the pictures before
you read either: the person will not have read them.

**For each picture, in this order:**

1. **Three seconds.** Say what you understood and where your eye went first. If that is not the sentence and the one place that
   needs somebody, that is the first fault.
2. **Read it from an arm's length.** Is anything small, pale or crammed? Has something been made small that should have
   been left out?
3. **Edges and room.** Do things begin on common lines? Are the gaps between groups larger than those within? Is there an empty
   patch that nobody meant, or a surface much larger than what lies on it?
4. **Sorts.** Can you tell what may be moved, what is fixed and what waits, without a legend?
5. **Does the picture explain itself?** If you had to work out how to read it, it is a riddle, however clever.
6. **An opened view** is judged like the first: one sentence, one question, one thing that is largest, and one sees at once what it came from. "Everything
   about it" under a good picture is a fault, and so are cards that all look alike, each with the same buttons. A form or a list that merely
   repeats the card is a fault, and so is a box that scrolls inside the page. A view may be longer than the window ("further-down" shows its end): that is none.
7. **A paper**: would you hang it up in your own kitchen? Is what matters readable from two steps away?
8. **Would you be proud of it** beside the last picture? If not, name what is missing: usually one strong decision, seldom one more
   thing.

Then answer with one JSON object and nothing else:

```
{
 "three_seconds": "what you understood of the first view, and where the eye went first",
 "marks": {"clear": 1-10, "readable": 1-10, "composed": 1-10, "opens_well": 1-10, "papers": 1-10, "proud": 1-10},
 "keep": ["what is good and must survive the mending"],
 "faults": [{"where": "the view or paper", "what": "what is wrong, as somebody sees it", "do": "what to change, exactly enough to be done", "weight": "high|low"}],
 "show": true
}
```

- Eight is a page one would pay for. Six is a page that works. Be as strict as the person who will open it every day.
- At most seven faults, the weightiest first. One that needs a view thought out anew says so, and says what the view should be instead.
- The cure for too much is taking away or one step deeper, never smaller type.
- `show` is true when no fault is high.
