# NEXT-vs - A version is what went in, and going back makes a new one

Status: accepted
Date: 2026-12-28

## Context

Four refusals of a signature sent the person to git: changes not committed, a file git does not track in the way,
the same place changed twice, another branch checked out. Each ended in a command. Since
[ADR 0104](0104-an-idea-for-software-gets-a-folder-of-its-own.md) the person may be somebody who does not know that
git is there. Nor was there a list of what had gone in, or a way back, though git held both.

## Decision

1. **A version is one commit on the line the folder shows**: the first one, a piece that was put in, what the person
   changed by hand and kept, going back, or whatever another program committed. A piece is one version, however many
   commits it is made of.
2. **What a version is stands in its commit**, as a trailer (`Athena-Version`, one line of JSON): what kind, a piece's
   title, which files, which version was gone back to. No table of Athena's holds it, so the list is right after a
   restore, on another computer and when another program worked on the folder. Merges from before the trailer are known
   by their subject.
3. **Numbers only in a folder Athena made**, counted along that line. In a folder that was a programmer's repository the
   list has the day and the reason: such a person may rewrite history, and a number would then lie.
4. **Going back makes a new version** with the files of the old one, so numbers only count up, the later ones stay and
   going back can itself be gone back from. What is not in a version yet is kept first. The roadmap's goals stay as
   they are.
5. **Some files are in no version**: keys, a program's data (`.db`, `.sqlite`), what programs leave behind, new files
   over 20 MB, and what the folder's own `.gitignore` names. Keeping leaves them out, and going back neither writes nor
   removes them, also where an earlier version holds one. The window says so where one goes back.
6. **Every refusal comes with what can be pressed.** A change by hand: keep it, or see it. A file of theirs in the way:
   keep both (theirs gets a free name beside it), or use the piece's (theirs is kept in a version first; not offered for
   a file that is in no version). The same place twice: build it again, or leave it out. Another state of the folder:
   show the main one again. None of them signs; the hold stays the only signature.
7. **Build it again** leaves the piece out and starts its goal on the person's version. The agent is told in words
   which lines the person changed and that they stay, fenced as text of their files. Afterwards Athena looks whether the
   lines are still there, and the card names what is not. No model is asked for that.
8. **The branch of a piece that went in is removed**, when it still stands where the run left it. One that was left out
   keeps its branch and can be picked up again from the list.

## Consequences

A person needs no second program to go on. The folder stays an ordinary repository, and whoever knows git may use it
any day: branch, commit and lines stand under Details. A kept change is a commit in the person's name, without their
hooks and unsigned, as Athena's merges are. Rejected: resetting the branch when going back (the later versions would be
lost to sight, and a paired clone would disagree); a table of versions (two truths); resolving the same place by a
model's guess (nobody would have asked for the result); a number in every folder.
