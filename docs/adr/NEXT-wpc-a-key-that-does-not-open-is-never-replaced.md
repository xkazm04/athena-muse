# NEXT-wpc - A key that does not open is never replaced

Status: accepted; amends [0066](0066-people-are-not-devices.md)
Date: 2026-12-28

## Context

An install has one signing key, and the people it shares with know it by that key. On Windows it is sealed with DPAPI, which
opens it only in the account and on the computer that sealed it. The seal answered "nothing" both for a key that is not
there and for one that does not open. So a data folder brought to another computer, or used from another account, got a new
key written over the old one at the first use: the old one was gone for good, also for the computer it came from when the
folder went back, and to everyone else this person had become a stranger.

## Decision

1. **There and not opening are two answers.** Each seal has `holds(name)`: something is kept under the name, whether or not it
   opens here. A file that cannot even be looked at counts as there.
2. **Only a key that is not there is made.** One that does not open, is empty or opens to something that is no key stays as
   it is, byte for byte, and so does one in a locked keystore. Whoever asks for the key gets `IdentityUnopened`.
3. **Sharing is off, and says why.** Every route that needs the key answers with the code `people.unopened`, which the window
   words in the person's language. A card to let someone in stays waiting.
4. **Everything else works.** What runs by itself rests without a word: the deliverer, the listener, the hello between the
   person's own computers. A turn in a shared project is told that what is kept there reaches no one now. Another person's
   Athena that knocks gets a 503, which is no refusal, so it tries again later.
5. **What happens meanwhile is said later.** A removal, or a no on a card, stands here at once. Its project is remembered
   (the setting row `people_unsaid`), and once the key opens the copy here is compared with what the others were sent,
   as after coming back to a project.
6. **It is tried again each time,** and never remembered as failed. When the folder is back where it was sealed, sharing is on
   with the same key and no step of the person's.

## Rejected

- **Setting the old file aside and making a new key.** The others would meet a stranger under the person's name, and the
  shared projects here would belong to a key nobody holds.
- **Refusing to start.** Sharing is one part; projects, memory and chats need no such key.
- **Refusing the removal.** The person can always remove what is theirs, and does not wait for a key for it.
- **Offering "start over as a new person".** It may be wanted when the old computer is gone. It is a choice with a price, so
  it needs its own words and a yes, and none of that is built.

## Consequences

- A person whose old computer is gone cannot share from this folder until a way to start over exists.
- The other sealed secrets still read a file that does not open as nothing there. Each is a key the person can give
  again; the identity is not.
