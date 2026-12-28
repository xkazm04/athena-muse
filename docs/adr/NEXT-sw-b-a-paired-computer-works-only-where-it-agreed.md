# NEXT-sw-b - A paired computer works only where it agreed, and is sent words and commits

Status: accepted
Date: 2026-12-28

## Context

A swarm gives pieces of one goal to contained agents, and a second computer of the same person has room for
more of them ([swarms](../concepts/swarms/README.md)). Until now a paired computer could ask this one to talk,
to sign, to share memory and to use an app ([0017](0017-devices-pair-over-a-private-overlay.md),
[0026](0026-apps-are-offered-across-paired-devices.md)). Running an agent on somebody's code, with that
computer's plan, is more than any of these. A stolen token must not be enough for it, and nothing that arrives
may choose what is run or change a repository beyond the one commit that was asked for.

## Decision

1. **A grant of its own, `work`, last in the ladder, for computers only.** It is taken away from a phone wherever
   a grant is read: when it asks, when it is let in and when the file is loaded. A pairing from before has no
   `work`; the window says so and says to pair again.
2. **The grant is not enough.** On the computer that works, in its own window, the person says for each project
   which devices may send work and how many agents they may have (`POST /spaces/{id}/helping`). No route on the peer
   listener reaches it. Agreeing is refused while no agent can be contained there, and so is each order. Taking the
   agreement back, revoking the device, pairing it again without `work`, closing the project and erasing it each end
   the work at once and forget the agreement.
3. **An order holds words, names of files and commits.** One with any other field is refused whole. What runs comes
   from the helper's own roadmap: its setup, and its own checks turned by rule into a way to run single test files
   (`swarm/by_file.py`). A project whose checks cannot do that takes no work. The words reach the agent between marks,
   as another computer's words.
4. **Commits travel as a git bundle, and are looked at beside the repository.** The body is one line of JSON, then the
   bundle, written to disk under `swarm_bundle_mb`. It is read from the file into a bare repository beside the
   person's, which borrows its objects. There it has to hold exactly one ref, at the commit that was named, and every
   object has to pass git's own check. Then that commit alone, with what it is made of, goes into the person's
   repository, under `refs/athena/work/` while the work lasts. Their configuration, hooks and branches are not touched, and git
   connects to nothing.
5. **What comes back is looked at the same way**, and has to be one commit whose only parent is the order's base.
6. **A name starts one job.** The same order again is answered with where it stands; another order under the same name
   is refused. An answer waits until it was fetched, or 24 hours; the row stays, so the name never starts again.
7. **Not reached is not refused.** A computer that is silent is asked again, and is sent the order again only when it
   says that it knows of none. After `swarm_lost_minutes` of silence the try is `lost`, and the piece is free. A
   result after that is still brought here and told; the conductor decides.
8. **People are not devices** ([0066](0066-people-are-not-devices.md)): a friend has no row among the devices, so none
   of this is there for them.

## Consequences

- The project's code goes to the other computer, which has it already, and from there to the provider of its agent.
  With "only this computer" on, neither side takes part.
- Two computers know a repository by the first commit of its main line. A copy with only the end of the history (a
  shallow clone) has none and takes no work.
- The other computer's checks are told and not relied on: the conductor runs its own on what came back.
- A refusal is answered before a large bundle has arrived, so the listener reads on for up to 5 seconds and drops what
  comes, or the answer would be lost with the connection.
- Rejected: a fetch over the network from the other computer (git would need a way in, and a server); the bundle inside
  JSON (a third larger, and held in memory); commands in the order, even signed ones (a stolen token would choose
  what runs).
- Not tried: two real computers over the private network, and a real agent on the other one.
