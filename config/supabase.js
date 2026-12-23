const { createClient } = require('@supabase/supabase-js');

// Service-role client for the Supabase-backed app data.
const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Circuit-breaker + in-flight probe deduplication so unreachable Supabase host never stalls parallel queries.
let offlineUntil = 0;
let probePromise = null;

const ensureReachable = async () => {
  if (Date.now() < offlineUntil) {
    throw new Error('Supabase host unreachable (circuit-breaker active)');
  }
  if (!url) return;
  if (!probePromise) {
    const hostname = new URL(url).hostname;
    const dns = require('dns').promises;
    probePromise = Promise.race([
      dns.lookup(hostname),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 1500))
    ])
      .catch((err) => {
        offlineUntil = Date.now() + 5 * 60 * 1000;
        throw err;
      })
      .finally(() => {
        probePromise = null;
      });
  }
  return probePromise;
};

const offlineResponse = () =>
  new Response(JSON.stringify({ message: 'Supabase host unreachable (circuit-breaker active)' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' }
  });

const fetchWithRetry = async (input, init = {}, retries = 0) => {
  try {
    await ensureReachable();
  } catch {
    return offlineResponse();
  }
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(input, { ...init, signal: init.signal || controller.signal });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const msg = String(err?.cause?.code || err?.code || err?.message || err);
      if (/ENOTFOUND|ECONNREFUSED|AbortError|aborted|timeout/i.test(msg)) {
        offlineUntil = Date.now() + 5 * 60 * 1000;
        return offlineResponse();
      }
      if (attempt < retries) await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    }
  }
  throw lastErr;
};

let supabase = null;

if (url && serviceKey) {
  supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithRetry }
  });
} else {
  console.warn(
    '[supabase] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set — endpoints will return 503 until configured.'
  );
}

const isConfigured = () => supabase !== null;
const isCircuitOpen = () => Date.now() < offlineUntil;

module.exports = { supabase, isConfigured, isCircuitOpen };
