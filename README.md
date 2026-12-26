# Barcode lookup for Google Sheets

## Short answer

To look up barcodes in Google Sheets, [copy this template](https://docs.google.com/spreadsheets/d/1qpRN5-3W6XqieJmQZ4uMVChK6FbFpU-qj9M0hy3UYgU/copy), put your UPC or EAN codes in column A, and choose an item in the menu **Barcodes**.
The script writes the product name, brand, style code and size next to each code. It can also write the StockX and GOAT price or the eBay sold price.
One request answers up to 100 products, so a list of 1,000 barcodes needs 10 requests.

The product data covers sneakers and streetwear. The eBay sold price works for every product on eBay.
The data comes from the API of [Barcodes.gg](https://barcodes.gg). We run it, and this repository is ours.

![Google Sheets with four barcodes in column A and the product, brand, style code and US, UK and EU size on the right](examples/product-and-size.png)

## Install

**With the template:** [make a copy](https://docs.google.com/spreadsheets/d/1qpRN5-3W6XqieJmQZ4uMVChK6FbFpU-qj9M0hy3UYgU/copy) in your Google Drive. The menu works only in your own copy.

**In a sheet that you already have:**

1. Open **Extensions > Apps Script**.
2. Replace the text in the editor with [Code.gs](Code.gs) and save it.
3. Load the sheet again. The menu **Barcodes** appears next to **Help**.

Then set the token:

1. Make an account on [barcodes.gg](https://barcodes.gg/pricing). A new account has 250 test calls for 7 days, without a payment method.
2. Make an API token that can look up barcodes and read resale prices.
3. Choose **Barcodes > Set the API token** and paste the token.

At the first use Google asks for your permission. It also shows "Google hasn't verified this app", because the script is your own copy and not an add-on from a store.
The script asks for two permissions: this one spreadsheet, and the connection to an external service (the API).

## The menu

Select the cells with your barcodes first. The answer goes to the columns on the right. The script asks you before it replaces text.

| Menu item | Columns | Calls |
|---|---|---|
| Product and size | product, brand, style code, US, UK and EU size | 1 for each different code that is found |
| StockX and GOAT price | style code, US size, StockX ask, GOAT ask, GOAT last sale (USD) | 1 for each row with a price |
| eBay sold price (90 days) | median, currency, units sold, sell-through | 1 for each row with an answer |

The eBay item also takes words, for example `nike dunk low panda`. It reads ebay.com.

![StockX ask, GOAT ask and GOAT last sale for three barcodes](examples/stockx-and-goat-price.png)

![Median eBay sold price, units sold and sell-through for a barcode and for the words nike dunk low panda](examples/ebay-sold-price.png)

These are real answers from 26 December 2026.

## Formulas without a token

| Formula | Answer |
|---|---|
| `=BARCODE_VALID(A2)` | `TRUE` if the check digit of the UPC, EAN or GTIN is correct |
| `=BARCODE_FIX(A2)` | the code with the zeros that the sheet removed, as text |

Both formulas also take a range: `=BARCODE_VALID(A2:A500)`.

## Why does Google Sheets remove the zero of a barcode?

A sheet reads `030888324103` as a number and shows `30888324103`. The code then has 11 digits and most tools do not find it.
Two ways to correct it:

- Select the column, choose **Format > Number > Plain text**, and paste the codes again.
- Use `=BARCODE_FIX(A2)`. It adds zeros only when the check digit is correct afterwards.

The menu items correct the zeros for you.

## Limits

- Google stops a script after some minutes (6 minutes for a normal account). The product item is fast. The two price items send one request for each row, so select the rows in parts. Rows that are finished stay in the sheet.
- An empty price cell means that the marketplace has no price for that size. It does not mean zero.
- "not found" means that the code is correct but the database does not know it.
- A correct check digit does not prove that a product is genuine.

## Test

`node test.mjs` checks the code without a connection. With `BARCODES_TOKEN` set, it also calls the API.

## Related

- [ebay-sold-prices-api](https://github.com/disable-0001/ebay-sold-prices-api): sold prices in Python and Node.js, with CSV files
- [stockx-goat-price-compare](https://github.com/disable-0001/stockx-goat-price-compare): StockX against GOAT for each size
- [barcode-validator](https://github.com/disable-0001/barcode-validator): check digits in the browser
- [API documentation](https://barcodes.gg/guide/)

MIT license. This project has no connection with Google, StockX, GOAT or eBay.
