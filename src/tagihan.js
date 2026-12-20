// TagihanLink core logic — pure functions, shared by browser app and Node tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Tagihan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  function base32Decode(str) {
    var bits = 0, value = 0, out = [];
    for (var i = 0; i < str.length; i++) {
      var idx = B32.indexOf(str[i]);
      if (idx === -1) return null;
      value = (value << 5) | idx; bits += 5;
      if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
    }
    return out;
  }

  // CRC16-XModem, as used by Stellar StrKey encoding.
  function crc16(bytes) {
    var crc = 0x0000;
    for (var i = 0; i < bytes.length; i++) {
      crc ^= bytes[i] << 8;
      for (var j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
        crc &= 0xffff;
      }
    }
    return crc;
  }

  // Validates a Stellar public key (G...) including its checksum.
  function isValidStellarAddress(addr) {
    if (typeof addr !== 'string' || addr.length !== 56 || addr[0] !== 'G') return false;
    var raw = base32Decode(addr);
    if (!raw || raw.length !== 35) return false;
    if (raw[0] !== 0x30) return false; // version byte for public key (6 << 3)
    var payload = raw.slice(0, 33);
    var expected = crc16(payload);
    var actual = raw[33] | (raw[34] << 8); // little-endian checksum
    return expected === actual;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }

  // Stellar memo text limit is 28 bytes.
  function validateInvoice(inv) {
    var errors = [];
    if (!inv || typeof inv !== 'object') return ['Invoice is empty.'];
    if (!isValidStellarAddress(inv.destination || '')) errors.push('Destination must be a valid Stellar public key (starts with G, 56 characters, valid checksum).');
    var amount = Number(inv.amount);
    if (!isFinite(amount) || amount <= 0) errors.push('Amount must be a positive number.');
    if (amount > 0 && Math.round(amount * 1e7) / 1e7 !== amount) errors.push('Amount supports at most 7 decimal places (Stellar precision).');
    if (!inv.memo || !String(inv.memo).trim()) errors.push('Memo / invoice ID is required so the payment can be matched.');
    else if (utf8Bytes(String(inv.memo)) > 28) errors.push('Memo must fit in 28 bytes (Stellar memo limit). Shorten the invoice ID.');
    if (inv.asset && inv.asset !== 'XLM') errors.push('This demo supports native XLM only.');
    return errors;
  }

  function normalizeInvoice(inv) {
    return {
      v: 1,
      destination: String(inv.destination).trim(),
      amount: String(Number(inv.amount)),
      asset: 'XLM',
      memo: String(inv.memo).trim(),
      client: String(inv.client || '').trim().slice(0, 60),
      description: String(inv.description || '').trim().slice(0, 140),
      due: String(inv.due || '').trim().slice(0, 10),
      network: 'testnet'
    };
  }

  function encodeInvoice(inv) {
    var json = JSON.stringify(normalizeInvoice(inv));
    var b64 = typeof Buffer !== 'undefined'
      ? Buffer.from(json, 'utf8').toString('base64')
      : btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeInvoice(code) {
    try {
      var b64 = String(code).replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var json = typeof Buffer !== 'undefined'
        ? Buffer.from(b64, 'base64').toString('utf8')
        : decodeURIComponent(escape(atob(b64)));
      var inv = JSON.parse(json);
      var errors = validateInvoice(inv);
      if (errors.length) return { error: errors.join(' ') };
      return { invoice: normalizeInvoice(inv) };
    } catch (e) {
      return { error: 'This invoice link is damaged or incomplete.' };
    }
  }

  // SEP-7 payment URI, understood by Stellar wallets.
  function sep7Uri(inv) {
    var p = new URLSearchParams({
      destination: inv.destination,
      amount: String(inv.amount),
      memo: inv.memo,
      memo_type: 'MEMO_TEXT',
      msg: ('Invoice ' + inv.memo).slice(0, 300)
    });
    return 'web+stellar:pay?' + p.toString();
  }

  function invoiceLink(baseUrl, inv) {
    return baseUrl.split('#')[0] + '#/pay/' + encodeInvoice(inv);
  }

  // Matches Horizon payment records against an invoice.
  // payments: [{amount, asset_type, to, transaction_hash, created_at, memo?}]
  // Horizon payment records don't carry memo; caller joins tx memo when available.
  function matchPayment(inv, payments) {
    var want = Number(inv.amount);
    for (var i = 0; i < payments.length; i++) {
      var p = payments[i];
      if (p.asset_type !== 'native') continue;
      if (p.to !== inv.destination) continue;
      if (Math.abs(Number(p.amount) - want) > 1e-9) continue;
      if (p.memo !== undefined && p.memo !== null && p.memo !== inv.memo) continue;
      return p;
    }
    return null;
  }

  function shortAddr(addr) {
    return addr && addr.length > 14 ? addr.slice(0, 6) + '…' + addr.slice(-6) : addr;
  }

  return {
    isValidStellarAddress: isValidStellarAddress,
    validateInvoice: validateInvoice,
    normalizeInvoice: normalizeInvoice,
    encodeInvoice: encodeInvoice,
    decodeInvoice: decodeInvoice,
    sep7Uri: sep7Uri,
    invoiceLink: invoiceLink,
    matchPayment: matchPayment,
    shortAddr: shortAddr,
    crc16: crc16
  };
});
