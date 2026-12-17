const { supabase, isConfigured } = require('../config/supabase');

const APPOINTMENT_COLOURS = {
  Pending: 'amber',
  Confirmed: 'blue',
  'In Progress': 'indigo',
  Completed: 'emerald',
  Cancelled: 'red',
  Rescheduled: 'cyan'
};

const DEMO_COLOURS = {
  requested: 'amber',
  invited: 'purple',
  scheduled: 'blue',
  completed: 'emerald',
  cancelled: 'red'
};

const toStartISO = (date, time) => {
  if (!date) return null;
  const t = /^\d{2}:\d{2}/.test(time || '') ? time.slice(0, 5) : '00:00';
  return `${date}T${t}:00`;
};

const appointmentEvent = (a) => {
  const start = toStartISO(a.date, a.time);
  return {
    id: `appointment-${a.id}`,
    recordId: a.id,
    type: 'appointment',
    title: a.patientName || 'Appointment',
    subtitle: a.hospital || '',
    date: a.date || null,
    time: a.time || '',
    start,
    status: a.status,
    colour: APPOINTMENT_COLOURS[a.status] || 'slate',
    meta: {
      petName: a.petName || '',
      phone: a.patientPhone || '',
      email: a.email || '',
      reason: a.reason || '',
      doctorName: a.doctorName || '',
      hospitalId: a.hospitalId || null
    }
  };
};

const demoEvent = (d) => {
  const start = d.scheduled_at || null;
  // demo_bookings stores a full timestamp, so derive the date/time parts from it.
  const dt = start ? new Date(start) : null;
  const pad = (n) => String(n).padStart(2, '0');

  return {
    id: `demo-${d.id}`,
    recordId: d.id,
    type: 'demo',
    title: d.hospital_name || 'Demo',
    subtitle: d.contact_name || '',
    date: dt ? `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}` : null,
    time: dt ? `${pad(dt.getHours())}:${pad(dt.getMinutes())}` : '',
    start,
    status: d.status,
    colour: DEMO_COLOURS[d.status] || 'slate',
    meta: {
      email: d.email || '',
      phone: d.phone || '',
      city: d.city || '',
      meetingLink: d.meeting_link || ''
    }
  };
};

// GET /api/calendar/events?from=YYYY-MM-DD&to=YYYY-MM-DD
const getCalendarEvents = async (req, res) => {
  const { from, to } = req.query;
  const { role, id: userId, hospitalId } = req.user;
  const { readDB } = require('../models');
  const db = readDB();

  try {
    // ─── Appointments ─────────────────────────────────────────
    let appointments = null;
    if (supabase) {
      try {
        let aq = supabase.from('appointments').select('*');
        if (role === 'admin' && hospitalId) aq = aq.eq('hospitalId', String(hospitalId));
        else if (role !== 'superadmin' && role !== 'admin' && userId) aq = aq.eq('userId', String(userId));
        if (from) aq = aq.gte('date', from);
        if (to) aq = aq.lte('date', to);

        const { data: supaAppts, error: aErr } = await aq;
        if (!aErr && Array.isArray(supaAppts)) {
          appointments = supaAppts;
        }
      } catch (err) {
        console.warn('[calendar] appointments Supabase fallback:', err.message);
      }
    }

    if (appointments === null) {
      appointments = (db.appointments || []).filter((a) => {
        if (role === 'admin' && hospitalId && String(a.hospitalId) !== String(hospitalId)) return false;
        if (role !== 'superadmin' && role !== 'admin' && userId && String(a.userId) !== String(userId)) return false;
        if (from && a.date && a.date < from) return false;
        if (to && a.date && a.date > to) return false;
        return true;
      });
    }

    const events = (appointments || [])
      .filter((a) => a.date)
      .map(appointmentEvent);

    // ─── Demo meetings (superadmin only) ──────────────────────
    if (role === 'superadmin') {
      let demos = null;
      if (supabase) {
        try {
          let dq = supabase.from('demo_bookings').select('*').not('scheduled_at', 'is', null);
          if (from) dq = dq.gte('scheduled_at', `${from}T00:00:00`);
          if (to) dq = dq.lte('scheduled_at', `${to}T23:59:59`);

          const { data: supaDemos, error: dErr } = await dq;
          if (!dErr && Array.isArray(supaDemos)) {
            demos = supaDemos;
          }
        } catch (err) {
          console.warn('[calendar] demos Supabase fallback:', err.message);
        }
      }

      if (demos === null) {
        demos = (db.demos || []).filter((d) => {
          if (!d.scheduled_at) return false;
          if (from && d.scheduled_at < `${from}T00:00:00`) return false;
          if (to && d.scheduled_at > `${to}T23:59:59`) return false;
          return true;
        });
      }

      events.push(...(demos || []).map(demoEvent));
    }

    events.sort((x, y) => String(x.start || '').localeCompare(String(y.start || '')));

    const counts = events.reduce(
      (acc, e) => {
        acc.total += 1;
        acc[e.type] = (acc[e.type] || 0) + 1;
        return acc;
      },
      { total: 0, appointment: 0, demo: 0 }
    );

    return res.json({ events, counts, range: { from: from || null, to: to || null } });
  } catch (err) {
    console.error('[calendar] error:', err);
    return res.status(500).json({ message: 'Could not load calendar events' });
  }
};

module.exports = { getCalendarEvents };
