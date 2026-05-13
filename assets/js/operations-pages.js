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
  buildManagedCardItems,
  renderCopyButton,
  renderOrderTimeline,
  bindCopyButtons,
  renderStockTag,
  renderEmptyStateCard,
  renderLoginRequiredCard,
  showModal
} from "./shared.js?v=20260513b";
async function renderStaffPage() {
  const root = document.querySelector("[data-staff-root]");
  if (!root) return;

  if (!state.user) {
    root.innerHTML = `
      <article class="card auth-card">
        <span class="pill">Staff Only</span>
        <h2>Login required</h2>
        <p>Staff review is available only to approved moderator or admin Discord accounts.</p>
        <a class="button" href="/auth/discord">Login with Discord</a>
      </article>
    `;
    return;
  }

  try {
    const result = await fetchJson("/api/staff/applications");
    const applications = result.applications || [];
    const groups = {
      pending: applications.filter((application) => application.status === "pending"),
      changes_requested: applications.filter((application) => application.status === "changes_requested"),
      approved: applications.filter((application) => application.status === "approved"),
      denied: applications.filter((application) => application.status === "denied"),
      revoked: applications.filter((application) => application.status === "revoked")
    };
    const editableStatuses = new Set(["pending", "changes_requested"]);
    const renderApplicationCard = (application, caseNumber) => `
      <article class="card staff-card case-card" data-application-id="${application.id}">
        <div class="case-rail">
          <span class="case-rail-label">APP</span>
          <strong class="case-rail-number">${formatCaseNumber(caseNumber)}</strong>
        </div>
        <div class="case-body">
        <div class="card-top">
          <div class="detail-meta">
            <label class="mini-check">
              <input type="checkbox" data-bulk-application value="${application.id}" />
              <span class="pill">${prettifyStatus(application.status)}</span>
            </label>
            <span class="muted">${new Date(application.createdAt).toLocaleDateString()}</span>
          </div>
          ${renderCopyButton(application.id, "Copy App ID")}
        </div>
        <h2>${escapeHtml(application.legalName)}</h2>
        <p><strong>Discord:</strong> ${escapeHtml(application.discordName)} (${escapeHtml(application.discordUsername)})</p>
        <div class="detail-meta">
          <span class="soft-tag">${escapeHtml(application.discordId || "No Discord ID")}</span>
          ${renderCopyButton(application.discordId, "Copy Discord ID")}
          ${renderCopyButton(application.steamHex, "Copy Steam Hex")}
        </div>
        <p><strong>Steam Hex:</strong> ${escapeHtml(application.steamHex)}</p>
        <p><strong>Playstyle:</strong> ${escapeHtml(application.playstyle)}</p>
        <p><strong>Experience:</strong> ${escapeHtml(prettifyStatus(application.experienceLevel || "not provided"))}</p>
        <p><strong>Availability:</strong> ${escapeHtml(application.availability)}</p>
        <p><strong>Rules Accepted:</strong> ${application.rulesAccepted ? "Yes" : "No"}</p>
        ${application.attachmentUrl ? `<div class="ticket-attachment"><a href="${escapeHtml(application.attachmentUrl)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(application.attachmentUrl)}" alt="${escapeHtml(application.attachmentName || application.legalName)}" /><span>${escapeHtml(application.attachmentName || "Open attachment")}</span></a></div>` : ""}
        ${application.reviewedAt ? `<p><strong>Reviewed:</strong> ${new Date(application.reviewedAt).toLocaleString()}</p>` : ""}
        <textarea class="auth-textarea" data-feedback placeholder="Feedback for the applicant" ${editableStatuses.has(application.status) ? "" : "disabled"}>${escapeHtml(application.feedback || "")}</textarea>
        <div class="ticket-thread">
          ${(application.internalNotes || []).length
            ? application.internalNotes.map((note) => `
                <div class="ticket-reply staff-note">
                  <strong>${escapeHtml(note.authorName || "Staff")}</strong>
                  <span>${formatDateTime(note.createdAt)}</span>
                  <p>${escapeHtml(note.message)}</p>
                </div>
              `).join("")
            : ""}
        </div>
        <label>
          Private Staff Comment
          <textarea class="auth-textarea auth-textarea-small" data-application-note placeholder="Internal note only visible to staff."></textarea>
        </label>
        ${editableStatuses.has(application.status)
          ? `<div class="card-actions">
              <button class="button button-small" data-review="approved">Approve</button>
              <button class="button button-small ghost" data-review="changes_requested">Request Changes</button>
              <button class="button button-small staff-danger" data-review="denied">Deny</button>
              <button class="button button-small ghost" type="button" data-save-application-note>Save Comment</button>
            </div>`
          : application.status === "approved"
            ? `<div class="card-actions">
                <button class="button button-small staff-danger" data-revoke-whitelist>Revoke Whitelist</button>
                <button class="button button-small ghost" type="button" data-save-application-note>Save Comment</button>
              </div>`
          : `<div class="detail-meta">
              <span class="soft-tag">Archived in ${prettifyStatus(application.status)}</span>
              ${application.feedback ? `<span class="soft-tag">Feedback saved</span>` : ""}
            </div>
            <div class="card-actions">
              <button class="button button-small ghost" type="button" data-save-application-note>Save Comment</button>
            </div>`}
        <div data-review-notice></div>
        </div>
      </article>
    `;
    const renderSection = (title, eyebrow, items, emptyMessage) => `
      <section class="staff-section-block">
        <div class="section-heading">
          <div>
            <span class="eyebrow">${eyebrow}</span>
            <h2>${title}</h2>
          </div>
          <span class="soft-tag">${items.length} applications</span>
        </div>
        <div class="staff-columns">
          ${items.length ? items.map((application, index) => renderApplicationCard(application, index + 1)).join("") : `<article class="card"><h3>${emptyMessage}</h3></article>`}
        </div>
      </section>
    `;
    root.innerHTML = `
      <section class="admin-ticket-toolbar">
        <label>
          Bulk review action
          <select class="control profile-select" data-bulk-application-status>
            <option value="approved">Approve selected</option>
            <option value="changes_requested">Request changes</option>
            <option value="denied">Deny selected</option>
          </select>
        </label>
        <label>
          Shared feedback
          <textarea class="auth-textarea auth-textarea-small" data-bulk-application-feedback placeholder="Optional feedback for the selected applications."></textarea>
        </label>
        <div class="card-actions">
          <button class="button button-small" type="button" data-run-bulk-application-review>Apply Bulk Review</button>
        </div>
      </section>
      <section class="admin-overview-grid">
        <article class="stat-card"><strong>${applications.length}</strong><span>Total Applications</span></article>
        <article class="stat-card"><strong>${groups.pending.length}</strong><span>Pending</span></article>
        <article class="stat-card"><strong>${groups.approved.length}</strong><span>Approved</span></article>
        <article class="stat-card"><strong>${groups.denied.length + groups.revoked.length}</strong><span>Denied / Revoked</span></article>
      </section>
      ${renderSection("Pending Queue", "Review Now", groups.pending, "No pending applications right now.")}
      ${renderSection("Changes Requested", "Revision Queue", groups.changes_requested, "No applications waiting for revisions.")}
      ${renderSection("Approved", "Archive", groups.approved, "No approved applications yet.")}
      ${renderSection("Denied", "Archive", groups.denied, "No denied applications yet.")}
      ${renderSection("Revoked", "Archive", groups.revoked, "No revoked applications yet.")}
    `;

    root.querySelectorAll("[data-review]").forEach((button) => {
      button.addEventListener("click", async () => {
        const card = button.closest("[data-application-id]");
        const applicationId = card.getAttribute("data-application-id");
        const feedback = card.querySelector("[data-feedback]").value;
        const notice = card.querySelector("[data-review-notice]");
        try {
          await fetchJson(`/api/staff/applications/${applicationId}/review`, {
            method: "POST",
            body: JSON.stringify({
              status: button.getAttribute("data-review"),
              feedback
            })
          });
          const reviewAction = button.getAttribute("data-review");
          const citizenName = card.querySelector("h2")?.textContent || "Citizen";
          setNotice(notice, "Review action saved and Discord bot update sent.", "success");
          showModal({
            title:
              reviewAction === "approved"
                ? "Whitelist approved"
                : reviewAction === "denied"
                  ? "Whitelist denied"
                  : "Changes requested",
            message:
              reviewAction === "approved"
                ? `${citizenName} has been approved and the citizen received a Discord DM update.`
                : reviewAction === "denied"
                  ? `${citizenName} has been denied and the citizen received a Discord DM update.`
                  : `${citizenName} was asked to make changes and the citizen received a Discord DM update.`,
            kind: reviewAction === "approved" ? "success" : reviewAction === "denied" ? "error" : "info"
          });
          renderStaffPage();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
    });
    root.querySelectorAll("[data-revoke-whitelist]").forEach((button) => {
      button.addEventListener("click", async () => {
        const card = button.closest("[data-application-id]");
        const applicationId = card.getAttribute("data-application-id");
        const feedback = card.querySelector("[data-feedback]").value;
        const notice = card.querySelector("[data-review-notice]");
        try {
          await fetchJson(`/api/staff/applications/${applicationId}/revoke`, {
            method: "POST",
            body: JSON.stringify({ feedback })
          });
          setNotice(notice, "Whitelist revoked and Discord role removed.", "success");
          showModal({
            title: "Whitelist revoked",
            message: "The citizen's whitelist was revoked and the Discord whitelist role was removed.",
            kind: "error"
          });
          renderStaffPage();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
    });
    root.querySelectorAll("[data-save-application-note]").forEach((button) => {
      button.addEventListener("click", async () => {
        const card = button.closest("[data-application-id]");
        const applicationId = card.getAttribute("data-application-id");
        const noteField = card.querySelector("[data-application-note]");
        const notice = card.querySelector("[data-review-notice]");
        try {
          await fetchJson(`/api/staff/applications/${applicationId}/internal-note`, {
            method: "POST",
            body: JSON.stringify({ message: noteField.value })
          });
          setNotice(notice, "Private staff comment saved.", "success");
          renderStaffPage();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
    });
    root.querySelector("[data-run-bulk-application-review]")?.addEventListener("click", async () => {
      const ids = Array.from(root.querySelectorAll("[data-bulk-application]:checked")).map((input) => input.value);
      const statusField = root.querySelector("[data-bulk-application-status]");
      const feedbackField = root.querySelector("[data-bulk-application-feedback]");
      if (!ids.length) {
        showModal({ title: "Select applications", message: "Choose at least one application before running a bulk review.", kind: "info" });
        return;
      }
      try {
        await fetchJson("/api/staff/applications/bulk-review", {
          method: "POST",
          body: JSON.stringify({
            ids,
            status: statusField?.value,
            feedback: feedbackField?.value || ""
          })
        });
        showModal({ title: "Bulk review complete", message: `${ids.length} application(s) were updated.`, kind: "success" });
        renderStaffPage();
      } catch (error) {
        showModal({ title: "Bulk review failed", message: error.message, kind: "error" });
      }
    });
    bindCopyButtons(root);
  } catch (error) {
    root.innerHTML = `<article class="card"><h2>Access denied</h2><p>${error.message}</p></article>`;
  }
}


async function renderAdminPanel() {
  const root = document.querySelector("[data-admin-root]");
  if (!root) return;

  if (!state.user) {
    root.innerHTML = `
      <article class="card auth-card">
        <span class="pill">Admin Only</span>
        <h2>Login required</h2>
        <p>Staff admin tools are available only to approved moderator or admin Discord accounts.</p>
        <a class="button" href="/auth/discord">Login with Discord</a>
      </article>
    `;
    return;
  }

  try {
    const [
      overviewResult,
      usersResult,
      analyticsResult,
      settingsResult,
      logsResult,
      reportsResult,
      storeProductsResult,
      storeOrdersResult,
      newsResult,
      teamProfilesResult
    ] = await Promise.all([
      fetchJson("/api/admin/overview"),
      fetchJson("/api/admin/users"),
      fetchJson("/api/admin/analytics"),
      fetchJson("/api/admin/settings"),
      fetchJson("/api/admin/logs"),
      fetchJson("/api/admin/reports"),
      fetchJson("/api/admin/store-products"),
      fetchJson("/api/admin/store-orders"),
      fetchJson("/api/admin/news"),
      fetchJson("/api/admin/team-profiles")
    ]);

    const overview = overviewResult.overview || {};
    const users = usersResult.users || [];
    const analytics = analyticsResult.analytics || {};
    const settings = settingsResult.settings || {};
    const logs = logsResult.logs || [];
    const reports = reportsResult.reports || [];
    const storeProducts = storeProductsResult.products || [];
    const storeOrders = storeOrdersResult.orders || [];
    const news = newsResult.news || [];
    const teamProfiles = teamProfilesResult.teamProfiles || {};
    const teamRoster = teamProfilesResult.team || { admins: [], crew: [] };

    const adminNavSections = [
      ["admin-overview", "Overview"],
      ["admin-config", "Config"],
      ["admin-users", "Users"],
      ["admin-analytics", "Analytics"],
      ["admin-team", "About Team"],
      ["admin-news", "News"],
      ["admin-store-catalog", "Catalog"],
      ["admin-store-orders", "Orders"],
      ["admin-tickets", "Tickets"],
      ["admin-logs", "Logs"]
    ];

    const userCards = users.map((user) => `
      <article class="card admin-user-card" data-admin-user-id="${user.id}">
        <div class="card-top">
          <div>
            <h3>${escapeHtml(user.displayName)}</h3>
            <p>${escapeHtml(user.discordUsername || user.discordId)}</p>
          </div>
          <span class="soft-tag">${escapeHtml(user.role)}</span>
        </div>
        <p><strong>Steam Hex:</strong> ${escapeHtml(user.steamHex || "Not set")}</p>
        <p><strong>Joined:</strong> ${new Date(user.createdAt).toLocaleDateString()}</p>
        <div class="detail-meta">
          ${renderCopyButton(user.discordId, "Copy Discord ID")}
          ${renderCopyButton(user.steamHex, "Copy Steam Hex")}
        </div>
        <div class="card-actions">
          <select class="control admin-role-select" data-role-select ${state.user.role === "admin" ? "" : "disabled"}>
            <option value="user" ${user.role === "user" ? "selected" : ""}>User</option>
            <option value="mod" ${user.role === "mod" ? "selected" : ""}>Moderator</option>
            <option value="admin" ${user.role === "admin" ? "selected" : ""}>Admin</option>
          </select>
          ${state.user.role === "admin" ? `<button class="button button-small ghost" data-save-role>Save Role</button>` : ""}
          ${state.user.role === "admin" ? `<button class="button button-small staff-danger" data-delete-user>Delete User</button>` : ""}
        </div>
        <div data-user-notice></div>
      </article>
    `).join("");

    const staffPerformanceMarkup = Object.entries(analytics.staffPerformance || {}).length
      ? Object.entries(analytics.staffPerformance || {}).map(([name, stats]) => `
          <article class="card">
            <h3>${escapeHtml(name)}</h3>
            <div class="detail-meta">
              <span class="soft-tag">Reviewed ${stats.total}</span>
              <span class="soft-tag">Approved ${stats.approved}</span>
              <span class="soft-tag">Denied ${stats.denied}</span>
              <span class="soft-tag">Revisions ${stats.revisions}</span>
            </div>
          </article>
        `).join("")
      : `<article class="card"><h3>No staff review data yet.</h3></article>`;

    const ticketMarkup = reports.length
      ? reports.map((report, index) => `
          <article class="card ticket-card case-card priority-card-${escapeHtml(report.priority || "normal")} workflow-card-${escapeHtml(report.workflowState || report.status || "open")}" data-admin-ticket-id="${report.id}" data-ticket-assigned-value="${report.assignedStaffId || ""}" data-ticket-workflow-value="${escapeHtml(report.workflowState || report.status || "open")}" data-ticket-priority-value="${escapeHtml(report.priority || "normal")}">
            <div class="case-rail">
              <span class="case-rail-label">TKT</span>
              <strong class="case-rail-number">${formatCaseNumber(index + 1)}</strong>
            </div>
            <div class="case-body">
            <div class="card-top">
              <div>
                <label class="mini-check">
                  <input type="checkbox" data-bulk-ticket value="${report.id}" />
                  <span class="soft-tag">Select</span>
                </label>
                <h3>${escapeHtml(report.subject)}</h3>
                <p>${escapeHtml(report.displayName)} (${escapeHtml(report.discordUsername || report.discordId)})</p>
              </div>
              <div class="detail-meta">
                <span class="soft-tag">${escapeHtml(prettifyStatus(report.status || "open"))}</span>
                ${renderCopyButton(report.id, "Copy Ticket ID")}
              </div>
            </div>
            <div class="detail-meta">
              <span class="soft-tag">${escapeHtml(prettifyStatus(report.type))}</span>
              <span class="soft-tag">${escapeHtml(prettifyStatus(report.workflowState || report.status || "open"))}</span>
              <span class="soft-tag">${escapeHtml(prettifyStatus(report.priority || "normal"))}</span>
            </div>
            ${report.orderId ? `<p><strong>Order ID:</strong> ${escapeHtml(report.orderId)}</p>` : ""}
            <p><strong>Assigned:</strong> ${escapeHtml(report.assignedStaffName || "Unassigned")}</p>
            <p>${escapeHtml(report.message)}</p>
            ${report.attachmentUrl ? `<div class="ticket-attachment"><a href="${escapeHtml(report.attachmentUrl)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(report.attachmentUrl)}" alt="${escapeHtml(report.attachmentName || report.subject)}" /><span>${escapeHtml(report.attachmentName || "Open attachment")}</span></a></div>` : ""}
            <div class="ticket-thread">
              ${(report.replies || []).length
                ? report.replies.map((reply) => `
                    <div class="ticket-reply ${reply.authorRole === "staff" ? "staff" : "citizen"}">
                      <strong>${escapeHtml(reply.authorName || "Reply")}</strong>
                      <span>${formatDateTime(reply.createdAt)}</span>
                      <p>${escapeHtml(reply.message)}</p>
                    </div>
                  `).join("")
                : `<div class="ticket-reply"><strong>No replies yet.</strong><p>This ticket is still waiting for a staff response.</p></div>`}
            </div>
            <div class="ticket-thread">
              ${(report.staffNotes || []).length
                ? report.staffNotes.map((note) => `
                    <div class="ticket-reply staff-note">
                      <strong>Private note by ${escapeHtml(note.authorName || "Staff")}</strong>
                      <span>${formatDateTime(note.createdAt)}</span>
                      <p>${escapeHtml(note.message)}</p>
                    </div>
                  `).join("")
                : ""}
            </div>
            <div class="stack-form">
              <label>
                Staff Reply
                <textarea class="auth-textarea" data-ticket-reply placeholder="Write a reply to the citizen here."></textarea>
              </label>
              <label>
                Ticket Status
                <select class="control profile-select" data-ticket-status>
                  <option value="open" ${(report.status || "open") === "open" ? "selected" : ""}>Open</option>
                  <option value="answered" ${(report.status || "open") === "answered" ? "selected" : ""}>Answered</option>
                  <option value="closed" ${(report.status || "open") === "closed" ? "selected" : ""}>Closed</option>
                </select>
              </label>
              <div class="card-actions">
                <button class="button button-small ghost" type="button" data-assign-ticket>${report.assignedStaffId === state.user.id ? "Assigned to You" : "Assign to Me"}</button>
              </div>
              <label>
                Private Staff Note
                <textarea class="auth-textarea" data-ticket-note placeholder="Add an internal note that only staff can see."></textarea>
              </label>
              <div class="card-actions">
                <button class="button button-small" type="button" data-send-ticket-reply>Send Reply</button>
                <button class="button button-small ghost" type="button" data-save-ticket-note>Save Note</button>
              </div>
            </div>
            <div data-ticket-notice></div>
            </div>
          </article>
        `).join("")
      : `<article class="card"><h3>No tickets yet.</h3><p>Citizen feedback and reports will appear here as staff-manageable tickets.</p></article>`;

    const renderStoreProductCard = (product) => `
      <article class="card admin-user-card store-admin-card" data-store-product-id="${product.id}">
        <div class="card-top">
          <div>
            <h3>${escapeHtml(product.name)}</h3>
            <p>${escapeHtml(product.subtitle || product.category)}</p>
          </div>
          <span class="soft-tag">${escapeHtml(product.status)}</span>
        </div>
        <p><strong>Price:</strong> ${escapeHtml(formatBdt(product.priceBdt))}</p>
        <p><strong>Stock:</strong> ${escapeHtml(product.stockLabel || "Unlimited stock")}</p>
        <p>${escapeHtml(product.description || "")}</p>
        <div class="detail-meta">
          <span class="soft-tag">${escapeHtml(product.badge || "Store Item")}</span>
          ${product.tierLabel ? `<span class="soft-tag">${escapeHtml(product.tierLabel)}</span>` : ""}
          <span class="soft-tag">${escapeHtml(product.stockMode === "limited" ? "Limited stock" : "Unlimited stock")}</span>
          ${product.stockLevel === "low_stock" ? `<span class="soft-tag">Low Stock</span>` : ""}
          ${product.stockLevel === "needs_restock" ? `<span class="soft-tag">Needs Restock</span>` : ""}
          ${product.stockLevel === "sold_out" ? `<span class="soft-tag">Sold Out</span>` : ""}
        </div>
        <div class="card-actions">
          <button class="button button-small ghost" type="button" data-edit-store-product>Edit</button>
          ${state.user.role === "admin" ? `<button class="button button-small staff-danger" type="button" data-delete-store-product>Delete</button>` : ""}
        </div>
        <div data-store-product-notice></div>
      </article>
    `;

    const renderStoreOrderCard = (order) => `
      <article class="card ticket-card" data-store-order-id="${order.id}" data-store-order-status-value="${escapeHtml(order.status)}">
        <div class="card-top">
          <div>
            <label class="mini-check">
              <input type="checkbox" data-bulk-store-order value="${order.id}" />
              <span class="soft-tag">Select</span>
            </label>
            <h3>${escapeHtml(order.productName)}</h3>
            <p>${escapeHtml(order.displayName)} (${escapeHtml(order.discordUsername || order.discordId)})</p>
          </div>
          <div class="detail-meta">
            <span class="soft-tag">${escapeHtml(prettifyStatus(order.status))}</span>
            ${renderCopyButton(order.id, "Copy Order ID")}
          </div>
        </div>
        <p><strong>Amount:</strong> ${escapeHtml(formatBdt(order.amountBdt))}</p>
        <p><strong>Payment:</strong> ${escapeHtml(prettifyStatus(order.paymentMethod))}</p>
        <p><strong>Transaction ID:</strong> ${escapeHtml(order.transactionId)}</p>
        ${order.supportTicketId ? `<p><strong>Purchase Ticket:</strong> ${escapeHtml(order.supportTicketId)}</p>` : ""}
        ${order.staffNote ? `<p><strong>Staff Note:</strong> ${escapeHtml(order.staffNote)}</p>` : ""}
        ${renderOrderTimeline(order)}
        <div class="stack-form">
          <label>
            Order Status
            <select class="control profile-select" data-store-order-status>
              <option value="pending_review" ${order.status === "pending_review" ? "selected" : ""}>Pending Review</option>
              <option value="paid" ${order.status === "paid" ? "selected" : ""}>Paid</option>
              <option value="queued_delivery" ${order.status === "queued_delivery" ? "selected" : ""}>Queued Delivery</option>
              <option value="failed" ${order.status === "failed" ? "selected" : ""}>Failed</option>
              <option value="delivered" ${order.status === "delivered" ? "selected" : ""}>Delivered</option>
              <option value="refunded" ${order.status === "refunded" ? "selected" : ""}>Refunded</option>
            </select>
          </label>
          <label>
            Staff Note
            <textarea class="auth-textarea auth-textarea-small" data-store-order-note placeholder="Add verification or delivery notes here.">${escapeHtml(order.staffNote || "")}</textarea>
          </label>
          <div class="card-actions">
            <button class="button button-small" type="button" data-save-store-order>Status Update</button>
          </div>
        </div>
        <div data-store-order-notice></div>
      </article>
    `;

    root.innerHTML = `
      <div class="admin-layout">
        <aside class="card control-section admin-sidebar">
          <span class="eyebrow">Branches</span>
          <div class="admin-sidebar-nav">
            ${adminNavSections.map(([id, label]) => `<a class="admin-sidebar-link" href="#${id}">${label}</a>`).join("")}
          </div>
        </aside>
        <div class="admin-content">
          <section class="admin-hero card control-section" id="admin-overview">
            <span class="pill">Administrator Access</span>
            <h2>System Control Panel</h2>
            <p>Manage whitelist operations, store flow, user roles, settings, and recent activity from one place.</p>
            <div class="card-actions">
              <a class="button button-small" href="/pages/staff-review.html">Open Review Queue</a>
              <button class="button button-small ghost" type="button" data-admin-refresh>Refresh Data</button>
              <button class="button button-small ghost" type="button" data-admin-export>Export Data</button>
            </div>
          </section>
          <section class="admin-overview-grid">
            <article class="stat-card"><strong>${overview.totalUsers || 0}</strong><span>Total Users</span></article>
            <article class="stat-card"><strong>${overview.pendingApplications || 0}</strong><span>Pending Apps</span></article>
            <article class="stat-card"><strong>${overview.approvedApplications || 0}</strong><span>Approved Apps</span></article>
            <article class="stat-card"><strong>${overview.reports || 0}</strong><span>Reports</span></article>
            <article class="stat-card"><strong>${overview.unresolvedTickets || 0}</strong><span>Unresolved Tickets</span></article>
            <article class="stat-card"><strong>${overview.avgResponseHours || 0}h</strong><span>Avg First Reply</span></article>
            <article class="stat-card"><strong>${overview.activeStoreProducts || 0}</strong><span>Active Store Products</span></article>
            <article class="stat-card"><strong>${overview.pendingStoreOrders || 0}</strong><span>Pending Store Orders</span></article>
            <article class="stat-card"><strong>${overview.soldOutProducts || 0}</strong><span>Sold Out</span></article>
            <article class="stat-card"><strong>${overview.lowStockProducts || 0}</strong><span>Low Stock</span></article>
            <article class="stat-card"><strong>${overview.needsRestockProducts || 0}</strong><span>Needs Restock</span></article>
          </section>
          <section class="admin-card-grid" id="admin-config">
            <article class="card control-section">
              <span class="eyebrow">System</span>
              <h2>Configuration</h2>
              <form class="stack-form" data-admin-settings-form>
                <label>
                  Site Name
                  <input class="search-input auth-input" name="siteName" value="${escapeHtml(settings.siteName || "Sincity")}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label>
                  Tagline
                  <input class="search-input auth-input" name="tagline" value="${escapeHtml(settings.tagline || "")}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label>
                  Discord Invite
                  <input class="search-input auth-input" name="discordInvite" value="${escapeHtml(settings.discordInvite || "")}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label>
                  bKash Merchant Number
                  <input class="search-input auth-input" name="storeBkashNumber" value="${escapeHtml(settings.storeBkashNumber || "")}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label>
                  Nagad Merchant Number
                  <input class="search-input auth-input" name="storeNagadNumber" value="${escapeHtml(settings.storeNagadNumber || "")}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label>
                  Store Payment Instructions
                  <textarea class="auth-textarea auth-textarea-small" name="storePaymentInstructions" ${state.user.role === "admin" ? "" : "disabled"}>${escapeHtml(settings.storePaymentInstructions || "")}</textarea>
                </label>
                <label>
                  Homepage Trust Signals
                  <textarea class="auth-textarea auth-textarea-small" name="homeHighlights" ${state.user.role === "admin" ? "" : "disabled"}>${escapeHtml((settings.homeHighlights || []).join("\n"))}</textarea>
                </label>
                <label>
                  Store Policy Cards
                  <textarea class="auth-textarea auth-textarea-small" name="storePolicies" ${state.user.role === "admin" ? "" : "disabled"}>${escapeHtml((settings.storePolicies || []).join("\n"))}</textarea>
                </label>
                <label>
                  Hero Notices
                  <textarea class="auth-textarea auth-textarea-small" name="heroNotices" ${state.user.role === "admin" ? "" : "disabled"}>${escapeHtml((settings.heroNotices || []).join("\n"))}</textarea>
                </label>
                <label>
                  Featured Department Slugs
                  <input class="search-input auth-input" name="featuredDepartments" value="${escapeHtml((settings.featuredDepartments || []).join(", "))}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label>
                  Featured Store Product IDs
                  <input class="search-input auth-input" name="featuredStoreProductIds" value="${escapeHtml((settings.featuredStoreProductIds || []).join(", "))}" ${state.user.role === "admin" ? "" : "disabled"} />
                </label>
                <label class="admin-check">
                  <input type="checkbox" name="maintenance" ${settings.maintenance ? "checked" : ""} ${state.user.role === "admin" ? "" : "disabled"} />
                  Maintenance Mode
                </label>
                <label class="admin-check">
                  <input type="checkbox" name="registrationOpen" ${settings.registrationOpen ? "checked" : ""} ${state.user.role === "admin" ? "" : "disabled"} />
                  Registration Open
                </label>
                ${state.user.role === "admin" ? `<button class="button button-small" type="submit">Save Settings</button>` : ""}
              </form>
              <div class="detail-meta">
                <span class="soft-tag">Bot ${escapeHtml(settings.discordBotStatus || "Unknown")}</span>
                <span class="soft-tag">Staff Channel ${escapeHtml(settings.discordWebhook || "Unknown")}</span>
                <span class="soft-tag">Reports ${escapeHtml(settings.reportChannel || "Unknown")}</span>
                <span class="soft-tag">Feedback ${escapeHtml(settings.feedbackChannel || "Unknown")}</span>
              </div>
              <div data-admin-settings-notice></div>
            </article>
          </section>
          <section class="staff-section-block control-section" id="admin-users">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Users</span>
                <h2>User Management</h2>
              </div>
              <span class="soft-tag">${users.length} users</span>
            </div>
            <div class="card">
              <label>
                Search Users
                <input class="search-input auth-input" data-admin-user-search placeholder="Search by display name, Discord username, or Steam hex" />
              </label>
            </div>
            <div class="admin-user-grid">
              ${userCards || `<article class="card"><h3>No users found.</h3></article>`}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-analytics">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Performance</span>
                <h2>Staff Analytics</h2>
              </div>
            </div>
            <div class="admin-card-grid">
              ${staffPerformanceMarkup}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-team">
            <div class="section-heading">
              <div>
                <span class="eyebrow">About Team</span>
                <h2>Live team bios and profile cards</h2>
              </div>
              <span class="soft-tag">${(teamRoster.admins || []).length + (teamRoster.crew || []).length} members</span>
            </div>
            <article class="card">
              <form class="stack-form" data-team-profile-form>
                <label>
                  Discord ID
                  <input class="search-input auth-input" name="discordId" placeholder="Paste a team member Discord ID" />
                </label>
                <label>
                  Display Name Override
                  <input class="search-input auth-input" name="name" maxlength="80" />
                </label>
                <label>
                  Role Label
                  <input class="search-input auth-input" name="role" maxlength="80" />
                </label>
                <label>
                  Custom Bio
                  <textarea class="auth-textarea auth-textarea-small" name="bio" maxlength="500"></textarea>
                </label>
                <label>
                  Avatar Override
                  <input class="search-input auth-input" name="avatar" maxlength="240" placeholder="/assets/images/example.png or https://..." />
                </label>
                <div class="card-actions">
                  <button class="button button-small" type="submit">Save Team Profile</button>
                </div>
              </form>
              <div data-team-profile-notice></div>
            </article>
            <div class="admin-user-grid">
              ${[...(teamRoster.admins || []), ...(teamRoster.crew || [])].length ? [...(teamRoster.admins || []), ...(teamRoster.crew || [])].map((member) => `
                <article class="card team-card admin-user-card" data-team-member-id="${escapeHtml(member.discordId)}">
                  <img class="team-avatar" src="${escapeHtml(member.avatar || "/assets/images/sincity-logo.png")}" alt="${escapeHtml(member.name)}" />
                  <span class="pill">${escapeHtml(member.role || "Team")}</span>
                  <h3>${escapeHtml(member.name)}</h3>
                  <p>${escapeHtml(member.bio || "")}</p>
                  <div class="detail-meta">
                    <span class="soft-tag">${escapeHtml(member.discordUsername || member.discordId)}</span>
                    ${renderCopyButton(member.discordId, "Copy Discord ID")}
                  </div>
                  ${state.user.role === "admin" ? `<div class="card-actions"><button class="button button-small ghost" type="button" data-edit-team-profile>Edit Profile</button></div>` : ""}
                </article>
              `).join("") : renderEmptyStateCard("No team members detected yet.", "Add your team Discord IDs in the environment file or let them log into the site first.")}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-news">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Announcements</span>
                <h2>Manage homepage news</h2>
              </div>
              <span class="soft-tag">${news.length} items</span>
            </div>
            <article class="card">
              <form class="stack-form" data-news-form>
                <label>
                  Title
                  <input class="search-input auth-input" name="title" maxlength="120" />
                </label>
                <label>
                  Date Label
                  <input class="search-input auth-input" name="date" maxlength="40" placeholder="Now / Soon / 06/05/2026" />
                </label>
                <label>
                  Summary
                  <textarea class="auth-textarea auth-textarea-small" name="summary" maxlength="260"></textarea>
                </label>
                ${state.user.role === "admin" ? `<button class="button button-small" type="submit">Publish Announcement</button>` : ""}
              </form>
              <div data-news-notice></div>
            </article>
            <div class="admin-log-list">
              ${news.length ? news.map((item) => `
                <article class="card log-card">
                  <div class="card-top">
                    <div>
                      <h3>${escapeHtml(item.title)}</h3>
                      <p>${escapeHtml(item.date || "")}</p>
                    </div>
                    ${state.user.role === "admin" ? `<button class="button button-small ghost" type="button" data-delete-news="${escapeHtml(item.id)}">Delete</button>` : ""}
                  </div>
                  <p>${escapeHtml(item.summary)}</p>
                </article>
              `).join("") : `<article class="card"><h3>No news yet.</h3></article>`}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-store-catalog">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Store Catalog</span>
                <h2>Products and category management</h2>
              </div>
              <span class="soft-tag">${storeProducts.length} products</span>
            </div>
            <article class="card">
              <form class="stack-form" data-store-product-form>
                <input type="hidden" name="id" />
                <label>
                  Product Name
                  <input class="search-input auth-input" name="name" maxlength="80" />
                </label>
                <label>
                  Category
                  <select class="control profile-select" name="category">
                    <option value="memberships">Memberships</option>
                    <option value="edm-cars">EDM Cars</option>
                    <option value="supporter-packs">Supporter Packs</option>
                    <option value="other-items">Other Items</option>
                  </select>
                </label>
                <label>
                  Badge
                  <input class="search-input auth-input" name="badge" maxlength="40" />
                </label>
                <label>
                  Subtitle
                  <input class="search-input auth-input" name="subtitle" maxlength="120" />
                </label>
                <label>
                  Tier Label
                  <input class="search-input auth-input" name="tierLabel" maxlength="40" />
                </label>
                <label>
                  Price In BDT
                  <input class="search-input auth-input" name="priceBdt" type="number" min="0" step="1" />
                </label>
                <label>
                  Compare At BDT
                  <input class="search-input auth-input" name="compareAtBdt" type="number" min="0" step="1" />
                </label>
                <label>
                  Status
                  <select class="control profile-select" name="status">
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="sold_out">Sold Out</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </label>
                <label>
                  Stock Mode
                  <select class="control profile-select" name="stockMode">
                    <option value="unlimited">Unlimited</option>
                    <option value="limited">Limited</option>
                  </select>
                </label>
                <label>
                  Stock Quantity
                  <input class="search-input auth-input" name="stockQuantity" type="number" min="0" step="1" />
                </label>
                <label>
                  Sort Order
                  <input class="search-input auth-input" name="sortOrder" type="number" min="1" step="1" />
                </label>
                <label>
                  Image Path
                  <input class="search-input auth-input" name="image" maxlength="240" />
                </label>
                <label>
                  Delivery Estimate
                  <input class="search-input auth-input" name="deliveryEstimate" maxlength="80" />
                </label>
                <label>
                  Description
                  <textarea class="auth-textarea" name="description" maxlength="400"></textarea>
                </label>
                <label>
                  Highlights
                  <textarea class="auth-textarea auth-textarea-small" name="highlights"></textarea>
                </label>
                <label>
                  Detail Paragraphs
                  <textarea class="auth-textarea auth-textarea-small" name="details"></textarea>
                </label>
                <label class="admin-check">
                  <input type="checkbox" name="featured" />
                  Featured Product
                </label>
                <div class="card-actions">
                  <button class="button button-small" type="submit">Save Product</button>
                  <button class="button button-small ghost" type="button" data-store-product-reset>Clear Form</button>
                </div>
              </form>
              <div data-store-product-form-notice></div>
            </article>
            <div class="admin-user-grid">
              ${storeProducts.length ? storeProducts.map(renderStoreProductCard).join("") : `<article class="card"><h3>No store products yet.</h3></article>`}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-store-orders">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Store Orders</span>
                <h2>Manual payment review</h2>
              </div>
              <span class="soft-tag">${storeOrders.length} orders</span>
            </div>
            <div class="admin-ticket-toolbar">
              <label>
                Search orders
                <input class="search-input auth-input" data-store-order-search placeholder="Search by order, citizen, product, or transaction ID" />
              </label>
              <label>
                Filter status
                <select class="control profile-select" data-store-order-filter>
                  <option value="all">All statuses</option>
                  <option value="pending_review">Pending Review</option>
                  <option value="paid">Paid</option>
                  <option value="queued_delivery">Queued Delivery</option>
                  <option value="delivered">Delivered</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
              </label>
              <label>
                Bulk order status
                <select class="control profile-select" data-bulk-store-order-status>
                  <option value="paid">Mark Paid</option>
                  <option value="queued_delivery">Queue Delivery</option>
                  <option value="delivered">Mark Delivered</option>
                  <option value="failed">Mark Failed</option>
                  <option value="refunded">Mark Refunded</option>
                </select>
              </label>
            </div>
            <div class="card-actions">
              <button class="button button-small ghost" type="button" data-run-store-order-bulk>Apply To Selected Orders</button>
            </div>
            <div class="admin-log-list">
              ${storeOrders.length ? storeOrders.map(renderStoreOrderCard).join("") : `<article class="card"><h3>No store orders yet.</h3></article>`}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-tickets">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Tickets</span>
                <h2>Citizen Support Threads</h2>
              </div>
              <span class="soft-tag">${reports.length} tickets</span>
            </div>
            <div class="admin-ticket-toolbar">
              <label>
                Assignment
                <select class="control profile-select" data-ticket-assignment-filter>
                  <option value="all">All tickets</option>
                  <option value="mine">Assigned to me</option>
                  <option value="unassigned">Unassigned</option>
                </select>
              </label>
              <label>
                Workflow
                <select class="control profile-select" data-ticket-workflow-filter>
                  <option value="all">All workflows</option>
                  <option value="waiting_on_staff">Waiting on staff</option>
                  <option value="waiting_on_citizen">Waiting on citizen</option>
                  <option value="closed">Closed</option>
                </select>
              </label>
              <label>
                Bulk ticket action
                <select class="control profile-select" data-bulk-ticket-action>
                  <option value="assign_me">Assign selected to me</option>
                  <option value="status:answered">Set status to answered</option>
                  <option value="status:closed">Set status to closed</option>
                  <option value="priority:urgent">Set priority to urgent</option>
                </select>
              </label>
            </div>
            <div class="card-actions">
              <button class="button button-small ghost" type="button" data-run-ticket-bulk>Apply To Selected Tickets</button>
            </div>
            <div class="admin-log-list">
              ${ticketMarkup}
            </div>
          </section>
          <section class="staff-section-block control-section" id="admin-logs">
            <div class="section-heading">
              <div>
                <span class="eyebrow">Logs</span>
                <h2>Recent Activity</h2>
              </div>
            </div>
            <div class="admin-log-list">
              ${logs.map((entry) => `
                <article class="card log-card ${entry.level === "warning" ? "warning" : ""}">
                  <div class="card-top">
                    <div>
                      <h3>${escapeHtml(entry.category)}</h3>
                      <p>${escapeHtml(entry.user)} · ${formatDateTime(entry.timestamp)}</p>
                    </div>
                    <span class="soft-tag">${escapeHtml(entry.targetLabel || "System")}</span>
                  </div>
                  <p>${escapeHtml(entry.message)}</p>
                </article>
              `).join("")}
            </div>
          </section>
        </div>
      </div>
    `;

    root.querySelector("[data-admin-refresh]")?.addEventListener("click", () => renderAdminPanel());
    root.querySelector("[data-admin-export]")?.addEventListener("click", () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        overview,
        users,
        analytics,
        logs,
        reports,
        storeProducts,
        storeOrders,
        news
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sincity-admin-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    });
    root.querySelector("[data-admin-user-search]")?.addEventListener("input", (event) => {
      const query = event.target.value.trim().toLowerCase();
      root.querySelectorAll("[data-admin-user-id]").forEach((card) => {
        const haystack = card.textContent.toLowerCase();
        card.classList.toggle("hidden", Boolean(query) && !haystack.includes(query));
      });
    });

    const settingsForm = root.querySelector("[data-admin-settings-form]");
    const settingsNotice = root.querySelector("[data-admin-settings-notice]");
    if (settingsForm && state.user.role === "admin") {
      settingsForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const formData = new FormData(settingsForm);
        try {
          await fetchJson("/api/admin/settings", {
            method: "POST",
            body: JSON.stringify({
              siteName: formData.get("siteName"),
              tagline: formData.get("tagline"),
              discordInvite: formData.get("discordInvite"),
              storeBkashNumber: formData.get("storeBkashNumber"),
              storeNagadNumber: formData.get("storeNagadNumber"),
              storePaymentInstructions: formData.get("storePaymentInstructions"),
              homeHighlights: String(formData.get("homeHighlights") || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
              storePolicies: String(formData.get("storePolicies") || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
              heroNotices: String(formData.get("heroNotices") || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
              featuredDepartments: String(formData.get("featuredDepartments") || "").split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean),
              featuredStoreProductIds: String(formData.get("featuredStoreProductIds") || "").split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean),
              maintenance: formData.get("maintenance") === "on",
              registrationOpen: formData.get("registrationOpen") === "on"
            })
          });
          setNotice(settingsNotice, "Settings updated.", "success");
          await bootstrap();
          initNav();
        } catch (error) {
          setNotice(settingsNotice, error.message, "error");
        }
      });
    }

    const newsForm = root.querySelector("[data-news-form]");
    const newsNotice = root.querySelector("[data-news-notice]");
    if (newsForm && state.user.role === "admin") {
      newsForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const formData = new FormData(newsForm);
        try {
          await fetchJson("/api/admin/news", {
            method: "POST",
            body: JSON.stringify({
              title: formData.get("title"),
              date: formData.get("date"),
              summary: formData.get("summary")
            })
          });
          setNotice(newsNotice, "Announcement published.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(newsNotice, error.message, "error");
        }
      });
    }
    root.querySelectorAll("[data-delete-news]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/news/${button.getAttribute("data-delete-news")}`, { method: "DELETE" });
          renderAdminPanel();
        } catch (error) {
          setNotice(newsNotice, error.message, "error");
        }
      });
    });

    const storeProductForm = root.querySelector("[data-store-product-form]");
    const storeProductFormNotice = root.querySelector("[data-store-product-form-notice]");
    const resetStoreProductForm = () => {
      if (!storeProductForm) return;
      storeProductForm.reset();
      const idField = storeProductForm.querySelector("[name='id']");
      if (idField) idField.value = "";
    };
    if (storeProductForm && state.user.role === "admin") {
      storeProductForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const formData = new FormData(storeProductForm);
        try {
          await fetchJson("/api/admin/store-products", {
            method: "POST",
            body: JSON.stringify({
              id: formData.get("id"),
              name: formData.get("name"),
              category: formData.get("category"),
              badge: formData.get("badge"),
              subtitle: formData.get("subtitle"),
              tierLabel: formData.get("tierLabel"),
              priceBdt: Number(formData.get("priceBdt") || 0),
              compareAtBdt: Number(formData.get("compareAtBdt") || 0),
              status: formData.get("status"),
              stockMode: formData.get("stockMode"),
              stockQuantity: Number(formData.get("stockQuantity") || 0),
              sortOrder: Number(formData.get("sortOrder") || 0),
              image: formData.get("image"),
              deliveryEstimate: formData.get("deliveryEstimate"),
              description: formData.get("description"),
              highlights: String(formData.get("highlights") || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
              details: String(formData.get("details") || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
              featured: formData.get("featured") === "on"
            })
          });
          setNotice(storeProductFormNotice, "Store product saved.", "success");
          resetStoreProductForm();
          renderAdminPanel();
        } catch (error) {
          setNotice(storeProductFormNotice, error.message, "error");
        }
      });
    }
    root.querySelector("[data-store-product-reset]")?.addEventListener("click", resetStoreProductForm);
    root.querySelectorAll("[data-store-product-id]").forEach((card) => {
      const productId = card.getAttribute("data-store-product-id");
      const notice = card.querySelector("[data-store-product-notice]");
      const product = storeProducts.find((entry) => entry.id === productId);
      card.querySelector("[data-edit-store-product]")?.addEventListener("click", () => {
        if (!storeProductForm || !product) return;
        storeProductForm.querySelector("[name='id']").value = product.id;
        storeProductForm.querySelector("[name='name']").value = product.name || "";
        storeProductForm.querySelector("[name='category']").value = product.category || "memberships";
        storeProductForm.querySelector("[name='badge']").value = product.badge || "";
        storeProductForm.querySelector("[name='subtitle']").value = product.subtitle || "";
        storeProductForm.querySelector("[name='tierLabel']").value = product.tierLabel || "";
        storeProductForm.querySelector("[name='priceBdt']").value = product.priceBdt || 0;
        storeProductForm.querySelector("[name='compareAtBdt']").value = product.compareAtBdt || 0;
        storeProductForm.querySelector("[name='status']").value = product.status || "active";
        storeProductForm.querySelector("[name='stockMode']").value = product.stockMode || "unlimited";
        storeProductForm.querySelector("[name='stockQuantity']").value = product.stockQuantity || 0;
        storeProductForm.querySelector("[name='sortOrder']").value = product.sortOrder || "";
        storeProductForm.querySelector("[name='image']").value = product.image || "";
        storeProductForm.querySelector("[name='deliveryEstimate']").value = product.deliveryEstimate || "";
        storeProductForm.querySelector("[name='description']").value = product.description || "";
        storeProductForm.querySelector("[name='highlights']").value = (product.highlights || []).join("\n");
        storeProductForm.querySelector("[name='details']").value = (product.details || []).join("\n");
        const featuredField = storeProductForm.querySelector("[name='featured']");
        if (featuredField) featuredField.checked = Boolean(product.featured);
        storeProductForm.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      card.querySelector("[data-delete-store-product]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/store-products/${productId}`, { method: "DELETE" });
          setNotice(notice, "Store product deleted.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
    });

    root.querySelectorAll("[data-store-order-id]").forEach((card) => {
      const orderId = card.getAttribute("data-store-order-id");
      const notice = card.querySelector("[data-store-order-notice]");
      const statusField = card.querySelector("[data-store-order-status]");
      const noteField = card.querySelector("[data-store-order-note]");
      card.querySelector("[data-save-store-order]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/store-orders/${orderId}/status`, {
            method: "POST",
            body: JSON.stringify({
              status: statusField.value,
              staffNote: noteField.value
            })
          });
          setNotice(notice, "Store order updated.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
    });
    const applyStoreOrderFilters = () => {
      const searchValue = String(root.querySelector("[data-store-order-search]")?.value || "").trim().toLowerCase();
      const statusValue = String(root.querySelector("[data-store-order-filter]")?.value || "all");
      root.querySelectorAll("[data-store-order-id]").forEach((card) => {
        const text = card.textContent.toLowerCase();
        const matchesSearch = !searchValue || text.includes(searchValue);
        const matchesStatus = statusValue === "all" || card.getAttribute("data-store-order-status-value") === statusValue;
        card.classList.toggle("hidden", !(matchesSearch && matchesStatus));
      });
    };
    root.querySelector("[data-store-order-search]")?.addEventListener("input", applyStoreOrderFilters);
    root.querySelector("[data-store-order-filter]")?.addEventListener("change", applyStoreOrderFilters);
    root.querySelector("[data-run-store-order-bulk]")?.addEventListener("click", async () => {
      const ids = Array.from(root.querySelectorAll("[data-bulk-store-order]:checked")).map((input) => input.value);
      const status = root.querySelector("[data-bulk-store-order-status]")?.value;
      if (!ids.length) {
        showModal({ title: "Select orders", message: "Choose at least one store order first.", kind: "info" });
        return;
      }
      try {
        await fetchJson("/api/admin/store-orders/bulk-status", {
          method: "POST",
          body: JSON.stringify({ ids, status })
        });
        showModal({ title: "Orders updated", message: `${ids.length} store order(s) were updated.`, kind: "success" });
        renderAdminPanel();
      } catch (error) {
        showModal({ title: "Bulk order update failed", message: error.message, kind: "error" });
      }
    });

    const teamProfileForm = root.querySelector("[data-team-profile-form]");
    const teamProfileNotice = root.querySelector("[data-team-profile-notice]");
    if (teamProfileForm && state.user.role === "admin") {
      teamProfileForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const formData = new FormData(teamProfileForm);
        try {
          await fetchJson("/api/admin/team-profiles", {
            method: "POST",
            body: JSON.stringify({
              discordId: formData.get("discordId"),
              name: formData.get("name"),
              role: formData.get("role"),
              bio: formData.get("bio"),
              avatar: formData.get("avatar")
            })
          });
          setNotice(teamProfileNotice, "Team profile updated.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(teamProfileNotice, error.message, "error");
        }
      });
    }
    root.querySelectorAll("[data-team-member-id]").forEach((card) => {
      card.querySelector("[data-edit-team-profile]")?.addEventListener("click", () => {
        if (!teamProfileForm) return;
        const discordId = card.getAttribute("data-team-member-id");
        const existing = teamProfiles?.[discordId] || {};
        teamProfileForm.querySelector("[name='discordId']").value = discordId || "";
        teamProfileForm.querySelector("[name='name']").value = existing.name || card.querySelector("h3")?.textContent || "";
        teamProfileForm.querySelector("[name='role']").value = existing.role || card.querySelector(".pill")?.textContent || "";
        teamProfileForm.querySelector("[name='bio']").value = existing.bio || card.querySelector("p")?.textContent || "";
        teamProfileForm.querySelector("[name='avatar']").value = existing.avatar || "";
        teamProfileForm.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    root.querySelectorAll("[data-admin-user-id]").forEach((card) => {
      const userId = card.getAttribute("data-admin-user-id");
      const roleSelect = card.querySelector("[data-role-select]");
      const userNotice = card.querySelector("[data-user-notice]");
      card.querySelector("[data-save-role]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/users/${userId}/role`, {
            method: "POST",
            body: JSON.stringify({ role: roleSelect.value })
          });
          setNotice(userNotice, "User role updated.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(userNotice, error.message, "error");
        }
      });
      card.querySelector("[data-delete-user]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/users/${userId}`, { method: "DELETE" });
          renderAdminPanel();
        } catch (error) {
          setNotice(userNotice, error.message, "error");
        }
      });
    });

    root.querySelectorAll("[data-admin-ticket-id]").forEach((card) => {
      const ticketId = card.getAttribute("data-admin-ticket-id");
      const notice = card.querySelector("[data-ticket-notice]");
      const replyField = card.querySelector("[data-ticket-reply]");
      const noteField = card.querySelector("[data-ticket-note]");
      const statusField = card.querySelector("[data-ticket-status]");
      const priorityField = card.querySelector("[data-ticket-priority]");
      card.querySelector("[data-assign-ticket]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/reports/${ticketId}/assign`, {
            method: "POST",
            body: JSON.stringify({})
          });
          setNotice(notice, "Ticket assigned to you.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
      card.querySelector("[data-send-ticket-reply]")?.addEventListener("click", async () => {
        try {
          if (priorityField) {
            await fetchJson(`/api/admin/reports/${ticketId}/priority`, {
              method: "POST",
              body: JSON.stringify({ priority: priorityField.value })
            });
          }
          await fetchJson(`/api/admin/reports/${ticketId}/reply`, {
            method: "POST",
            body: JSON.stringify({
              message: replyField.value,
              status: statusField.value
            })
          });
          setNotice(notice, "Reply sent to ticket.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
      card.querySelector("[data-save-ticket-note]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/reports/${ticketId}/note`, {
            method: "POST",
            body: JSON.stringify({ message: noteField.value })
          });
          setNotice(notice, "Private note saved.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
      card.querySelector("[data-save-ticket-status]")?.addEventListener("click", async () => {
        try {
          await fetchJson(`/api/admin/reports/${ticketId}/status`, {
            method: "POST",
            body: JSON.stringify({ status: statusField.value })
          });
          if (priorityField) {
            await fetchJson(`/api/admin/reports/${ticketId}/priority`, {
              method: "POST",
              body: JSON.stringify({ priority: priorityField.value })
            });
          }
          setNotice(notice, "Ticket status saved.", "success");
          renderAdminPanel();
        } catch (error) {
          setNotice(notice, error.message, "error");
        }
      });
    });
    const applyTicketFilters = () => {
      const assignment = String(root.querySelector("[data-ticket-assignment-filter]")?.value || "all");
      const workflow = String(root.querySelector("[data-ticket-workflow-filter]")?.value || "all");
      root.querySelectorAll("[data-admin-ticket-id]").forEach((card) => {
        const assignedValue = card.getAttribute("data-ticket-assigned-value") || "";
        const workflowValue = card.getAttribute("data-ticket-workflow-value") || "";
        const matchesAssignment =
          assignment === "all" ||
          (assignment === "mine" && assignedValue === state.user.id) ||
          (assignment === "unassigned" && !assignedValue);
        const matchesWorkflow = workflow === "all" || workflowValue === workflow;
        card.classList.toggle("hidden", !(matchesAssignment && matchesWorkflow));
      });
    };
    root.querySelector("[data-ticket-assignment-filter]")?.addEventListener("change", applyTicketFilters);
    root.querySelector("[data-ticket-workflow-filter]")?.addEventListener("change", applyTicketFilters);
    root.querySelector("[data-run-ticket-bulk]")?.addEventListener("click", async () => {
      const ids = Array.from(root.querySelectorAll("[data-bulk-ticket]:checked")).map((input) => input.value);
      const actionValue = String(root.querySelector("[data-bulk-ticket-action]")?.value || "assign_me");
      if (!ids.length) {
        showModal({ title: "Select tickets", message: "Choose at least one ticket first.", kind: "info" });
        return;
      }
      const [action, value] = actionValue.includes(":") ? actionValue.split(":") : [actionValue, ""];
      try {
        await fetchJson("/api/admin/reports/bulk", {
          method: "POST",
          body: JSON.stringify({ ids, action, value })
        });
        showModal({ title: "Tickets updated", message: `${ids.length} ticket(s) were updated.`, kind: "success" });
        renderAdminPanel();
      } catch (error) {
        showModal({ title: "Bulk ticket update failed", message: error.message, kind: "error" });
      }
    });
    bindCopyButtons(root);
  } catch (error) {
    root.innerHTML = `<article class="card"><h2>Access denied</h2><p>${error.message}</p></article>`;
  }
}

export {
  renderStaffPage,
  renderAdminPanel
};
