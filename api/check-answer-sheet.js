import { getServices, json, verifySession, requireTestOwner } from "../lib/subjective.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
    const email = verifySession(req);
    const { db, supabase, bucketName } = getServices();
    const submissionId = String(req.body?.submissionId || "");
    if (!submissionId) return json(res, 400, { error: "submissionId is required." });
    const ref = db.collection("subjective_submissions").doc(submissionId);
    const snap = await ref.get();
    if (!snap.exists) return json(res, 404, { error: "Submission not found." });
    const item = snap.data();
    const owned = await requireTestOwner(db, item.testId, email);
    const markingScheme = String(owned.data.markingScheme || owned.data.modelAnswerKey || owned.data.answerKey || "").trim();
    if (!markingScheme) return json(res, 400, { error: "This test has no model answer key. Add and save the marking scheme in Teacher Checker first." });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return json(res, 500, { error: "GEMINI_API_KEY is not configured on Vercel." });
    const { data: fileData, error: downloadError } = await supabase.storage.from(item.storageBucket || bucketName).download(item.storagePath);
    if (downloadError) throw downloadError;
    const bytes = Buffer.from(await fileData.arrayBuffer());
    if (bytes.length > 20 * 1024 * 1024) return json(res, 413, { error: "Answer sheet is too large for AI processing." });
    const mimeType = item.mimeType || "application/pdf";
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const prompt = `You are a careful subject examiner. Evaluate the student's handwritten answer sheet against the supplied model answer key and marking scheme. Read handwriting conservatively; never invent unreadable content. For each question, assess conceptual correctness and award partial credit fairly. Specifically identify formula errors, unit errors, calculation errors, missing steps, and conceptual errors. For numerical Physics answers, check formula, substitution, arithmetic, dimensions and final unit. If a response is unreadable or a question cannot be matched, state that and do not assume a correct answer. Use the maximum marks in the marking scheme. Return ONLY valid JSON with this schema:
{
 "questions":[{"questionNumber":"1","maxMarks":5,"awardedMarks":0,"studentAnswerSummary":"...","mistakes":[{"type":"formula|unit|calculation|concept|incomplete|unreadable","description":"..."}],"suggestedSolution":"...","feedback":"..."}],
 "totalMarks":100,
 "awardedMarks":0,
 "overallFeedback":"..."
}
Total marks must equal the sum of question maxMarks; awardedMarks must equal the sum of question awardedMarks. Do not exceed question maxima.
MODEL ANSWER KEY / MARKING SCHEME:
${markingScheme}`;
    const payload = { contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: bytes.toString("base64") } }] }], generationConfig: { response_mime_type: "application/json", temperature: 0.1 } };
    const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(apiKey);
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "Gemini API request failed.");
    const raw = result.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
    const aiReport = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    if (!Array.isArray(aiReport.questions) || !Number.isFinite(Number(aiReport.totalMarks)) || !Number.isFinite(Number(aiReport.awardedMarks))) throw new Error("Gemini returned an invalid marking report.");
    await ref.update({ aiReport, status: "pending_review", isApproved: false, aiCheckedAt: new Date().toISOString() });
    if (process.env.RESEND_API_KEY && process.env.SUBJECTIVE_NOTIFY_EMAIL) {
      try {
        await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || "A to Z Exam Mocks <onboarding@resend.dev>",
          to: [process.env.SUBJECTIVE_NOTIFY_EMAIL],
          subject: "AI copy checked: " + item.studentName + " — " + (item.testName || "Subjective test"),
          text: "A student's answer sheet is ready for teacher review.\nStudent: " + item.studentName + "\nRoll No: " + item.rollNo + "\nTest: " + (item.testName || item.testId) + "\nOpen: " + (process.env.APP_BASE_URL || "https://atozexammocks.vercel.app") + "/teacher-checker.html?testId=" + encodeURIComponent(item.testId)
        }) });
      } catch (mailError) { console.warn("Resend notification failed:", mailError); }
    }
    return json(res, 200, { success: true, status: "pending_review", aiReport });
  } catch (error) {
    console.error("AI subjective checking:", error);
    const status = /sign-in|required|session|authorized|expired/i.test(error.message) ? 401 : 500;
    return json(res, status, { error: error.message || "AI checking failed." });
  }
}
