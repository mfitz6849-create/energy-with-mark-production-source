(function installCalculatorPdfTables(root) {
  function createRenderer(doc, defaults = {}) {
    const pageWidth = Number(defaults.pageWidth || 210);
    const margin = Number(defaults.margin || 16);
    const maxY = Number(defaults.maxY || 268);
    const lineHeight = (size) => Math.max(2.8, Number(size || 7) * 0.44);

    return function renderTable(x, y, columnWidths, headers, rows, minimumRowHeight = 9, fontSize = 7.5, options = {}) {
      const requestedWidths = columnWidths.map((value) => Math.max(2, Number(value) || 2));
      const availableWidth = Math.max(20, pageWidth - margin - x);
      const requestedTotal = requestedWidths.reduce((sum, value) => sum + value, 0);
      const scale = requestedTotal > availableWidth ? availableWidth / requestedTotal : 1;
      const widths = requestedWidths.map((value) => value * scale);
      const tableWidth = widths.reduce((sum, value) => sum + value, 0);
      const headerFontSize = Number(options.headerFontSize || fontSize);
      const rowPadding = Number(options.rowPadding || 5);
      const cellPadding = Number(options.cellPadding || 3);
      const pageStartY = Number(options.continuationY || 66);
      const columnX = [];
      let boundary = x;
      widths.forEach((value) => { columnX.push(boundary); boundary += value; });

      const wrap = (value, columnWidth, size, font = "normal") => {
        doc.setFont("helvetica", font);
        doc.setFontSize(size);
        const text = String(value ?? "-");
        const lines = doc.splitTextToSize(text, Math.max(1, columnWidth - cellPadding));
        return Array.isArray(lines) && lines.length ? lines.map(String) : [text];
      };
      const headerLines = headers.map((header, index) => wrap(header, widths[index], headerFontSize, "bold"));
      const headerHeight = Math.max(
        Number(minimumRowHeight) || 9,
        Math.max(1, ...headerLines.map((lines) => lines.length)) * lineHeight(headerFontSize) + rowPadding,
      );
      let currentY = Number(y);
      let pageBreaks = 0;

      const drawGrid = (top, bottom) => {
        doc.setDrawColor(220, 229, 236);
        doc.line(x, bottom, x + tableWidth, bottom);
        doc.line(x, top, x, bottom);
        doc.line(x + tableWidth, top, x + tableWidth, bottom);
        for (let index = 1; index < columnX.length; index++) doc.line(columnX[index], top, columnX[index], bottom);
      };
      const drawHeader = () => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(headerFontSize);
        doc.setTextColor(255, 255, 255);
        doc.setFillColor(...(options.headerFill || defaults.headerFill || [11, 31, 59]));
        doc.rect(x, currentY, tableWidth, headerHeight, "F");
        headerLines.forEach((lines, index) => doc.text(lines, columnX[index] + cellPadding / 2, currentY + 3.2));
        drawGrid(currentY, currentY + headerHeight);
        currentY += headerHeight;
      };
      const startContinuationPage = () => {
        doc.addPage();
        pageBreaks += 1;
        if (typeof options.onPageBreak === "function") options.onPageBreak({ pageBreaks, pageCount: doc.getNumberOfPages?.() });
        currentY = pageStartY;
        drawHeader();
      };

      if (currentY + headerHeight > maxY) startContinuationPage();
      else drawHeader();

      rows.forEach((row, rowIndex) => {
        const cells = Array.from({ length: widths.length }, (_, index) => wrap(row?.[index], widths[index], fontSize));
        const maxLines = Math.max(1, ...cells.map((lines) => lines.length));
        const rowHeight = Math.max(Number(minimumRowHeight) || 9, maxLines * lineHeight(fontSize) + rowPadding);
        if (rowHeight > maxY - pageStartY - headerHeight) {
          throw new Error("A single PDF table row is taller than the printable page body");
        }
        if (currentY + rowHeight > maxY) startContinuationPage();
        if (rowIndex % 2 === 0) {
          doc.setFillColor(...(options.rowFill || defaults.rowFill || [243, 247, 250]));
          doc.rect(x, currentY, tableWidth, rowHeight, "F");
        }
        doc.setFont("helvetica", "normal");
        doc.setFontSize(fontSize);
        doc.setTextColor(...(options.textColor || defaults.textColor || [45, 55, 68]));
        cells.forEach((lines, index) => doc.text(lines, columnX[index] + cellPadding / 2, currentY + 3.2));
        drawGrid(currentY, currentY + rowHeight);
        currentY += rowHeight;
      });

      return currentY;
    };
  }

  root.EWMPdfTables = Object.freeze({ createRenderer });
})(globalThis);
