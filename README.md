# Manjil Basnet - Portfolio Website

A modern, responsive portfolio website with interactive Python quiz functionality.

## Features

- **Responsive Design**: Works on all devices
- **Project showcase**: GharBato, StudentOS, Site Mgmt, HeartSync, and an AI chatbot experiment
- **Interactive Quiz System**: Python learning quizzes with progress tracking
- **Secure Implementation**: Input sanitization and XSS protection
- **Performance Optimized**: Lazy loading and efficient DOM manipulation
- **Supabase Integration**: Separate tables for contact messages and StudentOS deletion requests
- **Private quiz progress**: Progress is saved locally in the visitor's browser
- **StudentOS support pages**: Public privacy policy and account-deletion request page for the certificate vault app
- **GharBato support pages**: Public privacy policy and account-deletion request page for the property marketplace app
- **Site Mgmt support pages**: Public privacy policy and account-deletion page for the construction management app

## File Structure

```
portfolio/
├── index.html          # Main portfolio page
├── quiz.html           # Separate quiz page
├── style.css           # Complete styling
├── script.js           # Main portfolio functionality
├── quiz.js             # Quiz functionality
├── quiz-data.js        # Quiz questions and data
├── supabase-config.js  # Supabase publishable-key client for form submissions
├── project1.html       # Project note page
├── studentos-privacy.html        # StudentOS privacy policy
├── studentos-delete-account.html # Public account-deletion request page
├── studentos-delete-account.js   # Submits requests to Supabase
├── gharbato-privacy.html         # GharBato privacy policy
├── gharbato-delete-account.html  # GharBato account-deletion request page
├── gharbato-support.css          # GharBato support-page theme
├── gharbato-admin.html           # GharBato web admin console
├── gharbato-admin.css            # Admin console styling
├── gharbato-admin.js             # Admin console logic (Firebase Auth + Realtime Database REST)
├── gharbato-admin-config.js      # Public Firebase web config for the admin console
├── gharbato-share.html           # Shared-listing landing page (static fallback)
├── gharbato-share.css            # Styling for the shared-listing page
├── gharbato-share.js             # Renders SharedProperties data on the fallback page
├── sitemgmt-privacy.html         # Site Mgmt privacy policy
├── sitemgmt-delete-account.html  # Site Mgmt account-deletion page
├── sitemgmt-support.css          # Site Mgmt support-page theme
├── .well-known/assetlinks.json   # Android App Links verification for /p/* links
├── Images/             # Portrait, project artwork, app logos, and favicon
└── tests/              # Admin console regression tests
```

The GharBato admin console signs in with Firebase email/password using a
dedicated admin account. The console checks that account's UID in
`gharbato-admin-config.js`, and the database rules enforce the same UID, so no
custom claim is involved. It reads and writes the Realtime Database directly
over the REST API, so the database rules remain the security boundary. The
Firebase web API key in `gharbato-admin-config.js` is intentionally public; if
the existing key is restricted to the Android app, replace it with a Web app key
for the same project. To rotate the admin account, create a new Firebase Auth
user, replace the UID in the config and in `database.rules.json`, then redeploy
the rules.

The web key is restricted to Identity Toolkit (sign-in) and Token Service
(session refresh), with production and the documented local development
referrers allowed. The admin console is available by its direct URL and is not
linked from the public homepage.

Because Firebase App Check is enforced for sign-in, the console asks for an admin
panel key at sign-in. The key is kept in memory only and is exchanged with the
Cloudflare Worker (`/v1/admin/app-check-token`) for short-lived App Check tokens
that are attached to sign-in, session refresh and database requests. Reloading
the page or signing out clears it, so the key must be entered again. The key is
held outside the repository alongside the other admin credentials.

## GharBato share links

App users share a listing as `https://manjilbasnet.com.np/p/<propertyKey>`.
The link is readable by people who do not have the app, and opens the app for
users who do (Android App Links).

How the pieces fit:

1. `SharedProperties/<key>` in the Realtime Database is the only public listing
   node. It holds a whitelisted projection (no owner e-mail, contact details,
   viewer list or exact coordinates), is writable only by the admin UID, and is
   read by the share Worker with its service account so the read keeps working
   once App Check is enforced on the database.
2. The admin console writes that projection whenever it loads listings and on
   approve / reject / delete (see `syncSharedProperties` in
   `gharbato-admin.js`). The Listings page also has a **Sync share links**
   button. Approval makes a link live, rejection or deletion removes it.
3. `/p/*` is served by the `gharbato-share` Worker
   (`GharBato/share-worker/`), which renders the page with Open Graph tags so
   WhatsApp, Telegram and Viber show a photo, title and price. Attach the
   routes `manjilbasnet.com.np/p/*` and `manjilbasnet.com.np/v1/public/*` to
   that Worker in Cloudflare; the rest of the domain stays on GitHub Pages.
4. `gharbato-share.html?id=<key>` is the static fallback for when the Worker is
   not deployed. It fetches `/v1/public/property/<key>` and renders the same
   data in the browser, without rich link previews; it never reads the database
   directly.
5. `.well-known/assetlinks.json` verifies the App Link for the release
   (`com.gharbato.nepal.mobile`) and debug (`com.example.gharbato`) packages.

Deploy order matters: publish the rules (adding `SharedProperties` and making
`Property` reads require sign-in), open the admin console once so existing
approved listings are published, then deploy the Worker and add the route.
Verify with `curl -i https://manjilbasnet.com.np/p/<key>` and
`curl -s https://manjilbasnet.com.np/v1/public/property/<key>`.

When the Google Play listing goes live, set `PLAY_STORE_LIVE = "true"` in
`share-worker/wrangler.toml` and `playStoreLive: true` in `gharbato-share.js`
so the call-to-action points at the store instead of the project section.

New KYC documents are encrypted with AES-256-GCM before upload. Only the owner
and dedicated admin can read their decryption keys from Firebase. The admin
decrypts images in memory and clears document keys and image URLs on sign-out.
Run the admin regression checks with
`node --test tests/gharbato-admin-kyc.test.cjs`.

Contact messages are stored in the Supabase `contact_messages` table. StudentOS account-deletion requests are stored separately in `account_deletion_requests`. Review them in the Supabase Dashboard under **Table Editor**. The forms do not send email notifications or delete accounts automatically; verify requests and fulfill them manually, including removing the user's certificate records and files.

## Security Features

- **Input Sanitization**: All user inputs are sanitized to prevent XSS attacks
- **Supabase Security**: Row-level security and insert-only grants protect submitted requests
- **Client Key Safety**: The website uses only a Supabase publishable key; never expose a secret/service-role key
- **Content Security**: HTML entities encoding for safe content display

## Run Locally

This is a static website; it has no build step or npm dependencies. From the
repository root, start a local web server:

```powershell
py -m http.server 8000
```

If `py` is unavailable, use `python -m http.server 8000`. Then open
<http://localhost:8000> in your browser. Stop the server with `Ctrl+C`.

Alternatively, open the repository in VS Code and use the Live Server
extension; the workspace is configured to use port `5501`.

The Supabase client configuration is in `supabase-config.js`. It currently uses
the same main-project URL and publishable key as the StudentOS local
configuration. For a test branch, replace both values with that branch's URL
and publishable key. Apply
`supabase/migrations/202610170001_website_requests.sql` from the StudentOS
repository to that Supabase project before relying on the forms. The static
pages can be viewed without a network connection; submissions require internet
access and the migration's grants and row-level security policies.

## Performance Optimizations

- **Modular Code**: Separated concerns into different files
- **Lazy Loading**: Quiz data loaded only when needed
- **Efficient DOM**: Minimal DOM manipulation and reflows
- **Optimized Images**: Proper image sizing and formats

## Browser Compatibility

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+

## Security Notes

⚠️ **Important Security Considerations:**

1. **Never put a Supabase secret or service-role key in browser code**
2. **A publishable key is public; use row-level security to control access**
3. **Keep the Supabase request tables write-only for public clients**
4. **Regularly update dependencies**
5. **Use HTTPS in production**

## License

© 2026 Manjil Basnet. All rights reserved.
