# Subjective AI Copy Checking — Setup

This feature is additive. It creates new pages and API routes and stores records in the new Firestore collection `subjective_submissions`. It does not modify existing question, test, student or teacher collections.

## Vercel environment variables

Required:
- `FIREBASE_SERVICE_ACCOUNT_JSON`: one-line JSON service-account key for the Firebase project `physicsvault-80a10`. Keep it server-side only.
- `FIREBASE_STORAGE_BUCKET`: `physicsvault-80a10.firebasestorage.app` (verify the exact bucket name in Firebase Console).
- `SUBJECTIVE_SESSION_SECRET`: random secret of at least 32 characters.
- `GEMINI_API_KEY`: server-side Gemini API key.

Optional email:
- `RESEND_API_KEY`
- `SUBJECTIVE_NOTIFY_EMAIL`
- `RESEND_FROM_EMAIL` (must be a verified Resend sender/domain for production)
- `APP_BASE_URL` (defaults to https://atozexammocks.vercel.app)

Optional model:
- `GEMINI_MODEL` (defaults to gemini-2.5-flash)

Do not commit real secret values. Never put service-account JSON or Gemini/Resend keys in browser JavaScript.

## Workflow

1. Publish a normal test as usual. Share `student-upload.html?testId=FIRESTORE_TEST_ID` for handwritten answer-sheet submissions.
2. Teacher opens `teacher-checker.html`, signs in with the existing registered-teacher email and PIN, enters the published test ID, and saves a model answer key / marking scheme.
3. Teacher runs AI checking. The server downloads the stored PDF/image and sends it to Gemini with the marking scheme.
4. Teacher edits question-wise marks, mistakes, solutions and feedback, then approves the report.
5. Student receives a private report URL with a random access code. The report endpoint returns no marks until `isApproved === true`.

## Security and operational notes

- The new API uses Firebase Admin SDK and checks teacher ownership against `published_tests.teacherEmail` or `createdBy`.
- Student report URLs contain a high-entropy access code; do not share the code publicly.
- Upload limit is 15 MB per file; accepted types are PDF, JPG, PNG and WebP.
- Firebase Storage and Firestore rules must not block Admin SDK operations (Admin SDK bypasses client rules).
- Existing custom teacher PIN records are read server-side from `registered_teachers`. This does not fix or replace the existing teacher login system elsewhere in the app.
- Handwriting recognition and marking are probabilistic. Teacher review is mandatory; AI marks are not published directly.
- Before public launch, add rate limiting, malware scanning, retention/deletion policy, audit logging and test the exact Firebase service-account permissions.
- A private report link is a bearer secret. If lost, the teacher should issue a new report link in a future enhancement; do not expose the access-code hash.

## Links to add manually

- Add a Teacher Dashboard card/link to `teacher-checker.html`.
- Add a submission link to the published-test instructions or share message: `student-upload.html?testId=...`.
- Share the generated private report link with each student after submission. No existing pages are overwritten by this change.
