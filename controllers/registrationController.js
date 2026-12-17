const crypto = require('crypto');
const { supabase, isConfigured } = require('../config/supabase');
const Users = require('../db/users');
const stripeSvc = require('../services/stripeService');
const {
  sendRegistrationReceived,
  sendRegistrationApproved,
  sendRegistrationDenied
} = require('../services/emailService');
const { annotateUserWithSubscription } = require('./paymentController');
const { PLANS } = require('../config/stripePlans');
const { broadcast } = require('../services/websocketService');

const TABLE = 'registrations';
const VALID_STATUS = ['pending', 'approved', 'denied', 'active', 'inactive'];

const notConfigured = (res) =>
  res.status(503).json({ message: 'Registration storage is not configured (Supabase).' });

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
const tempPassword = () => crypto.randomBytes(4).toString('hex');

// ─── Helper: compute expiry from plan ─────────────────────────
const computeExpiry = (startIso, planMeta) => {
  try {
    const start = startIso ? new Date(startIso) : new Date();
    const interval = planMeta?.interval || planMeta?.intervalLabel || 'month';
    const count = Number(planMeta?.interval_count || planMeta?.intervalCount || 1) || 1;
    if (/year/i.test(interval)) {
      start.setFullYear(start.getFullYear() + count);
    } else {
      start.setMonth(start.getMonth() + count);
    }
    return start.toISOString();
  } catch {
    const fallback = new Date();
    fallback.setFullYear(fallback.getFullYear() + 1);
    return fallback.toISOString();
  }
};

// ─── Public view ──────────────────────────────────────────────
const publicView = (r) => ({
  id: r.id,
  username: r.username,
  hospitalName: r.hospital_name,
  contactName: r.contact_name,
  email: r.email,
  phone: r.phone,
  city: r.city,
  address: r.address,
  beds: r.beds,
  status: r.status,
  adminUserId: r.admin_user_id,
  hospitalId: r.hospital_id,
  createdAt: r.created_at
});

// ─── Unified Helper: Enhance Registration with Payment, Plan & Subscription Dates ───
const enhanceRegistration = async (r) => {
  if (!r) return null;
  const base = publicView(r);
  try {
    let payment = null;
    if (r.booking_id && isConfigured()) {
      const p = await supabase
        .from('payments')
        .select('*')
        .eq('booking_id', r.booking_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      payment = p?.data || null;
    }
    if (!payment && r.email && isConfigured()) {
      const p2 = await supabase
        .from('payments')
        .select('*')
        .eq('email', r.email)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      payment = p2?.data || null;
    }
    if (!payment && r.admin_user_id && isConfigured()) {
      const p3 = await supabase
        .from('payments')
        .select('*')
        .eq('user_id', r.admin_user_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      payment = p3?.data || null;
    }

    let subscription = null;
    if (payment && payment.subscription_id && isConfigured()) {
      const resSub = await supabase.from('subscriptions').select('*').eq('id', payment.subscription_id).maybeSingle();
      subscription = resSub?.data || null;
    }
    if (!subscription && r.admin_user_id && isConfigured()) {
      const resSub = await supabase.from('subscriptions').select('*').eq('user_id', r.admin_user_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
      subscription = resSub?.data || null;
    }
    if (!subscription && r.hospital_id && isConfigured()) {
      const resSub = await supabase.from('subscriptions').select('*').eq('hospital_id', r.hospital_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
      subscription = resSub?.data || null;
    }
    if (!subscription && payment?.stripe_session_id && isConfigured()) {
      const fallbackKey = `one_time_${payment.stripe_session_id}`;
      const resSub = await supabase.from('subscriptions').select('*').eq('stripe_subscription_id', fallbackKey).maybeSingle();
      subscription = resSub?.data || null;
    }
    if (!subscription && payment?.stripe_session_id && isConfigured()) {
      const resSub2 = await supabase.from('subscriptions').select('*').eq('stripe_subscription_id', payment.stripe_session_id).maybeSingle();
      subscription = resSub2?.data || null;
    }

    // Check local db fallback if needed
    const { readDB } = require('../models');
    const db = readDB();
    if (!subscription && db.subscriptions) {
      subscription = db.subscriptions.find((s) =>
        (r.admin_user_id && String(s.user_id) === String(r.admin_user_id)) ||
        (r.hospital_id && String(s.hospital_id) === String(r.hospital_id)) ||
        (r.email && String(s.email || '').toLowerCase() === String(r.email).toLowerCase()) ||
        (payment?.subscription_id && String(s.id) === String(payment.subscription_id)) ||
        (payment?.stripe_session_id && (s.stripe_subscription_id === payment.stripe_session_id || s.stripe_subscription_id === `one_time_${payment.stripe_session_id}`))
      ) || null;
    }
    if (!payment && db.payments) {
      payment = db.payments.find((p) =>
        (r.booking_id && String(p.booking_id) === String(r.booking_id)) ||
        (r.email && String(p.email || '').toLowerCase() === String(r.email).toLowerCase()) ||
        (r.admin_user_id && String(p.user_id) === String(r.admin_user_id))
      ) || null;
    }

    let adminUser = null;
    if (r.admin_user_id || r.email) {
      adminUser = (r.admin_user_id ? await Users.findById(r.admin_user_id) : null) || (r.email ? await Users.findByEmail(r.email) : null);
    }

    const planKey = subscription?.plan_key || payment?.plan_key || adminUser?.plan_key || adminUser?.planKey || 'mini';
    const planMeta = PLANS[planKey] || { interval: 'month', interval_count: 1 };

    const startDate = subscription?.start_date ||
      adminUser?.plan_start ||
      adminUser?.planStart ||
      payment?.created_at ||
      r.created_at ||
      new Date().toISOString();

    const expiryDate = subscription?.expiry_date ||
      adminUser?.plan_end ||
      adminUser?.planEnd ||
      computeExpiry(startDate, planMeta);

    const unifiedSub = {
      id: subscription?.id || null,
      plan_key: planKey,
      start_date: startDate,
      expiry_date: expiryDate,
      status: subscription?.status || ((r.status === 'approved' || r.status === 'active') ? 'active' : (r.status || 'pending'))
    };

    return {
      ...base,
      payment: payment || null,
      subscription: unifiedSub,
      planKey,
      planStart: startDate,
      planEnd: expiryDate
    };
  } catch (e) {
    console.error('[registrations] enhanceRegistration error:', e);
    return base;
  }
};

// ─── POST /api/registrations ──────────────────────────────────
const createRegistration = async (req, res) => {
  const {
    feedbackToken, sessionId,
    username, hospitalName, contactName, email, phone, city, address, beds, password
  } = req.body || {};

  if (!hospitalName || !contactName || !email) {
    return res.status(400).json({ message: 'hospitalName, contactName and email are required' });
  }
  if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email is required' });
  if (!password || String(password).length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters' });
  }

  let booking = null;
  if (feedbackToken && isConfigured()) {
    try {
      const { data } = await supabase.from('demo_bookings').select('*').eq('feedback_token', feedbackToken).single();
      booking = data || null;
    } catch (e) {}
  }

  const regId = crypto.randomUUID();
  const row = {
    id: regId,
    booking_id: booking?.id || null,
    username: username ? String(username).trim() : String(email).split('@')[0],
    hospital_name: String(hospitalName).trim(),
    contact_name: String(contactName).trim(),
    email: String(email).trim().toLowerCase(),
    phone: phone ? String(phone).trim() : null,
    city: city ? String(city).trim() : null,
    address: address ? String(address).trim() : null,
    beds: beds ? Number(beds) : null,
    details: { password: String(password) },
    status: 'pending',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // 1. Always save in local db.json first
  const { readDB, writeDB } = require('../models');
  const db = readDB();
  db.registrations = db.registrations || [];
  db.registrations.unshift(row);
  writeDB(db);

  // 2. Also save in Supabase if configured
  let data = null;
  if (isConfigured()) {
    try {
      const { data: supaData, error } = await supabase.from(TABLE).insert(row).select().single();
      if (!error && supaData) data = supaData;
    } catch (e) {
      console.error('[registrations] Supabase insert error:', e.message);
    }
  }

  data = data || row;

  sendRegistrationReceived({ to: data.email, contactName: data.contact_name, hospitalName: data.hospital_name })
    .catch((e) => console.error('[registrations] received email failed:', e));

  try {
    const enhanced = await enhanceRegistration(data);
    broadcast('registration_created', enhanced);
    return res.status(201).json({ message: 'Registration submitted', registration: enhanced });
  } catch (e) {
    console.error('[registrations] enhance data failed:', e);
    const fallback = publicView(data);
    broadcast('registration_created', fallback);
    return res.status(201).json({ message: 'Registration submitted', registration: fallback });
  }
};

// ─── GET /api/registrations/prefill/:token ────────────────────
const getPrefill = async (req, res) => {
  const { token } = req.params;
  let data = null;
  if (supabase) {
    try {
      const { data: supaData } = await supabase
        .from('demo_bookings')
        .select('hospital_name, contact_name, email, phone, city')
        .eq('feedback_token', token)
        .maybeSingle();
      if (supaData) data = supaData;
    } catch (_) {}
  }
  if (!data) {
    const { readDB } = require('../models');
    const db = readDB();
    data = (db.demos || []).find((d) => d.feedback_token === token) || null;
  }
  if (!data) return res.json({ prefill: null });
  return res.json({
    prefill: {
      hospitalName: data.hospital_name,
      contactName: data.contact_name,
      email: data.email,
      phone: data.phone,
      city: data.city
    }
  });
};

// ─── GET /api/registrations ──────────────────────────────────
const listRegistrations = async (req, res) => {
  const { readDB } = require('../models');
  const db = readDB();

  let supaRegs = [];
  if (isConfigured()) {
    try {
      const { data, error } = await supabase.from(TABLE).select('*').order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) supaRegs = data;
      else if (error) console.error('[registrations] list error:', error);
    } catch (e) {
      console.error('[registrations] list exception:', e.message);
    }
  }

  const localRegs = db.registrations || [];
  const regMap = new Map();
  supaRegs.forEach((r) => regMap.set(String(r.id), r));
  localRegs.forEach((r) => {
    if (!regMap.has(String(r.id))) {
      regMap.set(String(r.id), r);
    }
  });

  const data = Array.from(regMap.values());
  const counts = data.reduce(
    (acc, r) => {
      acc.total += 1;
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    },
    { total: 0, pending: 0, approved: 0, denied: 0, active: 0, inactive: 0 }
  );

  const registrations = await Promise.all(data.map((r) => enhanceRegistration(r)));

  return res.json({ registrations, counts });
};

// ─── Helper: Ensure hospital entity exists for registration ──
const ensureHospital = async (reg) => {
  if (reg.hospital_id) return reg.hospital_id;

  const { readDB, writeDB } = require('../models');
  const db = readDB();
  db.hospitals = db.hospitals || [];

  let existingHosp = null;
  if (isConfigured()) {
    try {
      const { data } = await supabase
        .from('hospitals')
        .select('id, name')
        .ilike('name', reg.hospital_name)
        .maybeSingle();
      if (data) existingHosp = data;
    } catch (_) {}
  }
  if (!existingHosp) {
    existingHosp = db.hospitals.find(
      (h) => (h.name || '').toLowerCase() === (reg.hospital_name || '').trim().toLowerCase()
    );
  }

  if (existingHosp) {
    return String(existingHosp.id);
  }

  // Auto-create hospital
  const hospId = Date.now().toString();
  const newHospital = {
    id: hospId,
    name: reg.hospital_name,
    location: reg.city || reg.address || 'Punjab',
    city: reg.city || 'Punjab',
    address: reg.address || reg.city || 'Punjab',
    phone: reg.phone || '',
    email: reg.email || '',
    beds: reg.beds || 10,
    status: 'enabled',
    active: true,
    rating: 4.8,
    reviews: 0,
    image: 'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?auto=format&fit=crop&w=600&q=80',
    departments: ['General Veterinary', 'Diagnostics', 'Emergency Care'],
    created_at: new Date().toISOString()
  };

  if (isConfigured()) {
    try {
      await supabase.from('hospitals').insert(newHospital);
    } catch (err) {
      console.warn('[registrations] Supabase hospital auto-create:', err.message);
    }
  }

  db.hospitals.unshift(newHospital);
  writeDB(db);

  return hospId;
};

// ─── Ensure admin user ──────────────────────────────────────
const ensureAdminUser = async (reg) => {
  const existing = await Users.findByEmail(reg.email);
  if (existing) {
    if (reg.hospital_id && (!existing.hospitalId || existing.hospitalId !== reg.hospital_id)) {
      await Users.update(existing.id, { hospitalId: String(reg.hospital_id), hospital: reg.hospital_name });
    }
    return { user: existing, tempPassword: null, created: false };
  }

  const pwd = reg.details?.password || tempPassword();
  const user = await Users.insert({
    id: Date.now().toString(),
    name: reg.contact_name,
    email: reg.email,
    mobile: reg.phone || '',
    password: pwd,
    role: 'admin',
    hospital: reg.hospital_name,
    hospitalId: reg.hospital_id || '',
    active: true
  });
  return { user, tempPassword: pwd, created: true };
};

// ─── PATCH /api/registrations/:id ────────────────────────────
const updateRegistrationStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body || {};

  if (!VALID_STATUS.includes(status)) {
    return res.status(400).json({ message: `status must be one of ${VALID_STATUS.join(', ')}` });
  }

  let reg = null;
  if (supabase) {
    try {
      const { data: supaReg } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
      if (supaReg) reg = supaReg;
    } catch (_) {}
  }
  const { readDB, writeDB } = require('../models');
  const db = readDB();
  const localIdx = (db.registrations || []).findIndex((r) => String(r.id) === String(id));
  if (!reg && localIdx !== -1) reg = db.registrations[localIdx];
  if (!reg) return res.status(404).json({ message: 'Registration not found' });

  const update = { status, updated_at: new Date().toISOString() };

  if (status === 'approved' || status === 'active') {
    const hospId = await ensureHospital(reg);
    reg.hospital_id = hospId;
    update.hospital_id = hospId;

    const { user, tempPassword: pwd } = await ensureAdminUser(reg);
    update.admin_user_id = user.id;
    if (status === 'approved') update.status = 'active';

    // ─── Fetch payment & subscription ──────────────────────
    if (supabase) {
      try {
        let payment = null;
        if (reg.booking_id) {
          const p = await supabase.from('payments').select('*').eq('booking_id', reg.booking_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
          payment = p.data || null;
        }
        if (!payment) {
          const p2 = await supabase.from('payments').select('*').eq('email', reg.email).order('created_at', { ascending: false }).limit(1).maybeSingle();
          payment = p2.data || null;
        }

        if (payment && !payment.user_id) {
          const { error: payUpdErr } = await supabase.from('payments').update({
            user_id: user.id,
            updated_at: new Date().toISOString()
          }).eq('id', payment.id);
          if (payUpdErr) console.error('[registrations] Failed to update payment user_id:', payUpdErr);
        }

        let subscription = null;
        if (payment && payment.subscription_id) {
          const s = await supabase.from('subscriptions').select('*').eq('id', payment.subscription_id).maybeSingle();
          subscription = s.data || null;
        }
        if (!subscription && payment?.stripe_session_id) {
          const fallbackKey = `one_time_${payment.stripe_session_id}`;
          const s = await supabase.from('subscriptions').select('*').eq('stripe_subscription_id', fallbackKey).maybeSingle();
          subscription = s.data || null;
        }

        if (!subscription && payment && payment.plan_key) {
          const plan = PLANS[payment.plan_key];
          const start = new Date().toISOString();
          const end = computeExpiry(start, plan);

          const { data: newSub, error: insertError } = await supabase
            .from('subscriptions')
            .insert({
              user_id: user.id,
              hospital_id: reg.hospital_id || null,
              plan_key: payment.plan_key,
              plan_type: plan?.interval || 'monthly',
              stripe_subscription_id: `one_time_${payment.stripe_session_id || 'manual'}`,
              stripe_customer_id: null,
              status: 'active',
              start_date: start,
              expiry_date: end,
              amount: payment.amount || 0,
              currency: payment.currency || 'usd',
              updated_at: new Date().toISOString()
            })
            .select()
            .single();

          if (!insertError && newSub) {
            subscription = newSub;
            await supabase.from('payments').update({ subscription_id: newSub.id, updated_at: new Date().toISOString() }).eq('id', payment.id);
          }
        } else if (subscription && !subscription.user_id) {
          const { data: updatedSub, error: updateSubErr } = await supabase
            .from('subscriptions')
            .update({ user_id: user.id, updated_at: new Date().toISOString() })
            .eq('id', subscription.id)
            .select()
            .single();
          if (!updateSubErr && updatedSub) subscription = updatedSub;
        }

        if (subscription) {
          let start = subscription.start_date;
          let end = subscription.expiry_date;
          if (!start || !end) {
            const plan = PLANS[subscription.plan_key];
            start = start || new Date().toISOString();
            end = end || computeExpiry(start, plan);
          }
          await annotateUserWithSubscription({
            userId: user.id,
            planKey: subscription.plan_key,
            startDate: start,
            expiryDate: end,
            status: subscription.status
          });
        } else if (payment && payment.plan_key) {
          const plan = PLANS[payment.plan_key];
          const start = new Date().toISOString();
          const end = computeExpiry(start, plan);
          await annotateUserWithSubscription({
            userId: user.id,
            planKey: payment.plan_key,
            startDate: start,
            expiryDate: end,
            status: 'active'
          });
        }
      } catch (e) {
        console.error('[registrations] Error during subscription/annotation:', e);
      }
    }

    // ─── Delete Demo Booking ──────────────────────────────────
    try {
      if (supabase) {
        if (reg.booking_id) {
          await supabase.from('demo_bookings').delete().eq('id', reg.booking_id);
          broadcast('demo_deleted', { id: reg.booking_id });
        } else if (reg.email) {
          const { data: demosToDelete } = await supabase.from('demo_bookings').select('id').eq('email', reg.email);
          if (demosToDelete && demosToDelete.length > 0) {
            await supabase.from('demo_bookings').delete().eq('email', reg.email);
            demosToDelete.forEach((d) => broadcast('demo_deleted', { id: d.id }));
          }
        }
      }
      if (db.demos) {
        db.demos = db.demos.filter(
          (d) => !(reg.booking_id && String(d.id) === String(reg.booking_id)) && !(reg.email && d.email === reg.email)
        );
      }
    } catch (e) {
      console.error('[registrations] Error deleting demo booking:', e);
    }

    // ─── Send email ──────────────────────────────────────────
    const loginPassword = reg.details?.password || pwd || user.password || '';
    sendRegistrationApproved({
      to: reg.email,
      contactName: reg.contact_name,
      hospitalName: reg.hospital_name,
      loginEmail: user.email,
      tempPassword: loginPassword,
      origin: req.headers.origin
    }).catch((e) => console.error('[registrations] approved email failed:', e));
  }

  if (status === 'denied') {
    sendRegistrationDenied({ to: reg.email, contactName: reg.contact_name, hospitalName: reg.hospital_name })
      .catch((e) => console.error('[registrations] denied email failed:', e));
  }

  if (status === 'inactive' && reg.admin_user_id) {
    await Users.update(reg.admin_user_id, { active: false }).catch(() => {});
  }
  if (status === 'active' && reg.admin_user_id) {
    await Users.update(reg.admin_user_id, { active: true }).catch(() => {});
  }

  let data = null;
  if (supabase) {
    try {
      const resUpd = await supabase.from(TABLE).update(update).eq('id', id).select().single();
      if (!resUpd.error && resUpd.data) data = resUpd.data;
    } catch (_) {}
  }

  if (localIdx !== -1) {
    db.registrations[localIdx] = { ...db.registrations[localIdx], ...update };
    if (!data) data = db.registrations[localIdx];
  }
  writeDB(db);

  if (!data) {
    return res.status(500).json({ message: 'Could not update registration' });
  }
  const enhanced = await enhanceRegistration(data);
  broadcast('registration_updated', enhanced);
  return res.json({ message: `Registration ${update.status}`, registration: enhanced });
};

// ─── POST /api/registrations/:id/assign-hospital ──────────────
const assignHospital = async (req, res) => {
  const { id } = req.params;
  const { hospitalId } = req.body || {};
  if (!hospitalId) return res.status(400).json({ message: 'hospitalId is required' });

  let reg = null;
  if (supabase) {
    try {
      const { data: supaReg } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
      if (supaReg) reg = supaReg;
    } catch (_) {}
  }
  const { readDB, writeDB } = require('../models');
  const db = readDB();
  const localIdx = (db.registrations || []).findIndex((r) => String(r.id) === String(id));
  if (!reg && localIdx !== -1) reg = db.registrations[localIdx];
  if (!reg) return res.status(404).json({ message: 'Registration not found' });

  if (reg.admin_user_id) {
    await Users.update(reg.admin_user_id, { hospitalId: String(hospitalId) }).catch(() => {});
  }

  const patch = { hospital_id: String(hospitalId), updated_at: new Date().toISOString() };
  let data = null;
  if (supabase) {
    try {
      const resUpd = await supabase.from(TABLE).update(patch).eq('id', id).select().single();
      if (!resUpd.error && resUpd.data) data = resUpd.data;
    } catch (_) {}
  }
  if (localIdx !== -1) {
    db.registrations[localIdx] = { ...db.registrations[localIdx], ...patch };
    writeDB(db);
    if (!data) data = db.registrations[localIdx];
  }
  if (!data) {
    return res.status(500).json({ message: 'Could not assign hospital' });
  }
  const enhanced = await enhanceRegistration(data);
  broadcast('registration_updated', enhanced);
  return res.json({ message: 'Hospital assigned', registration: enhanced });
};

// ─── DELETE /api/registrations/:id ────────────────────────────
const deleteRegistration = async (req, res) => {
  const { id } = req.params;
  if (supabase) {
    try {
      await supabase.from(TABLE).delete().eq('id', id);
    } catch (_) {}
  }
  const { readDB, writeDB } = require('../models');
  const db = readDB();
  db.registrations = (db.registrations || []).filter((r) => String(r.id) !== String(id));
  writeDB(db);
  broadcast('registration_deleted', { id });
  return res.json({ message: 'Registration deleted' });
};

module.exports = {
  createRegistration,
  getPrefill,
  listRegistrations,
  updateRegistrationStatus,
  assignHospital,
  deleteRegistration
};