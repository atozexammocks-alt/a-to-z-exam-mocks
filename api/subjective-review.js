import crypto from "node:crypto";
import { getServices, json, teacherDocId, signSession, verifySession, requireTestOwner, signedFileUrl } from "../lib/subjective.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." });
    const { db, bucket } = getServices();
    const body = req.body || {};
    if (body.action === "login") {
      const email = String(body.email || "").trim().toLowerCase();
      const pin = String(body.pin || "").trim();
      if (!email || !pin) return json(res, 400, { error: "Email and teacher PIN are required." });
      const snap = await db.collection("registered_teachers").doc(teacherDocId(email)).get();
      if (!snap.exists || snap.data().active === false) return json(res, 401, { error: "Teacher login failed." });
      const data = snap.data();
      const stored = String(data.pin ?? data.PIN ?? data.password ?? "").trim();
      const a = Buffer.from(pin), b = Buffer.from(stored);
      if (!stored || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json(res, 401, { error: "Teacher login failed." });
      return json(res, 200, { token: signSession(email), email });
    }
    const email = verifySession(req);
    if (body.action === "list") {
      const testId = String(body.testId || "");
      const owned = await requireTestOwner(db, testId, email);
      const snap = await db.collection("subjective_submissions").where("testId", "==", testId).get();
      const submissions = await Promise.all(snap.docs.map(async d => {
        const x = d.data();
        let fileUrl = "";
        try { fileUrl = await signedFileUrl(bucket, x.storagePath); } catch {}
        return { id: d.id, studentName: x.studentName, rollNo: x.rollNo, testName: x.testName || owned.data.title, submittedAt: x.submittedAt, status: x.status, aiReport: x.aiReport || null, teacherMarks: x.teacherMarks, teacherFeedback: x.teacherFeedback || "", isApproved: x.isApproved === true, fileUrl };
      }));
      submissions.sort((a,b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
      return json(res, 200, { test: { id: testId, title: owned.data.title, markingScheme: owned.data.markingScheme || owned.data.modelAnswerKey || "" }, submissions });
    }
    if (body.action === "save-marking-scheme") {
      const { ref } = await requireTestOwner(db, body.testId, email);
      const markingScheme = String(body.markingScheme || "").trim().slice(0, 30000);
      if (!markingScheme) return json(res, 400, { error: "Enter a model answer key or marking scheme first." });
      await ref.update({ markingScheme, markingSchemeUpdatedAt: new Date().toISOString(), markingSchemeUpdatedBy: email });
      return json(res, 200, { success: true });
    }
    if (body.action === "approve") {
      const submissionId = String(body.submissionId || "");
      const snap = await db.collection("subjective_submissions").doc(submissionId).get();
      if (!snap.exists) return json(res, 404, { error: "Submission not found." });
      const item = snap.data();
      await requireTestOwner(db, item.testId, email);
      if (!item.aiReport) return json(res, 400, { error: "Run AI checking before approval." });
      const aiReport = body.aiReport;
      if (!aiReport || !Array.isArray(aiReport.questions)) return json(res, 400, { error: "Edited question-wise report is missing." });
      const max = Number(aiReport.totalMarks);
      const marks = Number(body.teacherMarks);
      if (!Number.isFinite(max) || !Number.isFinite(marks) || marks < 0 || marks > max) return json(res, 400, { error: "Teacher marks must be between 0 and total marks." });
      await snap.ref.update({
        aiReport: { ...aiReport, totalMarks: max, awardedMarks: marks, overallFeedback: String(aiReport.overallFeedback || "").slice(0, 5000) },
        teacherMarks: marks, teacherFeedback: String(body.teacherFeedback || "").slice(0, 5000),
        isApproved: true, status: "approved", approvedAt: new Date().toISOString(), approvedBy: email
      });
      return json(res, 200, { success: true });
    }
    return json(res, 400, { error: "Unknown action." });
  } catch (error) {
    console.error("Subjective review:", error);
    const status = /sign-in|required|session|authorized|expired/i.test(error.message) ? 401 : 500;
    return json(res, status, { error: error.message || "Unable to complete review action." });
  }
}
