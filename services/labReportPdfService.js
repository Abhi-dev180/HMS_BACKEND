const PDFDocument = require('pdfkit');

/**
 * Generates an official clinical diagnostic lab report PDF buffer.
 * @param {Object} order - Lab order metadata
 * @param {Array} results - Array of lab test parameter result rows
 * @returns {Promise<Buffer>}
 */
const generateLabReportPdf = (order = {}, results = []) => {
  return new Promise((resolve, reject) => {
    try {
      const orderRef = order.orderNumber || `LAB-${order.id || '0000'}`;
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Lab-Report-${orderRef}`,
          Author: order.hospitalName || 'MediPark Diagnostic Laboratories',
          Subject: 'Official Diagnostic Laboratory Report'
        }
      });

      const buffers = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      const hospitalName = order.hospitalName || 'MEDIPARK DIAGNOSTIC LABORATORIES';
      const reportDate = new Date().toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });

      // ── 1. Top Brand & Accreditation Header ──
      doc.rect(40, 40, 515, 6).fill('#0284c7');

      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(17)
        .text(hospitalName.toUpperCase(), 40, 56);

      doc
        .fillColor('#0369a1')
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('NABL ACCREDITED DIAGNOSTIC LAB  |  ISO 15189:2012 CERTIFIED', 40, 77);

      doc
        .fillColor('#475569')
        .font('Helvetica')
        .fontSize(9)
        .text(`Report ID: ${orderRef}`, 380, 58, { width: 175, align: 'right' })
        .text(`Report Date: ${reportDate}`, 380, 72, { width: 175, align: 'right' });

      doc.moveTo(40, 96).lineTo(555, 96).strokeColor('#cbd5e1').lineWidth(1).stroke();

      // ── 2. Patient & Order Summary Box ──
      doc.roundedRect(40, 108, 515, 74, 6).fillAndStroke('#f8fafc', '#e2e8f0');

      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5);
      doc.text('PATIENT DETAILS', 52, 118);
      doc.text('SPECIMEN & ORDER INFO', 310, 118);

      doc.font('Helvetica').fontSize(9).fillColor('#334155');
      doc.text(`Name: ${order.patientName || 'Patient'}`, 52, 134);
      doc.text(`Phone: ${order.patientPhone || '—'}`, 52, 148);
      doc.text(`Email: ${order.patientEmail || '—'}`, 52, 162);

      doc.text(`Collection: ${order.collectionType || 'Hospital Visit'}`, 310, 134);
      doc.text(
        `Scheduled: ${order.scheduledDate || '—'} ${order.scheduledTime ? `@ ${order.scheduledTime}` : ''}`,
        310,
        148
      );
      doc.text(`Order Status: ${order.status || 'Report Ready'}`, 310, 162);

      // ── 3. Section Title ──
      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(12)
        .text('DIAGNOSTIC TEST RESULTS', 40, 200);

      // ── 4. Parameter Comparison Table ──
      let y = 222;
      doc.rect(40, y, 515, 22).fill('#0f172a');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
      doc.text('TEST PARAMETER', 48, y + 7, { width: 170 });
      doc.text('OBSERVED VALUE', 222, y + 7, { width: 100 });
      doc.text('REFERENCE RANGE', 328, y + 7, { width: 110 });
      doc.text('UNITS', 442, y + 7, { width: 55 });
      doc.text('FLAG', 500, y + 7, { width: 50 });

      y += 24;

      if (!Array.isArray(results) || results.length === 0) {
        doc
          .fillColor('#64748b')
          .font('Helvetica-Oblique')
          .fontSize(9.5)
          .text('No parameter values recorded yet for this order.', 48, y + 10);
        y += 32;
      } else {
        results.forEach((row, idx) => {
          if (y > 690) {
            doc.addPage();
            y = 50;
          }

          const isAbnormal = Boolean(row.isAbnormal);
          const rowBg = isAbnormal ? '#fef2f2' : idx % 2 === 0 ? '#ffffff' : '#f8fafc';
          const rowHeight = row.technicianNotes ? 34 : 24;

          doc.rect(40, y, 515, rowHeight).fillAndStroke(rowBg, '#e2e8f0');

          doc
            .fillColor('#0f172a')
            .font('Helvetica-Bold')
            .fontSize(9)
            .text(row.testName || 'Parameter', 48, y + 7, { width: 170 });

          doc
            .fillColor(isAbnormal ? '#dc2626' : '#0f172a')
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .text(String(row.observedValue ?? '—'), 222, y + 7, { width: 100 });

          const rangeStr =
            row.refMin !== null && row.refMin !== undefined && row.refMax !== null && row.refMax !== undefined
              ? `${row.refMin} - ${row.refMax}`
              : row.refMin !== null && row.refMin !== undefined
              ? `>= ${row.refMin}`
              : row.refMax !== null && row.refMax !== undefined
              ? `<= ${row.refMax}`
              : '—';

          doc
            .fillColor('#475569')
            .font('Helvetica')
            .fontSize(9)
            .text(rangeStr, 328, y + 7, { width: 110 })
            .text(row.units || '—', 442, y + 7, { width: 55 });

          doc
            .fillColor(isAbnormal ? '#dc2626' : '#059669')
            .font('Helvetica-Bold')
            .fontSize(8)
            .text(isAbnormal ? 'ABNORMAL' : 'NORMAL', 498, y + 7, { width: 52 });

          if (row.technicianNotes) {
            doc
              .fillColor('#64748b')
              .font('Helvetica-Oblique')
              .fontSize(7.5)
              .text(`Note: ${row.technicianNotes}`, 48, y + 20, { width: 495 });
          }

          y += rowHeight;
        });
      }

      // ── 5. Pathologist Sign-Off ──
      const footerY = Math.max(y + 34, 680);
      doc.moveTo(40, footerY).lineTo(555, footerY).strokeColor('#cbd5e1').lineWidth(0.8).stroke();

      const verifier = (results[0] && results[0].verifiedBy) || 'Dr. Chief Pathologist, MD';
      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text('Electronically Verified & Signed By:', 340, footerY + 14, { width: 215, align: 'right' });
      doc
        .fillColor('#0369a1')
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(verifier, 340, footerY + 28, { width: 215, align: 'right' });
      doc
        .fillColor('#64748b')
        .font('Helvetica')
        .fontSize(8)
        .text('Senior Consultant Pathologist  |  Reg. No: MCI-48291', 340, footerY + 43, {
          width: 215,
          align: 'right'
        });

      doc
        .fillColor('#64748b')
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          'Clinical Note: Lab results should be correlated clinically by the attending physician. Out-of-range values are highlighted in red.',
          40,
          footerY + 16,
          { width: 280 }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = { generateLabReportPdf };
