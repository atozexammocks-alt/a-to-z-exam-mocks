# Subjective AI Copy Checking — Setup

This feature is additive. Firebase Auth and Firestore remain unchanged. Answer-sheet files are stored privately in Supabase Storage; submission and marking records remain in the Firestore collection `subjective_submissions`.

## Vercel environment variables

Required:
- `FIREBASE_SERVICE_ACCOUNT_JSON`: one-line JSON service-account key for Firebase project `physicsvault-80a10`. Keep it server-side only; grant the service account access to Firestore.
- `SUPABASE_URL`: Project URL from Supabase Project Settings → API.
- `SUPABASE_SERVICE_ROLE_KEY`: server-side service_role key from Supabase Project Settings → API. Never expose it in browser code or commit it.
- `SUPABASE_STORAGE_BUCKET`: private Storage bucket name. Create a private bucket named `answer-sheets` (or use your chosen name and set the same value here).
- `SUBJECTIVE_SESSION_SECRET`: random secret of at least 32 characters.
- `GEMINI_API_KEY`: server-side Gemini API key.

Optional:
- `GEMINI_MODEL` (defaults to `gemini-2.5-flash`)
- `RESEND_API_KEY`
- `SUBJECTIVE_NOTIFY_EMAIL`
- `RESEND_FROM_EMAIL` (must be a verified Resend sender/domain for production)
- `APP_BASE_URL` (defaults to https://atozexammocks.vercel.app)

Do not commit real secret values. Never put service-account JSON, Supabase service role key or Gemini/Resend keys in browser JavaScript. Do not use the Supabase anon key for these server-side API routes.

## Supabase Storage setup

1. Create a Supabase project on the Free plan.
2. Open Project Settings → API and copy the Project URL and `service_role` key.
3. Open Storage and create a **private** bucket named `answer-sheets`.
4. The upload API uses the service role key server-side, so client Storage policies are not needed for these server routes. Keep the bucket private.

## Workflow

1. Publish a normal test as usual. Share `student-upload.html?testId=FIRESTORE_TEST_ID` for handwritten answer-sheet submissions.
2. Teacher opens `teacher-checker.html`, signs in with the existing registered-teacher email and PIN, enters the published test ID, and saves a model answer key / marking scheme.
3. Teacher runs AI checking. The server downloads the private file from Supabase Storage and sends it to Gemini with the marking scheme.
4. Teacher edits question-wise marks, mistakes, solutions and feedback, then approves the report.
5. Student receives a private report URL with a random access code. The report endpoint returns no marks until `isApproved === true`.

## Security and operational notes

- Firebase Admin SDK is used only for Firestore and checks teacher ownership against `published_tests.teacherEmail` or `createdBy`.
- Supabase service role key is server-only and bypasses Storage RLS; never expose it to the browser.
- Student report URLs contain a high-entropy access code; do not share the code publicly.
- Upload limit is 15 MB per file; accepted types are PDF, JPG, PNG and WebP.
- Handwriting recognition and marking are probabilistic. Teacher review is mandatory; AI marks are not published directly.
- Before public launch, add rate limiting, malware scanning, retention/deletion policy, audit logging and test the exact Firebase service-account permissions.
- A private report link is a bearer secret. If lost, the teacher should issue a new report link in a future enhancement; do not expose the access-code hash.
