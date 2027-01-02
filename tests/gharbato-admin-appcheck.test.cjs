const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const APP_CHECK_URL = 'https://worker.example.test/v1/admin/app-check-token';
const PANEL_KEY = 'panel-secret';

function tokenFor(uid) {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ user_id: uid, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

function harness(options = {}) {
    const stored = new Map();
    const requests = [];
    const minted = [];
    let mintStatus = 200;
    const document = {
        readyState: 'loading',
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() {}
    };
    const window = {
        location: { href: 'https://manjilbasnet.com.np/gharbato-admin.html' },
        GHARBATO_ADMIN_CONFIG: {
            databaseURL: 'https://db.example.test',
            apiKey: 'test-public-key',
            adminUid: 'admin-uid',
            appCheckUrl: APP_CHECK_URL
        }
    };
    const context = vm.createContext({
        window, document, URL, URLSearchParams, Blob, Uint8Array, TextDecoder, AbortController,
        crypto: webcrypto, atob, setTimeout, clearTimeout, setInterval, clearInterval,
        sessionStorage: {
            getItem: key => (stored.has(key) ? stored.get(key) : null),
            setItem: (key, value) => stored.set(key, String(value)),
            removeItem: key => stored.delete(key)
        },
        fetch: async (rawUrl, init = {}) => {
            const url = String(rawUrl);
            const headers = Object.assign({}, init.headers || {});
            requests.push({ url, method: init.method || 'GET', headers, body: init.body });
            if (url === APP_CHECK_URL) {
                if (mintStatus !== 200) return new Response(JSON.stringify({ error: { message: 'x' } }), { status: mintStatus });
                if (headers['X-Admin-Key'] !== PANEL_KEY) return new Response('{}', { status: 401 });
                const token = `app-check-${minted.length + 1}`;
                minted.push(token);
                return new Response(JSON.stringify({ token, ttl: '3600s' }), { status: 200 });
            }
            if (options.fetch) return options.fetch(url, init);
            return new Response('{}', { status: 200 });
        }
    });
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'gharbato-admin.js'), 'utf8').replace(/\}\(\)\);\s*$/, `
        window.test = { state, writeSession, readSession, clearSession, canRefreshSession, signIn,
            forceRefreshToken, getAppCheckToken, dbRequest, signOut, APP_CHECK_URL, memoryPanelKey };
    }());`), context);
    return {
        ...window.test,
        context, stored, requests, minted,
        setMintStatus: status => { mintStatus = status; }
    };
}

function signInRoutes(app, { localId = 'admin-uid', status = 200, error = '' } = {}) {
    app.context.fetch = async (rawUrl, init = {}) => {
        const url = String(rawUrl);
        const headers = Object.assign({}, init.headers || {});
        app.requests.push({ url, method: init.method || 'GET', headers, body: init.body });
        if (url === APP_CHECK_URL) {
            if (headers['X-Admin-Key'] !== PANEL_KEY) return new Response('{}', { status: 401 });
            const token = `app-check-${app.minted.length + 1}`;
            app.minted.push(token);
            return new Response(JSON.stringify({ token, ttl: '3600s' }), { status: 200 });
        }
        if (status !== 200) return new Response(JSON.stringify({ error: { message: error } }), { status });
        return new Response(JSON.stringify({
            idToken: tokenFor(localId), refreshToken: 'refresh-1', expiresIn: '3600', localId, email: 'admin@example.test'
        }), { status: 200 });
    };
}

test('signing in sends a minted App Check token and keeps the panel key out of storage', async () => {
    const app = harness();
    signInRoutes(app);
    await assert.rejects(() => app.signIn('admin@example.test', 'pw', 'wrong-key'), /panel key is not valid/i);
    assert.equal(app.requests.some(call => call.url.includes('identitytoolkit')), false, 'no password is sent without a minted token');

    await app.signIn('admin@example.test', 'pw', PANEL_KEY);
    const mint = app.requests.filter(call => call.url === APP_CHECK_URL).pop();
    assert.equal(mint.method, 'POST');
    assert.equal(mint.headers['X-Admin-Key'], PANEL_KEY);
    const signInCall = app.requests.find(call => call.url.includes('identitytoolkit'));
    assert.equal(signInCall.headers['X-Firebase-AppCheck'], 'app-check-1');

    const persisted = [...app.stored.values()].join('');
    assert.equal(persisted.includes(PANEL_KEY), false, 'the panel key must never be stored');
    assert.equal(persisted.includes('app-check-1'), false, 'the App Check token must never be stored');
    assert.equal(persisted.includes('refresh-1'), false, 'the refresh token must never be stored');
});

test('sign-in explains App Check failures instead of blaming the password', async () => {
    const app = harness();
    signInRoutes(app, { status: 401, error: 'FIREBASE_APP_CHECK_TOKEN_INVALID' });
    await assert.rejects(() => app.signIn('admin@example.test', 'pw', PANEL_KEY), /App verification failed/);
});

test('a minted token is reused until it nears expiry and forced when asked', async () => {
    const app = harness();
    signInRoutes(app);
    await app.signIn('admin@example.test', 'pw', PANEL_KEY);
    assert.equal(await app.getAppCheckToken(false), 'app-check-1');
    assert.equal(app.minted.length, 1);
    assert.equal(await app.getAppCheckToken(true), 'app-check-2');
    assert.equal(app.minted.length, 2);
});

test('a mint outage reports a retry instead of an auth failure', async () => {
    const app = harness();
    app.setMintStatus(503);
    await assert.rejects(() => app.signIn('admin@example.test', 'pw', PANEL_KEY), /temporarily unavailable/);
});

test('database requests carry the App Check token and retry after a 401 with fresh tokens', async () => {
    const app = harness();
    signInRoutes(app);
    await app.signIn('admin@example.test', 'pw', PANEL_KEY);
    const dbCalls = [];
    app.context.fetch = async (rawUrl, init = {}) => {
        const url = String(rawUrl);
        const headers = Object.assign({}, init.headers || {});
        app.requests.push({ url, headers });
        if (url === APP_CHECK_URL) {
            if (headers['X-Admin-Key'] !== PANEL_KEY) return new Response('{}', { status: 401 });
            const token = `app-check-r${app.minted.length + 1}`;
            app.minted.push(token);
            return new Response(JSON.stringify({ token, ttl: '3600s' }), { status: 200 });
        }
        if (url.includes('securetoken')) {
            return new Response(JSON.stringify({ id_token: tokenFor('admin-uid'), refresh_token: 'refresh-2', expires_in: '3600', user_id: 'admin-uid' }), { status: 200 });
        }
        dbCalls.push({ url, method: init.method, headers });
        if (dbCalls.length === 1) return new Response(JSON.stringify({ error: 'Unauthorized request.' }), { status: 401 });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const result = await app.dbRequest('Property/listing');
    assert.equal(result.ok, true);
    assert.equal(dbCalls.length, 2);
    assert.equal(dbCalls[0].headers['X-Firebase-AppCheck'], 'app-check-1');
    assert.equal(dbCalls[1].headers['X-Firebase-AppCheck'].startsWith('app-check-r'), true);
    assert.notEqual(dbCalls[1].headers['X-Firebase-AppCheck'], dbCalls[0].headers['X-Firebase-AppCheck']);
    assert.equal(app.requests.some(call => call.url.includes('securetoken')), true, 'the retry refreshed the session first');
});

test('signing out wipes the panel key so no token can be minted afterwards', async () => {
    const app = harness();
    signInRoutes(app);
    await app.signIn('admin@example.test', 'pw', PANEL_KEY);
    app.signOut('');
    await assert.rejects(() => app.getAppCheckToken(true), /panel key/i);
});
