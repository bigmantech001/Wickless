# Wickless agent server (MCP)

An [MCP](https://modelcontextprotocol.io) server that lets an AI assistant (Claude, Cursor, any MCP client) trade Wickless band positions, with a person approving every trade.

A band position has no liquidation price. If price moves into the band, the keeper shrinks the position step by step, and it grows back if price returns. So opening a position takes one approval, and keeping it open takes none. That suits an assistant, which can't watch a position all night.

## Tools

| Tool | What it does | Sends anything? |
|---|---|---|
| `wickless_get_markets` | Price and its age, leverage limit, fees, open interest, pool capacity | No |
| `wickless_get_account` | USDC/SOL balance and open band positions: band, active size %, equity, where a normal perp would have liquidated | No |
| `wickless_suggest_band` | The app's suggested band for a trade, worst-case loss, share of the 92% solvency limit used | No |
| `wickless_prepare_open` | Checks limits, simulates the open on chain, returns a summary and an `order_id` (or an approval link) | No |
| `wickless_prepare_close` | Simulates a close and returns the expected payout and an `order_id` (or an approval link) | No |
| `wickless_execute` | Signs a prepared order with the agent's key and sends it (`confirm` and `auto` modes only) | Yes |
| `wickless_get_test_funds` | Test USDC, plus fee SOL if the account has almost none (devnet) | Test funds only |

## Approval modes

| `WICKLESS_APPROVAL` | Who signs | How the person approves |
|---|---|---|
| `wallet` (default without a key) | The person's own wallet | `prepare_*` returns a link that opens the Wickless app with the ticket filled in. The person checks it and signs in Solflare or Phantom. The agent never has a key. |
| `confirm` (default with a key) | The agent's key | `wickless_execute` asks the person in the assistant first (MCP elicitation), showing the band, the worst case and where a normal perp would liquidate. A "no" sends nothing. If the client can't ask, the trade is refused. |
| `auto` | The agent's key | No prompt. The limits below still apply. For test bots on devnet. |

Every mode also has these safeguards:
- Limits on collateral per trade, on leverage, and on the total collateral opened in a session.
- Every transaction is simulated by the Wickless API before it is returned.
- Before signing, the server checks that the transaction calls only the Wickless, associated-token and compute-budget programs, and that the agent pays the fee.
- On mainnet the agent signs only if `WICKLESS_ALLOW_MAINNET=1` is set.

## Setup

```bash
cd agent && npm install
```

Claude Code, approving in your own wallet:

```bash
claude mcp add wickless -e WICKLESS_WALLET=<your wallet address> -- node /path/to/Wickless/agent/server.mjs
```

Claude Code, with an agent key that asks before every trade:

```bash
solana-keygen new -o ~/.config/wickless/agent.json      # a fresh key for the agent, devnet only
claude mcp add wickless -e WICKLESS_AGENT_KEY=$HOME/.config/wickless/agent.json -- node /path/to/Wickless/agent/server.mjs
```

Then ask: *"Get me test funds on Wickless, then go long SOL with $100 at 5x and show me the band first."*

Other MCP clients use the same command and environment variables in their JSON config:

```json
{
  "mcpServers": {
    "wickless": {
      "command": "node",
      "args": ["/path/to/Wickless/agent/server.mjs"],
      "env": { "WICKLESS_WALLET": "<your wallet address>" }
    }
  }
}
```

| Variable | Default | |
|---|---|---|
| `WICKLESS_API` | `https://getwickless.vercel.app` | Wickless deployment to use |
| `WICKLESS_WALLET` | | Your wallet, for `wallet` mode and reads |
| `WICKLESS_AGENT_KEY` | | Keypair file the agent signs with (`confirm`/`auto`) |
| `WICKLESS_APPROVAL` | `wallet`, or `confirm` with a key | `wallet`, `confirm` or `auto` |
| `WICKLESS_MAX_COLLATERAL_USDC` | `1000` | Per trade |
| `WICKLESS_MAX_LEVERAGE` | `5` | Per trade |
| `WICKLESS_SESSION_LIMIT_USDC` | `5000` | Total collateral opened in one session (agent key modes) |
| `WICKLESS_ALLOW_MAINNET` | off | Must be `1` for the agent key to sign on mainnet |

Requires Node 20 or later.
