const PDFDocument = require('pdfkit');

/**
 * Generates an official branded prescription PDF document buffer.
 * @param {Object} rx - Prescription object containing metadata, vitals, and items
 * @returns {Promise<Buffer>}
 */
const generatePrescriptionPdf = (rx) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `Prescription-${rx.id || 'Draft'}`,
          Author: rx.doctorName || 'Attending Physician',
          Subject: 'Medical e-Prescription'
        }
      });

      const buffers = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      const hospitalName = rx.hospital || 'MEDPARK HEALTH CENTER';
      const doctorName = rx.doctorName || 'Dr. Attending Physician';
      const department = rx.department || 'General Medicine';
      const prescriptionId = rx.id || 'RX-DRAFT';
      const issueDate = rx.createdAt
        ? new Date(rx.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
        : new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

      // ── 1. Top Decorative Brand Bar ──
      doc.rect(40, 40, 515, 6).fill('#1d4ed8');

      // ── 2. Hospital & Doctor Header ──
      doc.fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(20)
        .text(hospitalName.toUpperCase(), 40, 56, { characterSpacing: 0.5 });

      doc.fillColor('#64748b')
        .font('Helvetica')
        .fontSize(9)
        .text('CLINICAL CARE • DIAGNOSTICS • DIGITAL OUTPATIENT DEPARTMENT', 40, 80);

      // Doctor Details on right
      doc.fillColor('#1e293b')
        .font('Helvetica-Bold')
        .fontSize(12)
        .text(doctorName, 320, 56, { align: 'right' });

      doc.fillColor('#2563eb')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(`Dept: ${department}`, 320, 72, { align: 'right' });

      doc.fillColor('#64748b')
        .font('Helvetica')
        .fontSize(8.5)
        .text(`Rx ID: ${prescriptionId}`, 320, 86, { align: 'right' })
        .text(`Date: ${issueDate}`, 320, 98, { align: 'right' });

      // Divider
      doc.moveTo(40, 115).lineTo(555, 115).lineWidth(1).strokeColor('#e2e8f0').stroke();

      // ── 3. Patient Details Card ──
      doc.roundedRect(40, 125, 515, 62, 8).fillAndStroke('#f8fafc', '#e2e8f0');

      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8.5);
      doc.text('PATIENT NAME', 55, 135);
      doc.text('AGE / GENDER', 230, 135);
      doc.text('PHONE NUMBER', 380, 135);

      doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11);
      doc.text(rx.patientName || 'N/A', 55, 148);

      doc.fillColor('#1e293b').font('Helvetica').fontSize(10);
      const ageText = rx.patientAge ? `${rx.patientAge} yrs` : 'N/A';
      const genderText = rx.patientGender || 'Male';
      doc.text(`${ageText} / ${genderText}`, 230, 149);

      doc.text(rx.patientPhone || 'N/A', 380, 149);

      // Status Tag
      const statusLabel = rx.status === 'Finalized' ? 'FINALIZED' : 'CLINICAL DRAFT';
      const statusColor = rx.status === 'Finalized' ? '#059669' : '#d97706';
      doc.fillColor(statusColor).font('Helvetica-Bold').fontSize(8.5);
      doc.text(`STATUS: ${statusLabel}`, 55, 168);

      if (rx.appointmentId) {
        doc.fillColor('#64748b').font('Helvetica').fontSize(8.5);
        doc.text(`Appt Ref: #${rx.appointmentId}`, 230, 168);
      }

      // ── 4. Patient Vitals Strip ──
      const vitals = rx.vitals || {};
      const vitalsList = [
        { label: 'BP', val: vitals.bp ? `${vitals.bp} mmHg` : '—' },
        { label: 'Pulse', val: vitals.pulse ? `${vitals.pulse} bpm` : '—' },
        { label: 'SpO2', val: vitals.spo2 ? `${vitals.spo2} %` : '—' },
        { label: 'Temp', val: vitals.temp ? `${vitals.temp} °F` : '—' },
        { label: 'Weight', val: vitals.weight ? `${vitals.weight} kg` : '—' }
      ];

      doc.roundedRect(40, 195, 515, 36, 6).fillAndStroke('#eff6ff', '#bfdbfe');
      let vitalX = 55;
      vitalsList.forEach((v) => {
        doc.fillColor('#1e40af').font('Helvetica-Bold').fontSize(8).text(v.label, vitalX, 201);
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5).text(v.val, vitalX, 213);
        vitalX += 100;
      });

      // ── 5. Clinical Findings & Diagnosis ──
      let currentY = 245;

      if (rx.diagnosis || rx.symptoms) {
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('Clinical Diagnosis & Complaints', 40, currentY);
        currentY += 16;

        if (rx.symptoms) {
          doc.fillColor('#475569').font('Helvetica-Bold').fontSize(9).text('Symptoms: ', 40, currentY, { continued: true });
          doc.font('Helvetica').fillColor('#1e293b').text(rx.symptoms);
          currentY += 14;
        }

        if (rx.diagnosis) {
          doc.fillColor('#475569').font('Helvetica-Bold').fontSize(9).text('Primary Diagnosis: ', 40, currentY, { continued: true });
          doc.font('Helvetica-Bold').fillColor('#2563eb').text(rx.diagnosis);
          currentY += 18;
        }
      }

      // ── 6. Rx (Medications) Table Header ──
      currentY += 4;
      doc.fillColor('#1e40af').font('Helvetica-Bold').fontSize(16).text('Rx', 40, currentY);
      doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(10).text('Prescribed Medications', 65, currentY + 4);
      currentY += 22;

      // Table Header Row
      doc.rect(40, currentY, 515, 22).fill('#f1f5f9');
      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8.5);
      doc.text('#', 48, currentY + 6);
      doc.text('MEDICINE NAME', 68, currentY + 6);
      doc.text('DOSAGE', 230, currentY + 6);
      doc.text('FREQUENCY', 300, currentY + 6);
      doc.text('TIMING', 380, currentY + 6);
      doc.text('DURATION', 475, currentY + 6);
      currentY += 24;

      // Table Rows
      const items = Array.isArray(rx.items) && rx.items.length > 0 ? rx.items : [];

      if (items.length === 0) {
        doc.fillColor('#94a3b8').font('Helvetica-Oblique').fontSize(9.5).text('No medications added to this prescription.', 48, currentY + 8);
        currentY += 28;
      } else {
        items.forEach((item, index) => {
          const rowHeight = item.instructions ? 34 : 22;

          // Alternate row highlight
          if (index % 2 === 1) {
            doc.rect(40, currentY, 515, rowHeight).fill('#fafafa');
          }

          doc.fillColor('#64748b').font('Helvetica').fontSize(9).text(String(index + 1), 48, currentY + 5);
          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text(item.medicineName || item.name || '—', 68, currentY + 5, { width: 155, ellipsis: true });
          doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(item.dosage || 'Standard', 230, currentY + 5);
          doc.fillColor('#2563eb').font('Helvetica-Bold').fontSize(8.5).text(item.frequency || '1-0-1', 300, currentY + 5);
          doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(item.timing || 'After Food', 380, currentY + 5);
          doc.fillColor('#059669').font('Helvetica-Bold').fontSize(8.5).text(item.duration || '5 days', 475, currentY + 5);

          if (item.instructions) {
            doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(7.5).text(`* Note: ${item.instructions}`, 68, currentY + 18, { width: 440, ellipsis: true });
          }

          doc.moveTo(40, currentY + rowHeight).lineTo(555, currentY + rowHeight).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
          currentY += rowHeight;
        });
      }

      // ── 7. Doctor Advice & General Instructions ──
      currentY += 12;
      if (rx.notes) {
        doc.roundedRect(40, currentY, 515, 42, 6).fillAndStroke('#fffbeb', '#fef3c7');
        doc.fillColor('#b45309').font('Helvetica-Bold').fontSize(8.5).text('ADVICE / SPECIAL INSTRUCTIONS:', 50, currentY + 8);
        doc.fillColor('#78350f').font('Helvetica').fontSize(8.5).text(rx.notes, 50, currentY + 22, { width: 495 });
        currentY += 52;
      }

      // ── 8. Doctor Signature & Verification Footer ──
      const bottomY = 730;

      doc.moveTo(40, bottomY - 30).lineTo(555, bottomY - 30).lineWidth(1).strokeColor('#cbd5e1').stroke();

      // Left notice
      doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
        .text('Computer-generated medical e-prescription verified by registered medical practitioner.', 40, bottomY - 20)
        .text('Please follow instructions strictly. Keep out of reach of children.', 40, bottomY - 10);

      // Right Doctor Stamp & Signature Box
      doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(10)
        .text(doctorName, 360, bottomY - 22, { align: 'right' });
      doc.fillColor('#2563eb').font('Helvetica').fontSize(8)
        .text('Authorized Doctor Signature / Digital Stamp', 360, bottomY - 9, { align: 'right' });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
};

module.exports = {
  generatePrescriptionPdf
};
