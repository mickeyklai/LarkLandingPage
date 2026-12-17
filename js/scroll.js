(function () {
    var HEADER_PAD_PX = 8;
    var skipHashchangeScroll = false;

    function getScrollY() {
        return window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    }

    function setScrollTop(y) {
        y = Math.max(0, Math.round(y));
        window.scrollTo({ top: y, left: 0, behavior: 'auto' });
        document.documentElement.scrollTop = y;
        if (document.body) document.body.scrollTop = y;
    }

    function headerScrollPadding() {
        var hdr = document.querySelector('header');
        var h = hdr ? Math.round(hdr.getBoundingClientRect().height) : 0;
        return h + HEADER_PAD_PX;
    }

    function scrollToAnchorId(id, behavior) {
        if (!id) return false;
        var target = document.getElementById(id);
        if (!target) return false;
        var top = target.getBoundingClientRect().top + getScrollY() - headerScrollPadding();
        if (behavior === 'smooth' && window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            window.scrollTo({ top: Math.max(0, top), left: 0, behavior: 'smooth' });
        } else {
            setScrollTop(top);
        }
        return true;
    }

    function setFragmentInUrl(id) {
        var hash = '#' + encodeURIComponent(id);
        if (location.hash === hash) return;
        skipHashchangeScroll = true;
        if (history.pushState) {
            history.pushState(null, '', hash);
        } else {
            location.hash = hash;
        }
    }

    function closeMobileNav() {
        var nav = document.getElementById('siteNav');
        var toggle = document.getElementById('menuToggle');
        if (!nav || !toggle) return;
        nav.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
    }

    function onSamePageAnchorClick(e) {
        var a = e.target.closest && e.target.closest('a[href^="#"]');
        if (!a) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var href = a.getAttribute('href');
        if (!href || href === '#') return;
        var id = decodeURIComponent(href.slice(1));
        if (!document.getElementById(id)) return;
        e.preventDefault();
        closeMobileNav();
        scrollToAnchorId(id, 'smooth');
        setFragmentInUrl(id);
    }

    function initNavToggle() {
        var toggle = document.getElementById('menuToggle');
        var nav = document.getElementById('siteNav');
        if (!toggle || !nav) return;

        toggle.addEventListener('click', function () {
            var open = nav.classList.toggle('is-open');
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        });

        document.addEventListener('click', function (e) {
            if (!nav.classList.contains('is-open')) return;
            if (nav.contains(e.target) || toggle.contains(e.target)) return;
            closeMobileNav();
        });
    }

    function initReveal() {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        document.documentElement.classList.add('motion-enabled');
        var items = document.querySelectorAll('.reveal');
        if (!items.length || !('IntersectionObserver' in window)) {
            items.forEach(function (item) { item.classList.add('is-visible'); });
            return;
        }
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            });
        }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
        items.forEach(function (item) { observer.observe(item); });
    }

    document.addEventListener('click', onSamePageAnchorClick, false);

    window.addEventListener('hashchange', function () {
        if (skipHashchangeScroll) {
            skipHashchangeScroll = false;
            return;
        }
        var id = decodeURIComponent((location.hash || '').slice(1));
        if (id) scrollToAnchorId(id, 'auto');
    });

    function runInitialHashScroll() {
        var id = decodeURIComponent((location.hash || '').slice(1));
        if (!id) return;
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                scrollToAnchorId(id, 'auto');
            });
        });
    }

    function init() {
        initNavToggle();
        initReveal();
        runInitialHashScroll();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
