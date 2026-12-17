
// controllers/publicFeedbackController.js
const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');

const submitPublicFeedback = async (req, res) => {
  console.log('✅ submitPublicFeedback called with body:', req.body);

  const { appointmentNumber, rating, message, patientName, petName, date } = req.body || {};

  if (!appointmentNumber || !rating || !message) {
    return res.status(400).json({ message: 'Appointment number, rating and message are required' });
  }

  try {
    const num = Number(appointmentNumber);
    let appt = null;

    if (supabase) {
      try {
        const { data, error: apptErr } = await supabase
          .from('appointments')
          .select('id, hospitalId, patientName, petName, date, time, status')
          .eq('appointment_number', num)
          .maybeSingle();
        if (!apptErr && data) appt = data;
      } catch (e) {
        console.warn('[public feedback] Supabase appointment lookup fallback:', e.message);
      }
    }

    const db = readDB();
    if (!appt) {
      appt = (db.appointments || []).find(
        (a) => Number(a.appointment_number ?? a.appointmentNumber) === num
      );
    }

    if (!appt) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    if (appt.status !== 'Completed') {
      return res.status(400).json({
        message: 'Feedback can only be given after the appointment is marked as Completed by the hospital admin.'
      });
    }

    let existing = null;
    if (supabase) {
      try {
        const { data } = await supabase
          .from('appointment_feedbacks')
          .select('id')
          .eq('appointment_id', appt.id)
          .maybeSingle();
        if (data) existing = data;
      } catch (_) {}
    }
    if (!existing) {
      existing = (db.feedbacks || []).find(
        (f) => String(f.appointment_id || f.appointmentId) === String(appt.id)
      );
    }

    if (existing) {
      return res.status(409).json({ message: 'Feedback already submitted for this appointment' });
    }

    const now = new Date().toISOString();
    const row = {
      id: Date.now().toString(),
      hospitalid: appt.hospitalId,
      patientname: patientName || appt.patientName,
      petname: petName || appt.petName,
      appointmenttype: 'Consult',
      date: date || appt.date,
      time: appt.time || null,
      feedbackstatus: 'Published',
      feedbackgiven: true,
      callattempted: false,
      callpicked: false,
      feedbacktext: String(message).trim(),
      rating: Number(rating),
      appointment_id: appt.id,
      createdby: null,
      created_at: now
    };

    let saved = null;
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('appointment_feedbacks')
          .insert(row)
          .select()
          .single();
        if (!error && data) saved = data;
      } catch (e) {
        console.warn('[public feedback] Supabase insert fallback:', e.message);
      }
    }

    db.feedbacks = db.feedbacks || [];
    const localEntry = {
      id: saved?.id || row.id,
      appointmentId: appt.id,
      appointmentNumber: num,
      patientName: row.patientname,
      petName: row.petname,
      appointmentType: row.appointmenttype,
      date: row.date,
      time: row.time,
      feedbackStatus: 'Published',
      feedbackGiven: true,
      callAttempted: false,
      callPicked: false,
      feedbackText: row.feedbacktext,
      rating: row.rating,
      hospitalId: row.hospitalid,
      createdBy: null,
      created_at: now
    };
    db.feedbacks.push(localEntry);
    writeDB(db);

    return res.status(201).json({
      message: 'Feedback submitted successfully!',
      feedback: saved || localEntry
    });
  } catch (error) {
    console.error('[public feedback] error:', error);
    return res.status(500).json({ message: 'Could not submit feedback' });
  }
};

module.exports = { submitPublicFeedback };