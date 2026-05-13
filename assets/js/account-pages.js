import {
  data,
  state,
  fetchJson,
  fetchForm,
  initNav,
  setNotice,
  prettifyStatus,
  escapeHtml,
  formatDateTime,
  formatBdt,
  formatCaseNumber,
  renderCopyButton,
  renderOrderTimeline,
  bindCopyButtons,
  renderStockTag,
  renderEmptyStateCard,
  renderLoginRequiredCard,
  showModal
} from "./shared.js?v=20260513b";
async function renderStorePage() {
  const root = document.querySelector("[data-store-root]");
  if (!root) return;

  const categoryMeta = {
    memberships: {
      eyebrow: "Memberships",
      title: "Long-term supporter tiers",
      description: "For players who want queue value, supporter identity, and long-term city perks.",
      short: "Supporter tiers"
    },
    "edm-cars": {
      eyebrow: "EDM Cars",
      title: "High-appeal vehicle unlocks",
      description: "For players who want premium imports, showcase cars, and vehicle-focused purchases.",
      short: "Vehicle unlocks"
    },
    "supporter-packs": {
      eyebrow: "Supporter Packs",
      title: "Mixed-value support bundles",
      description: "For players who want a bundle instead of buying just one perk or item.",
      short: "Mixed bundles"
    },
    "other-items": {
      eyebrow: "Other Items",
      title: "Utility and special extras",
      description: "For simple one-off purchases like name changes and future utility items.",
      short: "Utility extras"
    }
  };
  const categoryKeys = Object.keys(categoryMeta);
  const params = new URLSearchParams(window.location.search);
  const selectedCategory = categoryKeys.includes(params.get("category")) ? params.get("category") : "memberships";
  const selectedItem = params.get("item");

  try {
    const [productsResult, ordersResult] = await Promise.all([
      fetchJson("/api/store/products"),
      state.user ? fetchJson("/api/store/orders") : Promise.resolve({ orders: [] })
    ]);
    const products = productsResult.products || [];
    const payment = productsResult.payment || {};
    const orders = ordersResult.orders || [];
    const grouped = categoryKeys.map((key) => ({
      key,
      ...categoryMeta[key],
      items: products.filter((product) => product.category === key)
    }));
    const activeGroup = grouped.find((group) => group.key === selectedCategory) || grouped[0];
    const activeItems = activeGroup?.items || [];
    const activeProduct = activeItems.find((product) => product.id === selectedItem) || activeItems[0] || null;
    const orderableProducts = products.filter((product) => product.status === "active" && product.inStock !== false);
    const canManageCatalog = state.user && (state.user.role === "admin" || state.user.role === "mod");

    const renderStoreCard = (product) => `
      <article class="card premium-card store-product-card ${activeProduct && activeProduct.id === product.id ? "active" : ""}">
        <div class="card-top">
          <span class="pill">${escapeHtml(product.badge || "Store Item")}</span>
          <span class="soft-tag">${escapeHtml(formatBdt(product.priceBdt))}</span>
        </div>
        <div class="store-product-media">
          <img src="${escapeHtml(product.image || "/assets/images/sincity-logo.png")}" alt="${escapeHtml(product.name)}" />
        </div>
        <div class="store-product-copy">
          <h3>${escapeHtml(product.name)}</h3>
          ${product.subtitle ? `<strong>${escapeHtml(product.subtitle)}</strong>` : ""}
          <p>${escapeHtml(product.description || "")}</p>
        </div>
        <div class="store-product-meta">
          <span class="soft-tag">${escapeHtml(product.deliveryEstimate || "Staff-reviewed delivery")}</span>
          ${renderStockTag(product)}
        </div>
        <div class="card-actions">
          <button class="button button-small ghost" type="button" data-store-product="${escapeHtml(product.id)}">Inspect Offer</button>
          ${state.user
            ? `<button class="button button-small" type="button" data-store-order-trigger="${escapeHtml(product.id)}" ${product.status !== "active" || product.inStock === false ? "disabled" : ""}>${product.status !== "active" || product.inStock === false ? "Out Of Stock" : "Buy This"}</button>`
            : `<a class="button button-small" href="/auth/discord">Login To Buy</a>`}
        </div>
      </article>
    `;

    root.innerHTML = `
      <section class="store-shell">
        <section class="staff-section-block control-section store-flow-panel">
          <div class="section-heading">
            <div>
              <span class="eyebrow">Store Flow</span>
              <h2>How the store works</h2>
            </div>
          </div>
          <div class="store-flow-grid">
            <article class="card store-flow-card">
              <span class="pill">1</span>
              <h3>Pick a section</h3>
              <p>Choose memberships, EDM cars, supporter packs, or utility items from the left.</p>
            </article>
            <article class="card store-flow-card">
              <span class="pill">2</span>
              <h3>Inspect the offer</h3>
              <p>Use the main item panel to see the price, what is included, stock, and delivery notes.</p>
            </article>
            <article class="card store-flow-card">
              <span class="pill">3</span>
              <h3>Submit payment</h3>
              <p>Pay through bKash or Nagad, paste the transaction ID, and staff will confirm delivery.</p>
            </article>
          </div>
        </section>
        <section class="staff-section-block control-section">
          <div class="section-heading">
            <div>
              <span class="eyebrow">Catalog</span>
              <h2>Choose your section, then inspect one offer</h2>
            </div>
            <span class="soft-tag">${products.length} products</span>
          </div>
          <div class="store-catalog-layout">
            <aside class="card control-section store-sidebar">
              <span class="eyebrow">Store Sections</span>
              <p class="store-sidebar-copy">Start here. Pick the part of the store you actually care about.</p>
              <div class="store-category-nav">
                ${grouped.map((group) => `
                  <button class="store-sidebar-link ${group.key === selectedCategory ? "active" : ""}" type="button" data-store-category="${escapeHtml(group.key)}">
                    <div>
                      <strong>${escapeHtml(group.eyebrow)}</strong>
                      <span>${escapeHtml(group.short || group.title)}</span>
                    </div>
                    <span class="soft-tag">${group.items.length}</span>
                  </button>
                `).join("")}
              </div>
            </aside>
            <div class="store-category-block">
              <div class="section-heading store-category-heading">
                <div>
                  <span class="eyebrow">${escapeHtml(activeGroup?.eyebrow || "Store")}</span>
                  <h2>${escapeHtml(activeGroup?.title || "Store Section")}</h2>
                </div>
                <p>${escapeHtml(activeGroup?.description || "")}</p>
              </div>
              ${activeProduct ? `
                <article class="card control-section store-product-spotlight">
                  <div class="store-product-spotlight-media">
                    <img src="${escapeHtml(activeProduct.image || "/assets/images/sincity-logo.png")}" alt="${escapeHtml(activeProduct.name)}" />
                  </div>
                  <div class="store-product-spotlight-copy">
                    <div class="card-top">
                      <span class="pill">${escapeHtml(activeProduct.badge || activeGroup.eyebrow)}</span>
                      <span class="soft-tag">${escapeHtml(formatBdt(activeProduct.priceBdt))}</span>
                    </div>
                    <div class="store-product-spotlight-heading">
                      ${activeProduct.tierLabel ? `<span class="soft-tag">${escapeHtml(activeProduct.tierLabel)}</span>` : ""}
                      <h3>${escapeHtml(activeProduct.name)}</h3>
                      ${activeProduct.subtitle ? `<strong>${escapeHtml(activeProduct.subtitle)}</strong>` : ""}
                      <p>${escapeHtml(activeProduct.description || "")}</p>
                    </div>
                    <div class="detail-meta">
                      <span class="soft-tag">${escapeHtml(activeProduct.deliveryEstimate || "Staff-reviewed delivery")}</span>
                      ${renderStockTag(activeProduct)}
                      ${activeProduct.compareAtBdt > activeProduct.priceBdt ? `<span class="soft-tag">Value ${escapeHtml(formatBdt(activeProduct.compareAtBdt))}</span>` : ""}
                      ${activeProduct.stockLevel === "needs_restock" ? `<span class="soft-tag">Restock soon</span>` : ""}
                    </div>
                    <ul class="mini-list">
                      ${(activeProduct.highlights || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
                    </ul>
                    <div class="store-detail-sections">
                      <article class="store-detail-panel">
                        <span class="eyebrow">What You Get</span>
                        ${(activeProduct.details || []).length
                          ? `<div class="store-detail-copy">${(activeProduct.details || []).map((item) => `<p>${escapeHtml(item)}</p>`).join("")}</div>`
                          : `<div class="store-detail-copy"><p>Staff will deliver this item after the payment review is completed.</p></div>`}
                      </article>
                      <article class="store-detail-panel">
                        <span class="eyebrow">Delivery</span>
                        <div class="store-detail-copy">
                          <p>This offer uses a manual staff confirmation flow.</p>
                          <p>Submit the payment details below and the order will move into review, then paid, then delivery.</p>
                        </div>
                      </article>
                    </div>
                    <div class="card-actions">
                      ${state.user
                        ? `<button class="button" type="button" data-store-order-trigger="${escapeHtml(activeProduct.id)}" ${activeProduct.status !== "active" || activeProduct.inStock === false ? "disabled" : ""}>${activeProduct.status !== "active" || activeProduct.inStock === false ? "Out Of Stock" : "Buy This Item"}</button>`
                        : `<a class="button" href="/auth/discord">Login To Buy</a>`}
                      ${canManageCatalog ? `<a class="button button-small ghost" href="/pages/admin-panel.html">Manage Catalog</a>` : ""}
                    </div>
                  </div>
                </article>
              ` : `
                ${renderEmptyStateCard("No products in this section yet.", "Add products from the admin panel and they will appear here automatically.")}
              `}
              <div class="plans-grid store-products-grid">
                ${activeItems.length ? activeItems.map(renderStoreCard).join("") : ""}
              </div>
            </div>
          </div>
        </section>
        <section class="staff-section-block control-section">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Checkout</span>
                <h2>Submit payment details</h2>
              </div>
              <span class="soft-tag">${state.user ? "Logged in" : "Login required"}</span>
            </div>
          <div class="store-payment-grid">
            <article class="card store-payment-card">
              <span class="eyebrow">Payment Numbers</span>
              <div class="detail-meta">
                <span class="soft-tag">bKash ${escapeHtml(payment.bkashNumber || "Not set")}</span>
                <span class="soft-tag">Nagad ${escapeHtml(payment.nagadNumber || "Not set")}</span>
              </div>
            </article>
            <article class="card store-payment-card">
              <span class="eyebrow">Before You Submit</span>
              <p>${escapeHtml(payment.instructions || "Admin needs to add store payment instructions before opening checkout.")}</p>
            </article>
          </div>
          ${state.user ? `
            <form class="stack-form" data-store-order-form>
              <label>
                Product
                <select class="control profile-select" name="productId">
                  ${orderableProducts.map((product) => `<option value="${escapeHtml(product.id)}">${escapeHtml(product.name)} - ${escapeHtml(formatBdt(product.priceBdt))}</option>`).join("")}
                </select>
              </label>
              <label>
                Payment Method
                <select class="control profile-select" name="paymentMethod">
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                </select>
              </label>
              <label>
                Transaction ID
                <input class="search-input auth-input" name="transactionId" maxlength="120" placeholder="Paste the exact transaction/reference ID here" />
              </label>
              <label>
                Optional note for staff
                <textarea class="auth-textarea auth-textarea-small" name="note" maxlength="500" placeholder="Mention anything staff should know about this order or delivery."></textarea>
              </label>
              <button class="button button-small" type="submit" ${orderableProducts.length ? "" : "disabled"}>${orderableProducts.length ? "Send Order To Staff Review" : "No Stock Available"}</button>
            </form>
            <div data-store-order-notice></div>
          ` : `
            ${renderLoginRequiredCard("Link your Discord before ordering", "Orders are tied to your Discord ID so staff can verify and deliver them cleanly.")}
          `}
        </section>
        ${state.user ? `
          <section class="staff-section-block control-section">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Your Orders</span>
                <h2>Purchase and delivery status</h2>
              </div>
              <span class="soft-tag">${orders.length} orders</span>
            </div>
            <div class="admin-log-list compact-log-list">
              ${orders.length ? orders.map((order) => `
                <article class="card store-order-card">
                  <div class="card-top">
                    <div>
                      <h3>${escapeHtml(order.productName)}</h3>
                      <p>${escapeHtml(formatBdt(order.amountBdt))}</p>
                    </div>
                    <span class="soft-tag">${escapeHtml(prettifyStatus(order.status))}</span>
                  </div>
                  <div class="detail-meta">
                    <span class="soft-tag">${escapeHtml(prettifyStatus(order.paymentMethod))}</span>
                    <span class="soft-tag">${escapeHtml(order.productCategory)}</span>
                    ${order.supportTicketId ? `<span class="soft-tag">${escapeHtml(order.supportTicketId)}</span>` : ""}
                  </div>
                  ${renderOrderTimeline(order)}
                  <p><strong>Transaction ID:</strong> ${escapeHtml(order.transactionId)}</p>
                  ${order.supportTicketId ? `<p><strong>Purchase Ticket:</strong> ${escapeHtml(order.supportTicketId)}</p>` : ""}
                  ${order.staffNote ? `<p><strong>Staff Note:</strong> ${escapeHtml(order.staffNote)}</p>` : ""}
                  <div class="card-actions">
                    ${order.supportTicketId ? `<a class="button button-small ghost" href="/pages/profile.html#ticket-${escapeHtml(order.supportTicketId)}">Open Purchase Ticket</a>` : ""}
                  </div>
                  <span class="muted">${formatDateTime(order.updatedAt || order.createdAt)}</span>
                </article>
              `).join("") : renderEmptyStateCard("No store orders yet.", "")}
            </div>
          </section>
        ` : ""}
      </section>
    `;

    const updateStoreCategory = (category) => {
      if (!categoryKeys.includes(category)) return;
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("category", category);
      nextUrl.searchParams.delete("item");
      window.history.replaceState({}, "", nextUrl);
      renderStorePage();
    };

    const updateStoreProduct = (productId) => {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("category", selectedCategory);
      nextUrl.searchParams.set("item", productId);
      window.history.replaceState({}, "", nextUrl);
      renderStorePage();
    };

    root.querySelectorAll("[data-store-category]").forEach((button) => {
      button.addEventListener("click", () => updateStoreCategory(button.getAttribute("data-store-category") || ""));
    });
    root.querySelectorAll("[data-store-product]").forEach((button) => {
      button.addEventListener("click", () => updateStoreProduct(button.getAttribute("data-store-product") || ""));
    });
    root.querySelectorAll("[data-store-order-trigger]").forEach((button) => {
      button.addEventListener("click", () => {
        const form = root.querySelector("[data-store-order-form]");
        const productField = form?.querySelector("[name='productId']");
        if (productField) {
          productField.value = button.getAttribute("data-store-order-trigger") || productField.value;
        }
        form?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    const orderForm = root.querySelector("[data-store-order-form]");
    const orderNotice = root.querySelector("[data-store-order-notice]");
    if (orderForm) {
      orderForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const formData = new FormData(orderForm);
        try {
          const result = await fetchJson("/api/store/orders", {
            method: "POST",
            body: JSON.stringify({
              productId: formData.get("productId"),
              paymentMethod: formData.get("paymentMethod"),
              transactionId: formData.get("transactionId"),
              note: formData.get("note")
            })
          });
          setNotice(orderNotice, "Order submitted for payment review.", "success");
          showModal({
            title: "Order submitted",
            message: `Your payment details were sent to staff.${result.ticket?.id ? ` Purchase ticket ${result.ticket.id} was created automatically so you can update the order later from your profile.` : ""}`,
            kind: "success"
          });
          await renderStorePage();
        } catch (error) {
          setNotice(orderNotice, error.message, "error");
        }
      });
    }
  } catch (error) {
    root.innerHTML = renderEmptyStateCard("Store unavailable", error.message);
  }
}

async function renderProfilePage() {
  const root = document.querySelector("[data-profile-root]");
  if (!root) return;

  if (!state.user) {
    root.innerHTML = renderLoginRequiredCard(
      "Login to view your profile",
      "Your whitelist status, Steam hex, and citizen profile all live behind Discord login."
    );
    return;
  }

  let applications = [];
  let reports = [];
  let storeOrders = [];
  try {
    const result = await fetchJson("/api/whitelist");
    applications = result.applications || [];
  } catch (_error) {
    applications = [];
  }
  try {
    const result = await fetchJson("/api/reports");
    reports = result.reports || [];
  } catch (_error) {
    reports = [];
  }
  try {
    const result = await fetchJson("/api/store/orders");
    storeOrders = result.orders || [];
  } catch (_error) {
    storeOrders = [];
  }

  const latest = applications[0];
  const historyMarkup = applications.length
    ? applications.slice(0, 3).map((application) => `
        <li>
          <strong>${new Date(application.updatedAt || application.createdAt).toLocaleDateString()}</strong>
          ${prettifyStatus(application.status)}${application.feedback ? `: ${application.feedback}` : ""}
        </li>
      `).join("")
    : `<li>No whitelist timeline yet. Once you apply, your updates will appear here.</li>`;
  const activityTimeline = [
    ...applications.slice(0, 4).map((application) => ({
      kind: "whitelist",
      title: `Whitelist ${prettifyStatus(application.status)}`,
      body: application.feedback || `Application for ${application.legalName} is now ${prettifyStatus(application.status)}.`,
      at: application.updatedAt || application.createdAt
    })),
    ...reports.slice(0, 4).map((report) => ({
      kind: "ticket",
      title: report.hasUnreadStaffReply ? `Staff replied: ${report.subject}` : `Ticket ${prettifyStatus(report.workflowState || report.status)}`,
      body: report.message,
      at: report.updatedAt || report.createdAt
    })),
    ...storeOrders.slice(0, 4).map((order) => ({
      kind: "store",
      title: `${order.productName} is ${prettifyStatus(order.status)}`,
      body: order.staffNote || `Payment submitted via ${prettifyStatus(order.paymentMethod)}.`,
      at: order.updatedAt || order.createdAt
    }))
  ]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 6);
  const ticketMarkup = reports.length
    ? reports.map((report) => `
        <article class="card ticket-card" id="ticket-${report.id}" data-profile-ticket-id="${report.id}">
          <div class="card-top">
            <div>
              <h3>${escapeHtml(report.subject)}</h3>
              <p>${escapeHtml(prettifyStatus(report.type))}</p>
            </div>
            <span class="soft-tag">${escapeHtml(prettifyStatus(report.status || "open"))}</span>
          </div>
          <div class="detail-meta">
            <span class="soft-tag">${escapeHtml(prettifyStatus(report.workflowState || report.status || "open"))}</span>
            <span class="soft-tag">${escapeHtml(prettifyStatus(report.priority || "normal"))}</span>
            ${report.orderId ? `<span class="soft-tag">${escapeHtml(report.orderId)}</span>` : ""}
          </div>
          <p>${escapeHtml(report.message)}</p>
          ${report.attachmentUrl ? `<div class="ticket-attachment"><a href="${escapeHtml(report.attachmentUrl)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(report.attachmentUrl)}" alt="${escapeHtml(report.attachmentName || report.subject)}" /><span>${escapeHtml(report.attachmentName || "Open attachment")}</span></a></div>` : ""}
          ${report.referenceLinks?.length ? `<div class="ticket-links"><strong>Reference Links</strong><ul class="mini-list">${report.referenceLinks.map((link) => `<li><a href="${escapeHtml(link)}" target="_blank" rel="noreferrer">${escapeHtml(link)}</a></li>`).join("")}</ul></div>` : ""}
          <p><strong>Opened:</strong> ${formatDateTime(report.createdAt)}</p>
          <div class="ticket-thread">
            ${(report.replies || []).length
              ? report.replies.map((reply) => `
                  <div class="ticket-reply ${reply.authorRole === "staff" ? "staff" : "citizen"}">
                    <strong>${escapeHtml(reply.authorName || (reply.authorRole === "staff" ? "Staff" : "Citizen"))}</strong>
                    <span>${formatDateTime(reply.createdAt)}</span>
                    <p>${escapeHtml(reply.message)}</p>
                  </div>
                `).join("")
              : `<div class="ticket-reply"><strong>No replies yet.</strong><p>Your ticket is waiting for a staff response.</p></div>`}
          </div>
          ${report.status !== "closed"
            ? `<div class="stack-form">
                <label>
                  Reply to ticket
                  <textarea class="auth-textarea" data-profile-ticket-reply placeholder="Send more details or answer staff here."></textarea>
                </label>
                <div class="card-actions">
                  <button class="button button-small" type="button" data-send-profile-ticket-reply>Send Reply</button>
                </div>
              </div>
              <div data-profile-ticket-notice></div>`
            : `<div class="status-panel info">This ticket is closed. Open a new one if you need fresh support.</div>`}
        </article>
      `).join("")
    : `<article class="card"><h3>No support tickets yet.</h3><p>When you send feedback or a report, it will appear here with staff replies.</p></article>`;
  const orderMarkup = storeOrders.length
    ? storeOrders.map((order) => `
        <article class="card store-order-card profile-purchase-card">
          <div class="card-top">
            <div>
              <h3>${escapeHtml(order.productName)}</h3>
              <p>${escapeHtml(formatBdt(order.amountBdt))}</p>
            </div>
            <span class="soft-tag">${escapeHtml(prettifyStatus(order.status))}</span>
          </div>
          <div class="detail-meta">
            <span class="soft-tag">${escapeHtml(prettifyStatus(order.paymentMethod))}</span>
            <span class="soft-tag">${escapeHtml(order.productCategory)}</span>
            <span class="soft-tag">${escapeHtml(order.id)}</span>
          </div>
          ${renderOrderTimeline(order)}
          <p><strong>Transaction ID:</strong> ${escapeHtml(order.transactionId)}</p>
          ${order.supportTicketId ? `<p><strong>Purchase Ticket:</strong> ${escapeHtml(order.supportTicketId)}. Use your ticket thread above if you need to update this order.</p>` : ""}
          ${order.staffNote ? `<p><strong>Staff Note:</strong> ${escapeHtml(order.staffNote)}</p>` : ""}
          <div class="card-actions">
            ${order.supportTicketId ? `<a class="button button-small ghost" href="#ticket-${escapeHtml(order.supportTicketId)}">Open Purchase Ticket</a>` : ""}
          </div>
          <span class="muted">${formatDateTime(order.updatedAt || order.createdAt)}</span>
        </article>
      `).join("")
    : `<article class="card"><h3>No store purchases yet.</h3><p>Your future memberships, EDM cars, and other store items will appear here once you place an order.</p></article>`;
  root.innerHTML = `
    <section class="profile-grid">
      <article class="card profile-card profile-hero-card">
        <div class="profile-hero-top">
          <img class="profile-avatar" src="${state.user.avatar || "/assets/images/sincity-logo.png"}" alt="${state.user.displayName}" />
          <div>
            <span class="pill">${state.user.role.toUpperCase()}</span>
            <h2>${state.user.displayName}</h2>
            <p>${state.user.discordUsername}</p>
          </div>
        </div>
        <div class="profile-stat-row">
          <div class="profile-stat">
            <span class="muted">Whitelist</span>
            <strong>${prettifyStatus(state.user.lastWhitelistStatus)}</strong>
          </div>
          <div class="profile-stat">
            <span class="muted">Steam Hex</span>
            <strong>${state.user.steamHex || "Not set"}</strong>
          </div>
        </div>
        <p>Keep this page up to date so staff can match your Discord identity, whitelist history, and current Steam hex without confusion.</p>
        <div class="card-actions">
          <a class="button button-small" href="/pages/join.html">Open Whitelist</a>
          <a class="button button-small ghost" href="/auth/logout">Logout</a>
        </div>
      </article>
      <article class="card profile-editor-card">
        <div class="section-heading">
          <div>
            <span class="eyebrow">Profile</span>
            <h2>Citizen details</h2>
          </div>
        </div>
        <div class="info-callout">
          <strong>Need to update your Steam hex?</strong>
          <p>Change it here before applying or whenever you switch accounts so staff always review the correct identity.</p>
        </div>
        <form class="stack-form" data-profile-form>
          <label>
            Display Name
            <input class="search-input auth-input" name="displayName" value="${state.user.displayName || ""}" maxlength="60" />
          </label>
          <label>
            Steam Hex ID
            <input class="search-input auth-input" name="steamHex" value="${state.user.steamHex || ""}" placeholder="steam:110000112345678" />
          </label>
          <label>
            Bio
            <textarea class="auth-textarea" name="bio" maxlength="500">${state.user.bio || ""}</textarea>
          </label>
          <button class="button button-small" type="submit">Save Profile</button>
        </form>
        <div data-profile-notice></div>
      </article>
    </section>
    <section class="section-tight">
      <div class="profile-lower-grid">
        <article class="card">
          <span class="eyebrow">Whitelist</span>
          <h2>Application status</h2>
          <div class="detail-meta">
            <span class="soft-tag">${prettifyStatus(state.user.lastWhitelistStatus)}</span>
          ${state.user.lastWhitelistApplicationId ? `<span class="soft-tag">${state.user.lastWhitelistApplicationId}</span>` : ""}
          </div>
          <p>${latest ? `Latest submission for ${latest.legalName} is currently ${prettifyStatus(latest.status)}.` : "No whitelist submission found yet."}</p>
          <ul class="mini-list">${historyMarkup}</ul>
          <div class="card-actions">
            <a class="button button-small" href="/pages/join.html">Open Whitelist Form</a>
          </div>
        </article>
        <article class="card">
          <span class="eyebrow">Support Desk</span>
          <h2>Send report or feedback</h2>
          <p>If you spot a bug, need staff to review something, or want to suggest an improvement, send it here and it will be posted into the staff workflow.</p>
          <form class="stack-form" data-report-form>
            <label>
              Report Type
              <select class="control profile-select" name="type">
                <option value="feedback">Feedback</option>
                <option value="bug_report">Bug Report</option>
                <option value="staff_report">Staff Report</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Subject
              <input class="search-input auth-input" name="subject" maxlength="120" placeholder="Short summary" />
            </label>
            <label>
              Message
              <textarea class="auth-textarea" name="message" maxlength="2000" placeholder="Explain what happened, what you need, or what should be improved."></textarea>
            </label>
            <label>
              Reference Links
              <textarea class="auth-textarea auth-textarea-small" name="referenceLinks" maxlength="800" placeholder="Paste links on separate lines if they help staff understand the issue."></textarea>
            </label>
            <label>
              Image Attachment
              <input class="search-input auth-input" type="file" name="attachment" accept="image/*" />
            </label>
            <div data-report-upload-preview></div>
            <button class="button button-small" type="submit">Send to Staff</button>
          </form>
          <div data-report-notice></div>
        </article>
      </div>
    </section>
    <section class="section-tight">
      <div class="section-heading">
        <div>
          <span class="eyebrow">Tickets</span>
          <h2>Your support thread</h2>
        </div>
        <span class="soft-tag">${reports.length} tickets</span>
      </div>
      <div class="admin-log-list">
        ${ticketMarkup}
      </div>
    </section>
    <section class="section-tight">
      <div class="section-heading">
        <div>
          <span class="eyebrow">Purchases</span>
          <h2>Store orders and deliveries</h2>
        </div>
        <span class="soft-tag">${storeOrders.length} orders</span>
      </div>
      <div class="admin-log-list compact-log-list">
        ${orderMarkup}
      </div>
    </section>
    <section class="section-tight">
      <div class="section-heading">
        <div>
          <span class="eyebrow">Timeline</span>
          <h2>Recent account activity</h2>
        </div>
        <span class="soft-tag">${activityTimeline.length} items</span>
      </div>
      <div class="timeline-list">
        ${activityTimeline.length ? activityTimeline.map((item) => `
          <article class="card timeline-card timeline-${escapeHtml(item.kind)}">
            <span class="pill">${escapeHtml(prettifyStatus(item.kind))}</span>
            <h3>${escapeHtml(item.title)}</h3>
            <p>${escapeHtml(item.body)}</p>
            <span class="muted">${escapeHtml(formatDateTime(item.at))}</span>
          </article>
        `).join("") : renderEmptyStateCard("No activity yet.", "Your whitelist, tickets, and store changes will show up here.")}
      </div>
    </section>
  `;

  const form = root.querySelector("[data-profile-form]");
  const notice = root.querySelector("[data-profile-notice]");
  const reportForm = root.querySelector("[data-report-form]");
  const reportNotice = root.querySelector("[data-report-notice]");
  const reportUploadPreview = root.querySelector("[data-report-upload-preview]");
  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const formData = new FormData(form);
      try {
        const result = await fetchJson("/api/me", {
          method: "PUT",
          body: JSON.stringify({
            displayName: formData.get("displayName"),
            steamHex: formData.get("steamHex"),
            bio: formData.get("bio")
          })
        });
        state.user = result.user;
        setNotice(notice, "Profile updated.", "success");
        initNav();
      } catch (error) {
        setNotice(notice, error.message, "error");
      }
    });
  }
  if (reportForm) {
    reportForm.querySelector("[name='attachment']")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (!reportUploadPreview) return;
      if (!file) {
        reportUploadPreview.innerHTML = "";
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      reportUploadPreview.innerHTML = `
        <div class="ticket-upload-preview">
          <strong>Preview</strong>
          <img src="${objectUrl}" alt="Ticket upload preview" />
          <span>${escapeHtml(file.name)}</span>
        </div>
      `;
    });
    reportForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const formData = new FormData(reportForm);
      try {
        await fetchForm("/api/reports", formData);
        reportForm.reset();
        if (reportUploadPreview) reportUploadPreview.innerHTML = "";
        setNotice(reportNotice, "Your message has been sent to staff.", "success");
        showModal({
          title: "Message delivered",
          message: "Your report or feedback has been sent to the staff team. They can now review it in the staff channel.",
          kind: "success"
        });
      } catch (error) {
        setNotice(reportNotice, error.message, "error");
      }
    });
  }
  root.querySelectorAll("[data-profile-ticket-id]").forEach((card) => {
    const ticketId = card.getAttribute("data-profile-ticket-id");
    const replyField = card.querySelector("[data-profile-ticket-reply]");
    const ticketNotice = card.querySelector("[data-profile-ticket-notice]");
    card.querySelector("[data-send-profile-ticket-reply]")?.addEventListener("click", async () => {
      try {
        await fetchJson(`/api/reports/${ticketId}/reply`, {
          method: "POST",
          body: JSON.stringify({ message: replyField.value })
        });
        showModal({
          title: "Reply sent",
          message: "Your message was added to the ticket and sent back to staff.",
          kind: "success"
        });
        renderProfilePage();
      } catch (error) {
        setNotice(ticketNotice, error.message, "error");
      }
    });
  });
}

async function renderJoinPage() {
  const form = document.querySelector("[data-whitelist-form]");
  const gate = document.querySelector("[data-whitelist-gate]");
  const status = document.querySelector("[data-whitelist-status]");
  if (!form || !gate || !status) return;

  if (!state.user) {
    gate.innerHTML = `
      <article class="card auth-card">
        <span class="pill">Discord Required</span>
        <h2>Login before you apply</h2>
        <p>The whitelist is tied directly to your Discord account, your Steam hex, and bot review updates.</p>
        <div class="card-actions">
          <a class="button" href="/auth/discord">Login with Discord</a>
          <a class="button ghost" href="${data.links.discord}" target="_blank" rel="noreferrer">Join Discord</a>
        </div>
      </article>
    `;
    form.classList.add("hidden");
    return;
  }

  gate.innerHTML = `
    <article class="card auth-card">
      <span class="pill">Linked</span>
      <h2>${state.user.displayName}</h2>
      <p>Discord linked as ${state.user.discordUsername}. Submit your whitelist form below and staff updates will be tracked on your profile and sent through the Discord bot flow.</p>
    </article>
  `;
  form.classList.remove("hidden");

  const fields = {
    legalName: form.querySelector("[name='legalName']"),
    age: form.querySelector("[name='age']"),
    steamHex: form.querySelector("[name='steamHex']"),
    playstyle: form.querySelector("[name='playstyle']"),
    experienceLevel: form.querySelector("[name='experienceLevel']"),
    availability: form.querySelector("[name='availability']")
  };
  const whitelistUploadPreview = document.querySelector("[data-whitelist-upload-preview]");

  if (fields.steamHex && state.user.steamHex) {
    fields.steamHex.value = state.user.steamHex;
  }

  try {
    const result = await fetchJson("/api/whitelist");
    if (result.applications?.length) {
      const latest = result.applications[0];
      setNotice(
        status,
        `Latest whitelist status: <strong>${latest.status.replaceAll("_", " ")}</strong>${latest.feedback ? `<br>${latest.feedback}` : ""}${latest.attachmentName ? `<br>Attachment: ${escapeHtml(latest.attachmentName)}` : ""}`,
        latest.status === "approved" ? "success" : latest.status === "denied" ? "error" : "info"
      );
    } else {
      setNotice(status, "No whitelist application has been submitted yet.", "info");
    }
  } catch (error) {
    setNotice(status, error.message, "error");
  }

  form.querySelector("[name='attachment']")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!whitelistUploadPreview) return;
    if (!file) {
      whitelistUploadPreview.innerHTML = "";
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    whitelistUploadPreview.innerHTML = `
      <div class="ticket-upload-preview">
        <strong>Whitelist Attachment</strong>
        <img src="${objectUrl}" alt="Whitelist attachment preview" />
        <span>${escapeHtml(file.name)}</span>
      </div>
    `;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const result = await fetchForm("/api/whitelist", new FormData(form));
      state.user = result.user || state.user;
      setNotice(
        status,
        `Whitelist submitted successfully. Your application is now <strong>${prettifyStatus(result.application.status)}</strong> and has been sent to staff for review.`,
        "success"
      );
      showModal({
        title: "Whitelist submitted",
        message: "Your whitelist application has been sent to the staff team. You can track updates from your profile page, and staff will review it from their Discord channel.",
        kind: "success",
        ctaLabel: "Open Profile",
        ctaHref: "/pages/profile.html"
      });
      initNav();
    } catch (error) {
      setNotice(status, error.message, "error");
    }
  });
}

export {
  renderStorePage,
  renderProfilePage,
  renderJoinPage
};
