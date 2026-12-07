# Milaan — GST reconciliation for online sellers

A complete website for Indian e-commerce sellers: a landing site (features, supported
marketplaces, pricing, FAQ, guides) and a working app, with a seller dashboard, that turns
marketplace sales reports into a GSTR-1 JSON and reconciles them against what the marketplaces
and suppliers reported.

It is a static site with no server and no build step. Every file a seller drops is read in their
own browser and nothing is uploaded anywhere.

## What it does

**Dashboard** (the app's home, `#dashboard`)
- The period at a glance: net taxable value with the change against the previous saved period,
  GST on sales, returns, TCS credit and GSTR-3B cash to pay.
- Charts: sales by marketplace, GST split into IGST/CGST/SGST/cess, top states and sales by day,
  each with hover and keyboard tooltips and a table view.
- A "before you file" list (GSTR-1 checks, HSN, Table 14, TCS, ITC, payments), the GSTR-1 and
  GSTR-3B due dates, and quick actions. With no reports yet, it shows the three setup steps.
- A white sidebar with every tool (a drawer on phones) and a Plans page. The interface is always
  light, whatever the device's dark-mode setting.

**Returns**
- Reads Amazon (MTR B2C and B2B CSVs), Flipkart (Sales Report XLSX, Shopsy included) and Meesho
  (GST report ZIP with tcs_sales and tcs_sales_return) automatically. The other 13 marketplaces
  (Myntra, JioMart, Ajio, Snapdeal, GlowRoad, LimeRoad, Tata CLiQ, Nykaa, CityMall, FirstCry,
  Pepperfry, Snapmint, Roposo Clout), Shopify, WooCommerce, ShopDeck and any offline register in
  Excel or CSV are read through the column matcher, which remembers each layout.
- GSTR-1: B2B, B2CL (₹1 lakh limit from Aug 2024), B2CS, credit/debit notes (registered and
  unregistered), nil/exempt, HSN summary split into B2B and B2C (4 or 6 digits by turnover),
  documents issued (editable), Table 14 e-commerce supplies, plus out-of-period and other-GSTIN
  checks. Downloads the portal JSON and an Excel working; returns are netted within the period.
- GSTR-3B working: liability from GSTR-1, ITC set off in the Rule 88A order, accepted TCS used from
  the cash ledger, interest (18%, Rule 88B: only on tax still paid in cash) and late fee with the
  turnover-based caps.

**Reconcile**
- TCS vs GSTR-8: your reports against the TCS credit statement, operator by operator.
- ITC vs GSTR-2B: purchase register (Tally, Busy or any sheet) against the 2B JSON/Excel with a
  value tolerance and date window: matched, mismatched, not in 2B (ITC at risk), not in books, and
  a supplier-wise view.
- Payments: marketplace settlement sheet against orders: unpaid orders, high deductions, payments
  without a sale, fee breakdown.

**Run the shop**
- Profit and loss by platform and product (product costs, packaging, fees net of GST credit, other
  spends; costs saved per GSTIN, Excel template).
- Picklist from order exports, as Excel or a printable PDF with tick boxes.
- Shipping label cropper: Meesho, Flipkart and Amazon label PDFs to 4×6 in, 100×150 mm or A6,
  odd/even pages, auto-rotate, keep invoice as a separate page, many files merged into one PDF.

**Free tools**
- GSTR-1 JSON ⇄ Excel converter, portal error-report explainer, JSON validator, bulk GSTIN checker
  (checksum and state), GST / TCS / TDS 194-O / interest / late-fee calculators, due dates for
  monthly and QRMP filers.

**Saved in the browser**
- Several businesses (GSTIN, filing frequency, turnover band, operator GSTINs), saved GSTR-1
  history per GSTIN, and a backup/restore file to move everything to another computer.

## Run it locally

Serve the folder with any static web server, for example:

```
cd milaan-gst
python3 -m http.server 8080
# then open http://localhost:8080
```

Browsers restrict pages opened straight from disk (`file://`), so use a server even for testing.
The spreadsheet and PDF libraries and the font come from the jsDelivr CDN, so the computer needs
internet access the first time a tool uses them.

## Put it online

There is nothing to build and no environment variables: the folder is the website.

### GitHub and Vercel

1. Push this folder to a GitHub repository (the files at the top level, as here).
2. In Vercel: Add New → Project → import the repository. Framework preset: Other. Leave the
   build command and output directory empty (the root folder is served as it is).
3. Deploy. Every push to the main branch publishes again; other branches get preview links.

`vercel.json` sends security headers with every page: a Content-Security-Policy that allows
scripts and fonts only from this site and `cdn.jsdelivr.net`, no framing, `nosniff`, a strict
referrer policy, and no camera, microphone, location or payment access. If you serve the
libraries yourself (see below), you can drop `https://cdn.jsdelivr.net` from that policy.

### GitHub Pages

In the repository on GitHub: Settings → Pages → Build and deployment → Source: Deploy from a
branch → Branch: `main`, folder `/ (root)` → Save. The site appears at
`https://<your-user>.github.io/<repository>/` a minute or two later, and every push to `main`
publishes again. The empty `.nojekyll` file makes GitHub serve the files as they are. GitHub
Pages cannot send the headers in `vercel.json`.

### Anywhere else

Any static host works: Netlify, Cloudflare Pages, GitHub Pages, Firebase Hosting, S3 +
CloudFront, or nginx/Apache on your own server. Copy the headers from `vercel.json` into that
host's own settings if you want the same protection.

When the page runs inside the Claude artifact viewer, files are saved through the viewer's own
save prompt; everywhere else they are ordinary browser downloads.

### Libraries

Loaded on first use from jsDelivr, at exact versions, each checked against a SHA-384 integrity
hash (a changed file is refused):

| Library | Version | Licence | Used for |
| --- | --- | --- | --- |
| SheetJS `xlsx` | 0.18.5 | Apache-2.0 | reading XLSX/XLS/CSV/ZIP, writing Excel |
| `pdfjs-dist` | 3.11.174 | Apache-2.0 | label previews |
| `pdf-lib` | 1.17.1 | MIT | cropping labels, picklist PDF |
| `@fontsource-variable/inter` | 5.2.8 | OFL-1.1 | the Inter font |

To serve them from your own host instead, copy each file to the same path in a folder of your
site (for example `lib/xlsx@0.18.5/dist/xlsx.full.min.js`) and set `LIB_BASE` at the top of
`js/ui.js` to `'lib/'`; the hashes stay valid for identical files. Do the same for the two font
URLs at the top of `css/styles.css` and the preload link in `index.html`.

## Make it yours

| What | Where |
| --- | --- |
| Brand name | `G.BRAND` in `js/core.js`, plus the text, `<title>` and logo SVGs in `index.html` (site header and sidebar) |
| Prices and plan wording | `#pricing` section of `index.html` and the Plans view in `js/app-dash.js` |
| Sidebar links and icons | `<aside class="side">` in `index.html` |
| Colours and type | variables at the top of `css/styles.css` (the blue for buttons and the active menu item is `--brand`) |
| Marketplace list on the home page | `#platforms` section of `index.html` |

The "Seller Plus" and "CA and agencies" plans are shown as *coming soon*: accounts, sync across
devices, reminders, staff logins and payments need a backend, which this static site does not have.
The site shows no contact address; add one in the footer of `index.html` if you want one.

## Privacy model

- The only outside requests are for the font and the three libraries above, from jsDelivr. They
  carry no file and no figure.
- Files are parsed in memory and forgotten when the tab closes.
- Settings live in `localStorage` (keys starting with `milaan:`): businesses, options, column
  layouts, product costs, label crop boxes. Saved GSTR-1 history lives in IndexedDB.
- Clearing the browser's site data removes everything; the Businesses page offers a backup file.
- On Vercel, the Content-Security-Policy in `vercel.json` stops the page from loading scripts or
  sending data anywhere except this site and the CDN above.

## GST rules built in (review when CBIC changes them)

| Rule | Value used | Code |
| --- | --- | --- |
| B2CL threshold | ₹1,00,000 for invoices from 1 Aug 2024 (₹2,50,000 before) | `js/gstr1.js` |
| TCS rate (Sec 52) | 0.5% (0.25% CGST + 0.25% SGST, or 0.5% IGST) from 10 Jul 2024 | `js/reco.js`, `js/tools.js` |
| HSN digits | 4 up to ₹5 crore AATO, 6 above; HSN split B2B/B2C | `js/gstr1.js` |
| Table 14 | supplies through e-commerce operators (sec 52 / `supeco.clttx`) | `js/gstr1.js` |
| ITC set-off | Rule 88A order | `js/reco.js` |
| Interest | 18% a year on tax paid in cash after the due date (Rule 88B) | `js/reco.js` |
| Late fee | ₹50/day (₹20 for nil returns), capped ₹2,000 / ₹5,000 / ₹10,000 by turnover, ₹500 for nil | `js/reco.js` |
| Due dates | GSTR-1 11th; GSTR-3B 20th; QRMP: GSTR-1 13th, GSTR-3B 22nd/24th by state | `js/reco.js`, `js/tools.js` |
| TDS 194-O | 0.1% | `js/tools.js` |

## Files

```
index.html            landing site and app shell (sidebar, top bar)
vercel.json           security headers for Vercel
.nojekyll             tells GitHub Pages to serve the files as they are
css/styles.css        all styles (one light theme)
js/core.js            helpers, GSTIN checks, states, storage
js/ingest.js          report reading, platform detection, column matching
js/gstr1.js           GSTR-1 build, JSON and Excel output
js/reco.js            GSTR-3B, TCS, ITC, payments, P&L, picklist
js/tools.js           JSON ⇄ Excel, validator, error report, calculators, due dates
js/sample.js          the sample seller (generated data)
js/ui.js              app shell: routing, downloads, dialogs, shared widgets
js/app.js             upload, GSTR-1, businesses, history views
js/app-reco.js        TCS, GSTR-3B, ITC, payments, P&L, picklist views
js/app-tools.js       free tool views
js/labels.js          label cropper
js/app-dash.js        dashboard and plans views
```

## Disclaimer

Not affiliated with GSTN, CBIC or any marketplace. The working is a preparation aid: check the
figures before you file, and ask a tax professional when in doubt.
