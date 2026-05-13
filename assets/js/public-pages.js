import {
  data,
  pageSize,
  state,
  byPopularity,
  fetchJson,
  featureCard,
  escapeHtml,
  formatBdt,
  buildManagedCardItems,
  renderStockTag,
  prettifyStatus
} from "./shared.js?v=20260513b";
function renderHome() {
  const stats = document.querySelector("[data-stats]");
  const featured = document.querySelector("[data-featured-products]");
  const faq = document.querySelector("[data-faq]");
  const gallery = document.querySelector("[data-gallery-grid]");
  const departments = document.querySelector("[data-departments-grid]");
  const news = document.querySelector("[data-news-grid]");
  const highlightsRoot = document.querySelector("[data-home-highlights]");
  const heroProof = document.querySelector(".hero-proof-strip");
  const runtimeHighlights = buildManagedCardItems(state.runtime?.homeHighlights || []);
  const heroNotices = (state.runtime?.heroNotices || []).filter(Boolean);
  const featuredDepartmentSet = new Set((state.runtime?.featuredDepartments || []).map((item) => String(item || "").trim().toLowerCase()));
  const featuredProductSet = new Set((state.runtime?.featuredStoreProductIds || []).map((item) => String(item || "").trim()));
  const defaultFeatureMarkup = data.features.slice().sort(byPopularity).map(featureCard).join("");

  if (stats) {
    stats.innerHTML = data.stats.map((item) => `
      <div class="stat-card premium-stat">
        <strong>${item.value}</strong>
        <span>${item.label}</span>
      </div>
    `).join("");
  }

  if (featured) {
    featured.innerHTML = defaultFeatureMarkup;
    if (featuredProductSet.size) {
      fetchJson("/api/store/products")
        .then((result) => {
          const products = (result.products || []).filter((product) => featuredProductSet.has(product.id));
          featured.innerHTML = products.length
            ? products.slice(0, 6).map((product) => `
                <article class="card product-card premium-card">
                  <div class="card-top">
                    <span class="pill">${escapeHtml(product.badge || "Store Item")}</span>
                    <span class="soft-tag">${escapeHtml(formatBdt(product.priceBdt))}</span>
                  </div>
                  <div class="product-card-copy">
                    <h3>${escapeHtml(product.name)}</h3>
                    <p>${escapeHtml(product.description || "")}</p>
                  </div>
                  <div class="tag-row">
                    <span class="soft-tag">${escapeHtml(prettifyStatus(product.category))}</span>
                    ${renderStockTag(product)}
                  </div>
                  <ul class="mini-list">
                    ${(product.highlights || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
                  </ul>
                    <div class="card-actions">
                      <a class="button button-small" href="/pages/store.html?category=${encodeURIComponent(product.category)}&item=${encodeURIComponent(product.id)}">Open In Store</a>
                    </div>
                  </article>
                `).join("")
              : defaultFeatureMarkup;
        })
        .catch(() => {
          featured.innerHTML = defaultFeatureMarkup;
        });
    }
  }

  if (faq) {
    faq.innerHTML = data.faq.map((item) => `
      <details class="faq-item">
        <summary>${item.question}</summary>
        <p>${item.answer}</p>
      </details>
    `).join("");
  }

  if (gallery) {
    gallery.innerHTML = data.gallery.map((item, index) => `
      <figure class="card gallery-card showcase-card ${index === 0 ? "showcase-card-featured" : ""}">
        <img src="${item.src}" alt="${item.alt}" />
        <figcaption>
          <span class="soft-tag">${index === 0 ? "Featured Scene" : "City Capture"}</span>
          <strong>${item.title}</strong>
          <p>${item.alt}</p>
        </figcaption>
      </figure>
    `).join("");
  }

  if (departments) {
    const departmentItems = featuredDepartmentSet.size
      ? data.departments.filter((department) => featuredDepartmentSet.has(String(department.slug || "").toLowerCase()))
      : data.departments;
    departments.innerHTML = departmentItems.map((department) => `
      <article class="card department-card premium-card">
        ${department.logo ? `
          <div class="application-logo-wrap">
            <img class="application-logo" src="${escapeHtml(department.logo)}" alt="${escapeHtml(department.name)} logo" />
          </div>
        ` : ""}
        <span class="pill">Application</span>
        <h3>${department.name}</h3>
        <p>${department.summary}</p>
        <ul class="mini-list">
          ${department.points.map((point) => `<li>${point}</li>`).join("")}
        </ul>
        <div class="card-actions">
          ${department.href
            ? `<a class="button button-small" href="${department.href}" target="_blank" rel="noreferrer">${department.cta}</a>`
            : `<span class="soft-tag">${department.cta}</span>`}
        </div>
      </article>
    `).join("");
  }

  if (news) {
    const newsItems = Array.isArray(state.runtime?.news) && state.runtime.news.length ? state.runtime.news : data.news;
    news.innerHTML = newsItems.map((item) => `
      <article class="card news-card premium-card">
        <span class="soft-tag">${item.date}</span>
        <h3>${item.title}</h3>
        <p>${item.summary}</p>
      </article>
    `).join("");
  }

  if (highlightsRoot) {
    const highlightItems = runtimeHighlights.length ? runtimeHighlights : buildManagedCardItems(data.homeHighlights || []);
    highlightsRoot.innerHTML = highlightItems.map((item) => `
      <article class="card premium-card">
        <span class="pill">${escapeHtml(item.title)}</span>
        <p>${escapeHtml(item.body)}</p>
      </article>
    `).join("");
  }

  if (heroProof && heroNotices.length) {
    heroProof.innerHTML = heroNotices.map((item) => `<span class="soft-tag">${escapeHtml(item)}</span>`).join("");
  }
}

function filterFeatures({ query, category, type, sort }) {
  let features = data.features.slice();
  if (query) {
    const q = query.toLowerCase();
    features = features.filter((feature) => {
      const haystack = [
        feature.name,
        feature.category,
        feature.type,
        feature.summary,
        feature.badge,
        ...(feature.highlights || [])
      ].join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }
  if (category && category !== "All") {
    features = features.filter((feature) => feature.category === category);
  }
  if (type && type !== "All") {
    features = features.filter((feature) => feature.type === type);
  }
  if (sort === "name") {
    features.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    features.sort(byPopularity);
  }
  return features;
}

function renderProductsPage() {
  const list = document.querySelector("[data-products-grid]");
  if (!list) return;

  const count = document.querySelector("[data-product-count]");
  const pagination = document.querySelector("[data-pagination]");
  const search = document.querySelector("[data-product-search]");
  const category = document.querySelector("[data-product-category]");
  const type = document.querySelector("[data-product-type]");
  const sort = document.querySelector("[data-product-sort]");
  let page = 1;

  function draw() {
    const filtered = filterFeatures({
      query: search ? search.value.trim() : "",
      category: category ? category.value : "All",
      type: type ? type.value : "All",
      sort: sort ? sort.value : "popular"
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (page > totalPages) page = totalPages;
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);

    list.innerHTML = items.length
      ? items.map(featureCard).join("")
      : `<article class="card empty-state"><h3>No matching features</h3><p>Try a broader search or clear the filters.</p></article>`;

    if (count) {
      count.textContent = `${filtered.length} features found`;
    }

    if (pagination) {
      pagination.innerHTML = `
        <button class="pager" ${page === 1 ? "disabled" : ""} data-page="prev">Previous</button>
        <span class="muted">Page ${page} of ${totalPages}</span>
        <button class="pager" ${page === totalPages ? "disabled" : ""} data-page="next">Next</button>
      `;
      pagination.querySelectorAll("[data-page]").forEach((button) => {
        button.addEventListener("click", () => {
          page += button.getAttribute("data-page") === "next" ? 1 : -1;
          draw();
        });
      });
    }
  }

  [search, category, type, sort].filter(Boolean).forEach((element) => {
    element.addEventListener("input", () => {
      page = 1;
      draw();
    });
    element.addEventListener("change", () => {
      page = 1;
      draw();
    });
  });

  draw();
}

function renderProductDetail() {
  const root = document.querySelector("[data-product-detail]");
  if (!root) return;

  const params = new URLSearchParams(window.location.search);
  const slug = params.get("slug");
  const feature = data.features.find((entry) => entry.slug === slug) || data.features[0];
  const related = data.features.filter((entry) => feature.related.includes(entry.slug)).slice(0, 3);

  root.innerHTML = `
    <section class="detail-hero card">
      <div>
        <span class="pill">${feature.category}</span>
        <h1>${feature.name}</h1>
        <p class="lead">${feature.hero}</p>
        <p>${feature.summary}</p>
        <div class="detail-meta">
          <span class="soft-tag">${feature.type}</span>
          <span class="soft-tag">${feature.badge}</span>
        </div>
        <div class="detail-meta">
          ${feature.compatibility.map((item) => `<span class="soft-tag">${item}</span>`).join("")}
        </div>
      </div>
      <div class="detail-mark">
        <img src="/assets/images/sincity-text.jpg" alt="Sincity text logo" />
      </div>
    </section>
    <section class="three-col-detail">
      <article class="card">
        <h2>Highlights</h2>
        <ul class="mini-list">
          ${feature.highlights.map((item) => `<li>${item}</li>`).join("")}
        </ul>
      </article>
      <article class="card">
        <h2>What Supports It</h2>
        <ul class="mini-list">
          ${feature.dependencies.map((item) => `<li>${item}</li>`).join("")}
        </ul>
      </article>
      <article class="card">
        <h2>Why It Matters</h2>
        <ul class="mini-list">
          ${feature.details.map((item) => `<li>${item}</li>`).join("")}
        </ul>
      </article>
    </section>
    <section class="section-tight">
      <div class="gallery-grid mini-gallery">
        ${feature.media.map((file) => `
          <figure class="card gallery-card">
            <img src="/assets/images/${file}" alt="${feature.name} screenshot" />
          </figure>
        `).join("")}
      </div>
    </section>
    <section class="section-tight">
      <div class="section-heading">
        <div>
          <span class="eyebrow">Related</span>
          <h2>More reasons to join</h2>
        </div>
      </div>
      <div class="products-grid">
        ${related.map(featureCard).join("")}
      </div>
    </section>
  `;
}

function renderRulesPage() {
  const root = document.querySelector("[data-rules-grid]");
  if (!root) return;
  root.innerHTML = data.rules.map((section) => `
    <article class="card rules-card">
      <h2>${section.title}</h2>
      <ul class="mini-list">
        ${section.items.map((item) => `<li>${item}</li>`).join("")}
      </ul>
    </article>
  `).join("");
}

function renderAboutPage() {
  const adminRoot = document.querySelector("[data-team-admins]");
  const crewRoot = document.querySelector("[data-team-crew]");
  if (!adminRoot && !crewRoot) return;

  const normalizeMemberKey = (value) => String(value || "")
    .trim()
    .toLowerCase()
    .replace(/#[0-9]{4}$/, "");

  const mergeTeamMember = (member, fallbackMembers = []) => {
    const match = fallbackMembers.find((entry) => {
      if (entry.discordId && member.discordId && entry.discordId === member.discordId) return true;
      return [entry.name, entry.displayName, entry.discordUsername].some((value) => {
        return normalizeMemberKey(value) && [
          member.name,
          member.displayName,
          member.discordUsername
        ].some((candidate) => normalizeMemberKey(candidate) === normalizeMemberKey(value));
      });
    });

    return {
      ...member,
      role: member.role || match?.role,
      bio: (!member.bio || member.bio === "Linked from the Sincity Discord team roster.") ? (match?.bio || member.bio) : member.bio,
      avatar: member.avatar || match?.avatar || "/assets/images/sincity-logo.png"
    };
  };

  const renderMember = (member) => `
    <article class="card team-card">
      <img class="team-avatar" src="${escapeHtml(member.avatar || "/assets/images/sincity-logo.png")}" alt="${escapeHtml(member.name)}" />
      <span class="pill">${escapeHtml(member.role)}</span>
      <h3>${escapeHtml(member.name)}</h3>
      <p>${escapeHtml(member.bio)}</p>
    </article>
  `;

  const draw = (team) => {
    if (adminRoot) {
      const admins = team?.admins?.length
        ? team.admins.map((member) => mergeTeamMember(member, data.team?.admins || []))
        : (data.team?.admins || []);
      adminRoot.innerHTML = admins.length
        ? admins.map(renderMember).join("")
        : `<article class="card"><h3>No city admins added yet.</h3></article>`;
    }

    if (crewRoot) {
      const crew = team?.crew?.length
        ? team.crew.map((member) => mergeTeamMember(member, data.team?.crew || []))
        : (data.team?.crew || []);
      crewRoot.innerHTML = crew.length
        ? crew.map(renderMember).join("")
        : `<article class="card"><h3>No crew members added yet.</h3></article>`;
    }
  };

  draw(state.team);
  if (!state.team) {
    fetchJson("/api/team")
      .then((result) => {
        state.team = result.team || null;
        draw(state.team);
      })
      .catch(() => draw(null));
  }
}

export {
  renderHome,
  renderProductsPage,
  renderProductDetail,
  renderRulesPage,
  renderAboutPage
};
