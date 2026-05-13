const data = window.SINCITY_DATA;
const pageSize = 6;
const state = {
  user: null,
  runtime: null,
  team: null
};

function byPopularity(a, b) {
  return (b.popularity || 0) - (a.popularity || 0);
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.error || "Request failed.");
  }
  return json;
}

async function fetchForm(url, formData, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    method: "POST",
    body: formData,
    ...options
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.error || "Request failed.");
  }
  return json;
}

function createNav() {
  const authAction = state.user
    ? `
      <a class="button button-small ghost" href="/pages/profile.html">Profile</a>
      ${state.user.role === "admin" || state.user.role === "mod"
        ? `<a class="button button-small ghost" href="/pages/staff-review.html">Staff Review</a>`
        : ""}
      ${state.user.role === "admin" || state.user.role === "mod"
        ? `<a class="button button-small ghost" href="/pages/admin-panel.html">Admin Panel</a>`
        : ""}
      <a class="button button-small" href="/auth/logout">Logout</a>
    `
    : `
      <a class="button button-small" href="/pages/login.html">Join Sincity</a>
    `;

  return `
    <div class="brand-wrap">
      <a class="brand" href="/index.html">
        <img src="/assets/images/sincity-logo.png" alt="Sincity logo" />
        <span class="brand-copy">
          <strong>Sincity</strong>
          <em>Roleplay</em>
      </a>
    </div>
    <button class="nav-toggle" aria-label="Toggle navigation">Menu</button>
    <nav class="nav-links">
      ${data.nav.map((item) => `<a href="${item.href}">${item.label}</a>`).join("")}
      ${authAction}
    </nav>
  `;
}

function createFooter() {
  return `
    <div class="footer-grid">
      <div>
        <a class="brand brand-footer" href="/index.html">
          <img src="/assets/images/sincity-logo.png" alt="Sincity logo" />
          <span>
            <strong>Sincity</strong>
            <em>Realistic FiveM roleplay.</em>
          </span>
        </a>
        <p>Sincity is a custom GTA V FiveM city built around quality scenes, realistic vehicles, active staff, and a strong community identity.</p>
      </div>
      <div>
        <h4>Navigate</h4>
        ${data.nav.map((item) => `<a href="${item.href}">${item.label}</a>`).join("")}
        <a href="/pages/login.html">Citizen Login</a>
        <a href="/pages/profile.html">Citizen Profile</a>
      </div>
      <div>
        <h4>Community</h4>
        <a href="${data.links.discord}" target="_blank" rel="noreferrer">Discord</a>
        <a href="${data.links.lspd}" target="_blank" rel="noreferrer">LSPD Form</a>
        <a href="${data.links.criminal}" target="_blank" rel="noreferrer">Criminal Org Form</a>
        <a href="/pages/store.html">Store Status</a>
      </div>
      <div>
        <h4>Legal</h4>
        <a href="/legal/terms.html">Terms</a>
        <a href="/legal/privacy.html">Privacy</a>
        <a href="/pages/staff-review.html">Staff Review</a>
      </div>
    </div>
    <div class="footer-bar">
      <span>(c) 2026 Sincity RP. All rights reserved.</span>
      <span>Website concept and build for the Sincity FiveM community.</span>
    </div>
  `;
}

function ensureHeadBranding() {
  const head = document.head;
  if (!head) return;

  const iconHref = "/assets/images/sincity-logo.png";
  const logoAbsolute = new URL(iconHref, window.location.origin).href;
  const headEntries = [
    { selector: "link[rel='icon']", tag: "link", attrs: { rel: "icon", type: "image/png", href: iconHref } },
    { selector: "link[rel='apple-touch-icon']", tag: "link", attrs: { rel: "apple-touch-icon", href: iconHref } },
    { selector: "meta[name='theme-color']", tag: "meta", attrs: { name: "theme-color", content: "#090c0a" } },
    { selector: "meta[property='og:image']", tag: "meta", attrs: { property: "og:image", content: logoAbsolute } },
    { selector: "meta[name='twitter:image']", tag: "meta", attrs: { name: "twitter:image", content: logoAbsolute } }
  ];

  headEntries.forEach(({ selector, tag, attrs }) => {
    let element = head.querySelector(selector);
    if (!element) {
      element = document.createElement(tag);
      head.appendChild(element);
    }
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
  });
}

function featureCard(feature) {
  return `
    <article class="card product-card premium-card">
      <div class="card-top">
        <span class="pill">${feature.category}</span>
        <span class="soft-tag">${feature.price}</span>
      </div>
      <div class="product-card-copy">
        <h3>${feature.name}</h3>
        <p>${feature.summary}</p>
      </div>
      <div class="tag-row">
        <span class="soft-tag">${feature.type}</span>
        <span class="soft-tag">${feature.badge}</span>
      </div>
      <ul class="mini-list">
        ${feature.highlights.map((item) => `<li>${item}</li>`).join("")}
      </ul>
      <div class="card-actions">
        <a class="button button-small" href="/pages/product.html?slug=${feature.slug}">Learn More</a>
      </div>
    </article>
  `;
}

function initNav() {
  const nav = document.querySelector("[data-site-nav]");
  const footer = document.querySelector("[data-site-footer]");
  if (nav) nav.innerHTML = createNav();
  if (footer) footer.innerHTML = createFooter();

  const toggle = document.querySelector(".nav-toggle");
  const links = document.querySelector(".nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", () => links.classList.toggle("open"));
  }
}

function setNotice(target, message, kind = "info") {
  if (!target) return;
  target.innerHTML = `<div class="status-panel ${kind}">${message}</div>`;
}

function prettifyStatus(value) {
  return String(value || "none").replaceAll("_", " ");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDateTime(value) {
  return value ? new Date(value).toLocaleString() : "Unknown";
}

function formatBdt(amount) {
  const value = Number(amount || 0);
  return `BDT ${value.toLocaleString("en-BD")}`;
}

function formatCaseNumber(value) {
  const text = String(value ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (digits) {
    return digits.slice(-4).padStart(4, "0");
  }
  return "0000";
}

function buildManagedCardItems(entries = []) {
  return entries.map((entry) => {
    const [title, body] = String(entry || "").split("|");
    return {
      title: (title || "").trim(),
      body: (body || title || "").trim()
    };
  }).filter((entry) => entry.title || entry.body);
}

function renderCopyButton(value, label = "Copy") {
  if (!value) return "";
  return `<button class="button button-small ghost" type="button" data-copy-value="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
}

function renderOrderTimeline(order) {
  const timeline = Array.isArray(order?.timeline) ? order.timeline : [];
  if (!timeline.length) return "";
  return `
    <div class="order-timeline">
      ${timeline.map((step) => {
        const isComplete = Boolean(step.at);
        const isCurrent = !isComplete && (
          (step.key === "pending_review" && order.status === "pending_review") ||
          (step.key === "paid" && order.status === "paid") ||
          (step.key === "queued_delivery" && order.status === "queued_delivery") ||
          (step.key === "delivered" && order.status === "delivered")
        );
        return `
          <div class="order-step ${isComplete ? "complete" : ""} ${isCurrent ? "current" : ""}">
            <span class="order-step-dot"></span>
            <strong>${escapeHtml(step.label)}</strong>
            <em>${step.at ? escapeHtml(formatDateTime(step.at)) : isCurrent ? "In progress" : "Waiting"}</em>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function bindCopyButtons(root = document) {
  root.querySelectorAll("[data-copy-value]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.getAttribute("data-copy-value") || "");
        const original = button.textContent;
        button.textContent = "Copied";
        window.setTimeout(() => {
          button.textContent = original;
        }, 1200);
      } catch (_error) {
        button.textContent = "Failed";
      }
    });
  });
}

function renderStockTag(product) {
  const label = product?.stockLabel || (product?.inStock === false ? "Out of stock" : "Unlimited stock");
  return `<span class="soft-tag stock-tag stock-${escapeHtml(product?.stockLevel || "unlimited")}">${escapeHtml(label)}</span>`;
}

function renderEmptyStateCard(title, message) {
  return `
    <article class="card empty-state">
      <h3>${escapeHtml(title)}</h3>
      ${message ? `<p>${escapeHtml(message)}</p>` : ""}
    </article>
  `;
}

function renderLoginRequiredCard(title, message, ctaLabel = "Login with Discord") {
  return `
    <article class="card auth-card">
      <span class="pill">Login Required</span>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
      <a class="button" href="/auth/discord">${escapeHtml(ctaLabel)}</a>
    </article>
  `;
}

function showModal({ title, message, kind = "info", ctaLabel = "Close", ctaHref = "" }) {
  const existing = document.querySelector(".modal-backdrop");
  if (existing) existing.remove();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <span class="pill">${kind === "success" ? "Success" : kind === "error" ? "Attention" : "Update"}</span>
      <h2 id="modal-title">${title}</h2>
      <p>${message}</p>
      <div class="card-actions">
        ${ctaHref ? `<a class="button button-small" href="${ctaHref}">${ctaLabel}</a>` : ""}
        <button class="button button-small ghost" type="button" data-modal-close>${ctaHref ? "Close" : ctaLabel}</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector("[data-modal-close]")?.addEventListener("click", close);
}

function renderLoginPage() {
  const root = document.querySelector("[data-login-state]");
  if (!root) return;

  if (state.user) {
    root.innerHTML = `
      <article class="card auth-card">
        <div class="auth-brand-lockup">
          <img src="/assets/images/sincity-logo.png" alt="Sincity crest" />
          <div>
            <span class="soft-tag">Authenticated</span>
            <strong>Sincity Citizen Link</strong>
          </div>
        </div>
        <span class="pill">Connected</span>
        <h2>${state.user.displayName}</h2>
        <p>Your Discord account is already linked to Sincity. You can jump into your profile or continue to the whitelist form.</p>
        <div class="card-actions">
          <a class="button button-small" href="/pages/profile.html">Open Profile</a>
          <a class="button button-small ghost" href="/pages/join.html">Open Whitelist</a>
        </div>
      </article>
    `;
    return;
  }

  root.innerHTML = `
    <article class="card auth-card">
      <div class="auth-brand-lockup">
        <img src="/assets/images/sincity-logo.png" alt="Sincity crest" />
        <div>
          <span class="soft-tag">Mainframe Access</span>
          <strong>Discord Identity Gateway</strong>
        </div>
      </div>
      <span class="pill">Discord OAuth</span>
      <h2>Login with Discord</h2>
      <p>Use your Discord account to create a Sincity profile, submit a whitelist form, and receive bot-driven updates when staff review your application.</p>
      <div class="card-actions">
        <a class="button" href="/auth/discord">Continue with Discord</a>
        <a class="button ghost" href="${data.links.discord}" target="_blank" rel="noreferrer">Join Discord First</a>
      </div>
    </article>
  `;
}


async function bootstrap() {
  try {
    const payload = await fetchJson("/api/bootstrap");
    state.user = payload.user || null;
    state.runtime = payload.runtime || null;
    state.team = payload.team || null;
  } catch (_error) {
    state.user = null;
    state.team = null;
  }
}
export {
  data,
  pageSize,
  state,
  byPopularity,
  fetchJson,
  fetchForm,
  createNav,
  createFooter,
  ensureHeadBranding,
  featureCard,
  initNav,
  setNotice,
  prettifyStatus,
  escapeHtml,
  formatDateTime,
  formatBdt,
  formatCaseNumber,
  buildManagedCardItems,
  renderCopyButton,
  renderOrderTimeline,
  bindCopyButtons,
  renderStockTag,
  renderEmptyStateCard,
  renderLoginRequiredCard,
  showModal,
  renderLoginPage,
  bootstrap
};
