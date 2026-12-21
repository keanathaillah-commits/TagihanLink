/* TagihanLink browser app — Stellar testnet only. */
(function () {
  'use strict';
  var HORIZON = 'https://horizon-testnet.stellar.org';
  var FRIENDBOT = 'https://friendbot.stellar.org';
  var EXPLORER = 'https://stellar.expert/explorer/testnet/tx/';
  var currentInvoice = null;
  var pollTimer = null, lastPayment = null, xlmRates = null;
  function loadHistory(){ try{return JSON.parse(localStorage.getItem('tagihanlink-history')||'[]')}catch(e){return[]} }
  function saveHistory(inv,status,tx){ try{localStorage.setItem('tagihanlink-history',JSON.stringify(Tagihan.upsertHistory(loadHistory(),inv,status,tx)))}catch(e){} renderHistory(); }
  function renderHistory(){ var el=$('history'); if(!el)return; var h=loadHistory();
    if(!h.length){el.innerHTML='<p class="hint">Invoices you create or open are saved locally here — no account, no server.</p>';return;}
    el.innerHTML=h.map(function(x){return '<div class="hist" data-code="'+esc(x.code)+'"><span><strong>'+esc(x.memo)+'</strong> · '+esc(x.amount)+' XLM'+(x.client?' · '+esc(x.client):'')+'<br><span class="hint">'+esc(Tagihan.shortAddr(x.destination))+'</span></span><span class="pill '+(x.status==='PAID'?'status-paid':'status-unpaid')+'">'+esc(x.status)+'</span></div>'}).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.hist'),function(d){d.addEventListener('click',function(){location.hash='#/pay/'+d.getAttribute('data-code')})});
  }
  async function loadRates(){ try{ var r=await fetch('https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd,idr,eur'); var j=await r.json(); xlmRates={USD:j.stellar.usd,IDR:j.stellar.idr,EUR:j.stellar.eur}; updateFiat(); }catch(e){ var h=$('fiatHint'); if(h)h.textContent='Fiat estimate unavailable right now; settlement is always the XLM amount.'; } }
  function updateFiat(){ var h=$('fiatHint'); if(!h||!xlmRates)return; var cur=$('fCurrency').value; var est=Tagihan.fiatEstimate($('fAmount').value,xlmRates[cur],cur); if(est)h.textContent='≈ '+est+' at current XLM/'+cur+' (estimate only; invoice settles in XLM).'; }
  function showReceipt(inv,payment){ lastPayment=payment; var rc=Tagihan.receipt(inv,payment); if(!rc)return;
    $('receiptCard').hidden=false; $('receiptBtn').hidden=false;
    $('receiptView').innerHTML='<table><tr><td>Status</td><td class="status-paid">PAID</td></tr><tr><td>Invoice</td><td>'+esc(rc.invoiceId)+'</td></tr><tr><td>Amount</td><td>'+esc(rc.amount)+'</td></tr>'+(rc.client?'<tr><td>Client</td><td>'+esc(rc.client)+'</td></tr>':'')+'<tr><td>Paid at</td><td>'+esc(rc.paidAt)+'</td></tr><tr><td>Tx hash</td><td><a target="_blank" rel="noopener" href="'+rc.explorer+'">'+esc(rc.txHash)+'</a></td></tr></table>';
  }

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
    log(logEl, 'Paid ' + esc(inv.amount) + ' XLM · memo <code>' + esc(inv.memo) + '</code><br>Tx: <a target="_blank" rel="noopener" href="' +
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
    if (hit) { saveHistory(inv,'PAID',hit.transaction_hash); showReceipt(inv,hit); if(pollTimer){clearInterval(pollTimer);pollTimer=null;var pb=$('pollBtn');if(pb)pb.textContent='Auto-check every 10s';}
      log(logEl, '<span class="status-paid">● PAID</span> — matched destination + amount + memo on-chain.<br>Receipt: <a target="_blank" rel="noopener" href="' +
        EXPLORER + hit.transaction_hash + '">' + hit.transaction_hash.slice(0, 16) + '…</a> · ' + esc(hit.created_at));
    } else {
      saveHistory(inv,Tagihan.invoiceStatus(inv,null),'');
      log(logEl, '<span class="status-unpaid">● '+Tagihan.invoiceStatus(inv,null)+'</span> — no payment matching this amount + memo found yet (checked latest ' + records.length + ' incoming payments).');
    }
    return hit;
  }

  function renderInvoice(inv) {
    currentInvoice = inv;
    $('invoiceView').innerHTML =
      '<table>' +
      '<tr><td>Status</td><td class="status-unpaid">'+Tagihan.invoiceStatus(inv,null)+' — verify below</td></tr>' +
      (xlmRates && Tagihan.fiatEstimate(inv.amount,xlmRates[inv.fiatCurrency||'USD'],inv.fiatCurrency||'USD') ? '<tr><td>Estimate</td><td>≈ '+esc(Tagihan.fiatEstimate(inv.amount,xlmRates[inv.fiatCurrency||'USD'],inv.fiatCurrency||'USD'))+'</td></tr>' : '') +
      '<tr><td>Amount</td><td><strong>' + esc(inv.amount) + ' XLM</strong> (testnet)</td></tr>' +
      '<tr><td>Invoice ID</td><td><code>' + esc(inv.memo) + '</code></td></tr>' +
      '<tr><td>Destination</td><td><code>' + esc(inv.destination) + '</code></td></tr>' +
      (inv.client ? '<tr><td>Client</td><td>' + esc(inv.client) + '</td></tr>' : '') +
      (inv.description ? '<tr><td>Description</td><td>' + esc(inv.description) + '</td></tr>' : '') +
      (inv.due ? '<tr><td>Due</td><td>' + esc(inv.due) + '</td></tr>' : '') +
      (inv.expiry ? '<tr><td>Expires</td><td>' + esc(inv.expiry) + '</td></tr>' : '') +
      '<tr><td>SEP-7 URI</td><td><code>' + esc(Tagihan.sep7Uri(inv)) + '</code></td></tr>' +
      '</table>';
    $('payActions').hidden = false;
    saveHistory(inv, Tagihan.invoiceStatus(inv,null), '');
  }

  function readForm() {
    return {
      destination: $('fDest').value, amount: $('fAmount').value, memo: $('fMemo').value,
      client: $('fClient').value, description: $('fDesc').value, due: $('fDue').value, expiry: $('fExpiry').value, fiatCurrency: $('fCurrency').value, createdAt: new Date().toISOString()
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
    $('copyMsg').textContent='Link copied — send it to your client.';
  });

  $('copySep7').addEventListener('click', function(){ if(currentInvoice&&navigator.clipboard)navigator.clipboard.writeText(Tagihan.sep7Uri(currentInvoice)); $('copyMsg').textContent='SEP-7 URI copied.'; });
  $('clearHistory').addEventListener('click', function(){ try{localStorage.removeItem('tagihanlink-history')}catch(e){} renderHistory(); });
  $('receiptBtn').addEventListener('click', function(){ window.print(); });
  $('pollBtn').addEventListener('click', function(){
    if(pollTimer){clearInterval(pollTimer);pollTimer=null;this.textContent='Auto-check every 10s';return;}
    if(!currentInvoice)return; this.textContent='Stop auto-check';
    var inv=currentInvoice; verifyInvoice(inv,$('payLog'));
    pollTimer=setInterval(function(){ verifyInvoice(inv,$('payLog')); },10000);
  });
  $('fAmount').addEventListener('input',updateFiat); $('fCurrency').addEventListener('change',updateFiat);
  $('payBtn').addEventListener('click', async function () {
    if (!currentInvoice) return;
    var btn = this; btn.disabled = true;
    try { await payInvoice(currentInvoice, $('payLog')); }
    catch (e) { log($('payLog'), 'Error: ' + esc(e.message)); }
    btn.disabled = false;
  });

  $('verifyBtn').addEventListener('click', async function () {
    if (!currentInvoice) return;
    var btn = this; btn.disabled = true;
    try { await verifyInvoice(currentInvoice, $('payLog')); }
    catch (e) { log($('payLog'), 'Error: ' + esc(e.message)); }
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
    } catch (e) { log(el, 'Error: ' + esc(e.message)); }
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
  renderHistory(); loadRates();
  fromHash();
})();
