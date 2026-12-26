/**
 * GitHub Pages serves this file for every unknown path on the zone.
 * Shared listing links (/p/<key>) reach here whenever the share worker is not
 * attached, so redirect them to the static share page instead of showing a 404.
 */
(function () {
    'use strict';

    var KEY_PATTERN = /^-?[A-Za-z0-9_-]{1,64}$/;
    var SHARE_PAGE = '/gharbato-share.html';
    var match = window.location.pathname.match(/^\/p\/([^/]+)\/?$/);
    if (!match) return;

    var key;
    try {
        key = decodeURIComponent(match[1]);
    } catch (error) {
        return;
    }
    if (!KEY_PATTERN.test(key)) return;

    window.location.replace(SHARE_PAGE + '?key=' + encodeURIComponent(key));
})();
