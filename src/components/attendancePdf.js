import { getLanguage, trStatic } from '../i18n/index.jsx';

function reportCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const context = canvas.getContext('2d');
  if (!context) throw new Error(trStatic('PDF rendering is unavailable.'));

  const text = (value, x, y, font, color = '#19243c', width) => {
    context.font = font.replace(/sans-serif$/, "'Noto Sans Gujarati', sans-serif");
    context.fillStyle = color;
    if (width) context.fillText(value, x, y, width);
    else context.fillText(value, x, y);
  };
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context, text };
}

export function attendancePdf(member, month, rows) {
  const { canvas, context, text } = reportCanvas();
  context.fillStyle = '#24194e';
  context.fillRect(76, 66, 1038, 154);
  text('BERY BIZ', 102, 110, 'bold 22px sans-serif', '#d9ceff');
  text(trStatic('Monthly attendance'), 102, 171, 'bold 48px sans-serif', '#ffffff');
  text(member, 78, 274, 'bold 32px sans-serif', '#19243c', 700);
  context.textAlign = 'right';
  text(month, 1112, 274, '27px sans-serif', '#596680');
  context.textAlign = 'left';

  const palette = {
    Present: ['#e5f5eb', '#126043'],
    Absent: ['#fce9ee', '#962441'],
    'Half day': ['#fff2d8', '#725008'],
    Leave: ['#eee9fc', '#5233a0'],
    Holiday: ['#e7f5f2', '#17665b'],
    'Not marked': ['#eef1f6', '#485672'],
  };
  const counts = new Map();
  for (const { status } of rows) counts.set(status, (counts.get(status) ?? 0) + 1);
  Object.entries(palette).forEach(([status, [background, color]], index) => {
    const x = 76 + index * 174;
    context.fillStyle = background;
    context.fillRect(x, 302, 168, 52);
    text((counts.get(status) ?? 0) + '  ' + trStatic(status), x + 10, 336, 'bold 20px sans-serif', color, 148);
  });

  context.fillStyle = '#ede8ff';
  context.fillRect(76, 383, 1038, 44);
  text(trStatic('Date'), 96, 413, 'bold 24px sans-serif', '#34257e');
  text(trStatic('Attendance'), 550, 413, 'bold 24px sans-serif', '#34257e');
  rows.forEach(({ date, status }, index) => {
    const y = 427 + index * 37;
    if (index % 2 === 0) {
      context.fillStyle = '#f7f7fc';
      context.fillRect(76, y, 1038, 37);
    }
    const [, color] = palette[status] ?? palette['Not marked'];
    context.fillStyle = color;
    context.beginPath();
    context.arc(557, y + 19, 5, 0, Math.PI * 2);
    context.fill();
    text(date, 96, y + 26, '23px sans-serif');
    text(trStatic(status), 573, y + 26, '23px sans-serif', color);
  });

  return pdfFromPages([canvas]);
}

export function teamAttendancePdf(month, columns, rows) {
  const pages = [];
  const pageSize = 30;
  for (let start = 0; start < rows.length; start += pageSize) {
    const { canvas, context, text } = reportCanvas();
    context.fillStyle = '#24194e';
    context.fillRect(76, 66, 1038, 154);
    text('BERY BIZ', 102, 110, 'bold 22px sans-serif', '#d9ceff');
    text(trStatic('Monthly attendance'), 102, 171, 'bold 48px sans-serif', '#fff');
    text(month, 76, 270, 'bold 30px sans-serif');
    context.fillStyle = '#ede8ff';
    context.fillRect(76, 300, 1038, 48);
    text(trStatic('Team member'), 94, 331, 'bold 23px sans-serif');
    const columnX = (index) => 390 + index * 118;
    columns.forEach(({ label }, index) => text(trStatic(label), columnX(index), 331, 'bold 19px sans-serif', '#34257e', 94));
    rows.slice(start, start + pageSize).forEach(({ name, counts }, index) => {
      const y = 348 + index * 40;
      if (index % 2 === 0) {
        context.fillStyle = '#f7f7fc';
        context.fillRect(76, y, 1038, 40);
      }
      text(name, 94, y + 28, '23px sans-serif', '#19243c', 280);
      columns.forEach(({ key }, column) => text(String(counts[key]), columnX(column), y + 28, '23px sans-serif'));
    });
    const pageLabel = getLanguage() === 'gu'
      ? `પેજ ${pages.length + 1} / ${Math.ceil(rows.length / pageSize)}`
      : 'Page ' + (pages.length + 1) + ' of ' + Math.ceil(rows.length / pageSize);
    text(pageLabel, 76, 1608, '22px sans-serif', '#596680');
    pages.push(canvas);
  }
  return pdfFromPages(pages);
}

function wrapText(context, value, maxWidth) {
  const words = String(value ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = current + ' ' + words[i];
    if (context.measureText(candidate).width <= maxWidth) current = candidate;
    else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function roundRectPath(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

export function salesInvoicePdf({
  bill,
  companyName,
  company,
  dateLabel,
  logo,
  formatMoney,
  tr = trStatic,
}) {
  const W = 1190;
  const M = 64;
  const CW = W - M * 2;
  const itemsPerFirstPage = 10;
  const itemsPerNextPage = 15;
  const chunks = [];
  const lines = bill.lines ?? [];
  if (!lines.length) chunks.push([]);
  else {
    chunks.push(lines.slice(0, itemsPerFirstPage));
    for (let i = itemsPerFirstPage; i < lines.length; i += itemsPerNextPage) {
      chunks.push(lines.slice(i, i + itemsPerNextPage));
    }
  }

  const showGst = bill.billType !== 'No GST';
  const columns = showGst ? [
    { key: 'index', label: '#', width: 58, align: 'center' },
    { key: 'name', label: tr('Item'), width: 298, align: 'left' },
    { key: 'hsn', label: tr('HSN'), width: 100, align: 'center' },
    { key: 'qty', label: tr('Quantity'), width: 136, align: 'right' },
    { key: 'rate', label: tr('Rate'), width: 120, align: 'right' },
    { key: 'discount', label: tr('Disc.'), width: 104, align: 'right' },
    { key: 'gst', label: tr('GST'), width: 120, align: 'right' },
    { key: 'total', label: tr('Total'), width: 126, align: 'right' },
  ] : [
    { key: 'index', label: '#', width: 58, align: 'center' },
    { key: 'name', label: tr('Item'), width: 418, align: 'left' },
    { key: 'qty', label: tr('Quantity'), width: 156, align: 'right' },
    { key: 'rate', label: tr('Rate'), width: 150, align: 'right' },
    { key: 'discount', label: tr('Disc.'), width: 124, align: 'right' },
    { key: 'total', label: tr('Total'), width: 156, align: 'right' },
  ];

  const isPaid = /paid/i.test(String(bill.payment ?? ''));
  const billTypeTitle = bill.billType === 'GST' ? tr('GST Bill') : bill.billType === 'No GST' ? tr('Without GST Bill') : '';
  const invoiceTitle = (billTypeTitle || company?.invoiceTitle || tr('Sales invoice')).toUpperCase();
  const pages = [];
  let rowOffset = 0;

  chunks.forEach((pageLines, pageIndex) => {
    const isFirst = pageIndex === 0;
    const isLast = pageIndex === chunks.length - 1;
    const { canvas, context, text } = reportCanvas();

    const drawText = (value, x, y, font, color = '#19243c', align = 'left', maxWidth) => {
      context.textAlign = align;
      text(String(value ?? ''), x, y, font, color, maxWidth);
      context.textAlign = 'left';
    };

    // Header banner
    const bannerH = isFirst ? 176 : 112;
    context.fillStyle = '#24194e';
    roundRectPath(context, M, 52, CW, bannerH, 16);
    context.fill();

    // Accent strip on top edge
    context.fillStyle = '#7c6ae6';
    roundRectPath(context, M, 52, CW, 7, 4);
    context.fill();

    let brandX = M + 30;
    if (logo && logo.naturalWidth) {
      const box = isFirst ? 76 : 56;
      const boxY = 52 + (bannerH - box) / 2;
      context.fillStyle = '#ffffff';
      roundRectPath(context, brandX, boxY, box, box, 12);
      context.fill();
      const pad = 8;
      const scale = Math.min((box - pad * 2) / logo.naturalWidth, (box - pad * 2) / logo.naturalHeight);
      const iw = logo.naturalWidth * scale;
      const ih = logo.naturalHeight * scale;
      context.drawImage(logo, brandX + (box - iw) / 2, boxY + (box - ih) / 2, iw, ih);
      brandX += box + 22;
    }

    drawText(companyName, brandX, isFirst ? 120 : 118, isFirst ? 'bold 40px sans-serif' : 'bold 30px sans-serif', '#ffffff', 'left', 540);
    if (isFirst) {
      let metaY = 152;
      if (company?.address) {
        drawText(company.address.replace(/\s+/g, ' ').trim(), brandX, metaY, '18px sans-serif', '#d5cef0', 'left', 540);
        metaY += 24;
      }
      if (company?.gst) {
        drawText(`${tr('Seller GSTIN')}: ${company.gst}`, brandX, metaY, 'bold 18px sans-serif', '#d5cef0', 'left', 540);
      } else if (!company?.address) {
        drawText(tr('Sales & Billing'), brandX, metaY, '19px sans-serif', '#c9c0ea', 'left', 540);
      }
    }

    const rightX = M + CW - 30;
    drawText(invoiceTitle, rightX, isFirst ? 104 : 96, 'bold 18px sans-serif', '#c5baf2', 'right');
    drawText(bill.number, rightX, isFirst ? 148 : 132, isFirst ? 'bold 36px sans-serif' : 'bold 26px sans-serif', '#ffffff', 'right');
    if (isFirst) {
      drawText(dateLabel, rightX, 184, '21px sans-serif', '#dfd9f6', 'right');
    }

    let y = 52 + bannerH + 28;

    // Customer & Invoice details cards on first page
    if (isFirst) {
      const gap = 22;
      const cardW = (CW - gap) / 2;
      const cardH = 220;

      // Left: Bill To
      context.fillStyle = '#f8f7fc';
      roundRectPath(context, M, y, cardW, cardH, 12);
      context.fill();
      context.strokeStyle = '#e2dcf3';
      context.lineWidth = 1.5;
      context.stroke();

      drawText(tr('BILL TO'), M + 22, y + 32, 'bold 16px sans-serif', '#5d4bb7', 'left');
      drawText(bill.party?.name ?? '—', M + 22, y + 66, 'bold 25px sans-serif', '#19243c', 'left', cardW - 44);
      let cy = y + 96;
      if (bill.party?.address) {
        context.font = "19px 'Noto Sans Gujarati', sans-serif";
        const addrLines = wrapText(context, bill.party.address, cardW - 44).slice(0, 2);
        for (const line of addrLines) {
          drawText(line, M + 22, cy, '19px sans-serif', '#4d5b76', 'left', cardW - 44);
          cy += 25;
        }
      }
      if (bill.party?.number) {
        drawText(`${tr('Mobile')}: ${bill.party.number}`, M + 22, cy + 4, '19px sans-serif', '#33415c', 'left', cardW - 44);
        cy += 26;
      }
      if (bill.party?.gst) {
        drawText(`GSTIN: ${bill.party.gst}`, M + 22, cy + 4, 'bold 18px sans-serif', '#33415c', 'left', cardW - 44);
      }

      // Right: Invoice Details
      const rx = M + cardW + gap;
      context.fillStyle = '#f8f7fc';
      roundRectPath(context, rx, y, cardW, cardH, 12);
      context.fill();
      context.strokeStyle = '#e2dcf3';
      context.lineWidth = 1.5;
      context.stroke();

      drawText(tr('INVOICE DETAILS'), rx + 22, y + 32, 'bold 16px sans-serif', '#5d4bb7', 'left');

      // Payment status pill
      const pillLabel = tr(bill.payment || (isPaid ? 'Paid' : 'Credit'));
      context.fillStyle = isPaid ? '#ddf6ea' : '#fff1d7';
      roundRectPath(context, rx + cardW - 134, y + 14, 112, 30, 15);
      context.fill();
      drawText(pillLabel, rx + cardW - 78, y + 35, 'bold 16px sans-serif', isPaid ? '#126544' : '#8a5308', 'center', 100);

      const metaRows = [
        ...(bill.category ? [[tr('Category'), bill.category]] : []),
        ...(bill.outletName ? [[tr('Outlet'), bill.outletName]] : []),
        [tr('Payment'), [tr(bill.payment), bill.account?.name].filter(Boolean).join(' · ') || '—'],
        ...(bill.returnDays !== undefined ? [[tr('Returns'), `${bill.returnDays} ${tr('days')}`]] : []),
        ...(bill.driver ? [[tr('Driver'), [bill.driver.name, bill.vehicleNo || bill.driver.vehicle].filter(Boolean).join(' · ')]]
          : bill.vehicleNo ? [[tr('Vehicle number'), bill.vehicleNo]] : []),
        ...(bill.ewayBillNumber ? [[tr('E-Way Bill'), bill.ewayBillNumber]] : []),
        ...(bill.ewayValidTill ? [[tr('Valid till'), bill.ewayValidTill]] : []),
      ];
      let my = y + 70;
      for (const [label, value] of metaRows) {
        drawText(label, rx + 22, my, '18px sans-serif', '#64728c', 'left', 140);
        drawText(value, rx + cardW - 22, my, 'bold 19px sans-serif', '#19243c', 'right', cardW - 180);
        my += 30;
      }

      y += cardH + 28;
    }

    // Items table header
    const headerH = 50;
    context.fillStyle = '#2e2161';
    roundRectPath(context, M, y, CW, headerH, 8);
    context.fill();

    let cx = M;
    for (const col of columns) {
      const tx = col.align === 'right' ? cx + col.width - 12 : col.align === 'center' ? cx + col.width / 2 : cx + 12;
      drawText(col.label, tx, y + 32, 'bold 18px sans-serif', '#ffffff', col.align, col.width - 20);
      cx += col.width;
    }
    y += headerH;

    // Item rows
    const rowH = 58;
    pageLines.forEach((line, idx) => {
      const globalIndex = rowOffset + idx + 1;
      if (idx % 2 === 1) {
        context.fillStyle = '#f9f8fd';
        context.fillRect(M, y, CW, rowH);
      }
      context.strokeStyle = '#e8e4f3';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(M, y + rowH);
      context.lineTo(M + CW, y + rowH);
      context.stroke();

      const totalDiscount = (line.discount ?? 0) + (line.allocatedDiscount ?? 0);
      const gstPercent = `${Number(((line.gstRate ?? 0) / 100).toFixed(2))}%`;
      let x = M;
      columns.forEach((col) => {
        const tx = col.align === 'right' ? x + col.width - 12 : col.align === 'center' ? x + col.width / 2 : x + 12;
        if (col.key === 'index') {
          drawText(globalIndex, tx, y + 36, '19px sans-serif', '#596680', col.align);
        } else if (col.key === 'name') {
          const detail = [line.machine ? tr(line.machine) : '', line.bottleMl ? `${line.bottleMl} ml` : ''].filter(Boolean).join(' · ');
          if (detail) {
            drawText(line.name, tx, y + 27, 'bold 19px sans-serif', '#19243c', col.align, col.width - 20);
            drawText(detail, tx, y + 48, '15px sans-serif', '#6a768e', col.align, col.width - 20);
          } else {
            drawText(line.name, tx, y + 36, 'bold 20px sans-serif', '#19243c', col.align, col.width - 20);
          }
        } else if (col.key === 'hsn') {
          drawText(line.hsn || '—', tx, y + 36, '19px sans-serif', '#4f5d78', col.align, col.width - 16);
        } else if (col.key === 'qty') {
          const qtyText = `${line.quantity} ${tr(line.unit)}`;
          if (line.unit === 'Box' && line.bottles) {
            drawText(qtyText, tx, y + 27, '19px sans-serif', '#19243c', col.align, col.width - 16);
            drawText(`${line.bottles} ${tr('bottles')}`, tx, y + 48, '15px sans-serif', '#6a768e', col.align, col.width - 16);
          } else {
            drawText(qtyText, tx, y + 36, '19px sans-serif', '#19243c', col.align, col.width - 16);
          }
        } else if (col.key === 'rate') {
          drawText(formatMoney(line.rate), tx, y + 36, '19px sans-serif', '#19243c', col.align, col.width - 16);
        } else if (col.key === 'discount') {
          drawText(formatMoney(totalDiscount), tx, y + 36, '19px sans-serif', totalDiscount > 0 ? '#9c2033' : '#596680', col.align, col.width - 16);
        } else if (col.key === 'gst') {
          drawText(formatMoney(line.gst), tx, y + 27, '19px sans-serif', '#19243c', col.align, col.width - 16);
          drawText(gstPercent, tx, y + 48, '15px sans-serif', '#6a768e', col.align, col.width - 16);
        } else if (col.key === 'total') {
          drawText(formatMoney(line.total), tx, y + 36, 'bold 20px sans-serif', '#19243c', col.align, col.width - 16);
        }
        x += col.width;
      });
      y += rowH;
    });
    rowOffset += pageLines.length;

    // Summary & Totals block on the final page
    if (isLast) {
      y += 28;
      const summaryW = 430;
      const summaryX = M + CW - summaryW;
      const notesW = CW - summaryW - 36;

      // Left note panel
      context.fillStyle = '#f8f7fc';
      roundRectPath(context, M, y, notesW, 146, 12);
      context.fill();
      context.strokeStyle = '#e2dcf3';
      context.lineWidth = 1.2;
      context.stroke();
      drawText(tr('Terms & notes'), M + 20, y + 32, 'bold 16px sans-serif', '#5d4bb7', 'left');
      let noteY = y + 66;
      if (bill.returnDays !== undefined) {
        drawText(`${tr('Return validity {days} days', { days: bill.returnDays })}.`, M + 20, noteY, '18px sans-serif', '#4d5b76', 'left', notesW - 40);
        noteY += 30;
      }
      if (bill.account?.name) {
        drawText(`${tr('Payment account')}: ${bill.account.name}`, M + 20, noteY, '18px sans-serif', '#4d5b76', 'left', notesW - 40);
        noteY += 30;
      }
      if (company?.invoiceFooter) {
        drawText(company.invoiceFooter.replace(/\s+/g, ' ').trim(), M + 20, noteY, '17px sans-serif', '#4d5b76', 'left', notesW - 40);
      } else {
        drawText(tr('Thank you for your business!'), M + 20, Math.min(noteY, y + 126), 'bold 18px sans-serif', '#24194e', 'left', notesW - 40);
      }

      // Right totals card
      const rows = [
        ...(showGst ? [[tr('Before GST'), formatMoney(bill.taxable)]] : []),
        ...(bill.billDiscount > 0 ? [[tr('Bill discount'), '−' + formatMoney(bill.billDiscount)]] : [[tr('Bill discount'), formatMoney(0)]]),
        ...(showGst ? [[tr('GST'), formatMoney(bill.gst)]] : []),
      ];
      const hasReturns = bill.returnedTotal > 0;
      const boxH = rows.length * 36 + 22 + 56 + (hasReturns ? 80 : 0);
      context.fillStyle = '#ffffff';
      roundRectPath(context, summaryX, y, summaryW, boxH, 12);
      context.fill();
      context.strokeStyle = '#d9d2ee';
      context.lineWidth = 1.5;
      context.stroke();

      let sy = y + 34;
      for (const [label, value] of rows) {
        drawText(label, summaryX + 22, sy, '20px sans-serif', '#4f5d78', 'left');
        drawText(value, summaryX + summaryW - 22, sy, 'bold 20px sans-serif', '#19243c', 'right');
        sy += 36;
      }

      // Grand Total bar
      sy -= 6;
      context.fillStyle = '#24194e';
      roundRectPath(context, summaryX + 10, sy, summaryW - 20, 52, 8);
      context.fill();
      drawText(tr('Total').toUpperCase(), summaryX + 26, sy + 34, 'bold 22px sans-serif', '#e3ddf9', 'left');
      drawText(formatMoney(bill.total), summaryX + summaryW - 26, sy + 35, 'bold 27px sans-serif', '#ffffff', 'right');

      if (hasReturns) {
        sy += 82;
        drawText(tr('Returns credited'), summaryX + 22, sy, '19px sans-serif', '#9c2033', 'left');
        drawText('−' + formatMoney(bill.returnedTotal), summaryX + summaryW - 22, sy, 'bold 19px sans-serif', '#9c2033', 'right');
        sy += 32;
        drawText(tr('Adjusted total'), summaryX + 22, sy, 'bold 20px sans-serif', '#19243c', 'left');
        drawText(formatMoney(bill.netTotal), summaryX + summaryW - 22, sy, 'bold 22px sans-serif', '#24194e', 'right');
      }

      // Signature block at bottom of page
      const sigY = 1495;
      context.strokeStyle = '#d9d2ee';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(M, sigY - 36);
      context.lineTo(M + CW, sigY - 36);
      context.stroke();

      drawText(companyName, M, sigY + 18, 'bold 20px sans-serif', '#24194e', 'left');
      drawText(tr('This is a computer-generated invoice.'), M, sigY + 48, '17px sans-serif', '#6a768e', 'left');

      context.strokeStyle = '#75689b';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(M + CW - 260, sigY + 22);
      context.lineTo(M + CW, sigY + 22);
      context.stroke();
      drawText(tr('Authorized signatory'), M + CW - 130, sigY + 50, '18px sans-serif', '#4f5d78', 'center');
    }

    // Footer page number
    if (chunks.length > 1) {
      drawText(`${tr('Page')} ${pageIndex + 1} / ${chunks.length}`, W / 2, 1632, '18px sans-serif', '#6a768e', 'center');
    }

    pages.push(canvas);
  });

  return pdfFromPages(pages);
}

export function tableReportPdf(title, subtitle, headers, rows, columnWidths, logo) {
  const pages = [];
  const totalRows = rows.length ? rows : [['—']];
  for (let start = 0; start < totalRows.length; start += 30) {
    const { canvas, context, text } = reportCanvas();
    context.fillStyle = '#24194e';
    context.fillRect(60, 60, 1070, 112);
    if (logo) {
      const scale = Math.min(72 / logo.naturalWidth, 64 / logo.naturalHeight);
      const width = logo.naturalWidth * scale;
      const height = logo.naturalHeight * scale;
      context.drawImage(logo, 80 + (72 - width) / 2, 82 + (64 - height) / 2, width, height);
    }
    text(title, logo ? 170 : 80, 130, 'bold 42px sans-serif', '#fff', logo ? 940 : 1030);
    text(subtitle, 60, 216, '25px sans-serif');
    const pageRows = [headers, ...(rows.length ? rows.slice(start, start + 30) : [])];
    pageRows.forEach((row, index) => {
      const y = 246 + index * 42;
      context.fillStyle = index === 0 ? '#ede8ff' : index % 2 ? '#f7f7fc' : '#fff';
      context.fillRect(60, y, 1070, 42);
      let x = 60;
      row.forEach((value, column) => {
        const width = columnWidths[column];
        text(String(value ?? ''), x + 7, y + 27, index ? '20px sans-serif' : 'bold 20px sans-serif', '#19243c', width - 14);
        x += width;
      });
    });
    pages.push(canvas);
  }
  return pdfFromPages(pages);
}

function pdfFromPages(pages) {
  // Embed each page as JPEG so names can use the browser's Unicode fonts.
  const drawing = 'q\n595 0 0 842 0 0 cm\n/Report Do\nQ\n';
  const objects = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [' + pages.map((_, index) => (3 + index * 3) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>'],
  ];
  for (const canvas of pages) {
    const page = objects.length + 1;
    const jpeg = Uint8Array.from(atob(canvas.toDataURL('image/jpeg', 0.94).split(',')[1]), (byte) => byte.charCodeAt(0));
    objects.push(
      ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Report ' + (page + 1) + ' 0 R >> >> /Contents ' + (page + 2) + ' 0 R >>'],
      ['<< /Type /XObject /Subtype /Image /Width ' + canvas.width + ' /Height ' + canvas.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n', jpeg, '\nendstream'],
      ['<< /Length ' + drawing.length + ' >>\nstream\n' + drawing + 'endstream'],
    );
  }
  const parts = ['%PDF-1.4\n'];
  const offsets = [];
  let position = parts[0].length;
  objects.forEach((object, index) => {
    offsets.push(position);
    const chunks = [(index + 1) + ' 0 obj\n', ...object, '\nendobj\n'];
    parts.push(...chunks);
    position += chunks.reduce((length, chunk) => length + chunk.length, 0);
  });
  const entries = offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  const size = objects.length + 1;
  parts.push('xref\n0 ' + size + '\n0000000000 65535 f \n' + entries + 'trailer\n<< /Size ' + size + ' /Root 1 0 R >>\nstartxref\n' + position + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

export function downloadPdf(pdf, filename) {
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
