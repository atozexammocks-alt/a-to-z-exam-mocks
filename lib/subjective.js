import crypto from "node:crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createClient } from "@supabase/supabase-js";

function admin() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured on Vercel.");
    let serviceAccount;
    try { serviceAccount = JSON.parse(raw); } catch { throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be valid JSON."); }
    initializeApp({ credential: cert(serviceAccount) });
  }
  return { db: getFirestore() };
}
export function getServices() {
  const { db } = admin();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured on Vercel.");
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return { db, supabase, bucketName: process.env.SUPABASE_STORAGE_BUCKET || "answer-sheets" };
}
export function json(res, status, data) { res.setHeader("Cache-Control", "no-store"); return res.status(status).json(data); }
export function teacherDocId(email) { return String(email || "").trim().toLowerCase().replace(/[^a-zA-Z0-9]/g, "_"); }
export function signSession(email) {
  const secret = process.env.SUBJECTIVE_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SUBJECTIVE_SESSION_SECRET must be set to a random value of at least 32 characters.");
  const payload = Buffer.from(JSON.stringify({ email, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + sig;
}
export function verifySession(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\\s+/i, "");
  const [payload, sig] = token.split(".");
  const secret = process.env.SUBJECTIVE_SESSION_SECRET;
  if (!payload || !sig || !secret) throw new Error("Teacher sign-in required.");
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error("Invalid teacher session.");
  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (!data.email || data.exp < Date.now()) throw new Error("Teacher session expired. Sign in again.");
  return data.email;
}
export async function requireTestOwner(db, testId, email) {
  const snap = await db.collection("published_tests").doc(String(testId)).get();
  if (!snap.exists) throw new Error("Test not found.");
  const test = snap.data();
  const owner = String(test.teacherEmail || test.createdBy || "").trim().toLowerCase();
  if (!owner || owner !== email.toLowerCase()) throw new Error("You are not authorized to manage this test.");
  return { ref: snap.ref, data: test };
}
export async function signedFileUrl(supabase, bucketName, storagePath) {
  const { data, error } = await supabase.storage.from(bucketName).createSignedUrl(storagePath, 7 * 24 * 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}
