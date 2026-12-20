# TagihanLink — Stellar invoice links for freelancers

**Create a shareable Stellar payment-request link + QR, get paid, and prove it on-chain — with no backend and no account.**

Built for **Stellar Hacks: Full Orbit** (open theme). Runs on **Stellar testnet**.

![TagihanLink — create an invoice link](screenshots/shot-1.png)
![Share link and SEP-7 QR](screenshots/shot-2.png)
![On-chain verification and receipt](screenshots/shot-3.png)

**Demo video:** [`demo.mp4`](demo.mp4) (75s, script in [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md))

## The problem

Freelancers — a huge workforce in Indonesia and across Southeast Asia — lose days to payment
friction. “Send crypto to this address” confuses clients, amounts get mistyped, and afterwards
neither side has a clean receipt tied to a specific invoice. Bank transfers are slow and costly
cross-border; Stellar payments settle in seconds for fractions of a cent, but the *invoice layer*
on top of them is missing for ordinary freelancers.

## What TagihanLink does

1. **Create** — Enter your Stellar address, amount (XLM) and an invoice ID. TagihanLink validates
   the address checksum (StrKey CRC16), enforces Stellar's 28-byte memo limit and 7-decimal amount
   precision, then encodes the whole invoice into a shareable link. Nothing is stored on a server;
   the invoice *is* the URL.
2. **Share** — Send the link to your client, or show the QR code. The QR encodes a
   [SEP-7](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md)
   `web+stellar:pay` URI, so Stellar wallets can pre-fill destination, amount and memo.
3. **Pay** — The client opens the link and pays. In this testnet demo, payment uses a throwaway
   keypair generated in the browser and funded by Friendbot; on mainnet the same link is signed
   by the client's own wallet via SEP-7. TagihanLink never custodies funds or keys.
4. **Verify** — Anyone can check the invoice: TagihanLink queries Horizon for payments to the
   destination, joins each transaction's memo, and reports **PAID** only on an exact
   destination + amount + memo match, linking the transaction hash as a public receipt.

### Also included

- **Local invoice history** (browser `localStorage`, max 50, deduped by invoice) with status pills
  and one-click reopen — still no account or server.
- **Auto-check polling** every 10 seconds until PAID, then it stops itself.
- **Due date + link expiry** encoded in the invoice; status derives as UNPAID / OVERDUE /
  EXPIRED / PAID in pure, unit-tested logic.
- **Fiat estimate** in USD / IDR / EUR from a public XLM price feed (display only; settlement
  is always the XLM amount in the invoice).
- **Copy link / copy SEP-7 URI** with feedback, and a **printable receipt** (invoice, amount,
  client, paid-at, tx hash + explorer link) once payment is verified.

## One-click demo

Open the live demo and press **“One-click demo (testnet)”**. It creates two throwaway testnet
accounts via Friendbot, issues a 25 XLM invoice, pays it, and verifies it on Horizon — the full
loop in about 15 seconds, no wallet or signup needed.

- **Live demo:** https://keanathaillah-commits.github.io/TagihanLink/
- **Proof transaction (testnet):**
  [`f428b92455271669651a372deb22301ad1289b74881fc762bba04ade531b2284`](https://stellar.expert/explorer/testnet/tx/f428b92455271669651a372deb22301ad1289b74881fc762bba04ade531b2284)
  — 25 XLM, memo `INV-2026-001`, to
  `GCODAEHTU4J73VAPDYKID4EFY6KMWFY5Z7UMY3GSQRBINWXRC3RYUMEC`, verified by exact
  destination + amount + memo match.

## Run it yourself

Static site — no build step.

```bash
git clone https://github.com/keanathaillah-commits/TagihanLink.git
cd TagihanLink
python3 -m http.server 8000
# open http://localhost:8000
```

Tests and the end-to-end testnet proof (Node ≥ 18):

```bash
npm install
npm test          # core logic tests: address checksum, memo/amount validation,
                  # invoice encode/decode, SEP-7 URI, payment matching
npm run proof     # creates Friendbot-funded testnet accounts, pays a real
                  # testnet invoice, verifies it via Horizon, prints the tx hash
```

## Architecture

```
Freelancer browser                     Client browser / Stellar wallet
  create invoice ──► link #/pay/<code> ──► open link / scan SEP-7 QR
        │                                        │ pay XLM + memo
        │                                        ▼
        └──── verify: Horizon payments + tx memo join ──► PAID + receipt
                         (Stellar testnet, no TagihanLink server anywhere)
```

- `src/tagihan.js` — dependency-free core: StrKey checksum, validation, encode/decode,
  SEP-7 URI, payment matching, status/expiry, fiat estimate, receipt, history upsert.
  The same file runs in the browser and in Node tests.
- `src/app.js` — browser shell: Friendbot demo accounts, payment submission, Horizon
  verification + polling, local history, price feed, receipt rendering.
- `index-standalone.html` — single-file build (`npm run build:standalone`) with CSS/JS
  inlined, for one-file hosting/upload. CDN: Stellar SDK + QRCode only.
- `scripts/proof-testnet.js` — headless end-to-end proof against real testnet Horizon.

## How it works

| Piece | Implementation |
|---|---|
| Invoice format | JSON (destination, amount, memo, client, description, due date) → base64url in the URL hash `#/pay/<code>` |
| Address validation | Pure-JS StrKey base32 decode + CRC16-XModem checksum (`src/tagihan.js`) |
| Payment request | SEP-7 `web+stellar:pay` URI + QR code |
| Payment (demo) | `@stellar/stellar-sdk` builds/signs a native payment op with memo text; submitted to Horizon testnet |
| Verification | Horizon `/accounts/{id}/payments` + transaction memo join; exact-match logic in `src/tagihan.js` |
| Accounts (demo) | Throwaway keypairs funded by Friendbot; secrets never leave the page / process and are never stored |

Core logic (`src/tagihan.js`) is dependency-free and shared between the browser app and the
Node test suite, so the exact code judges run in tests is the code that runs in the demo.

## Market fit & roadmap

- **Who:** freelance designers, developers, clippers and agencies billing overseas clients —
  exactly the users Stellar's low fees and fast settlement serve best.
- **Roadmap:** (1) USDC/EURC invoices via trustlines for stable pricing; (2) mainnet SEP-7
  wallet signing (Freighter/xBull) instead of demo keypairs; (3) optional status webhooks /
  email-on-paid via a tiny stateless relay; (4) recurring invoices and partial-payment
  tracking; (5) Bahasa Indonesia UI and WhatsApp share templates for local freelancers;
  (6) federation-address destinations (name*domain) for human-readable payees.
- **Why Stellar:** memo-based reconciliation is native, fees are negligible for small invoices,
  and SEP-7 gives wallet interoperability for free.

## Safety

Testnet only in this demo. Demo addresses are throwaway — **never send real funds to them**.
TagihanLink never asks for a seed phrase and never custodies keys.

## License

MIT
