var test = require('node:test');
var assert = require('node:assert/strict');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

test('CURRENT BEHAVIOUR: ledger uses HSN slabs and applies SAVE10 after subtotal apportionment', function () {
  var items = [
    { id: 1, name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 200, qty: 2 },
    { id: 8, name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 100, qty: 2 }
  ];

  assert.deepStrictEqual(pricing.computeTotals(items, 'SAVE10'), {
    subtotal: 600,
    discount: 60,
    taxable: 540,
    tax: 50.4,
    cgst: 25.2,
    sgst: 25.2,
    total: 590.4,
    lines: [
      {
        id: 1,
        name: 'Rice',
        hsn: '1006',
        gstPercent: 5,
        gross: 400,
        discount: 40,
        taxable: 360,
        tax: 18,
        net: 378
      },
      {
        id: 8,
        name: 'Tea',
        hsn: '0902',
        gstPercent: 18,
        gross: 200,
        discount: 20,
        taxable: 180,
        tax: 32.4,
        net: 212.4
      }
    ]
  });
});

test('invoice applies the correct GST slab to each line', function () {
  var order = {
    id: 1001,
    coupon: '',
    total: 328,
    items: [
      { name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 200, qty: 1 },
      { name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 100, qty: 1 }
    ]
  };

  var result = invoice.computeInvoiceFigures(order);

  assert.equal(result.subtotal, 300);
  assert.equal(result.discount, 0);
  assert.equal(result.tax, 28);
  assert.equal(result.cgst, 14);
  assert.equal(result.sgst, 14);
  assert.equal(result.total, 328);
  assert.deepStrictEqual(result.rows.map(function (row) {
    return { gstPercent: row.gstPercent, lineTax: row.lineTax };
  }), [
    { gstPercent: 5, lineTax: 10 },
    { gstPercent: 18, lineTax: 18 }
  ]);
});

test('invoice #1002 applies SAVE10 before computing GST on each line', function () {
  var order = {
    id: 1002,
    coupon: 'SAVE10',
    total: 963.9,
    items: [
      { name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 640, qty: 1 },
      { name: 'Sunflower Oil', sku: 'OIL-001', hsn: '1512', price: 190, qty: 2 }
    ]
  };

  var result = invoice.computeInvoiceFigures(order);

  assert.equal(result.discount, 102);
  assert.equal(result.tax, 45.9);
  assert.equal(result.total, 963.9);
  assert.deepStrictEqual(result.rows.map(function (row) { return row.lineTax; }), [28.8, 17.1]);

  var html = invoice.render(order);
  assert.match(html, /5%<\/td><td class="r">\u20b928\.80/);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">\u20b945\.90/);
  assert.match(html, /Invoice Total<\/td><td class="r">\u20b9963\.90/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('invoice #1004 respects the SAVE10 discount cap', function () {
  var result = invoice.computeInvoiceFigures({
    id: 1004,
    coupon: 'SAVE10',
    items: [{ name: 'Groundnut Oil', hsn: '1508', price: 1120, qty: 2 }]
  });

  assert.equal(result.discount, 150);
  assert.equal(result.tax, 104.5);
  assert.equal(result.total, 2194.5);
});

test('invoice uses checkout eligibility rules for coupons', function () {
  var order = {
    id: 1003,
    coupon: 'DIWALI20',
    total: 1180,
    items: [
      { name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 1000, qty: 1 }
    ]
  };

  var ledger = pricing.computeTotals(order.items, order.coupon);
  var printed = invoice.computeInvoiceFigures(order);

  assert.equal(ledger.discount, 0);
  assert.equal(ledger.tax, 180);
  assert.equal(ledger.total, 1180);
  assert.equal(printed.discount, 0);
  assert.equal(printed.tax, 180);
  assert.equal(printed.total, 1180);

  order.coupon = 'SAVE10';
  order.items[0].price = 100;
  assert.equal(invoice.computeInvoiceFigures(order).discount, 0);
});

test('invoice honors explicit decimal and percentage GST rates', function () {
  var order = {
    id: 1004,
    coupon: '',
    total: 224,
    items: [
      { name: 'Tea', sku: 'BEV-001', hsn: '0902', gstRate: 0.12, price: 100, qty: 1 },
      { name: 'Rice', sku: 'GRN-001', hsn: '1006', gstRate: 12, price: 100, qty: 1 }
    ]
  };

  var printed = invoice.computeInvoiceFigures(order);

  assert.deepStrictEqual(printed.rows.map(function (row) { return row.gstPercent; }), [12, 12]);
  assert.equal(printed.tax, 24);
  assert.equal(printed.total, 224);
});

test('GST reconciliation matches a correct ledger and still flags a discrepancy', function () {
  var db = {
    orders: [
      {
        id: 1005,
        date: '29/11/2026',
        customer: 'Cash customer',
        coupon: '',
        subtotal: 300,
        discount: 0,
        tax: 28,
        total: 328,
        items: [
          { name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 200, qty: 1 },
          { name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 100, qty: 1 }
        ]
      }
    ]
  };

  var result = reports.getGstReconciliation(db);

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.rows[0].invoiceTax, 28);
  assert.equal(result.rows[0].invoiceTotal, 328);
  assert.equal(result.rows[0].matched, true);

  db.orders[0].tax = 25.2;
  db.orders[0].total = 325.2;
  result = reports.getGstReconciliation(db);
  assert.equal(result.mismatchCount, 1);
  assert.equal(result.rows[0].ledgerTax, 25.2);
  assert.equal(result.rows[0].ledgerTotal, 325.2);
  assert.equal(result.rows[0].matched, false);
});
