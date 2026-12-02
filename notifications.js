/* ============================================================
   RedFace's Chill Room — tiny toast notification system
   window.notify(message, type)  type: 'info' | 'success' | 'warn' | 'error'
   Used by the download button, copy-URL buttons, like button and
   the analytics module. Styled in style.css (.toast-*). No deps.
   ============================================================ */
(function () {
    "use strict";

    const MAX_VISIBLE = 4;
    let container = null;

    function ensureContainer() {
        if (container && container.isConnected) return container;
        container = document.createElement('div');
        container.id = 'toast-container';
        container.setAttribute('role', 'status');
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
        return container;
    }

    function notify(message, type) {
        const box = ensureContainer();
        const toast = document.createElement('div');
        toast.className = 'toast toast-' + (type || 'info');

        const icons = {
            success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/></svg>',
            error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
            warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
            info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
        };

        toast.innerHTML = (icons[type] || icons.info) + '<span></span>';
        toast.querySelector('span').textContent = String(message || '');
        box.appendChild(toast);

        // keep the stack short
        while (box.children.length > MAX_VISIBLE) {
            box.removeChild(box.firstChild);
        }

        const ttl = type === 'error' ? 5200 : 3600;
        setTimeout(() => {
            toast.classList.add('toast-out');
            setTimeout(() => toast.remove(), 350);
        }, ttl);
    }

    window.notify = notify;
})();
