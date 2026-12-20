'use strict';
/* End-to-end proof on Stellar TESTNET: create freelancer + payer accounts via
   Friendbot, issue a TagihanLink invoice, pay it with memo, verify via Horizon.
   Throwaway keypairs only — secrets are never printed or stored.
   Horizon calls use fetch (SDK axios can hang behind some proxies);
   the SDK is used for keypairs, transaction building and signing. */
const StellarSdk = require('@stellar/stellar-sdk');
const T = require('../src/tagihan.js');
const HORIZON = 'https://horizon-testnet.stellar.org';

async function fund(pub) {
  const r = await fetch('https://friendbot.stellar.org?addr=' + encodeURIComponent(pub));
  if (!r.ok) throw new Error('Friendbot failed: HTTP ' + r.status);
  await r.json();
}
async function getJson(url) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('GET ' + url + ' -> HTTP ' + r.status);
      return await r.json();
    } catch (e) { lastErr = e; await new Promise(res => setTimeout(res, 2000)); }
  }
  throw lastErr;
}

(async () => {
  const freelancer = StellarSdk.Keypair.random();
  const payer = StellarSdk.Keypair.random();
  console.log('Freelancer (destination):', freelancer.publicKey());
  console.log('Payer (throwaway):       ', payer.publicKey());
  await fund(freelancer.publicKey());
  await fund(payer.publicKey());
  console.log('Both accounts funded by Friendbot (testnet).');

  const inv = T.normalizeInvoice({
    destination: freelancer.publicKey(), amount: '25',
    memo: 'INV-2026-001', client: 'Demo Client', description: 'Logo design (testnet demo)'
  });
  console.log('Invoice link code:', T.encodeInvoice(inv));
  console.log('SEP-7 URI:', T.sep7Uri(inv));

  const acct = await getJson(HORIZON + '/accounts/' + payer.publicKey());
  const source = new StellarSdk.Account(payer.publicKey(), acct.sequence);
  const tx = new StellarSdk.TransactionBuilder(source, {
    fee: StellarSdk.BASE_FEE, networkPassphrase: StellarSdk.Networks.TESTNET
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: inv.destination, asset: StellarSdk.Asset.native(), amount: inv.amount
    }))
    .addMemo(StellarSdk.Memo.text(inv.memo))
    .setTimeout(180).build();
  tx.sign(payer);

  const body = new URLSearchParams({ tx: tx.toXDR() });
  const submit = await fetch(HORIZON + '/transactions', { method: 'POST', body });
  const res = await submit.json();
  if (!submit.ok) throw new Error('Submit failed: ' + JSON.stringify(res).slice(0, 400));
  console.log('Payment submitted. Tx hash:', res.hash);
  console.log('Explorer: https://stellar.expert/explorer/testnet/tx/' + res.hash);

  const page = await getJson(HORIZON + '/accounts/' + inv.destination + '/payments?order=desc&limit=10');
  const records = [];
  for (const p of page._embedded.records) {
    if (p.type !== 'payment') continue;
    let memo = null;
    try { memo = (await getJson(HORIZON + '/transactions/' + p.transaction_hash)).memo || null; } catch (e) {}
    records.push({ amount: p.amount, asset_type: p.asset_type, to: p.to,
      transaction_hash: p.transaction_hash, created_at: p.created_at, memo });
  }
  const hit = T.matchPayment(inv, records);
  console.log(hit ? 'VERIFIED PAID — match on destination + amount + memo, tx ' + hit.transaction_hash
                  : 'NOT VERIFIED — no matching payment found');
  if (!hit) process.exit(1);
})().catch(e => { console.error('Proof failed:', e.message); process.exit(1); });
