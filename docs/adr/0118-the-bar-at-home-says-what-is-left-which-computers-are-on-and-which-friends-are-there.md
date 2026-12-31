# 0118 - The bar at home says what is left, which computers are on and which friends are there

Status: accepted; amended by [0214](0214-home-is-two-pages-and-the-bar-lists-by-name.md) on 2026-12-31 (which accounts the bar shows, and its panel) and by [0230](0230-home-is-one-thing.md) (no switch between the two sides)
Date: 2026-12-27

## Context

The owner asked on 27 December 2026 for a thin header bar on Home: how the usage plans stand on every device, for every
provider and every way she can use one; when several devices are connected, whether each is online; and when a friend is
connected, a dot with the number of friends who are online, which opens a panel with their names and will grow into the
place where friends are managed.

Each part was known somewhere and nowhere together. A computer read its own plans ([0071](0071-what-is-left-of-a-plan-is-asked-of-its-own-program.md)),
and no screen showed them at a glance. Paired computers look at each other every half a minute, and told each other
nothing about plans. Of another person's Athena nothing said whether it was there at all: a delivery that worked was only
seen by reading its status.

## Decision

**The bar**

1. **It is the bar Home has, not a second one.** What she can think with stands left of the switch, the person's computers
   and friends right of it. It is on the three living homes. A group that has nothing to say is not there, so a first
   evening has one figure in it.
2. **A figure says what the person can do with it.** "62% used", with a thin line for the limit that ends her work first and
   a notch where the time stands on it. Where a plan runs out well before it starts again: when. Where it is used up: when
   there is room again. Where nothing is known: why. No state is told by colour alone.
3. **Each group opens a panel under it** with everything it knows, and the bar never says more than its panel can show.

**The ways she can think, on every computer**

4. **One list.** A way is a provider's plan, a key of the person's, or a model that runs on a computer of theirs.
   `GET /usage/across` lists those of this computer and of every computer paired with it, in one lasting order.
5. **The ways travel with the hello** that paired computers say to each other every half a minute. No connection more, and a
   phone gets none of it. What another computer says is typed again key by key, and what a way is follows from its engine,
   never from that computer's word for it.
6. **One plan that several computers are signed in to is one plan.** Its use is the whole account's, so the newest reading
   is right for all of them. They know it by a mark: a hash of the account, made the same way on each. The account itself
   is never sent. Where the mark is not known there are two ways, because a sum of two readings of one plan is wrong and
   two lines for one plan are only long.
7. **Keys are never one.** Each Athena counts its own calls, and what a key cost is the sum nobody has. So a key is a way on
   each computer.
8. **How much room there is, is worked out where it is read,** by the settings of that computer, the same the notices go by.
   `out` from where routines are held, `low` from where a notice would warn, `unknown` when no figure stands. A reading
   that is too old is not a figure, and what a computer said before its limit started again is none either.
9. **A computer that is off keeps what it said last, with its time.** One that has said nothing since this Athena started, or
   whose Athena is older than this, is named as silent. Nothing about it is guessed.

**Friends**

10. **A friend is somebody this Athena exchanges parcels with directly:** everyone in a project the person shares, and the
    owner of one shared with them. Two people in the same project of a third are none to each other, because nothing goes
    between their computers.
11. **Online means that their Athena was there a moment ago:** it answered a parcel, or brought one, sealed, which only
    theirs can do. While a window shows friends, each with an address is asked once a minute (a setting, 1 to 30), all at
    once and briefly, with the exchange that brings what is new anyway. One who does not answer is away at once. An answer
    stands for two rounds.
12. **Asking changes nothing about delivery.** A question without an answer is no failed delivery, and somebody who refuses
    this computer is not asked by it: when to try again there stays with the delivery.
13. **After a start nobody is online** until they answered. That somebody was there yesterday is told with its time.
14. **The person's other computers are no friends of theirs.** Each names its key to the others with the hello.

## Consequences

- Reading it costs the daemon a few milliseconds with three made-up years in it, and it is read when something changed, once
  a minute while somebody looks, and never while the window is hidden
  ([Home](../features/home.md#what-it-costs)).
- **A friend's Athena sees that this one is there too,** the moment it is asked. The panel says so. Who may see it belongs to
  the managing of friends that is to come.
- A person with two computers who is a friend with both is two friends, one for each key.
- The mark of an account can be checked by somebody who has it and already knows the address. It goes only to computers the
  person has paired themselves.
- A sealed parcel that was caught on its way and is sent again could make a friend look present for two minutes. It
  carries nothing else.
- What a computer said is kept in memory. After a start, the plans of one that is off are not known.
- Rejected: asking each provider from one place (it would need every login there; each program answers for itself); one sum
  over all plans (a percentage of nothing in particular); a presence service (it would know who is awake when);
  `last seen` in place of online for friends (true, and not what was asked); a colour alone for a plan that runs out.
