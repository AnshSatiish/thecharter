// Where data comes from: the FastAPI backend on localhost, otherwise Supabase (config.js).
// Pins come from the FastAPI backend when it is running (see backend/), otherwise from this built-in sample.
const API_BASE = window.CHARTER_API ?? (["localhost","127.0.0.1"].includes(location.hostname) ? "http://localhost:8000" : null);
const DEV_ADMIN_TOKEN = "dev-admin-token"; // development only; JWT sessions replace this (backend/api/app/core/security.py)
let apiLive = false;
// Without our backend (the deployed site), uploaded projects live in Supabase: see config.js and supabase/migrations/001_schema.sql.
// Sign-in is The Charter's own (not Supabase Auth): api/auth/send-code.js emails a 6-digit code, api/auth/verify-code.js
// checks it and returns a 12-hour token signed for this Supabase project. Every database and storage request sends
// that token, so Supabase's row-level security still decides who may write. Same method names as before
// (getSession, signInWithOtp, verifyOtp, signOut), so the rest of the site calls charterAuth where it called charterAuth.
const AUTH_KEY = "charter.auth";
const charterAuth = {
  _read(){ try { return JSON.parse(sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY)); } catch { return null; } },
  _clear(){ try { sessionStorage.removeItem(AUTH_KEY); localStorage.removeItem(AUTH_KEY); } catch {} },
  _live(){ const s=this._read(); if (s?.access_token && s.expires_at*1000 > Date.now()+30000) return s; if (s) this._clear(); return null; },
  token(){ return this._live()?.access_token || null; },
  async _post(path, body){
    try {
      const r=await fetch(`/api/auth/${path}`, { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(body) });
      const data=await r.json().catch(()=>({}));
      return r.ok ? { data, error:null } : { data:null, error:{ message:data.error || `Sign-in failed (${r.status}).`, status:r.status } };
    } catch { return { data:null, error:{ message:"Could not reach the sign-in service. Check your connection and try again." } }; }
  },
  async getSession(){ return { data:{ session:this._live() } }; },
  async signInWithOtp({ email, options={} }){
    return this._post("send-code", { email, role:options.role || "student", create:options.shouldCreateUser===true });
  },
  async verifyOtp({ email, token, keep=false }){
    const { data, error } = await this._post("verify-code", { email, code:token });
    if (error) return { data:null, error };
    this._clear();
    try { (keep ? localStorage : sessionStorage).setItem(AUTH_KEY, JSON.stringify(data)); } catch {}
    return { data:{ session:data }, error:null };
  },
  async signOut(){ this._clear(); return { error:null }; },
};
const sb = window.CHARTER_SUPABASE_URL && window.CHARTER_SUPABASE_KEY && window.supabase
  ? window.supabase.createClient(window.CHARTER_SUPABASE_URL, window.CHARTER_SUPABASE_KEY, { accessToken: async () => charterAuth.token() }) : null;
const SB_BUCKET = "project-files";
let sbLive = false;
