'use strict';
const assert = require('node:assert');
const T = require('../src/tagihan.js');

// Known-valid Stellar testnet-style public key (generated for tests, checksum verified by SDK in proof script)
const VALID = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H'; // Stellar docs example address
assert.strictEqual(T.isValidStellarAddress(VALID), true, 'docs address should validate');
assert.strictEqual(T.isValidStellarAddress(VALID.slice(0, 55) + 'A'), false, 'bad checksum rejected');
assert.strictEqual(T.isValidStellarAddress('S' + VALID.slice(1)), false, 'secret key rejected as destination');
assert.strictEqual(T.isValidStellarAddress(''), false);
assert.strictEqual(T.isValidStellarAddress(null), false);

const inv = { destination: VALID, amount: '25.5', memo: 'INV-2026-001', client: 'Acme', description: 'Design' };
assert.deepStrictEqual(T.validateInvoice(inv), []);
assert.ok(T.validateInvoice({ ...inv, amount: '0' }).length, 'zero amount rejected');
assert.ok(T.validateInvoice({ ...inv, amount: '-5' }).length, 'negative amount rejected');
assert.ok(T.validateInvoice({ ...inv, amount: '1.12345678' }).length, '8 decimals rejected');
assert.ok(T.validateInvoice({ ...inv, memo: 'X'.repeat(29) }).length, 'memo >28 bytes rejected');
assert.ok(T.validateInvoice({ ...inv, memo: '' }).length, 'empty memo rejected');
assert.ok(T.validateInvoice({ ...inv, destination: 'GABC' }).length, 'bad destination rejected');

const code = T.encodeInvoice(inv);
const back = T.decodeInvoice(code);
assert.strictEqual(back.invoice.destination, VALID);
assert.strictEqual(back.invoice.amount, '25.5');
assert.strictEqual(back.invoice.memo, 'INV-2026-001');
assert.ok(T.decodeInvoice('!!!not-base64!!!').error, 'garbage link rejected');
assert.ok(T.decodeInvoice(T.encodeInvoice({ ...inv, memo: 'INV-✓-unicode' })).invoice, 'unicode memo round-trips');

const uri = T.sep7Uri(T.normalizeInvoice(inv));
assert.ok(uri.startsWith('web+stellar:pay?'), 'SEP-7 scheme');
assert.ok(uri.includes('destination=' + VALID));
assert.ok(uri.includes('memo_type=MEMO_TEXT'));
assert.ok(uri.includes('amount=25.5'));

const link = T.invoiceLink('https://example.github.io/tagihanlink/#/old', inv);
assert.ok(link.startsWith('https://example.github.io/tagihanlink/#/pay/'));

const payments = [
  { amount: '10.0000000', asset_type: 'native', to: VALID, transaction_hash: 'aaa', memo: 'INV-2026-001' },
  { amount: '25.5000000', asset_type: 'native', to: VALID, transaction_hash: 'bbb', memo: 'OTHER' },
  { amount: '25.5000000', asset_type: 'credit_alphanum4', to: VALID, transaction_hash: 'ccc', memo: 'INV-2026-001' },
  { amount: '25.5000000', asset_type: 'native', to: VALID, transaction_hash: 'ddd', memo: 'INV-2026-001' }
];
assert.strictEqual(T.matchPayment(T.normalizeInvoice(inv), payments).transaction_hash, 'ddd', 'exact match only');
assert.strictEqual(T.matchPayment(T.normalizeInvoice(inv), payments.slice(0, 3)), null, 'no false positive');

console.log('All TagihanLink core tests passed.');
