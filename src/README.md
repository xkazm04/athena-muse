# src

`athena/` is the daemon (Python, uv). Start with `contracts/` (the wire, a file per part of Athena; the desktop's side is
generated from it by `scripts/contract_ts.py`) and `app.py` (its parts);
`server.py` is the loopback surface. See [ADR 0002](../docs/adr/0002-two-windows-over-one-loopback-daemon.md).
