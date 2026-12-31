# 0201 - A person's own computer may knock, and is known by its account

Status: accepted; amended by [0231](0231-what-is-asked-is-answered-where-it-is-told.md) on 2026-12-31 (a request is answered in its notice)
Date: 2026-12-30

## Context

Pairing two computers ([0017](0017-devices-pair-over-a-private-overlay.md)) took an address, a code of six
characters read off one screen and typed on the other, and an approval on each side. The owner has two computers on
one Tailscale account and wants one request, with nothing left to do but approve. The code did two things: it said
which computer was meant, and that the one asking belongs to somebody who sees the other's screen.

## Decision

1. **The account stands in for the code.** Another computer may ask without one (`POST /peer/knock`) when
   `tailscale whois` says that the computer behind the socket's address is signed in with this computer's own account.
   A computer someone shared in, a tagged one, and an answer that is missing or late are all refused, before anything
   of the request is judged, with the bodiless 403 a refused address gets. Nothing in the request can say whose it is.
2. **The approvals stay as they were: one on each computer.** A knock is a pending request like one with a code. It
   shows who asks, from where and for what; it can be narrowed; the approval is the only thing that makes a key. The
   answer before that names neither this computer nor its id.
3. **It may ask before anything is paired.** A running Athena listens on the private network while the setting
   `devices_findable` is on, which it is from the start. One request waits per computer and three in all; a computer
   that was declined is not shown again for `knock_again_min`.
4. **Asking goes on by itself** for `knock_wait_min`, so the other computer may be opened later. Both may ask; one
   approval on each side is enough in every order.
5. **Connected is asked, not concluded.** Each hello names the fingerprint of the key held for the other computer. The
   two are connected when both agree.
6. **Two builds say what they speak.** The hello and the knock carry `wire`, a number that goes up when an older build
   could no longer follow. Different numbers do not connect, and the person hears which computer to update.

## Consequences

- **A deviation from the standard we follow** (device-pairing, admission scoping): it keeps the listener closed until
  something is trusted. The owner chose the knock over that on 2026-12-30. What holds it: the address and the account
  are checked first, every other route wants a key, and the setting closes it.
- Whoever is signed in to the person's Tailscale account can make a request appear. It still needs their approval.
- A friend whose shared project was erased here now hears "refused" where they mostly heard nothing
  ([0066](0066-people-are-not-devices.md)): Athena is there to answer more often.
- The listening asks the Tailscale client twice a minute. Measured 2026-12-30 on one Windows ARM64 computer, n = 10:
  37 ms and 23 ms of processor time each, 0.08 % of one core.
- On Windows a second Athena on one computer no longer shares the port with the first; it waits until it is free.
- The code stays for a phone, and for a computer of another account.
- `scripts/devices_seam.py` runs it between two real daemons over the real client, on one computer. Two real computers
  were not tried when this was written.
