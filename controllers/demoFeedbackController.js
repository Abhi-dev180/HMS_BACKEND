const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');
const stripeSvc = require('../services/stripeService');

const TABLE = 'demo_bookings';

const findByFeedbackToken = async (feedback_token) => {
  if (supabase) {
    try {
      const { data, error } = await supabase.from(TABLE).select('*').eq('feedback_token', feedback_token).single();
      if (!error && data) return { booking: data };
    } catch (_) {}
  }
  const db = readDB();
  const booking = (db.demos || []).find((d) => d.feedback_token === feedback_token) || null;
  return { booking };
};

// GET /api/feedback/:token  (public) — booking summary for the feedback page
const getFeedbackInfo = async (req, res) => {
  const { token } = req.params;

  const { booking } = await findByFeedbackToken(token);
  if (!booking) return res.status(404).json({ message: 'Invalid or expired feedback link' });

  let existing = null;
  if (supabase) {
    try {
      const { data } = await supabase
        .from('demo_feedback')
        .select('id, rating, interested')
        .eq('booking_id', booking.id)
        .maybeSingle();
      if (data) existing = data;
    } catch (_) {}
  }

  if (!existing) {
    const db = readDB();
    existing = (db.demo_feedback || []).find((f) => String(f.booking_id) === String(booking.id)) || null;
  }

  return res.json({
    booking: { 
      id: booking.id,
      hospitalName: booking.hospital_name, 
      contactName: booking.contact_name,
      email: booking.email
    },
    alreadySubmitted: !!existing,
    stripeEnabled: stripeSvc.isConfigured(),
    price: { amount: stripeSvc.AMOUNT, currency: stripeSvc.CURRENCY }
  });
};

// POST /api/feedback/:token  (public) — submit rating/interest; if interested → Stripe checkout
const submitFeedback = async (req, res) => {
  const { token } = req.params;
  const { rating, interested, comment } = req.body || {};

  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) {
    return res.status(400).json({ message: 'Rating must be an integer from 1 to 5' });
  }

  const { booking } = await findByFeedbackToken(token);
  if (!booking) return res.status(404).json({ message: 'Invalid or expired feedback link' });

  const feedbackPayload = {
    booking_id: booking.id,
    rating: r,
    interested: !!interested,
    comment: comment ? String(comment).trim() : null
  };

  let saved = false;
  if (supabase) {
    try {
      const { error: insErr } = await supabase.from('demo_feedback').insert(feedbackPayload);
      if (!insErr) saved = true;
    } catch (_) {}
  }

  if (!saved) {
    const db = readDB();
    db.demo_feedback = db.demo_feedback || [];
    db.demo_feedback.push({
      id: Date.now().toString(),
      ...feedbackPayload,
      created_at: new Date().toISOString()
    });
    writeDB(db);
  }

  // Not interested → thank-you, no payment.
  if (!interested) {
    return res.json({ message: 'Thanks for your feedback!', interested: false });
  }

  // Interested → redirect user to the 3-tier payment plan page (/pricing?token=...)
  return res.json({
    message: 'Feedback received! Please select a payment plan.',
    interested: true,
    redirectUrl: `/pricing?token=${token}`
  });
};

module.exports = { getFeedbackInfo, submitFeedback };
