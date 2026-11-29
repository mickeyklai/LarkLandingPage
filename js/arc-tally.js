/**
 * Load Tally embed only when the ARC button is clicked (English locale).
 * Hebrew uses the native form in js/he/arc-form.js instead.
 */
(function () {
    'use strict';

    var TALLY_FORM_ID = '9qO4jV';
    var tallyLoading = null;

    function loadTallyEmbed() {
        if (window.Tally) return Promise.resolve();
        if (tallyLoading) return tallyLoading;

        tallyLoading = new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = 'https://tally.so/widgets/embed.js';
            s.async = true;
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
        });

        return tallyLoading;
    }

    function openTallyPopup() {
        return loadTallyEmbed().then(function () {
            if (window.Tally && typeof window.Tally.openPopup === 'function') {
                window.Tally.openPopup(TALLY_FORM_ID, {
                    layout: 'modal',
                    overlay: true,
                    autoClose: 1000,
                    formEventsForwarding: true,
                });
            }
        });
    }

    function stripTallyAttrs(el) {
        if (!el || !el.attributes) return;
        Array.prototype.slice.call(el.attributes).forEach(function (attr) {
            if (attr.name.indexOf('data-tally') === 0) {
                el.removeAttribute(attr.name);
            }
        });
    }

    function init() {
        if (window.LarkI18n && window.LarkI18n.getLocale() === 'he') return;

        var btn = document.getElementById('openNewsletter');
        if (!btn) return;

        stripTallyAttrs(btn);

        btn.addEventListener('click', function (e) {
            e.preventDefault();
            openTallyPopup().catch(function () { /* ignore */ });
        });
    }

    if (window.LarkI18n && typeof window.LarkI18n.whenReady === 'function') {
        window.LarkI18n.whenReady(init);
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
}());
