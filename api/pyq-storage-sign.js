export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host) {
    try { if (new URL(origin).host !== host) return res.status(403).json({ error: "Cross-origin request blocked." }); }
    catch { return res.status(403).json({ error: "Invalid request origin." }); }
  }
  const supabaseUrl = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const bucket = process.env.SUPABASE_BUCKET || "pyq-papers";
  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ error: "Supabase is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel." });
  }
  try {
    const { path, contentType } = req.body || {};
    if (typeof path !== "string" || !/^pyq-papers\/[A-Za-z0-9_-]{5,80}\/[A-Za-z0-9._/-]+$/.test(path) || path.includes("..")) {
      return res.status(400).json({ error: "Invalid PYQ storage path." });
    }
    if (!["application/pdf", "image/jpeg"].includes(contentType)) {
      return res.status(400).json({ error: "Unsupported file type." });
    }
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const signEndpoint = supabaseUrl + "/storage/v1/object/upload/sign/" + encodeURIComponent(bucket) + "/" + encodedPath;
    const response = await fetch(signEndpoint, {
      method: "POST",
      headers: { "apikey": serviceKey, "Authorization": "Bearer " + serviceKey, "Content-Type": "application/json", "x-upsert": "true" },
      body: JSON.stringify({})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.token) {
      console.error("Supabase signed upload URL error:", response.status, data);
      return res.status(502).json({ error: data.message || data.error || "Supabase could not create a signed upload URL. Check that the bucket exists." });
    }
    const uploadUrl = supabaseUrl + "/storage/v1/object/upload/sign/" + encodeURIComponent(bucket) + "/" + encodedPath + "?token=" + encodeURIComponent(data.token);
    const publicUrl = supabaseUrl + "/storage/v1/object/public/" + encodeURIComponent(bucket) + "/" + encodedPath;
    return res.status(200).json({ uploadUrl, token: data.token, publicUrl, path });
  } catch (error) {
    console.error("PYQ Supabase signing error:", error);
    return res.status(500).json({ error: error.message || "Could not prepare file upload." });
  }
}