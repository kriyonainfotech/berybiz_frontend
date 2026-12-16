function reportCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1190;
  canvas.height = 1684;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('PDF rendering is unavailable.');

  const text = (value, x, y, font, color = '#19243c', width) => {
    context.font = font;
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
  text('Monthly attendance', 102, 171, 'bold 48px sans-serif', '#ffffff');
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
    text((counts.get(status) ?? 0) + '  ' + status, x + 10, 336, 'bold 20px sans-serif', color, 148);
  });

  context.fillStyle = '#ede8ff';
  context.fillRect(76, 383, 1038, 44);
  text('Date', 96, 413, 'bold 24px sans-serif', '#34257e');
  text('Attendance', 550, 413, 'bold 24px sans-serif', '#34257e');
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
    text(status, 573, y + 26, '23px sans-serif', color);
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
    text('Monthly team attendance', 102, 171, 'bold 48px sans-serif', '#fff');
    text(month, 76, 270, 'bold 30px sans-serif');
    context.fillStyle = '#ede8ff';
    context.fillRect(76, 300, 1038, 48);
    text('Team member', 94, 331, 'bold 23px sans-serif');
    const columnX = (index) => 390 + index * 118;
    columns.forEach(({ label }, index) => text(label, columnX(index), 331, 'bold 19px sans-serif', '#34257e', 94));
    rows.slice(start, start + pageSize).forEach(({ name, counts }, index) => {
      const y = 348 + index * 40;
      if (index % 2 === 0) {
        context.fillStyle = '#f7f7fc';
        context.fillRect(76, y, 1038, 40);
      }
      text(name, 94, y + 28, '23px sans-serif', '#19243c', 280);
      columns.forEach(({ key }, column) => text(String(counts[key]), columnX(column), y + 28, '23px sans-serif'));
    });
    text('Page ' + (pages.length + 1) + ' of ' + Math.ceil(rows.length / pageSize), 76, 1608, '22px sans-serif', '#596680');
    pages.push(canvas);
  }
  return pdfFromPages(pages);
}

export function tableReportPdf(title, subtitle, headers, rows, columnWidths, logo) {
  const pages = [];
  for (let start = 0; start < rows.length; start += 30) {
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
    const pageRows = [headers, ...rows.slice(start, start + 30)];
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
