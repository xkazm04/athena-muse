"""Connected apps: a desktop app reaches Athena until the person revokes it (spark llm-tooling-wiring).

- `offer`: the closed list of tools a link may be given, and the answers that need no daemon. The bridge
  and the daemon both read it.
- `sealed`: where a link's token rests, read only by the bridge.
- `store`: the links themselves: made, signed, revoked, their limits and the cards each one caused.
- `asked`: one question an app asked her, while she answers it.
- `door`: the MCP door, `POST /links/mcp`, checked by the link's own token.
- `config`: what the person pastes into Claude Desktop or ChatGPT.

`athena.link_bridge` is the program such an app starts.
"""
