// Self-check: node src/lib/crypto-logic.check.ts. The dock's Crypto filters and run time (NousCrypto.tsx, stable 94db0aa607).
import assert from 'node:assert/strict';

// @ts-ignore: Node needs the extension.
import { cryptoTest, daysRun, matchesMethod, registryField } from './crypto-logic.ts';

const row = (id: string, verdict: string, extra: object = {}) => ({ id, method: 'Funding-rate arbitrage', category: 'Arbitrage', success: '', monthly: '', capital: '', risk: '',
  verdict, verdictText: '', sources: [], sourceText: '', registry: { where: 'Binance testnet', Status: 'done' }, hours: null, retestOf: null, retests: [], reasons: [], ...extra });

assert.equal(daysRun(null), null);
assert.equal(daysRun(0), '0 d');
assert.equal(daysRun(5), '5 h');
assert.equal(daysRun(60), `${(2.5).toLocaleString()} d`);
assert.equal(cryptoTest('all')(row('M1', 'FAIL') as never), true);
assert.equal(cryptoTest('FAIL')(row('M1', 'FAIL') as never), true);
assert.equal(cryptoTest('PASS')(row('M1', 'FAIL') as never), false);
assert.equal(cryptoTest('second')(row('M1-n2', 'PASS', { retestOf: 'M1' }) as never), true);
assert.equal(cryptoTest('second')(row('M1', 'PASS', { retests: ['M1-n2'] }) as never), true);
assert.equal(cryptoTest('second')(row('M2', 'PASS') as never), false);
assert.equal(matchesMethod(row('M1', 'FAIL') as never, 'funding binance'), true);
assert.equal(matchesMethod(row('M1', 'FAIL') as never, 'funding kraken'), false);
assert.equal(registryField(row('M1', 'FAIL') as never, 'status'), 'done');
assert.equal(registryField(row('M1', 'FAIL') as never, 'owner'), null);
console.log('crypto-logic: ok');
