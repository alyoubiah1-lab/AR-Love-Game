# A ∞ R Royal Edition V2.0

**عبدالرحمن والملكة ريم** · عمرين بقلب واحد

A private Arabic RTL app for two existing accounts. The countdown uses midnight on **2026-12-12** in Arabia Standard Time (UTC+03:00). Daily prompts and daily challenges use the same time zone.

## Review and test locally

Use Node.js 22 or later and Java 21 for the Firestore emulator.

```sh
npm ci
npm test
npm run test:rules
npm run build
npm run dev
```

`npm test` checks the 400 legacy prompts against the V1 release, all 1,000 unique question texts and IDs, 20 game entries, and the PWA assets. DOM smoke tests exercise the game picker, a Tic Tac Toe win and reset, and a Love Bingo win. `npm run test:rules` starts isolated Auth and Firestore emulators and uses synthetic data. For interactive emulator testing, start `npx firebase emulators:start --only firestore,auth --project aub---rj`, with the Firebase CLI offline from production, and open `http://localhost:4173/?emulator`. The flag connects both SDKs to localhost and disables service-worker registration. In emulator-only tools, seed synthetic test accounts with the two UIDs listed in `identity.mjs`. Never reuse production passwords.

## Deploy after review

1. In the Firebase console for `aub---rj`, verify the Firebase Auth accounts have the two UIDs in `identity.mjs` and that email/password is enabled. Keep the project on Spark and reuse its existing Firestore database. Add the final HTTPS host to Authentication → Settings → Authorized domains if needed.
2. Save the currently deployed rules and index configuration privately. Check the compatibility table below before replacing existing rules. If other apps share the project, reconcile their specific allow rules and index definitions without adding an overlapping grant that exposes these collections. Keep a private backup of the existing data through an authorized admin workflow before any schema maintenance.
3. Before the release, run the legacy migration in dry-run mode with authorized Google Application Default Credentials. For a local admin workflow, use `gcloud auth application-default login` and confirm the selected account has access to this project. The migration prints counts only. Investigate any unmapped extras before applying changes.

   ```sh
   node scripts/migrate-legacy.mjs --project aub---rj
   ```

4. During the cutover window, sign in to the Firebase CLI and deploy the reviewed rules. This blocks V1 writes to its shared-data paths. Apply the legacy copy, then deploy the reconciled index exemptions. Keep administrative credentials outside the checkout.

   ```sh
   npx firebase login
   npx firebase deploy --only firestore:rules --project aub---rj
   node scripts/migrate-legacy.mjs --project aub---rj --apply
   npx firebase deploy --only firestore:indexes --project aub---rj
   ```

5. Release the reviewed static app immediately after the legacy copy. The old client lists both partners' answers, so its partner views will stop loading under the new rules. Run `npm run build` and publish **the contents of `dist/`** to the existing HTTPS static host. For GitHub Pages, use `dist/` as the Pages workflow artifact or keep the current root-based Pages setup and publish the reviewed branch through the normal release process. Relative URLs support project subpaths.
6. Sign in separately with both accounts and run the checks below. On iPhone Safari, use **Share → Add to Home Screen → Add**. The service worker caches the public app shell. Firebase and private content require a network connection. Update the service-worker cache version when changing its shell assets.

## Existing Firebase data

| Collection | V2 behavior and deployment checks |
| --- | --- |
| `answers/{uid}/questions/{category-index}` | Preserves all V1 IDs and document paths. The owner can list and read their answers. A partner can read an individual answer only after saving their own answer to the same ID. The UI observes the selected answer after the owner's write reaches Firestore. The migration leaves original answer documents untouched. |
| `royalChat/{id}` | New documents use `uid`, `createdAt`, `text`, `replyTo`, and `questionId`, with optional inline JPEG attachments and UID-keyed reactions. The reader also recognizes `senderUid` or `senderId`, `senderName` or `name`, `message`, and `timestamp`. Use the in-app archive for documents without `createdAt`. |
| `royalAlbum/{id}` | New documents use `uid`, `createdAt`, `caption`, `date`, and `image`. The archive discovers older documents regardless of timestamp. The UI accepts inline JPEG, PNG, WebP, or GIF at `image`, `dataUrl`, `imageData`, or `photo`. Deletion accepts only an authenticated owner identified by `uid`, `ownerUid`, or `userId`. |
| `royalProfiles`, `royalJournal`, `royalCapsules`, `royalCapsuleContent`, `royalCompatibility`, `royalAnswerReactions` | New data paths covered by `firestore.rules`. Capsule metadata is shared. Firestore unlocks the message at its server-time deadline. |

The latest V1 code stores chat, attachments, photos, moods, compatibility choices, wishes, and answer reactions alongside answers. The migration copies these records to their V2 collections, retains original timestamps when present, and leaves every source document in place. Destination IDs are deterministic and existing destinations are skipped. Run the copy during cutover with both V1 clients closed. A dry run and repeated apply were tested on the emulator.

If Firestore also contains `royalChat` or `royalAlbum` documents from another client, inspect field names and types privately. The table lists the supported aliases. Records with other field names need a reviewed mapping that retains their original IDs. Never commit data exports, credentials, or production messages.

## Usage and limits

- Chat keeps its history in Firestore. It listens to the latest 30 messages. Older messages and archive records are loaded in batches. Text search starts with loaded messages and sender names. An explicit full-history search scans the collection in pages and can consume additional reads. The unread badge covers incoming messages in the loaded recent window. Notifications appear inside the app while it is open.
- The gallery listens to the latest eight photos and loads older photos in eight-item pages. Uploaded JPEG data is limited to 240,000 ASCII bytes per photo by Firestore rules, with image size reduced in the browser. Around 1,000 max-size images would account for about 240 MB of image data alone. Existing data, indexes, and transfer count toward the project's Spark quotas. Watch the Firestore Usage tab and keep Spark enabled. Some browsers need an HEIC image exported as JPEG before upload.
- The 20 games include same-device pass-and-play rounds. Compatibility rounds work across both accounts. Daily challenge completion, shared goals, and dream-trip plans also persist in Firestore. Other game rounds are local to the current visit.
- The backup button downloads a private JSON export of both partners' shared collections, the signed-in user's personal records, partner answers already revealed to that user, and unlocked capsules. Export performs paged server reads and can consume quota for large albums. This release provides a download; restoration is an administrator operation.

## Manual release checks

- Sign in and out with both existing Firebase accounts. Confirm both can see their prior answers and that an unanswered legacy partner response stays hidden.
- Send a message between two sessions, reply to an older message, react, verify the unread notice, and search after paging history. Share a question and both revealed answers. Confirm any legacy chat or album records appear as expected.
- Upload a photo from iPhone Safari, display it full-screen, verify it appears in a second session and confirm that only the owner can delete it. Verify Add to Home Screen and launch the PWA from its icon.
- Exercise each game and shared section on iPhone Safari in portrait and landscape. Check the calendar, goals, capsule reveal, and JSON download.
- Verify the production project's Spark usage after test journeys. Emulator tests use synthetic records and leave production untouched.
