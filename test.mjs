// node test.mjs                       offline
// BARCODES_TOKEN=... node test.mjs    also calls the API (3 products, 1 price, 1 eBay search)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const token = process.env.BARCODES_TOKEN;
let fake = null; // (url, options) => [status, body]
const UrlFetchApp = {
  fetch(url, o) {
    if (fake) {
      const [status, body] = fake(url, o);
      return { getResponseCode: () => status, getContentText: () => body };
    }
    const args = ['-s', '-m', '60', '-w', '\n%{http_code}', '-A', 'barcode-lookup-google-sheets-test/1'];
    for (const [k, v] of Object.entries(o.headers)) args.push('-H', `${k}: ${v}`);
    if (o.payload) args.push('-H', 'Content-Type: application/json', '-d', o.payload);
    const out = execFileSync('curl', [...args, url], { encoding: 'utf8' });
    const cut = out.lastIndexOf('\n');
    return { getResponseCode: () => Number(out.slice(cut + 1)), getContentText: () => out.slice(0, cut) };
  },
};
const g = vm.createContext({ UrlFetchApp });
vm.runInContext(readFileSync(new URL('Code.gs', import.meta.url), 'utf8'), g);
const plain = (x) => JSON.parse(JSON.stringify(x));

// Formulas
assert.equal(g.BARCODE_VALID('194182854817'), true);
assert.equal(g.BARCODE_VALID('194182854818'), false);
assert.equal(g.BARCODE_VALID(4006381333931), true);
assert.equal(g.BARCODE_VALID(30888324103), true);
assert.equal(g.BARCODE_FIX(30888324103), '030888324103'); // the sheet removed one zero
assert.equal(g.BARCODE_FIX(12345670), '12345670');        // a correct EAN-8 stays
assert.equal(g.BARCODE_FIX('1941 8285-4817'), '194182854817');
assert.equal(g.BARCODE_FIX('DD1391-100'), 'DD1391100');
assert.deepEqual(plain(g.BARCODE_VALID([['194182854817'], ['']])), [[true], ['']]);

// fill_ on a small model of a sheet: 250 codes are 3 bulk requests, and the rows keep their order
const many = Array.from({ length: 250 }, (_, i) => String(100000000000 + i));
const cells = [...many, '', 'abc'].map((v) => [v, '', '', '', '', '', '']);
const alerts = [];
const at = (row, col, n, w) => ({
  getRow: () => row, getColumn: () => col, getNumRows: () => n, getSheet: () => sheet, getA1Notation: () => 'B1:G252',
  getValues: () => cells.slice(row - 1, row - 1 + n).map((r) => r.slice(col - 1, col - 1 + w)),
  getDisplayValues() { return this.getValues().map((r) => r.map(String)); },
  clearContent() { return this.setValues(Array.from({ length: n }, () => Array(w).fill(''))); },
  setNumberFormats(f) { assert.deepEqual([f.length, f[0].length], [n, w]); return this; },
  setValues(v) { assert.deepEqual([v.length, v[0].length], [n, w]); v.forEach((r, i) => cells[row - 1 + i].splice(col - 1, w, ...r)); return this; },
});
const sheet = { getLastRow: () => cells.length, getRange: at };
let answer = 'YES';
Object.assign(g, {
  SpreadsheetApp: {
    getUi: () => ({ alert: (m) => (alerts.push(m), answer), ButtonSet: {}, Button: { YES: 'YES' } }),
    getActiveRange: () => at(1, 1, 1000, 1), getActive: () => ({ toast() {} }),
  },
  PropertiesService: { getUserProperties: () => ({ getProperty: () => 't' }) },
});
let requests = 0;
fake = (url, o) => {
  requests++;
  const results = JSON.parse(o.payload).barcodes.map((q) => ({
    query: q, found: true, barcode: { product_size: { us: q.slice(-2) } }, product: { product_name: q },
  }));
  return [200, JSON.stringify({ results })];
};
g.lookUpProducts();
assert.equal(requests, 3);
assert.deepEqual(cells[249].slice(0, 5), [many[249], many[249], '', '', '49']);
assert.equal(cells[250][1], '');
assert.equal(cells[251][1], 'not a valid barcode');
assert.equal(alerts.length, 0);
answer = 'NO'; // text on the right stays when the user says no
g.lookUpSold();
assert.equal(requests, 3);
assert.match(alerts[0], /Replace the text/);
answer = 'YES';
fake = () => [429, '{"message":"Too many"}'];
g.lookUpProducts();
assert.match(alerts.at(-1), /HTTP 429: Too many. Rows finished: 0 of 252/);
fake = () => [403, '{"message":"No calls left"}'];
assert.throws(() => g.products_(['194182854817'], 't'), /HTTP 403: No calls left/);
fake = () => [502, '<html>'];
assert.throws(() => g.prices_(['194182854817'], 't'), /HTTP 502/);
fake = null;

if (token) {
  console.log(plain(g.products_([30888324103, '194502875980', '999999999993'], token)));
  console.log(plain(g.prices_(['030888324103'], token)));
  console.log(plain(g.sold_(['lego 75192 -box'], token)));
}
console.log('ok');
