/*
 * Public Firebase configuration for the GharBato admin console.
 *
 * The API key identifies the Firebase project; it is not a server secret and is
 * expected to ship in browser code. Access is enforced by the dedicated admin
 * account UID below and by the Realtime Database rules.
 *
 * If this key is ever restricted to Android apps, create a Web app for the
 * project in Firebase Console and replace `apiKey` with that app's key.
 */
window.GHARBATO_ADMIN_CONFIG = {
    apiKey: "AIzaSyBPRxD0U6FPbHYJgJFJXwSFxozZi6ZDX_E",
    databaseURL: "https://gharbatodb-default-rtdb.firebaseio.com",
    projectId: "gharbatodb",
    adminUid: "0JUEhcfPheQkBhlkoTLlfTm8uwE3",
    // Cloudflare Worker endpoint that mints short-lived App Check tokens for this console.
    appCheckUrl: "https://gharbato-upload.dev-manjil-c.workers.dev/v1/admin/app-check-token"
};
