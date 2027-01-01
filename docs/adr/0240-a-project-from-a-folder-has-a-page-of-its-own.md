# 0240 - A project added from a folder has a page of its own

Status: accepted; adds to [0170](0170-a-page-runs-in-a-closed-frame.md) and [0231](0231-an-app-looks-after-projects-on-one-signature.md)
Date: 2027-01-01

## Context

Four projects added from folders all showed the same panels, and their data did not fit there. The owner: each project is to look like what it
is. A page Athena writes could not serve: it stands on kinds and figures the person signed, and a folder has neither. What such a project keeps
lies in its repository.

## Decision

1. **A page is data:** one HTML document and `files.json`, which names what it reads. Both lie in Athena's store, each put as a new version,
   nothing in the project's folder, and end with the project.
2. **Athena's own code reads the files** and hands them over as JSON in one element, with the project's runs, goals and priorities. From git, at
   the newest waiting piece that the checks passed, else at the branch; `"from": "folder"` takes what git does not keep. Names are compared one by
   one and never resolved by the system. Links, junctions, hard links, devices, hidden names and names of secrets are left out; what looks like a
   key is held back; of runs and goals the person's own folder too. What is left out is named. 400 files, 4 MB.
3. **The frame is the one of 0170** with every wall. This page may do less than one she wrote: it writes no record, gives nothing away, asks nothing
   of her. For a real press it may have the window open one place of the same project: a waiting signature, a run, a goal, the work view. The
   service checks the id. It opens, and never signs, starts, merges or changes: a signature is asked over the whole window as ever ([0237](0237-a-signature-is-asked-over-the-whole-window.md)), and the page stands behind it. Since it comes from outside, it opens only where the walls
   were tried and held.
4. **The work view stays one press away**, both ways, and the person says which of the two the project opens on. A page that does not open, shows
   nothing, hangs twice or floods leaves the work view, with why.
5. **An app puts a page** with a tool of its own, ticked and signed like the other project tools. The person sees from which app and when, and takes
   the one before with one press.
6. **Fresh without a clock:** the page is asked about again when something of the project changed or the person comes back to the window. It is
   opened anew only when what it was given is another and nobody has touched it; else a line offers it.
7. **Whether a waiting piece needs the person is decided once** (`runs/yours.py`), from the code of why it waits. The work view, the page and an
   app say the same. What nobody sorted counts as the person's.

## Consequences

- **The place for Athena's own hand** is `frontpage.store.put(..., by="Athena")`, with `reading.look` for what the folder holds. She does not
  design such a page yet; nothing else has to change for it.
- An app connected before does not gain the tools: what was signed never changes. It is connected again.
- A page can say something false about true data, and lead to a signature with misleading words. The signature's own card says what is signed.
- On two computers each has its own page; it does not cross.
- Measured on this computer with others at work: 186 files of 2.6 MB ready in 1.3 s the first time, 0.2 to 0.3 s after.
- Rejected: reading the folder from inside the frame (it has no way out, and shall have none); a page as a file in the repository (agents would change
  what the person sees, and it would stand in their history); signing each page (it can change nothing); handing new data into an open page (the
  pages are written to read once, and half of them would be drawn from two states).
