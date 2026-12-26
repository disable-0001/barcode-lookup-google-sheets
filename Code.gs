/**
 * Barcode lookup for Google Sheets, with the Barcodes.gg API.
 * Paste this file into Extensions > Apps Script, save it, and load the sheet again.
 *
 * Formulas (offline, no token):  =BARCODE_VALID(A2)   =BARCODE_FIX(A2)
 * Menu "Barcodes" (needs a token): product and size, StockX and GOAT price, eBay sold price
 *
 * The next line limits the script to this one spreadsheet. It cannot open your other files.
 * @OnlyCurrentDoc
 *
 * https://github.com/disable-0001/barcode-lookup-google-sheets (MIT)
 */
const API = 'https://barcodes.gg/api/v2';

// rows: how many rows one request answers. '@' keeps a style code or a size as text.
const ACTIONS = {
  product: { head: ['Product', 'Brand', 'Style code', 'US', 'UK', 'EU'], formats: ['@', '@', '@', '@', '@', '@'], rows: 100, run: products_ },
  prices: { head: ['Style code', 'US', 'StockX ask (USD)', 'GOAT ask (USD)', 'GOAT last sale (USD)'], formats: ['@', '@', '0.00', '0.00', '0.00'], rows: 1, run: prices_ },
  sold: { head: ['Median', 'Currency', 'Units sold', 'Sell-through'], formats: ['0.00', '@', '0', '0%'], rows: 1, run: sold_ },
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Barcodes')
    .addItem('Product and size of the selected barcodes', 'lookUpProducts')
    .addItem('StockX and GOAT price of the selected barcodes', 'lookUpPrices')
    .addItem('eBay sold price of the selected cells (90 days)', 'lookUpSold')
    .addSeparator()
    .addItem('Set the API token', 'setToken')
    .addToUi();
}

function lookUpProducts() { fill_('product'); }
function lookUpPrices() { fill_('prices'); }
function lookUpSold() { fill_('sold'); }

function setToken() {
  const ui = SpreadsheetApp.getUi();
  const answer = ui.prompt('API token', 'Make a token on barcodes.gg and paste it here. Only you can read it.', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() === ui.Button.OK) {
    PropertiesService.getUserProperties().setProperty('BARCODES_TOKEN', answer.getResponseText().trim());
  }
}

/**
 * TRUE if the check digit of a UPC, EAN or GTIN is correct. Zeros that the sheet removed do not count as an error.
 * @param {A2:A100} code One cell or a range.
 * @customfunction
 */
function BARCODE_VALID(code) {
  return each_(code, (value) => value === '' ? '' : valid_(fix_(value)));
}

/**
 * Restores the zeros that a sheet removes from the front of a UPC or EAN. Returns text.
 * @param {A2:A100} code One cell or a range.
 * @customfunction
 */
function BARCODE_FIX(code) {
  return each_(code, (value) => value === '' ? '' : fix_(value));
}

function each_(value, f) {
  return Array.isArray(value) ? value.map((row) => row.map(f)) : f(value);
}

function digits_(value) {
  // A long number can arrive as 1.94502875980E+11
  return (typeof value === 'number' ? value.toFixed(0) : String(value)).replace(/[\s-]/g, '');
}

function valid_(code) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const sum = code.split('').reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

function fix_(value) {
  const code = digits_(value);
  if (!/^\d{6,14}$/.test(code)) return code;
  const full = code.length < 8 ? code.padStart(8, '0') : code.length < 12 ? code.padStart(12, '0') : code;
  return valid_(code) || !valid_(full) ? code : full;
}

/** Reads the first column of the selection and writes the answer to the columns on its right. */
function fill_(name) {
  const ui = SpreadsheetApp.getUi();
  const token = PropertiesService.getUserProperties().getProperty('BARCODES_TOKEN');
  if (!token) return ui.alert('First choose Barcodes > Set the API token.');
  const action = ACTIONS[name];
  const range = SpreadsheetApp.getActiveRange();
  const sheet = range.getSheet();
  // A selection of a full column stops at the last row with data.
  const rows = Math.min(range.getNumRows(), sheet.getLastRow() - range.getRow() + 1);
  if (rows < 1) return ui.alert('Select the cells with your barcodes first.');
  const input = sheet.getRange(range.getRow(), range.getColumn(), rows, 1).getValues().map((row) => row[0]);
  const target = sheet.getRange(range.getRow(), range.getColumn() + 1, rows, action.head.length);
  if (target.getDisplayValues().some((row) => row.some((cell) => cell !== ''))) {
    const answer = ui.alert(`The answer goes to ${target.getA1Notation()}. Replace the text in these cells?`, ui.ButtonSet.YES_NO);
    if (answer !== ui.Button.YES) return;
  }
  target.clearContent().setNumberFormats(input.map(() => action.formats));
  let done = 0;
  try {
    // Each answer goes to the sheet at once, so a stop in a long list loses nothing.
    for (; done < rows; done += action.rows) {
      const part = action.run(input.slice(done, done + action.rows), token).map((row) => action.head.map((_, i) => row[i] ?? ''));
      sheet.getRange(range.getRow() + done, range.getColumn() + 1, part.length, action.head.length).setValues(part);
    }
    SpreadsheetApp.getActive().toast(`Columns: ${action.head.join(', ')}`, 'Done', 10);
  } catch (error) {
    ui.alert(`${error.message}. Rows finished: ${Math.min(done, rows)} of ${rows}.`);
  }
}

/** At most 100 codes: the limit of one bulk request. */
function products_(input, token) {
  const codes = input.map((value) => value === '' ? '' : fix_(value));
  const unique = [...new Set(codes.filter((code) => /^\d{8,15}$/.test(code)))];
  const found = {};
  if (unique.length) {
    const body = call_('/barcode/lookup/bulk', token, { barcodes: unique, fields: '*' });
    body.results.forEach((item) => { found[item.query] = item; });
  }
  return codes.map((code) => {
    if (code === '') return [];
    const item = found[code];
    if (!item || !item.found) return [valid_(code) ? 'not found' : 'not a valid barcode'];
    const size = item.barcode.product_size || {};
    const product = item.product;
    return [product.product_name, product.product_brand, product.product_style_code, size.us, size.uk, size.eu];
  });
}

function prices_(input, token) {
  return input.map((value) => {
    if (value === '') return [];
    const path = `/prices/barcode/${encodeURIComponent(fix_(value))}?sites=stockx,alias&currency=USD`;
    const body = call_(path, token);
    if (body.error) return ['not found'];
    const size = (site) => {
      const blocks = body.results.sites.filter((s) => s.site === site && s.currency === 'USD' && !s.is_consign);
      return (blocks.sort((a, b) => a.as_of < b.as_of ? 1 : -1)[0] || { sizes: [] }).sizes[0] || {};
    };
    const goat = size('Alias');
    return [body.results.style_code, (body.results.barcode_size || {}).us, size('StockX').price, goat.ask, goat.last_sale];
  });
}

function sold_(input, token) {
  return input.map((value) => {
    if (value === '') return [];
    const code = fix_(value);
    const search = valid_(code) ? `barcode=${code}` : `q=${encodeURIComponent(value)}`;
    const body = call_(`/prices/sold?${search}&count=10`, token);
    if (body.error) return ['not found'];
    const s = body.summary;
    return [s.median, s.currency, s.units_sold, s.sell_through];
  });
}

function call_(path, token, post) {
  const options = { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, muteHttpExceptions: true };
  if (post) Object.assign(options, { method: 'post', contentType: 'application/json', payload: JSON.stringify(post) });
  const response = UrlFetchApp.fetch(API + path, options);
  const status = response.getResponseCode();
  let body = {};
  try { body = JSON.parse(response.getContentText()); } catch (error) { /* not JSON: the status below explains it */ }
  // A miss is an answer. A wrong token, a limit or an outage stops the run.
  if (status === 200 || status === 404) return body;
  throw new Error(`Barcodes.gg answered with HTTP ${status}: ${body.message || 'try again later'}`);
}
