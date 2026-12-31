import formidable from "formidable";
import crypto from "node:crypto";
import { getServices, json, signedFileUrl } from "../lib/subjective.js";

export const config = { api: { bodyParser: false } };
const MAX_BYTES = 15 * 1024 * 1024;
const allowed = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export default async function handler(req, res) {
  try {
    const { db, supabase, bucketName } = getServices();
    if (req.method === "POST") {
      const form = formidable({ maxFileSize: MAX_BYTES, maxFiles: 1, multiples: false, keepExtensions: true });
      const [fields, files] = await new Promise((resolve, reject) => form.parse(req, (err, f, x) => err ? reject(err) : resolve([f, x])));
      const val = key => Array.isArray(fields[key]) ? fields[key][0] : fields[key];
      const upload = Array.isArray(files.answerSheet) ? files.answerSheet[0] : files.answerSheet;
      const testId = String(val("testId") || "").trim();
      const studentName = String(val("studentName") || "").trim().slice(0, 120);
      const rollNo = String(val("rollNo") || "").trim().slice(0, 80);
      if (!testId || !studentName || !rollNo || !upload) return json(res, 400, { error: "Test, student name, roll number and answer sheet are required." });
      if (!allowed.has(upload.mimetype)) return json(res, 415, { error: "Upload a PDF, JPG, PNG or WebP file." });
      if (upload.size > MAX_BYTES) return json(res, 413, { error: "File is larger than 15 MB." });
      const testSnap = await db.collection("published_tests").doc(testId).get();
      if (!testSnap.exists) return json(res, 404, { error: "This test link is invalid or the test was removed." });
      const test = testSnap.data();
      const submissionId = crypto.randomUUID().replace(/-/g, "");
      const accessCode = crypto.randomBytes(24).toString("base64url");
      const ext = upload.mimetype === "application/pdf" ? "pdf" : upload.mimetype.split("/")[1].replace("jpeg", "jpg");
      const storagePath = "subjective_submissions/" + testId + "/" + submissionId + "." + ext;
      const bytes = await (await import("node:fs/promises")).readFile(upload.filepath);
      const { error: uploadError } = await supabase.storage.from(bucketName).upload(storagePath, bytes, {
        contentType: upload.mimetype, upsert: false
      });
      if (uploadError) throw uploadError;
      const fileUrl = await signedFileUrl(supabase, bucketName, storagePath);
      await db.collection("subjective_submissions").doc(submissionId).set({
        testId, testName: String(test.title || "Subjective Test"), studentName, rollNo,
        fileUrl, storagePath, storageBucket: bucketName, mimeType: upload.mimetype, fileSize: upload.size,
        submittedAt: new Date().toISOString(), status: "pending_ai", aiReport: null,
        teacherMarks: null, teacherFeedback: "", isApproved: false,
        accessCodeHash: crypto.createHash("sha256").update(accessCode).digest("hex")
      });
      return json(res, 201, {
        success: true, submissionId, reportUrl: "/student-report.html?submissionId=" + encodeURIComponent(submissionId) + "&code=" + encodeURIComponent(accessCode),
        message: "Answer sheet submitted. Keep your result link safe."
      });
    }
    if (req.method === "GET" && req.query?.action === "report") {
      const submissionId = String(req.query.submissionId || "");
      const code = String(req.query.code || "");
      if (!submissionId || !code) return json(res, 400, { error: "A valid report link is required." });
      const snap = await db.collection("subjective_submissions").doc(submissionId).get();
      if (!snap.exists) return json(res, 404, { error: "Submission not found." });
      const item = snap.data();
      const hash = crypto.createHash("sha256").update(code).digest("hex");
      const a = Buffer.from(hash), b = Buffer.from(String(item.accessCodeHash || ""));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json(res, 403, { error: "Invalid report link." });
      if (item.isApproved !== true) return json(res, 200, { approved: false, message: "Your test is submitted and currently under teacher review." });
      return json(res, 200, { approved: true, studentName: item.studentName, rollNo: item.rollNo, testName: item.testName, aiReport: item.aiReport, teacherMarks: item.teacherMarks, teacherFeedback: item.teacherFeedback || "" });
    }
    return json(res, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error("Subjective submissions:", error);
    return json(res, 500, { error: error.message || "Unable to process submission." });
  }
}
