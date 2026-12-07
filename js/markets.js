/* Milaan GST — marketplace cards: badges, the reports each marketplace needs, and where to download them.
   Menu paths come from seller help pages and filing guides; marketplaces rename menus now and then,
   so every panel says so. The site owner can hide, reorder, label or add marketplaces and upload
   logos in the admin panel (config/site.json). */
(function (root) {
  'use strict';
  const G = root.GST;
  const esc = G.esc;

  // r(id, name, file, need, path, text, extra)
  const r = (id, name, file, need, path, text, extra) => Object.assign({ id, name, file, need, path, text, sign: 'auto', kind: 'sales' }, extra || {});
  const GENERIC = (name) => [r('gst', 'GST or tax sales report', 'XLSX or CSV', 'Required', ['Seller panel', 'Reports or Payments', 'GST / tax report'], 'Download the report for the return period. ' + name + ' does not publish a fixed layout, so Milaan matches the columns for you; if a file shows Columns missing, match them once and Milaan remembers them.')];
  const SHEET = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 9h16M4 15h16M10 3v18" stroke="currentColor" stroke-width="2"/></svg>';
  const SHOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v10h16V10M3 6l2-3h14l2 3v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

  // Real logos, drawn inline. Sources, all CC0: Amazon from CoreUI Brands, Flipkart from Simple Icons,
  // Shopify and WooCommerce from SVG Logos by Gil Barbara. The marks are the trademarks of their owners and
  // are shown only to say which reports Milaan reads. The site owner can add other logos in the admin panel.
  const LOGO = {
    amazon: { vb: '0 0 32 32', tile: '#ffffff', fit: '70%', inner: '<path fill="#221f1f" d="M8.81 15.73Q8.81 13.72 9.8 12.3C10.8 10.88 11.37 10.63 12.53 10.15 13.58 9.7 14.87 9.38 16.41 9.19A70 70 0 0 1 18.97 8.95V8.46C18.97 7.22 18.83 6.39 18.57 5.96 18.16 5.39 17.53 5.09 16.65 5.09H16.41C15.77 5.16 15.21 5.35 14.75 5.71 14.28 6.07 13.97 6.55 13.85 7.17Q13.72 7.77 13.26 7.85L9.9 7.43C9.58 7.35 9.41 7.19 9.41 6.91 9.41 6.85 9.42 6.79 9.44 6.71 9.77 4.99 10.58 3.71 11.87 2.87 13.16 2.05 14.66 1.57 16.38 1.47H17.11C19.3 1.47 21.05 2.05 22.29 3.19 22.47 3.39 22.65 3.59 22.83 3.83 22.99 4.05 23.13 4.25 23.21 4.43 23.3 4.61 23.41 4.87 23.47 5.19 23.54 5.53 23.61 5.75 23.65 5.87 23.68 6.01 23.73 6.27 23.75 6.69S23.77 7.35 23.77 7.43V14.47C23.77 14.97 23.86 15.43 23.99 15.85 24.13 16.27 24.27 16.57 24.41 16.75L25.1 17.65C25.22 17.83 25.27 17.99 25.27 18.13Q25.27 18.37 25.03 18.54C23.43 19.94 22.55 20.7 22.42 20.82Q22.09 21.1 21.58 20.89C21.32 20.66 21.08 20.44 20.88 20.23L20.46 19.76A11 11 0 0 1 20.04 19.2L19.64 18.62C18.56 19.8 17.5 20.54 16.44 20.84 15.78 21.04 14.98 21.14 14 21.14 12.52 21.14 11.28 20.69 10.32 19.77 9.36 18.84 8.88 17.54 8.88 15.84L8.81 15.75ZM13.82 15.15Q13.82 16.28 14.39 16.97C14.77 17.42 15.29 17.65 15.92 17.65 15.99 17.65 16.07 17.65 16.18 17.63A2 2 0 0 1 16.41 17.59C17.22 17.38 17.84 16.86 18.3 16.03 18.53 15.65 18.68 15.25 18.79 14.81 18.91 14.38 18.94 14.03 18.96 13.74 18.98 13.48 18.98 13.03 18.98 12.4V11.69C17.86 11.69 17.01 11.76 16.42 11.93 14.72 12.4 13.86 13.48 13.86 15.17L13.82 15.14Z"/><path fill="#ff9900" d="M0.06 24.03C0.16 23.87 0.31 23.86 0.53 24 5.37 26.81 10.65 28.22 16.35 28.22Q22.05 28.22 27.62 26.09L28.03 25.91C28.22 25.82 28.35 25.77 28.42 25.73 28.73 25.61 28.95 25.67 29.13 25.91 29.29 26.14 29.25 26.35 28.97 26.55 28.63 26.8 28.16 27.09 27.63 27.42Q25.14 28.9 22.04 29.72A23.4 23.4 0 0 1 16.02 30.53Q11.49 30.53 7.44 28.95A23.9 23.9 0 0 1 0.2 24.49C0.07 24.39 0 24.28 0 24.19 0 24.13 0.03 24.07 0.07 24.02ZM26.03 24.52C26.07 24.44 26.13 24.38 26.21 24.3A4.7 4.7 0 0 1 27.61 23.63 11 11 0 0 1 29.76 23.31Q30.04 23.28 30.31 23.35C31.17 23.43 31.7 23.57 31.87 23.79 31.95 23.91 31.99 24.09 31.99 24.31V24.51C31.99 25.19 31.8 25.99 31.43 26.91 31.06 27.83 30.55 28.57 29.9 29.15 29.8 29.23 29.71 29.27 29.63 29.27 29.59 29.27 29.55 29.27 29.51 29.25 29.39 29.19 29.37 29.1 29.43 28.93 30.15 27.25 30.5 26.07 30.5 25.41 30.5 25.21 30.46 25.05 30.39 24.95 30.19 24.73 29.65 24.61 28.75 24.61Q28.27 24.61 27.6 24.67C27.11 24.74 26.66 24.79 26.26 24.85Q26.08 24.85 26.02 24.79C25.98 24.76 25.97 24.73 25.99 24.69 25.99 24.67 26 24.65 26.02 24.6V24.53Z"/>' },
    flipkart: { vb: '0 0 24 24', tile: '#2874f0', fit: '66%', inner: '<path fill="#ffe11b" d="M3.833 1.333a1 1 0 0 0-.333.061V1c0-.551.449-1 1-1h14.667c.551 0 1 .449 1 1v.333zm17.334 2.334H2.833c-.551 0-1 .449-1 1V23c0 .551.449 1 1 1h7.3l1.098-5.645h-2.24c-.051 0-5.158-.241-5.158-.241l4.639-.327l-.078-.366l-1.978-.285l1.882-.158l-.124-.449l-3.075-.467s3.341-.373 3.392-.373h3.232l.247-1.331c.289-1.616.945-2.807 1.973-3.693c1.033-.892 2.344-1.332 3.937-1.332c.643 0 1.053.151 1.231.463c.118.186.201.516.279.859c.074.352.14.671.095.903c-.057.345-.461.465-1.197.465h-.253c-1.327 0-2.134.763-2.405 2.31l-.243 1.355h1.54c.574 0 .781.402.622 1.306c-.17.941-.539 1.36-1.111 1.36H14.9L13.804 24h7.362c.551 0 1-.449 1-1V4.667a1 1 0 0 0-.999-1M20.5 2.333A.334.334 0 0 0 20.167 2H3.833a.334.334 0 0 0-.333.333V3h17z"/>' },
    shopify: { vb: '0 0 256 292', tile: '#ffffff', fit: '64%', inner: '<path fill="#95bf46" d="M223.774 57.34c-.201-1.46-1.48-2.268-2.537-2.357a19614 19614 0 0 0-23.383-1.743s-15.507-15.395-17.209-17.099c-1.703-1.703-5.029-1.185-6.32-.805c-.19.056-3.388 1.043-8.678 2.68c-5.18-14.906-14.322-28.604-30.405-28.604c-.444 0-.901.018-1.358.044C129.31 3.407 123.644.779 118.75.779c-37.465 0-55.364 46.835-60.976 70.635c-14.558 4.511-24.9 7.718-26.221 8.133c-8.126 2.549-8.383 2.805-9.45 10.462C21.3 95.806.038 260.235.038 260.235l165.678 31.042l89.77-19.42S223.973 58.8 223.775 57.34M156.49 40.848l-14.019 4.339c.005-.988.01-1.96.01-3.023c0-9.264-1.286-16.723-3.349-22.636c8.287 1.04 13.806 10.469 17.358 21.32m-27.638-19.483c2.304 5.773 3.802 14.058 3.802 25.238c0 .572-.005 1.095-.01 1.624c-9.117 2.824-19.024 5.89-28.953 8.966c5.575-21.516 16.025-31.908 25.161-35.828m-11.131-10.537c1.617 0 3.246.549 4.805 1.622c-12.007 5.65-24.877 19.88-30.312 48.297l-22.886 7.088C75.694 46.16 90.81 10.828 117.72 10.828"/><path fill="#5e8e3e" d="M221.237 54.983a19614 19614 0 0 0-23.383-1.743s-15.507-15.395-17.209-17.099c-.637-.634-1.496-.959-2.394-1.099l-12.527 256.233l89.762-19.418S223.972 58.8 223.774 57.34c-.201-1.46-1.48-2.268-2.537-2.357"/><path fill="#fff" d="m135.242 104.585l-11.069 32.926s-9.698-5.176-21.586-5.176c-17.428 0-18.305 10.937-18.305 13.693c0 15.038 39.2 20.8 39.2 56.024c0 27.713-17.577 45.558-41.277 45.558c-28.44 0-42.984-17.7-42.984-17.7l7.615-25.16s14.95 12.835 27.565 12.835c8.243 0 11.596-6.49 11.596-11.232c0-19.616-32.16-20.491-32.16-52.724c0-27.129 19.472-53.382 58.778-53.382c15.145 0 22.627 4.338 22.627 4.338"/>' },
    woocommerce: { vb: '0 0 256 153', tile: '#ffffff', fit: '78%', inner: '<path fill="#7f54b3" fill-rule="evenodd" d="M232.138 0H23.759C10.572 0-.103 10.78.001 23.862v79.542c0 13.187 10.676 23.863 23.863 23.863h98.694l45.11 25.118l-10.258-25.118h74.728c13.187 0 23.862-10.676 23.862-23.863V23.862C256 10.675 245.325 0 232.138 0M19.364 18.42c-2.93.21-5.128 1.256-6.594 3.245c-1.465 1.883-1.988 4.29-1.674 7.012q9.262 58.871 17.269 79.437c2.093 5.023 4.5 7.431 7.326 7.222c4.396-.315 9.629-6.385 15.804-18.211q4.867-10.048 15.07-30.143c5.652 19.781 13.397 34.643 23.13 44.586c2.722 2.825 5.548 4.081 8.268 3.872c2.408-.21 4.292-1.465 5.548-3.768q1.57-2.982 1.256-6.907c-.628-9.524.314-22.816 2.93-39.876c2.721-17.583 6.07-30.247 10.152-37.782c.837-1.57 1.151-3.14 1.047-5.024c-.21-2.407-1.256-4.395-3.245-5.965c-1.988-1.57-4.186-2.303-6.593-2.094c-3.035.21-5.338 1.675-6.908 4.605c-6.489 11.827-11.094 30.98-13.815 57.563C84.358 66.145 81.01 54.32 78.392 40.4c-1.15-6.175-3.977-9.106-8.582-8.792q-4.71.315-7.85 6.28L39.04 81.53c-3.768-15.176-7.326-33.7-10.57-55.574q-1.1-8.164-9.106-7.536m201.68 7.536c7.431 1.57 12.978 5.547 16.746 12.14c3.349 5.652 5.023 12.455 5.023 20.619c0 10.78-2.72 20.618-8.163 29.618c-6.28 10.467-14.443 15.7-24.595 15.7q-2.67 0-5.652-.629c-7.43-1.57-12.978-5.546-16.746-12.14q-5.023-8.634-5.023-20.723q0-16.17 8.163-29.514c6.385-10.466 14.548-15.699 24.596-15.699q2.669 0 5.651.628m-4.395 56.62c3.872-3.453 6.488-8.581 7.954-15.489c.418-2.407.732-5.023.732-7.744c0-3.036-.628-6.28-1.884-9.525c-1.57-4.081-3.663-6.28-6.175-6.802c-3.767-.733-7.43 1.36-10.884 6.489c-2.826 3.977-4.606 8.163-5.547 12.454c-.524 2.407-.733 5.024-.733 7.64c0 3.035.628 6.28 1.884 9.524c1.57 4.082 3.663 6.28 6.175 6.803c2.616.523 5.442-.628 8.478-3.35m-44.481-44.48c-3.768-6.593-9.42-10.57-16.746-12.14q-2.983-.628-5.652-.628c-10.047 0-18.21 5.233-24.595 15.7q-8.164 13.343-8.163 29.513q0 12.09 5.023 20.723c3.768 6.594 9.315 10.57 16.746 12.14q2.982.628 5.652.628c10.152 0 18.315-5.232 24.595-15.699c5.442-9 8.163-18.839 8.163-29.618c0-8.164-1.675-14.967-5.023-20.618M158.98 67.088c-1.465 6.908-4.082 12.036-7.954 15.49c-3.035 2.721-5.86 3.872-8.477 3.35c-2.512-.524-4.606-2.722-6.175-6.804c-1.256-3.244-1.884-6.489-1.884-9.524c0-2.616.209-5.233.733-7.64c.941-4.291 2.72-8.477 5.546-12.454c3.455-5.129 7.118-7.222 10.885-6.49c2.512.524 4.605 2.722 6.175 6.803c1.256 3.245 1.884 6.49 1.884 9.525c0 2.72-.21 5.337-.733 7.744"/>' }
  };

  const MARKETS = {
    amazon: {
      mark: 'a', bg: '#232f3e', ink: '#ff9900', svg: LOGO.amazon, short: 'MTR B2C and MTR B2B',
      reports: [
        r('mtr-b2c', 'MTR B2C', 'ZIP or CSV', 'Required', ['Seller Central', 'Reports', 'Tax Document Library', 'Merchant Tax Report (MTR)'], 'Set Include transactions to B2C, pick the month, then download.', { re: /MTR B2C/ }),
        r('mtr-b2b', 'MTR B2B', 'ZIP or CSV', 'If you have business orders', ['Seller Central', 'Reports', 'Tax Document Library', 'Merchant Tax Report (MTR)'], 'Same report with Include transactions set to B2B. Every B2B order must be reported invoice by invoice.', { re: /MTR B2B/ })
      ],
      notes: ['Add the downloaded ZIP or CSV as it is.', 'A cancellation in the MTR only reverses a shipment that is in the same file.', 'Amazon’s fees are billed separately; their GST reaches you as input tax credit through GSTR-2B.']
    },
    flipkart: {
      mark: 'F', bg: '#2874f0', ink: '#ffe500', svg: LOGO.flipkart, short: 'Sales Report and Cash Back Report',
      reports: [
        r('sales', 'Sales Report', 'XLSX', 'Required', ['Seller Hub', 'Reports', 'Report Centre', 'Tax Reports', 'Sales Report'], 'Pick the month, generate the report, then download it. Shopsy orders are included.', { re: /Flipkart Sales Report/ }),
        r('cashback', 'Cash Back Report', 'XLSX', 'If you have any', ['Seller Hub', 'Reports', 'Report Centre', 'Tax Reports', 'Cash Back Report'], 'Credit and debit notes Flipkart raised for cash back offers.', { re: /Cash Back/ })
      ],
      notes: ['The Sales Report download has several sheets. Milaan reads the sheets it needs and leaves out the rest.']
    },
    meesho: {
      mark: 'M', bg: '#7b1f6f', ink: '#ffffff', short: 'GST report ZIP and tax invoices',
      reports: [
        r('gst', 'GST report', 'ZIP', 'Required', ['Supplier Panel', 'Payments', 'Download', 'GST Report'], 'Pick the month and add the ZIP as it is. Its tcs_sales and tcs_sales_return files are read together.', { re: /Meesho tcs_sales/ }),
        r('invoices', 'Tax invoice details', 'XLSX', 'Recommended', ['Supplier Panel', 'Payments', 'Tax Invoice'], 'The list of invoice numbers by sub-order. The GST report has no invoice numbers, and Table 13 (documents issued) needs them.', { kind: 'invoices', re: /^Invoice numbers/ })
      ],
      notes: ['Without the tax invoice file, enter your Meesho invoice series under Documents in GSTR-1 review.']
    },
    myntra: {
      mark: 'M', bg: '#ff3f6c', ink: '#ffffff', short: 'GSTR-1 Packed, RT and RTO files',
      reports: [
        r('packed', 'GSTR-1 Packed File', 'XLSX or CSV', 'Required', ['Seller Panel', 'Reports', 'GST Reports', 'GSTR-1 Packed File'], 'Orders packed and shipped in the month.', { sign: 'sale' }),
        r('rt', 'GSTR Report RT', 'XLSX or CSV', 'If you have any', ['Seller Panel', 'Reports', 'GST Reports', 'GSTR Report RT'], 'Customer returns. Every row is read as a return.', { sign: 'return' }),
        r('rto', 'GSTR Report RTO', 'XLSX or CSV', 'If you have any', ['Seller Panel', 'Reports', 'GST Reports', 'GSTR Report RTO'], 'Orders returned to origin. Every row is read as a return.', { sign: 'return' })
      ],
      notes: ['Some sellers find these files under Partner Portal → Payment → Monthly Reports → Others.', 'If a file shows Columns missing, match them once and Milaan remembers them for next month.']
    },
    jiomart: { mark: 'J', bg: '#0078ad', ink: '#ffffff', short: 'GST Invoice Report', reports: [r('gst', 'GST Invoice Report', 'XLSX or CSV', 'Required', ['Seller Panel', 'Reports', 'Sales Reports', 'GST Invoice Report'], 'Pick the month and download.')] },
    ajio: { mark: 'A', bg: '#2c4152', ink: '#ffffff', short: 'DropShip GST Report', reports: [r('gst', 'DropShip GST Report', 'XLSX or CSV', 'Required', ['Seller Panel', 'Reports', 'DropShip Reports', 'GST Report'], 'Pick the month and download.')] },
    snapdeal: { mark: 'S', bg: '#e40046', ink: '#ffffff', short: 'GST Report', reports: [r('gst', 'GST Report', 'XLSX or CSV', 'Required', ['Seller panel', 'Payments', 'Download', 'GST Report'], 'Pick the month and download.')] },
    glowroad: { mark: 'G', bg: '#e8590c', ink: '#ffffff' },
    limeroad: { mark: 'L', bg: '#7cc242', ink: '#16330a' },
    tatacliq: { mark: 'T', bg: '#da1c5c', ink: '#ffffff' },
    nykaa: { mark: 'N', bg: '#fc2779', ink: '#ffffff' },
    citymall: { mark: 'C', bg: '#00975f', ink: '#ffffff' },
    firstcry: { mark: 'FC', bg: '#ff7a00', ink: '#ffffff' },
    pepperfry: { mark: 'P', bg: '#f16521', ink: '#ffffff' },
    snapmint: { mark: 'Sm', bg: '#3d5afe', ink: '#ffffff' },
    roposo: { mark: 'R', bg: '#7b2ff7', ink: '#ffffff' },
    shopdeck: { mark: 'SD', bg: '#111827', ink: '#ffffff', short: 'Orders export', reports: [r('orders', 'Orders export', 'CSV or XLSX', 'Required', ['ShopDeck dashboard', 'Orders', 'Export'], 'Export the orders of the return period. Delivery state, taxable value and GST rate or tax are needed.')] },
    shopify: {
      mark: 'S', bg: '#5e8e3e', ink: '#ffffff', svg: LOGO.shopify, short: 'Orders export (CSV)',
      reports: [r('orders', 'Orders export', 'CSV', 'Required', ['Shopify admin', 'Orders', 'Export'], 'Choose orders by date for the month and export as CSV for Excel.')],
      notes: ['Delivery state, taxable value and GST rate or tax are needed. Invoice numbers are used where present.']
    },
    woocommerce: {
      mark: 'W', bg: '#7f54b3', ink: '#ffffff', svg: LOGO.woocommerce, short: 'Orders export (CSV)',
      reports: [r('orders', 'Orders export', 'CSV', 'Required', ['WordPress admin', 'WooCommerce', 'Analytics', 'Orders'], 'Pick the month and press Download, or use the file from your order-export plugin.')]
    },
    offline: {
      icon: SHOP, bg: '#475467', ink: '#ffffff', short: 'Sales register from Tally, Busy or Excel',
      reports: [r('register', 'Sales register', 'XLSX or CSV', 'Required', ['TallyPrime', 'Display More Reports', 'Account Books', 'Sales Register'], 'Export it to Excel for the month. From Busy or other billing software, export the sales register the same way.')],
      notes: ['Include the buyer GSTIN for B2B invoices, and the invoice number and date for every sale.']
    },
    custom: {
      icon: SHEET, bg: '#667085', ink: '#ffffff', short: 'Any Excel or CSV of sales',
      reports: [r('any', 'Any sales sheet', 'XLSX or CSV', 'Required', [], 'One row per invoice or item with delivery state, taxable value (or invoice value) and GST rate (or tax amount). Invoice numbers, HSN and quantity make the return complete.')]
    }
  };

  const cfg = () => (G.cfg && G.cfg.markets) || {};
  const SAFE_LOGO = /^assets\/logos\/[A-Za-z0-9_-]+\.(png|jpe?g|webp)$/;

  function info(id) {
    const p = G.ingest.PLAT[id] || { id, name: id, eco: false, report: '' };
    const m = MARKETS[id] || {};
    const c = cfg()[id] || {};
    const reports = m.reports || GENERIC(p.name);
    return {
      id, name: p.name, eco: p.eco, auto: !!G.ingest.ADAPTERS[id],
      short: m.short || p.report || '', reports, notes: (m.notes || []).concat(c.note ? [c.note] : []),
      mark: m.mark || (p.name || '?').slice(0, 1).toUpperCase(), icon: m.icon || '', svg: m.svg || null, bg: m.bg || '#475467', ink: m.ink || '#ffffff',
      logo: (G.previewLogos && G.previewLogos[id]) || (c.logo && SAFE_LOGO.test(c.logo) ? c.logo : ''), tag: c.tag ? String(c.tag).slice(0, 14) : '', hidden: !!c.hide, order: c.order
    };
  }
  // custom marketplaces added in the admin panel
  function addCustom() {
    const list = (G.cfg && Array.isArray(G.cfg.extraMarkets)) ? G.cfg.extraMarkets : [];
    for (const x of list) {
      const id = String(x.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
      if (!id || G.ingest.PLAT[id]) continue;
      const name = String(x.name || id).slice(0, 40);
      const p = { id, name, eco: x.eco !== false, report: String(x.report || 'GST or sales report').slice(0, 60), kw: [name.toLowerCase()] };
      G.ingest.PLATFORMS.splice(G.ingest.PLATFORMS.length - 2, 0, p);
      G.ingest.PLAT[id] = p;
      MARKETS[id] = {
        mark: String(x.mark || name.slice(0, 1)).slice(0, 2), bg: /^#[0-9a-f]{6}$/i.test(x.bg || '') ? x.bg : '#475467', ink: '#ffffff', short: p.report,
        reports: [r('gst', p.report, 'XLSX or CSV', 'Required', Array.isArray(x.path) ? x.path.map((s) => String(s).slice(0, 40)).slice(0, 6) : ['Seller panel', 'Reports'], String(x.steps || 'Download the report for the return period.').slice(0, 300))]
      };
    }
  }
  function list() {
    const all = G.ingest.PLATFORMS.map((p) => info(p.id)).filter((m) => !m.hidden);
    return all.map((m, i) => ({ m, i })).sort((a, b) => (a.m.order != null ? +a.m.order : 1000 + a.i) - (b.m.order != null ? +b.m.order : 1000 + b.i)).map((x) => x.m);
  }
  function badge(m, size) {
    const s = size ? ' style="--mk-size:' + size + 'px"' : '';
    if (m.logo) return '<span class="mk img"' + s + '><img src="' + esc(m.logo) + '" alt="" loading="lazy"></span>';
    if (m.svg) return '<span class="mk svg" style="--mk-bg:' + m.svg.tile + ';--mk-fit:' + m.svg.fit + (size ? ';--mk-size:' + size + 'px' : '') + '" aria-hidden="true"><svg viewBox="' + m.svg.vb + '" focusable="false">' + m.svg.inner + '</svg></span>';
    const st = ' style="--mk-bg:' + m.bg + ';--mk-ink:' + m.ink + (size ? ';--mk-size:' + size + 'px' : '') + '"';
    return '<span class="mk' + (m.icon ? ' ico' : m.mark.length > 1 ? ' two' : '') + '"' + st + ' aria-hidden="true">' + (m.icon || esc(m.mark)) + '</span>';
  }
  function crumbs(path) {
    if (!path || !path.length) return '';
    return '<span class="crumbs">' + path.map((x) => '<span>' + esc(x) + '</span>').join('<i aria-hidden="true">›</i>') + '</span>';
  }
  // which sheets belong to which report of a marketplace
  function slotFiles(m, rep, sources) {
    return sources.filter((s) => s.platform === m.id && (s.slot === rep.id || (!s.slot && rep.re && rep.re.test(s.report || ''))));
  }

  G.markets = { MARKETS, LOGO, info, list, badge, crumbs, slotFiles, addCustom };
})(typeof window !== 'undefined' ? window : globalThis);
