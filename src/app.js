/* TagihanLink browser app — Stellar testnet only. */
(function () {
  'use strict';
  var HORIZON = 'https://horizon-testnet.stellar.org';
  var FRIENDBOT = 'https://friendbot.stellar.org';
  var EXPLORER = 'https://stellar.expert/explorer/testnet/tx/';
  var currentInvoice = null;

  function $(id) { return document.getElementById(id); }
  function log(el, html) { el.innerHTML += '<div>' + html + '</div>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function sdk() {
    if (typeof StellarSdk === 'undefined') throw new Error('Stellar SDK failed to load from CDN. Check your connection and reload.');
    return StellarSdk;
  }
  async function getJson(url) {
    var r = await fetch(url);
    if (!r.ok) throw new Error('Horizon request failed (HTTP ' + r.status + ').');
    return r.json();
  }

  async function fundWithFriendbot(publicKey) {
    var r = await fetch(FRIENDBOT + '?addr=' + encodeURIComponent(publicKey));
    if (!r.ok) throw new Error('Friendbot funding failed (HTTP ' + r.status + '). Wait a few seconds and retry.');
    return r.json();
  }

  async function payInvoice(inv, logEl) {
    var S = sdk();
    var payer = S.Keypair.random(); // throwaway testnet-only keypair, secret stays in this page
    log(logEl, 'Generated throwaway payer <code>' + Tagihan.shortAddr(payer.publicKey()) + '</code>, funding via Friendbot…');
    await fundWithFriendbot(payer.publicKey());
    var acct = await getJson(HORIZON + '/accounts/' + payer.publicKey());
    var source = new S.Account(payer.publicKey(), acct.sequence);
    var tx = new S.TransactionBuilder(source, {
      fee: S.BASE_FEE,
      networkPassphrase: S.Networks.TESTNET
    })
      .addOperation(S.Operation.payment({
        destination: inv.destination,
        asset: S.Asset.native(),
        amount: String(inv.amount)
      }))
      .addMemo(S.Memo.text(inv.memo))
      .setTimeout(180)
      .build();
    tx.sign(payer);
    var submit = await fetch(HORIZON + '/transactions', {
      method: 'POST', body: new URLSearchParams({ tx: tx.toXDR() })
    });
    var res = await submit.json();
    if (!submit.ok) throw new Error('Transaction submission failed. The demo account may need a retry.');
    log(logEl, '✅ Paid ' + esc(inv.amount) + ' XLM · memo <code>' + esc(inv.memo) + '</code><br>Tx: <a target="_blank" rel="noopener" href="' +
      EXPLORER + res.hash + '">' + res.hash.slice(0, 16) + '…</a>');
    return res.hash;
  }

  async function verifyInvoice(inv, logEl) {
    var page = await getJson(HORIZON + '/accounts/' + inv.destination + '/payments?order=desc&limit=50');
    var records = [];
    var list = page._embedded.records;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.type !== 'payment' || p.asset_type !== 'native' || p.to !== inv.destination) continue;
      var memo = null;
      try { memo = (await getJson(HORIZON + '/transactions/' + p.transaction_hash)).memo || null; } catch (e) { /* memo unknown */ }
      records.push({ amount: p.amount, asset_type: p.asset_type, to: p.to,
        transaction_hash: p.transaction_hash, created_at: p.created_at, memo: memo });
    }
    var hit = Tagihan.matchPayment(inv, records);
    if (hit) {
      log(logEl, '<span class="status-paid">● PAID</span> — matched destination + amount + memo on-chain.<br>Receipt: <a target="_blank" rel="noopener" href="' +
        EXPLORER + hit.transaction_hash + '">' + hit.transaction_hash.slice(0, 16) + '…</a> · ' + esc(hit.created_at));
    } else {
      log(logEl, '<span class="status-unpaid">● UNPAID</span> — no payment matching this amount + memo found yet (checked latest ' + records.length + ' incoming payments).');
    }
    return hit;
  }

  function renderInvoice(inv) {
    currentInvoice = inv;
    $('invoiceView').innerHTML =
      '<table>' +
      '<tr><td>Status check</td><td>Use “Verify payment on-chain” below</td></tr>' +
      '<tr><td>Amount</td><td><strong>' + esc(inv.amount) + ' XLM</strong> (testnet)</td></tr>' +
      '<tr><td>Invoice ID</td><td><code>' + esc(inv.memo) + '</code></td></tr>' +
      '<tr><td>Destination</td><td><code>' + esc(inv.destination) + '</code></td></tr>' +
      (inv.client ? '<tr><td>Client</td><td>' + esc(inv.client) + '</td></tr>' : '') +
      (inv.description ? '<tr><td>Description</td><td>' + esc(inv.description) + '</td></tr>' : '') +
      (inv.due ? '<tr><td>Due</td><td>' + esc(inv.due) + '</td></tr>' : '') +
      '<tr><td>SEP-7 URI</td><td><code>' + esc(Tagihan.sep7Uri(inv)) + '</code></td></tr>' +
      '</table>';
    $('payActions').hidden = false;
  }

  function readForm() {
    return {
      destination: $('fDest').value, amount: $('fAmount').value, memo: $('fMemo').value,
      client: $('fClient').value, description: $('fDesc').value, due: $('fDue').value
    };
  }

  $('genDest').addEventListener('click', async function () {
    var btn = this; btn.disabled = true;
    try {
      var kp = sdk().Keypair.random();
      $('fDest').value = kp.publicKey();
      await fundWithFriendbot(kp.publicKey());
      $('createError').textContent = 'Testnet address created and funded. Note: this demo does not store its secret — use your own wallet address for real invoices.';
    } catch (e) { $('createError').textContent = e.message; }
    btn.disabled = false;
  });

  $('createBtn').addEventListener('click', function () {
    var inv = readForm();
    var errors = Tagihan.validateInvoice(inv);
    $('createError').textContent = errors.join('\n');
    if (errors.length) return;
    inv = Tagihan.normalizeInvoice(inv);
    var link = Tagihan.invoiceLink(location.href, inv);
    $('shareLink').value = link;
    $('shareBox').hidden = false;
    $('qr').innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      QRCode.toCanvas(document.createElement('canvas'), Tagihan.sep7Uri(inv), { width: 220 }, function (err, canvas) {
        if (!err) $('qr').appendChild(canvas);
      });
    }
    renderInvoice(inv);
    history.replaceState(null, '', '#/pay/' + Tagihan.encodeInvoice(inv));
  });

  $('copyBtn').addEventListener('click', function () {
    $('shareLink').select();
    if (navigator.clipboard) navigator.clipboard.writeText($('shareLink').value);
  });

  $('payBtn').addEventListener('click', async function () {
    if (!currentInvoice) return;
    var btn = this; btn.disabled = true;
    try { await payInvoice(currentInvoice, $('payLog')); }
    catch (e) { log($('payLog'), '⚠️ ' + esc(e.message)); }
    btn.disabled = false;
  });

  $('verifyBtn').addEventListener('click', async function () {
    if (!currentInvoice) return;
    var btn = this; btn.disabled = true;
    try { await verifyInvoice(currentInvoice, $('payLog')); }
    catch (e) { log($('payLog'), '⚠️ ' + esc(e.message)); }
    btn.disabled = false;
  });

  $('demoBtn').addEventListener('click', async function () {
    var btn = this; btn.disabled = true;
    var el = $('demoLog'); el.innerHTML = '';
    try {
      var S = sdk();
      var freelancer = S.Keypair.random();
      log(el, '1/4 Freelancer testnet account <code>' + Tagihan.shortAddr(freelancer.publicKey()) + '</code> — funding via Friendbot…');
      await fundWithFriendbot(freelancer.publicKey());
      var inv = Tagihan.normalizeInvoice({
        destination: freelancer.publicKey(), amount: '25',
        memo: 'INV-DEMO-' + Math.floor(Math.random() * 9000 + 1000),
        client: 'Demo Client', description: 'Logo design (testnet demo)'
      });
      var link = Tagihan.invoiceLink(location.href, inv);
      log(el, '2/4 Invoice created: <a href="' + link + '">' + esc(inv.amount) + ' XLM · ' + esc(inv.memo) + '</a>');
      renderInvoice(inv);
      $('fDest').value = inv.destination; $('fAmount').value = inv.amount; $('fMemo').value = inv.memo;
      log(el, '3/4 Client pays from a throwaway testnet wallet…');
      await payInvoice(inv, el);
      log(el, '4/4 Verifying on Horizon by destination + amount + memo…');
      await verifyInvoice(inv, el);
    } catch (e) { log(el, '⚠️ ' + esc(e.message)); }
    btn.disabled = false;
  });

  // Load invoice from URL hash: #/pay/<code>
  function fromHash() {
    var m = location.hash.match(/#\/pay\/(.+)/);
    if (!m) return;
    var out = Tagihan.decodeInvoice(m[1]);
    if (out.error) { $('invoiceView').innerHTML = '<p class="error">' + esc(out.error) + '</p>'; return; }
    renderInvoice(out.invoice);
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
