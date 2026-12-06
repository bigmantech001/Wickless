import type { Metadata } from "next";
import { C, DocPage, H2, Note, P, Pre, Table, UL } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "Run it yourself" };

export default function Page() {
  return (
    <DocPage
      href="/docs/run"
      sources={["README.md", "package.json", "scripts/", "app/src/lib/solana-server.ts", "app/.env.example", "app/src/app/layout.tsx"]}
      lead={
        <>
          <strong>Two commands give you a local validator with the program and a working app with funded markets.</strong> Everything
          else is an npm script in the repo root, except the devnet deploy, which needs a newer toolchain and is written out below.
        </>
      }
    >
      <H2 id="quick" n="8.1" title="Quick start on localnet" />
      <P>
        Localnet requires the Solana CLI 2.1 or later, Anchor 0.31.1 and Node 20 or later. A devnet deploy also needs the Agave 4.1
        toolchain (see Deploying).
      </P>
      <Pre>{`npm install && npm --prefix app install

# Validator with the program preloaded (manual-oracle build). Leave it running.
npm run localnet                 # or RPC_PORT=8999 npm run localnet beside another validator

# The app on http://localhost:3010
npm run dev                      # or APP_PORT=3020 npm run dev`}</Pre>
      <P>
        Open <C>/app</C>. The first request creates the protocol config, a test USDC mint, three markets with seed liquidity, and a demo
        account holding 25,000 test USDC and one starter position: a $500, 5x SOL-PERP long. The authority key is generated at{" "}
        <C>.wickless-keys/authority.json</C> on first run.
      </P>

      <H2 id="scripts" n="8.2" title="Commands" />
      <Table
        head={["Script", "What it runs"]}
        minWidth={560}
        rows={[
          ["npm run localnet", "scripts/localnet.sh: validator, upgradeable program, Pyth SOL/USD fixture"],
          ["npm run dev", "The Next.js app on APP_PORT, default 3010"],
          ["npm test", "Rust unit tests, then the integration suite"],
          ["npm run test:rust", "cargo test: the 13 unit tests"],
          ["npm run test:anchor", "The 8 integration tests against a running manual-oracle validator on 8899"],
          ["npm run admin -- <cmd>", "Admin CLI (below)"],
          ["npm run keeper -- <flags>", "Keeper bot (see Liquidity and keepers)"],
          ["npm run deploy:localnet", "Builds with manual-oracle and deploys to a local validator only"],
          ["npm run deploy:mainnet", "Guarded mainnet deploy (below)"],
          ["npm run sync-idl", "Copies target/idl and target/types into app/src/idl"],
        ]}
      />

      <H2 id="env" n="8.3" title="Environment" />
      <Table
        head={["Variable", "Default", "When unset"]}
        minWidth={700}
        rows={[
          ["SOLANA_RPC_URL", "http://127.0.0.1:8899", "Server talks to a local validator, cluster inferred as localnet"],
          ["MAINNET_RPC_URL", "unset", "The network switch still offers mainnet, but it shows a not-open-yet screen and reads nothing"],
          ["WICKLESS_CLUSTER", "inferred", "localnet for local URLs, mainnet-beta if the URL says mainnet, otherwise devnet"],
          ["WICKLESS_ADMIN_KEYPAIR", ".wickless-keys/authority.json", "JSON byte array; generated on localnet, ignored on mainnet"],
          ["WICKLESS_DEMO_KEYPAIR", ".wickless-keys/trader.json", "JSON byte array; off localnet there is no demo account unless this or the file exists"],
          ["WICKLESS_PRIORITY_FEE_MICROLAMPORTS", "20,000 mainnet, 0 elsewhere", "Compute-unit price on built transactions"],
          ["ANCHOR_PROVIDER_URL", "http://127.0.0.1:8999 (CLI, keeper)", "Admin CLI and keeper RPC; tests default to 8899"],
          ["ANCHOR_WALLET", ".wickless-keys/authority.json", "Signer for the admin CLI, keeper and tests"],
          ["HERMES_URL", "https://hermes.pyth.network", "Where the keeper fetches Pyth updates"],
          ["HERMES_API_KEY", "none", "Public Hermes returns 401 without one, so the keeper's own Pyth pushes fail; sponsored feeds are unaffected"],
          ["NEXT_PUBLIC_SITE_URL", "Vercel production URL, else http://localhost:3020", "Absolute base for share-card and /t/ link previews; optional"],
          ["APP_PORT", "3010", "Port for npm run dev"],
          ["RPC_PORT", "8899", "Port for npm run localnet"],
          ["SKIP_BUILD", "unset", "1 makes npm run localnet reuse target/deploy/wickless.so"],
          ["PYTH_PRICE", "200", "Price of the localnet Pyth SOL/USD fixture"],
          ["CONFIRM_MAINNET, DEPLOY_KEYPAIR, MAINNET_RPC_URL", "unset, none, public mainnet RPC", "deploy:mainnet only"],
        ]}
      />

      <H2 id="admin" n="8.4" title="Admin CLI" />
      <P>
        Every command takes <C>--url</C> (a URL, or the shorthands <C>devnet</C>, <C>mainnet</C> and <C>localnet</C>),{" "}
        <C>--keypair</C>, <C>--cluster</C> and <C>--priority-fee</C>. On mainnet
        every command that changes state prints a summary and stops unless you add <C>--yes</C>.
      </P>
      <Table
        head={["Command", "Does"]}
        minWidth={600}
        rows={[
          ["status", "Program, config, every market's oracle, parameters, pool, book and the vault invariant"],
          ["init-config --admin KEY --mint MINT [--allow-any-mint]", "One time; the signer must be the upgrade authority; mainnet requires canonical USDC"],
          ["create-markets [--only A,B]", "Creates the cluster's markets from market-specs.ts, skipping existing ones"],
          ["pause, unpause", "Protocol-wide pause of new risk"],
          ["pause-market, unpause-market SYMBOL", "Pause one market"],
          ["update-market SYMBOL --taker-fee-bps N ...", "Change parameters; prints before and after"],
        ]}
      />

      <H2 id="deploy" n="8.5" title="Deploying" />
      <P>
        <strong>Devnet</strong>: the program is live at the id in <C>Anchor.toml</C>, with SOL-PERP and BTC-PERP created. To deploy or
        upgrade it yourself there is no npm script; these are the steps that were run.
      </P>
      <Pre label="devnet deploy">{`# 1. Build with the Agave 4.1 toolchain (platform-tools v1.54). anchor build on Solana CLI 2.1 will not do: see the note.
cd programs/wickless
cargo-build-sbf --arch v3 --features manual-oracle --sbf-out-dir ../../target/deploy-devnet
rm ../../target/deploy-devnet/wickless-keypair.json   # a fresh keypair it writes; the program id is target/deploy/wickless-keypair.json
cd ../..

# 2. Deploy with the 4.1 solana CLI through a private RPC. Rent was about 1.3 SOL for the ~500 KB binary.
solana program deploy target/deploy-devnet/wickless.so \
  --program-id target/deploy/wickless-keypair.json \
  --keypair .wickless-keys/authority.json \
  --upgrade-authority .wickless-keys/authority.json \
  --url <private devnet RPC URL>

# 3. A 6-decimal test USDC mint with the admin as mint authority, and seed capital for the admin.
spl-token create-token --decimals 6 --mint-authority .wickless-keys/authority.json --fee-payer .wickless-keys/authority.json --url <RPC URL>
spl-token create-account <MINT> --owner .wickless-keys/authority.json --fee-payer .wickless-keys/authority.json --url <RPC URL>
spl-token mint <MINT> 1000000 <ADMIN TOKEN ACCOUNT> --mint-authority .wickless-keys/authority.json --fee-payer .wickless-keys/authority.json --url <RPC URL>

# 4. Config, then one market at a time.
npm run admin -- init-config --admin <ADMIN> --mint <MINT> --cluster devnet --url <RPC URL>
npm run admin -- create-markets --only SOL-PERP --cluster devnet --url <RPC URL>
npm run admin -- create-markets --only BTC-PERP --cluster devnet --url <RPC URL>`}</Pre>
      <Note tone="caveat" label="sbpf version">
        Solana devnet no longer accepts SBPF v0 programs; the loader answers &quot;Detected sbpf_version required by the executable
        which are not enabled&quot;. <C>anchor build</C> with Solana CLI 2.1 (platform-tools v1.43) produces v0, which a local validator
        still loads. The devnet binary was built with <C>cargo-build-sbf --arch v3</C> from the Agave 4.1 toolchain and deployed with the
        4.1 <C>solana</C> CLI.
      </Note>
      <UL>
        <li>
          <strong>Use a private RPC.</strong> The public devnet RPC rate-limits program deploys; a provider endpoint such as Helius
          got it through.
        </li>
        <li>
          <strong>Keys.</strong> The deployer is the upgrade authority and must sign <C>init-config</C>. For the faucet, the Blink
          faucet, the quick trade and the replay, the admin key must also be the mint authority of the test USDC, and the server needs
          a demo key holding some SOL.
        </li>
        <li>
          <strong>manual-oracle.</strong> The devnet build includes it so the replay works; <C>config.manual_oracle_enabled</C> is
          true there.
        </li>
        <li>
          <strong>One market at a time.</strong> A Pyth market reads its feed at creation and the feed must be fresh at that moment,
          so <C>--only</C> with a retry is more reliable than creating all of them together.
        </li>
        <li>
          <strong>JUP-PERP is skipped.</strong> Its sponsored feed on devnet goes minutes stale and refreshing it needs a Hermes API
          key.
        </li>
        <li>
          <strong>cargo-build-sbf writes no IDL.</strong> The app&apos;s IDL comes from <C>anchor build</C> and{" "}
          <C>npm run sync-idl</C>; if the program changed, run those too.
        </li>
      </UL>
      <P>
        To point the app at devnet, set <C>SOLANA_RPC_URL</C> to a devnet RPC, <C>WICKLESS_CLUSTER=devnet</C>, and the two keypair
        variables. RPC URLs stay on the server; the browser never needs one. Setting <C>MAINNET_RPC_URL</C> as well lets the
        header&apos;s network switch read mainnet, behind a warning the visitor has to confirm.
      </P>
      <P>
        <strong>Mainnet</strong>: <C>scripts/deploy-mainnet.sh</C> refuses to run unless <C>CONFIRM_MAINNET=yes</C> is set, a deployer
        key is given, the RPC URL is not local, devnet or testnet, and the program keypair matches <C>declare_id!</C>. It builds without{" "}
        <C>manual-oracle</C> and prints the next steps: init-config, create-markets, start a keeper, check status, move the upgrade
        authority to a Squads multisig.
      </P>

      <H2 id="bite" n="8.6" title="Things that will bite you" />
      <UL>
        <li>
          <strong>Two default ports.</strong> The app and the tests default to 8899; the admin CLI and keeper default to 8999 and map{" "}
          <C>localhost</C> to 8999. Pass <C>--url</C> explicitly.
        </li>
        <li>
          <strong>Build features.</strong> The replay and test-oracle panel need the <C>manual-oracle</C> feature:{" "}
          <C>anchor build -- --features manual-oracle</C> on localnet, <C>cargo-build-sbf --arch v3 --features manual-oracle</C> for
          devnet. A plain build refuses manual markets.
        </li>
        <li>
          <strong>SBPF version on devnet.</strong> A binary from <C>anchor build</C> on Solana CLI 2.1 deploys to localnet and is
          rejected by devnet. Build with <C>cargo-build-sbf --arch v3</C> (see Deploying).
        </li>
        <li>
          <strong>The public devnet RPC.</strong> It rate-limits program deploys, and <C>--url devnet</C> on the admin CLI and keeper
          points at it. Pass a private RPC URL.
        </li>
        <li>
          <strong>The mainnet script builds with anchor build.</strong> This has not been tried: check which SBPF version mainnet
          accepts, and which one your toolchain emits, before using it.
        </li>
        <li>
          <strong>IDL drift.</strong> After changing the program, run <C>npm run sync-idl</C> or the app will encode the wrong accounts.
        </li>
        <li>
          <strong>Hermes needs a key.</strong> Without <C>HERMES_API_KEY</C> the keeper cannot post Pyth prices. Devnet&apos;s SOL and
          BTC feeds are sponsored and stay fresh without it; JUP&apos;s does not, which is why JUP-PERP is not created there. When a feed
          is stale the app refuses trades with a 503 until the price is fresh.
        </li>
        <li>
          <strong>Keys on devnet.</strong> The server loads <C>.wickless-keys/*.json</C> on devnet too if the files exist, not only from
          the environment variables.
        </li>
        <li>
          <strong>No CLI for set_admin.</strong> Rotating the admin needs a direct call with both keys signing.
        </li>
      </UL>

      <H2 id="map" n="8.7" title="Repository map" />
      <Table
        head={["Path", "Holds"]}
        minWidth={600}
        rows={[
          ["programs/wickless/src/", "lib.rs (entrypoints), math.rs, oracle.rs, state.rs, constants.rs, errors.rs, instructions/"],
          ["tests/wickless.ts", "The integration suite"],
          ["scripts/", "localnet.sh, deploy scripts, admin.ts, keeper.ts, pyth-fixture.mjs, lib/common.ts"],
          ["app/src/app/", "Pages (/, /app, /atlas, /blink, /docs, /t/[address]) and API routes"],
          ["app/src/lib/", "solana-server.ts, market-specs.ts, band-math.ts, atlas.ts, actions.ts, trade-card.tsx"],
          ["app/src/components/", "The terminal, landing page (with the quick-trade ticket), share-card modal, charts, Atlas, docs"],
          ["app/scripts/fetch-atlas.mjs", "Rebuilds public/atlas/sol.json from Binance"],
          [".wickless-keys/", "Local keys, gitignored"],
        ]}
      />

      <Note tone="risk" label="secrets">
        Never commit <C>.wickless-keys/</C> or <C>app/.env.local</C>. Both are gitignored; on a host, pass keys as the environment
        variables above.
      </Note>
    </DocPage>
  );
}
