/**
 * Minimal Shell
 *
 * Simple toolbar-based single-view shell.
 * Features:
 * - Top navigation toolbar with view buttons
 * - Status bar for messages
 * - Single content area for one active view
 * - NO split view, NO sidebar, NO tabs
 */

import { H } from "@fest-lib/lure";
import { affected } from "@fest-lib/object";
import type { ShellId, ShellLayoutConfig, ViewId } from "shared/boot/types";

// @ts-ignore - SCSS import
import style from "./minimal.scss?inline";

// Side effect: register icon component
import "@fest-lib/icon";
import { ShellBase } from "boot/shells";
import type { ShellTheme } from "shared/boot/types";
import { isEnabledView } from "core/routing/core/views";
import { SHELL_SLOT } from "boot/shell-slots";

/**
 * WHY: `preview.js` imports `isEnabledView` from unhashed `boot-index.js`.
 * A stale assets-cache copy binds `Ot` to the wrong export →
 * `isEnabledView is not a function` at module init and BootLoader dies.
 */
const viewIsEnabled = (viewId: string): boolean => {
    if (typeof isEnabledView === "function") return isEnabledView(viewId);
    try {
        const raw = String(document.documentElement?.dataset?.cwspEnabledViews || "");
        if (!raw) return true;
        return raw.split(/[\s,;]+/).filter(Boolean).includes(viewId);
    } catch {
        return true;
    }
};

// ============================================================================
// NAVIGATION ITEMS
// ============================================================================

/** Navigation item configuration */
interface NavItem {
    readonly id: ViewId;
    readonly name: string;
    readonly icon: string;
}

/** Main navigation items shown in the toolbar */
const ALL_NAV_ITEMS = [
    /* NOTE: Logical id stays `viewer` (registry → markdown-view); label reflects the UX. */
    { id: "viewer", name: "Markdown", icon: "eye" },
    { id: "explorer", name: "Explorer", icon: "folder" },
    { id: "workcenter", name: "Work Center", icon: "lightning" },
    { id: "calendar", name: "Calendar", icon: "calendar-dots" },
    /* CWSP network diagnostics — default home on Capacitor CWSAndroid. */
    { id: "network", name: "Network", icon: "wifi-high" },
    { id: "settings", name: "Settings", icon: "gear" },
    { id: "history", name: "History", icon: "clock-counter-clockwise" }
] as const satisfies readonly NavItem[];
const MAIN_NAV_ITEMS = ALL_NAV_ITEMS.filter((item) => viewIsEnabled(item.id));

/** Set of valid nav view IDs for fast lookup */
const VALID_NAV_VIEW_IDS = new Set(MAIN_NAV_ITEMS.map(item => item.id));

/** Type guard for valid navigation view IDs */
function isValidNavViewId(id: string): id is typeof MAIN_NAV_ITEMS[number]["id"] {
    return VALID_NAV_VIEW_IDS.has(id as any);
}

const framelessBootRequested = (): boolean => {
    try {
        const root = document.documentElement;
        if (root?.dataset?.cwspFrameless === "1") return true;
        const sp = new URLSearchParams(location.search || "");
        const shell = String(sp.get("shell") || "").trim().toLowerCase();
        const flag = String(sp.get("frameless") || "").trim().toLowerCase();
        const requested =
            shell === "frameless" ||
            shell === "shell-less" ||
            shell === "shellless" ||
            flag === "1" ||
            flag === "true";
        if (requested && root) root.dataset.cwspFrameless = "1";
        return requested;
    } catch {
        return false;
    }
};

// ============================================================================
// BASIC SHELL IMPLEMENTATION
// ============================================================================

export class MinimalShell extends ShellBase {
    id: ShellId = "minimal";
    name = "Minimal";

    layout: ShellLayoutConfig = {
        hasSidebar: false,
        hasToolbar: true,
        hasTabs: false,
        supportsMultiView: false,
        supportsWindowing: false
    };

    protected createLayout(): HTMLElement {
        const root = H`
            <div class="app-shell" data-shell="minimal">
                <div class="app-shell__viewport">
                    <div class="app-shell__underlying">
                        <slot name="${SHELL_SLOT.underlying}"></slot>
                    </div>
                    <nav class="app-shell__nav" role="navigation" aria-label="Main navigation">
                        <div class="app-shell__nav-left" data-nav-left>
                            ${this.renderNavButtons()}
                        </div>
                        <div class="app-shell__nav-right" data-shell-toolbar>
                            <!-- View-specific toolbar actions go here -->
                        </div>
                    </nav>
                    <main class="app-shell__content" data-shell-content role="main">
                        <div class="app-shell__loading">
                            <div class="loading-spinner"></div>
                            <span>Loading...</span>
                        </div>
                        <slot></slot>
                    </main>
                    <div class="app-shell__overlays" data-shell-overlays>
                        <slot name="${SHELL_SLOT.overlay}"></slot>
                    </div>
                </div>
                <div class="app-shell__status" data-shell-status hidden aria-live="polite"></div>
            </div>
        ` as HTMLElement;

        if (framelessBootRequested()) root.setAttribute("data-frameless", "");
        this.setupNavClickHandlers(root);
        this.setupConnectionSourceButton(root);
        this.setupAdminDoorButton(root);
        return root;
    }

    /**
     * Public hub (cwsp.u2re.space / /cwsp): open connection-source dialog.
     * WHY: only on `data-cwsp-surface=cwsp-control` so Neutralino/gateway shells stay unchanged.
     */
    private setupConnectionSourceButton(root: HTMLElement): void {
        try {
            if (document.documentElement.dataset.cwspSurface !== "cwsp-control") return;
        } catch {
            return;
        }
        const navRight = root.querySelector("[data-shell-toolbar]");
        if (!navRight || navRight.querySelector("[data-connection-source]")) return;

        const btn = H`
            <button
                type="button"
                class="app-shell__connection-source"
                data-connection-source
                aria-label="Connect to another source"
                title="Connection source — Neutralino bridge + CWSP endpoint (login/PIN when needed)"
            >SRC</button>
        ` as HTMLButtonElement;

        navRight.appendChild(btn);
        btn.addEventListener("click", () => {
            try {
                window.dispatchEvent(new CustomEvent("cwsp:open-connection-source"));
            } catch (e) {
                console.warn("[MinimalShell] connection source:", e);
            }
        });
    }

    private setupAdminDoorButton(root: HTMLElement): void {
        const navRight = root.querySelector("[data-shell-toolbar]");
        if (!navRight || navRight.querySelector("[data-admin-door]")) return;

        const btn = H`
            <button
                type="button"
                class="app-shell__admin-door"
                data-admin-door
                aria-label="Open server admin (HTTPS)"
                title="Server admin (HTTPS :8434). Configure origins in Settings → Server."
            >ADM</button>
        ` as HTMLButtonElement;

        navRight.appendChild(btn);
        btn.addEventListener("click", () => {
            void import("com/config/Settings")
                .then(({ loadSettings }) => loadSettings())
                .then((s) =>
                    import("com/config/admin-doors").then(({ openAdminDoorFromCore }) => {
                        openAdminDoorFromCore(s.core, "https");
                    })
                )
                .catch((e) => console.warn("[MinimalShell] admin door:", e));
        });
    }

    private renderNavButtons(): DocumentFragment {
        const fragment = document.createDocumentFragment();

        for (const item of MAIN_NAV_ITEMS) {
            const button = H`
                <button
                    class="app-shell__nav-btn"
                    data-view="${item.id}"
                    type="button"
                    title="${item.name}"
                >
                    <ui-icon icon="${item.icon}" icon-style="duotone"></ui-icon>
                    <span class="app-shell__nav-label">${item.name}</span>
                </button>
            ` as HTMLButtonElement;

            fragment.appendChild(button);
        }

        return fragment;
    }

    private setupNavClickHandlers(root: HTMLElement): void {
        const navLeft = root.querySelector("[data-nav-left]");
        if (!navLeft) return;

        // Handle nav button clicks
        navLeft.addEventListener("click", (e) => {
            const target = e.target as HTMLElement;
            const button = target.closest("[data-view]") as HTMLButtonElement | null;
            if (!button) return;

            const viewId = button.dataset.view;
            if (viewId && isValidNavViewId(viewId)) {
                this.navigate(viewId);
            }
        });

        // Update active state reactively
        affected(this.currentView, (viewId) => {
            this.updateActiveNavButton(navLeft, viewId);
        });
    }

    private updateActiveNavButton(navContainer: Element, activeViewId: ViewId): void {
        const buttons = navContainer.querySelectorAll("[data-view]");
        buttons.forEach(btn => {
            const isActive = (btn as HTMLElement).dataset.view === activeViewId;
            btn.classList.toggle("active", isActive);
            btn.setAttribute("aria-current", isActive ? "page" : "false");
        });
    }

    protected getStylesheet(): string | null {
        return style;
    }

    /**
     * Routed views: default (unnamed) slot in `<main>`; nodes stay in the shell host light DOM for shadow projection.
     */
    protected renderView(element: HTMLElement): void {
        if (!this.contentContainer || !this.rootElement) {
            console.warn(`[${this.id}] No content container available`);
            return;
        }

        this.contentContainer.setAttribute("data-current-view", this.currentView.value);

        const previousId = this.navigationState.previousView;
        if (previousId && previousId !== this.currentView.value && this.loadedViews.has(previousId)) {
            const prev = this.loadedViews.get(previousId)!;
            prev.element.removeAttribute("data-view");
            prev.element.hidden = true;
            if (this.rootElement.contains(prev.element)) {
                prev.element.remove();
            }
            // WHY: View Transitions may defer onHide — stop Transfer History Neu poll now
            // so Neutralino WebView cannot stay in a poll/JSON storm after leaving History.
            if (previousId === "history" && this.currentView.value !== "history") {
                try {
                    const g = globalThis as unknown as {
                        __CWSP_TRANSFER_HISTORY_UI_ACTIVE__?: boolean;
                    };
                    if (g.__CWSP_TRANSFER_HISTORY_UI_ACTIVE__) {
                        void import("views/history/transfer-history-runtime")
                            .then((m) => m.setTransferHistoryUiActive(false))
                            .catch(() => undefined);
                    }
                } catch {
                    /* ignore */
                }
            }
        }

        element.setAttribute("data-view", this.currentView.value);
        element.hidden = false;
        element.removeAttribute("slot");

        if (!this.rootElement.contains(element)) {
            this.rootElement.appendChild(element);
        }

        this.flushShownView(element);

        const loading = this.contentContainer.querySelector(".app-shell__loading") as HTMLElement | null;
        if (loading) loading.hidden = true;

        this.currentViewElement = element;
    }

    /** WHY: hidden → shown (or re-slot) can leave adopted CSS empty and skip text paint. */
    private flushShownView(element: HTMLElement): void {
        element.style.translate = "0";
        void element.offsetHeight;
        requestAnimationFrame(() => {
            element.style.removeProperty("translate");
        });
        void import("@fest-lib/lure").then((m: any) => {
            m.rehydrateAdoptedStyleSheets?.(element);
        }).catch(() => { /* stale lure */ });
    }

    protected applyTheme(theme: ShellTheme): void {
        const inner = this.rootElement?.shadowRoot?.querySelector(".app-shell") as HTMLElement | null;
        if (inner) {
            inner.dataset.theme = this.resolveShellColorScheme(theme);
        }
        super.applyTheme(theme);
    }

    private isFramelessIframe(): boolean {
        try {
            if (!globalThis.window || globalThis.window.self === globalThis.window.top) return false;
            const root = document.documentElement;
            if (root?.dataset?.cwspFrameless === "1") return true;
            return framelessBootRequested();
        } catch {
            return false;
        }
    }

    private iframeBridgeCleanup: (() => void) | null = null;

    /**
     * Frameless iframe embeds are owned by the parent shell. Back must close the parent
     * window instead of navigating this minimal shell to a home/root state; parent menu
     * can ask the child to switch to settings/history.
     */
    private setupFramelessIframeBackBridge(): void {
        this.iframeBridgeCleanup?.();
        const onPop = (event: PopStateEvent): void => {
            if (!this.isFramelessIframe()) return;
            event.stopImmediatePropagation?.();
            event.preventDefault?.();
            try {
                globalThis.parent?.postMessage({ type: "cwsp:iframe-back" }, "*");
            } catch {
                /* ignore */
            }
        };
        const onMessage = (event: MessageEvent): void => {
            if (!this.isFramelessIframe()) return;
            const data = event.data as {
                type?: string;
                view?: string;
                params?: Record<string, unknown>;
            } | null;
            if (!data || data.type !== "cwsp:iframe-navigate") return;
            const viewId = String(data.view || "").trim().toLowerCase();
            if (!viewId || !viewIsEnabled(viewId)) return;
            const params: Record<string, string> = {};
            if (data.params && typeof data.params === "object") {
                for (const [key, value] of Object.entries(data.params)) {
                    if (value === undefined || value === null) continue;
                    const k = String(key || "").trim();
                    if (!k || k === "shell" || k === "frameless" || k === "view" || k === "native") continue;
                    const text = String(value).trim();
                    if (text) params[k] = text;
                }
            }
            void this.navigate(viewId as ViewId, params);
        };
        globalThis.addEventListener?.("popstate", onPop as EventListener, true);
        globalThis.addEventListener?.("message", onMessage as EventListener);
        this.iframeBridgeCleanup = () => {
            globalThis.removeEventListener?.("popstate", onPop as EventListener, true);
            globalThis.removeEventListener?.("message", onMessage as EventListener);
        };
        try {
            globalThis.parent?.postMessage({ type: "cwsp:iframe-ready" }, "*");
        } catch {
            /* ignore */
        }
    }

    unmount(): void {
        this.iframeBridgeCleanup?.();
        this.iframeBridgeCleanup = null;
        super.unmount();
    }

    async mount(container: HTMLElement): Promise<void> {
        await super.mount(container);

        // Setup path-based navigation (iframe embeds report Back to the parent shell).
        if (this.isFramelessIframe()) this.setupFramelessIframeBackBridge();
        else this.setupPopstateNavigation();

        // Capacitor (CWSAndroid): Android runtime permissions + share/process-text bridge.
        void import("boot/capacitor-permissions")
            .then((m) => m.ensureCapacitorPermissions())
            .catch(() => { /* best-effort */ });
        void import("boot/capacitor-share-intent")
            .then((m) => m.installCapacitorShareIntentBridge())
            .catch(() => { /* best-effort */ });
        void import("boot/capacitor-clipboard-asset")
            .then((m) => m.installCapacitorClipboardAssetBridge())
            .catch(() => { /* best-effort */ });
    }
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

/**
 * Factory function for creating MinimalShell instances.
 * 
 * Note: The container parameter is required by ShellRegistration interface
 * but not used here - the shell is mounted later via shell.mount(container).
 */
export function createShell(_container: HTMLElement): MinimalShell {
    return new MinimalShell();
}

export default createShell;