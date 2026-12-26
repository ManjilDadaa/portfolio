const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const STORAGE_KEY = 'gharbato-admin-session-v1';

function read(name) {
    return fs.readFileSync(path.join(ROOT, name), 'utf8');
}

function adminHarness(stored = new Map()) {
    const document = { readyState: 'loading', querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
    const window = {
        location: { href: 'https://manjilbasnet.com.np/gharbato-admin.html' },
        GHARBATO_ADMIN_CONFIG: { databaseURL: 'https://db.example.test', apiKey: 'test-public-key', adminUid: 'admin' }
    };
    const context = vm.createContext({
        window, document, URL, URLSearchParams, Blob, Uint8Array, TextDecoder, AbortController,
        crypto: webcrypto, atob, setTimeout, clearTimeout, setInterval, clearInterval,
        sessionStorage: {
            getItem: key => (stored.has(key) ? stored.get(key) : null),
            setItem: (key, value) => stored.set(key, String(value)),
            removeItem: key => stored.delete(key)
        },
        fetch: async () => { throw new Error('unexpected fetch'); }
    });
    vm.runInContext(read('gharbato-admin.js').replace(/\}\(\)\);\s*$/, `
        window.test = { state, writeSession, readSession, clearSession, canRefreshSession, forceRefreshToken };
    }());`), context);
    return { ...window.test, context, stored };
}

test('the admin refresh token never reaches session storage', () => {
    const app = adminHarness();
    app.writeSession({
        idToken: 'short-lived-id',
        refreshToken: 'long-lived-refresh',
        expiresAt: Date.now() + 3600000,
        uid: 'admin',
        email: 'admin@example.test'
    });
    const persisted = JSON.parse(app.stored.get(STORAGE_KEY));
    assert.equal(persisted.refreshToken, undefined);
    assert.equal(persisted.idToken, 'short-lived-id');
    assert.equal(app.canRefreshSession(), true);
    assert.equal(app.readSession().refreshToken, undefined);
});

test('a restored tab keeps the cached id token but cannot mint a new one', async () => {
    const first = adminHarness();
    first.writeSession({ idToken: 'short-lived-id', refreshToken: 'long-lived-refresh', expiresAt: Date.now() + 3600000 });
    const reloaded = adminHarness(first.stored);
    assert.equal(reloaded.canRefreshSession(), false, 'the refresh credential must not survive a reload');
    assert.equal(reloaded.readSession().idToken, 'short-lived-id');
    await assert.rejects(() => reloaded.forceRefreshToken(), /sign in again/i);
});

test('signing out wipes storage and the in-memory refresh token', () => {
    const app = adminHarness();
    app.writeSession({ idToken: 'id', refreshToken: 'refresh', expiresAt: Date.now() + 3600000 });
    app.clearSession();
    assert.equal(app.stored.size, 0);
    assert.equal(app.canRefreshSession(), false);
    assert.equal(app.readSession(), null);
});

function directives(policy) {
    return policy.split(';').map(part => part.trim()).filter(Boolean).reduce((all, part) => {
        const [name, ...rest] = part.split(/\s+/);
        all[name] = rest.join(' ');
        return all;
    }, {});
}

test('the page policy only relaxes framing, which meta tags cannot express', () => {
    const header = directives(JSON.parse(read('ops/csp-policy.json')).value);
    for (const page of ['gharbato-share.html', 'gharbato-admin.html']) {
        const match = read(page).match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i);
        assert.ok(match, `${page} must declare a policy fallback`);
        const meta = directives(match[1]);
        assert.ok(!('frame-ancestors' in meta), `${page} relies on a header-only directive`);
        assert.deepEqual(Object.keys(meta).filter(name => !(name in header)), [], `${page} adds an undeclared directive`);
        for (const [name, value] of Object.entries(meta)) {
            if (name === 'connect-src') {
                for (const origin of value.split(/\s+/)) {
                    assert.ok(header['connect-src'].split(/\s+/).includes(origin), `${page} allows ${origin}`);
                }
            } else {
                assert.equal(value, header[name], `${page} relaxes ${name}`);
            }
        }
    }
});

test('the hardened pages stay free of inline scripts and handler attributes', () => {
    for (const [html, script] of [['gharbato-share.html', 'gharbato-share.js'], ['gharbato-admin.html', 'gharbato-admin.js'], ['404.html', '404.js']]) {
        assert.doesNotMatch(read(html) + read(script), /\son[a-z]+\s*=\s*["']/i, `${html} uses an inline handler`);
        assert.doesNotMatch(read(html), /<script\b(?![^>]*\bsrc=)[^>]*>/i, `${html} uses an inline script`);
        assert.match(read(html), /<meta name="robots" content="noindex/i, `${html} must stay out of search indexes`);
    }
});

function shareRedirect(pathname) {
    let replaced = null;
    vm.runInNewContext(read('404.js'), {
        window: { location: { pathname, replace: target => { replaced = target; } } }
    });
    return replaced;
}

test('broken share links fall back to the static listing page', () => {
    assert.equal(shareRedirect('/p/-Abc123_xz'), '/gharbato-share.html?key=-Abc123_xz');
    assert.equal(shareRedirect('/p/-Abc123_xz/'), '/gharbato-share.html?key=-Abc123_xz');
    assert.equal(shareRedirect('/p/not%20a%20key'), null, 'a malformed key must stay on the 404 page');
    assert.equal(shareRedirect('/index.html'), null);
});
