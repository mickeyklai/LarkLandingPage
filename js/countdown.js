(function () {
    function pad(value) {
        return String(value).padStart(2, '0');
    }

    function updateCountdown(root) {
        var rawTarget = root.getAttribute('data-countdown-target');
        if (!rawTarget) return;

        var target = new Date(rawTarget);
        if (Number.isNaN(target.getTime())) return;

        var now = new Date();
        var diff = Math.max(0, target.getTime() - now.getTime());

        var totalSeconds = Math.floor(diff / 1000);
        var days = Math.floor(totalSeconds / 86400);
        var hours = Math.floor((totalSeconds % 86400) / 3600);
        var minutes = Math.floor((totalSeconds % 3600) / 60);
        var seconds = totalSeconds % 60;

        var values = {
            days: String(days),
            hours: pad(hours),
            minutes: pad(minutes),
            seconds: pad(seconds),
        };

        Object.keys(values).forEach(function (key) {
            var el = root.querySelector('[data-countdown-value="' + key + '"]');
            if (el) el.textContent = values[key];
        });
    }

    function start() {
        var countdowns = Array.prototype.slice.call(document.querySelectorAll('[data-countdown-target]'));
        if (!countdowns.length) return;

        function tick() {
            countdowns.forEach(updateCountdown);
        }

        tick();
        window.setInterval(tick, 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
})();
