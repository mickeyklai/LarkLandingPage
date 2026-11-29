/**
 * Defer Three.js smoke overlay until after first paint / idle time.
 */
(function () {
    'use strict';

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = src;
            s.onload = resolve;
            s.onerror = reject;
            document.body.appendChild(s);
        });
    }

    function boot() {
        loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')
            .then(function () {
                return loadScript('/js/smoke.js');
            })
            .catch(function () { /* decorative — ignore load failures */ });
    }

    if ('requestIdleCallback' in window) {
        requestIdleCallback(boot, { timeout: 5000 });
    } else {
        window.addEventListener('load', boot, { once: true });
    }
}());
