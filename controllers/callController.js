const { supabase } = require('../config/supabase');
const { readDB, writeDB } = require('../models');

const scoped = (q, req, col = 'hospitalId') => {
  if (req.user.role === 'admin') return q.eq(col, req.user.hospitalId);
  if (req.user.role !== 'superadmin') return q.eq('userId', req.user.id);
  return q;
};

const scopeList = (list, req) => {
  if (req.user.role === 'admin') {
    return list.filter((item) => String(item.hospitalId) === String(req.user.hospitalId));
  }
  if (req.user.role !== 'superadmin') {
    return list.filter((item) => String(item.userId) === String(req.user.id));
  }
  return list;
};

const createCallLog = async (req, res) => {
  const { hospitalId, patientName, patientPhone, notes } = req.body || {};
  if (!hospitalId || !patientName || !patientPhone) {
    return res.status(400).json({ message: 'hospitalId, patientName and patientPhone are required' });
  }

  const now = new Date().toISOString();
  const call = {
    id: Date.now().toString(),
    userId: req.user.id,
    hospitalId,
    patientName,
    patientPhone,
    notes: notes || '',
    status: 'Completed',
    createdAt: now
  };
  const transcription = {
    id: (Date.now() + 1).toString(),
    callId: call.id,
    hospitalId,
    userId: req.user.id,
    patientName,
    transcript: notes || `Call recorded for ${patientName}`,
    createdAt: now
  };

  let callData = null;
  let tData = null;

  if (supabase) {
    try {
      const { data: cd, error: cErr } = await supabase.from('calls').insert(call).select().single();
      if (!cErr && cd) callData = cd;
      const { data: td, error: tErr } = await supabase.from('transcriptions').insert(transcription).select().single();
      if (!tErr && td) tData = td;
    } catch (e) {
      console.warn('[calls] Supabase create fallback:', e.message);
    }
  }

  const db = readDB();
  db.calls = db.calls || [];
  db.transcriptions = db.transcriptions || [];
  if (!callData) {
    db.calls.unshift(call);
    callData = call;
  }
  if (!tData) {
    db.transcriptions.unshift(transcription);
    tData = transcription;
  }
  writeDB(db);

  return res.status(201).json({ message: 'Call logged successfully', call: callData, transcription: tData });
};

const getCallLogs = async (req, res) => {
  if (supabase) {
    try {
      const { data, error } = await scoped(
        supabase.from('calls').select('*').order('createdAt', { ascending: false }),
        req
      );
      if (!error && Array.isArray(data)) return res.json(data);
    } catch (e) {
      console.warn('[calls] Supabase list fallback:', e.message);
    }
  }
  const db = readDB();
  const list = scopeList(db.calls || [], req).sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );
  return res.json(list);
};

const getTranscriptions = async (req, res) => {
  if (supabase) {
    try {
      const { data, error } = await scoped(
        supabase.from('transcriptions').select('*').order('createdAt', { ascending: false }),
        req
      );
      if (!error && Array.isArray(data)) return res.json(data);
    } catch (e) {
      console.warn('[calls] Supabase transcriptions fallback:', e.message);
    }
  }
  const db = readDB();
  const list = scopeList(db.transcriptions || [], req).sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );
  return res.json(list);
};

const createTranscription = async (req, res) => {
  const { patientName, transcript } = req.body || {};
  if (!transcript) return res.status(400).json({ message: 'Transcript is required' });
  const row = {
    id: Date.now().toString(),
    callId: null,
    hospitalId: req.user.hospitalId,
    userId: null,
    patientName: patientName || '',
    transcript,
    createdAt: new Date().toISOString()
  };

  let created = null;
  if (supabase) {
    try {
      const { data, error } = await supabase.from('transcriptions').insert(row).select().single();
      if (!error && data) created = data;
    } catch (e) {
      console.warn('[calls] Supabase createTranscription fallback:', e.message);
    }
  }

  const db = readDB();
  db.transcriptions = db.transcriptions || [];
  if (!created) {
    db.transcriptions.unshift(row);
    writeDB(db);
    created = row;
  }
  return res.status(201).json({ message: 'Transcription added', transcription: created });
};

const updateTranscription = async (req, res) => {
  const { id } = req.params;
  let t = null;
  if (supabase) {
    try {
      const { data: arr } = await supabase.from('transcriptions').select('*').eq('id', id).limit(1);
      t = arr && arr[0];
    } catch (e) {}
  }

  const db = readDB();
  const localIdx = (db.transcriptions || []).findIndex((x) => String(x.id) === String(id));
  if (!t && localIdx !== -1) t = db.transcriptions[localIdx];
  if (!t) return res.status(404).json({ message: 'Transcription not found' });
  if (req.user.role === 'admin' && String(t.hospitalId) !== String(req.user.hospitalId)) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  const { patientName, transcript } = req.body || {};
  const patch = { updatedAt: new Date().toISOString() };
  if (patientName !== undefined) patch.patientName = patientName;
  if (transcript !== undefined) patch.transcript = transcript;

  let updated = null;
  if (supabase) {
    try {
      const { data, error } = await supabase.from('transcriptions').update(patch).eq('id', id).select().single();
      if (!error && data) updated = data;
    } catch (e) {}
  }
  if (localIdx !== -1) {
    db.transcriptions[localIdx] = { ...db.transcriptions[localIdx], ...patch };
    writeDB(db);
    if (!updated) updated = db.transcriptions[localIdx];
  }
  return res.json({ message: 'Transcription updated', transcription: updated || { ...t, ...patch } });
};

const deleteTranscription = async (req, res) => {
  const { id } = req.params;
  let t = null;
  if (supabase) {
    try {
      const { data: arr } = await supabase.from('transcriptions').select('*').eq('id', id).limit(1);
      t = arr && arr[0];
    } catch (e) {}
  }

  const db = readDB();
  const local = (db.transcriptions || []).find((x) => String(x.id) === String(id));
  if (!t) t = local;
  if (!t) return res.status(404).json({ message: 'Transcription not found' });
  if (req.user.role === 'admin' && String(t.hospitalId) !== String(req.user.hospitalId)) {
    return res.status(403).json({ message: 'Forbidden' });
  }

  if (supabase) {
    try {
      await supabase.from('transcriptions').delete().eq('id', id);
    } catch (e) {}
  }
  if (local) {
    db.transcriptions = (db.transcriptions || []).filter((x) => String(x.id) !== String(id));
    writeDB(db);
  }
  return res.json({ message: 'Transcription deleted' });
};

module.exports = { createCallLog, getCallLogs, getTranscriptions, createTranscription, updateTranscription, deleteTranscription };
