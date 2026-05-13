const fs = require("fs");
const path = require("path");
const express = require("express");
const session = require("express-session");
const passport = require("passport");
const DiscordStrategy = require("passport-discord").Strategy;
const multer = require("multer");
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();
const PORT = Number(process.env.PORT || 4173);
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(__dirname, "data");
const UPLOAD_DIR = path.join(__dirname, "uploads");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const APPLICATIONS_FILE = path.join(DATA_DIR, "applications.json");
const REPORTS_FILE = path.join(DATA_DIR, "reports.json");
const AUDIT_FILE = path.join(DATA_DIR, "audit.json");
const RUNTIME_FILE = path.join(DATA_DIR, "runtime.json");
const STORE_PRODUCTS_FILE = path.join(DATA_DIR, "store-products.json");
const STORE_ORDERS_FILE = path.join(DATA_DIR, "store-orders.json");
const ADMIN_IDS = new Set(
  (process.env.ADMIN_DISCORD_IDS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
);
const MOD_IDS = new Set(
  (process.env.MOD_DISCORD_IDS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
);
const TEAM_ADMIN_IDS = (process.env.TEAM_ADMIN_DISCORD_IDS || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const TEAM_CREW_IDS = (process.env.TEAM_CREW_DISCORD_IDS || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function nowIso() {
  return new Date().toISOString();
}

function getRequestOrigin(req) {
  const forwardedProtoHeader = req.get("x-forwarded-proto");
  const forwardedProto = forwardedProtoHeader ? forwardedProtoHeader.split(",")[0].trim() : "";
  const protocol = forwardedProto || req.protocol || "http";
  return `${protocol}://${req.get("host")}`;
}

function getPublicBaseUrl(req) {
  return process.env.PUBLIC_BASE_URL || getRequestOrigin(req);
}

function getDiscordCallbackUrl(req) {
  return process.env.DISCORD_CALLBACK_URL || `${getPublicBaseUrl(req)}/auth/discord/callback`;
}

function trimEmbedValue(value, fallback = "Not provided") {
  const text = String(value || "").trim();
  return text ? text.slice(0, 1024) : fallback;
}

function normalizeUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  return `https://${text}`;
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch (_error) {
    return false;
  }
}

function parseReferenceLinks(value) {
  const raw = Array.isArray(value)
    ? value
    : String(value || "")
      .split(/\r?\n|,/)
      .map((entry) => entry.trim());
  return raw
    .map(normalizeUrl)
    .filter((entry, index, array) => entry && isValidHttpUrl(entry) && array.indexOf(entry) === index)
    .slice(0, 5);
}

function getAbsoluteAssetUrl(assetPath) {
  if (!assetPath) return "";
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  const base = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
  return `${base.replace(/\/$/, "")}${assetPath.startsWith("/") ? assetPath : `/${assetPath}`}`;
}

function getAppUrl(pathname) {
  const base = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
  return `${base.replace(/\/$/, "")}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSteamHex(value) {
  if (!value) return "";
  const cleaned = String(value).trim().toLowerCase();
  return cleaned.startsWith("steam:") ? cleaned : `steam:${cleaned}`;
}

function inferTeamLabel(user, fallbackSection) {
  const role = String(user?.role || "").trim().toLowerCase();
  if (role === "admin") return "Admin";
  if (role === "mod") return "Moderator";
  return fallbackSection === "admins" ? "City Leadership" : "City Crew";
}

function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function formatBdt(value) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) return "0";
  return amount.toFixed(0);
}

function normalizeStockMode(value) {
  return String(value || "").trim().toLowerCase() === "limited" ? "limited" : "unlimited";
}

function normalizeStockQuantity(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.max(0, Math.floor(amount));
}

function hasLimitedStock(product) {
  return normalizeStockMode(product?.stockMode) === "limited";
}

function getProductRemainingStock(product) {
  return hasLimitedStock(product) ? normalizeStockQuantity(product?.stockQuantity) : null;
}

function isProductInStock(product) {
  return !hasLimitedStock(product) || getProductRemainingStock(product) > 0;
}

function getProductStockLabel(product) {
  if (!hasLimitedStock(product)) {
    return "Unlimited stock";
  }
  const remaining = getProductRemainingStock(product);
  if (remaining <= 0) {
    return "Out of stock";
  }
  if (remaining === 1) {
    return "1 item left";
  }
  return `${remaining} items left`;
}

function getProductStockLevel(product) {
  if (!hasLimitedStock(product)) return "unlimited";
  const remaining = getProductRemainingStock(product);
  if (remaining <= 0) return "sold_out";
  if (remaining <= 2) return "needs_restock";
  if (remaining <= 5) return "low_stock";
  return "healthy";
}

function isValidSteamHex(value) {
  return /^(steam:)?1100001[0-9a-f]{8,}$/i.test(String(value || "").trim());
}

function getUsers() {
  return readJson(USERS_FILE, []);
}

function saveUsers(users) {
  writeJson(USERS_FILE, users);
}

function getApplications() {
  return readJson(APPLICATIONS_FILE, []);
}

function saveApplications(applications) {
  writeJson(APPLICATIONS_FILE, applications);
}

function getReports() {
  return readJson(REPORTS_FILE, []).map((report) => ({
    status: "open",
    priority: "normal",
    replies: [],
    staffNotes: [],
    referenceLinks: [],
    attachmentUrl: "",
    attachmentName: "",
    assignedStaffId: "",
    assignedStaffName: "",
    lastStaffReplyAt: "",
    lastCitizenSeenAt: report.createdAt || nowIso(),
    updatedAt: report.createdAt || nowIso(),
    ...report,
    replies: Array.isArray(report.replies) ? report.replies : [],
    staffNotes: Array.isArray(report.staffNotes) ? report.staffNotes : [],
    referenceLinks: Array.isArray(report.referenceLinks) ? report.referenceLinks.filter(Boolean).slice(0, 5) : [],
    attachmentUrl: report.attachmentUrl || "",
    attachmentName: report.attachmentName || "",
    priority: report.priority || "normal",
    assignedStaffId: report.assignedStaffId || "",
    assignedStaffName: report.assignedStaffName || "",
    status: report.status || "open",
    lastStaffReplyAt: report.lastStaffReplyAt || "",
    lastCitizenSeenAt: report.lastCitizenSeenAt || report.createdAt || nowIso(),
    updatedAt: report.updatedAt || report.createdAt || nowIso()
  }));
}

function saveReports(reports) {
  writeJson(REPORTS_FILE, reports);
}

function defaultStoreProducts() {
  return [
    {
      id: "membership-citizen-plus",
      slug: "citizen-plus",
      category: "memberships",
      name: "Citizen Plus",
      badge: "Membership",
      priceBdt: 499,
      status: "active",
      description: "A light supporter membership with queue perks, Discord role polish, and a clean way to support the city.",
      deliveryType: "manual",
      image: "/assets/images/shot-26.png",
      highlights: ["Priority queue boost", "Supporter Discord badge", "Early event notice"],
      stockMode: "unlimited",
      stockQuantity: 0,
      sortOrder: 1,
      visible: true
    },
    {
      id: "membership-mainframe-elite",
      slug: "mainframe-elite",
      category: "memberships",
      name: "Mainframe Elite",
      badge: "Membership",
      priceBdt: 999,
      status: "active",
      description: "A stronger long-term supporter tier for players who want a bigger status footprint around the city community.",
      deliveryType: "manual",
      image: "/assets/images/shot-39.png",
      highlights: ["Higher queue priority", "Elite supporter role", "Monthly community perk slot"],
      stockMode: "unlimited",
      stockQuantity: 0,
      sortOrder: 2,
      visible: true
    },
    {
      id: "edm-r35-shadowline",
      slug: "r35-shadowline",
      category: "edm-cars",
      name: "R35 Shadowline",
      badge: "EDM Car",
      priceBdt: 1800,
      status: "active",
      description: "A premium vehicle package styled for Sincity’s street and showcase culture.",
      deliveryType: "manual",
      image: "/assets/images/shot-33.png",
      highlights: ["Custom import slot", "Styled delivery package", "Server-side unlock handling"],
      stockMode: "limited",
      stockQuantity: 5,
      sortOrder: 3,
      visible: true
    },
    {
      id: "edm-evo-nocturne",
      slug: "evo-nocturne",
      category: "edm-cars",
      name: "Evo Nocturne",
      badge: "EDM Car",
      priceBdt: 1550,
      status: "active",
      description: "A tuned showcase vehicle option for players building a stronger import identity.",
      deliveryType: "manual",
      image: "/assets/images/shot-32.png",
      highlights: ["Import unlock", "Garage-ready setup", "Manual fulfillment check"],
      stockMode: "limited",
      stockQuantity: 3,
      sortOrder: 4,
      visible: true
    },
    {
      id: "supporter-starter-pack",
      slug: "starter-supporter-pack",
      category: "supporter-packs",
      name: "Starter Supporter Pack",
      badge: "Supporter Pack",
      priceBdt: 699,
      status: "active",
      description: "A mixed support bundle that can include cosmetics, queue value, and a community thank-you package.",
      deliveryType: "manual",
      image: "/assets/images/shot-23.png",
      highlights: ["Starter support perks", "Cosmetic extras", "Manual reward confirmation"],
      stockMode: "unlimited",
      stockQuantity: 0,
      sortOrder: 5,
      visible: true
    },
    {
      id: "supporter-scene-builder-pack",
      slug: "scene-builder-pack",
      category: "supporter-packs",
      name: "Scene Builder Pack",
      badge: "Supporter Pack",
      priceBdt: 1299,
      status: "active",
      description: "A heavier support bundle for players who want a stronger identity package around events, cars, or character polish.",
      deliveryType: "manual",
      image: "/assets/images/shot-30.png",
      highlights: ["Expanded supporter perks", "Character polish items", "Higher-value thank-you bundle"],
      stockMode: "unlimited",
      stockQuantity: 0,
      sortOrder: 6,
      visible: true
    },
    {
      id: "other-name-change",
      slug: "character-name-change",
      category: "other-items",
      name: "Character Name Change",
      badge: "Other Item",
      priceBdt: 250,
      status: "active",
      description: "A simple paid utility item for players who need a clean character rename handled by staff.",
      deliveryType: "manual",
      image: "/assets/images/sincity-logo.png",
      highlights: ["Simple utility item", "Fast staff review", "Good starter store filler"],
      stockMode: "unlimited",
      stockQuantity: 0,
      sortOrder: 7,
      visible: true
    }
  ];
}

function getStoreProducts() {
  return readJson(STORE_PRODUCTS_FILE, defaultStoreProducts()).map((product, index) => ({
    id: product.id || makeId("prd"),
    slug: product.slug || slugify(product.name || `product-${index + 1}`),
    category: product.category || "other-items",
    name: product.name || `Product ${index + 1}`,
    badge: product.badge || "Store Item",
    subtitle: product.subtitle || "",
    tierLabel: product.tierLabel || "",
    priceBdt: Number(product.priceBdt || 0),
    compareAtBdt: Number(product.compareAtBdt || 0),
    status: product.status || "draft",
    description: product.description || "",
    deliveryType: product.deliveryType || "manual",
    deliveryEstimate: product.deliveryEstimate || "Staff-reviewed delivery",
    image: product.image || "/assets/images/sincity-logo.png",
    highlights: Array.isArray(product.highlights) ? product.highlights.filter(Boolean).slice(0, 4) : [],
    details: Array.isArray(product.details) ? product.details.filter(Boolean).slice(0, 8) : [],
    stockMode: normalizeStockMode(product.stockMode),
    stockQuantity: normalizeStockQuantity(product.stockQuantity),
    sortOrder: Number(product.sortOrder ?? index + 1),
    visible: product.visible !== false,
    featured: product.featured === true,
    createdAt: product.createdAt || nowIso(),
    updatedAt: product.updatedAt || product.createdAt || nowIso()
  }));
}

function saveStoreProducts(products) {
  writeJson(STORE_PRODUCTS_FILE, products);
}

function getStoreOrders() {
  return readJson(STORE_ORDERS_FILE, []).map((order) => ({
    paymentMethod: "bkash",
    status: "pending_review",
    staffNote: "",
    productSnapshot: null,
    supportTicketId: "",
    inventoryReserved: false,
    pendingReviewAt: order.createdAt || nowIso(),
    paidAt: "",
    queuedDeliveryAt: "",
    deliveredAt: "",
    failedAt: "",
    refundedAt: "",
    ...order,
    createdAt: order.createdAt || nowIso(),
    updatedAt: order.updatedAt || order.createdAt || nowIso()
  }));
}

function saveStoreOrders(orders) {
  writeJson(STORE_ORDERS_FILE, orders);
}

function getAuditLog() {
  return readJson(AUDIT_FILE, []);
}

function saveAuditLog(entries) {
  writeJson(AUDIT_FILE, entries);
}

function appendAuditEntry(entry) {
  const entries = getAuditLog();
  entries.push({
    id: makeId("audit"),
    createdAt: nowIso(),
    ...entry
  });
  saveAuditLog(entries);
}

function getRuntime() {
  const defaults = {
    siteName: "Sincity",
    tagline: "FiveM Roleplay City",
    discordInvite: "https://discord.gg/sincitybd",
    storeBkashNumber: "",
    storeNagadNumber: "",
    storePaymentInstructions: "Pay using the selected wallet, submit the exact transaction ID, and wait for staff confirmation before expecting delivery.",
    homeHighlights: [
      "Structured Intake|Whitelist, factions, and support all run through one connected city workflow.",
      "Active Support|Staff review, ticket replies, and follow-up systems are built directly into the platform.",
      "Premium Identity|The city, admin tools, and player dashboard all share one polished visual language."
    ],
    storePolicies: [
      "Manual Review|All store payments are reviewed by staff before delivery.",
      "Delivery Flow|Orders move from payment review to paid, queued, and delivered.",
      "Support Route|If anything goes wrong, citizens can open a support ticket from their profile."
    ],
    heroNotices: [
      "Whitelist, support, and store purchases now flow through one connected city system.",
      "Citizens can track approvals, tickets, and deliveries from the same dashboard."
    ],
    featuredDepartments: ["lspd", "criminal", "ems"],
    featuredStoreProductIds: ["membership-citizen-plus", "edm-r35-shadowline"],
    teamProfiles: {},
    news: [
      {
        id: "news_live_discord",
        title: "Discord Is Live",
        date: "Now",
        summary: "The main Sincity community hub is open at discord.gg/sincitybd."
      },
      {
        id: "news_live_apps",
        title: "LSPD and Org Forms Open",
        date: "Now",
        summary: "Police applications and criminal organization forms are both live and linked directly on the site."
      },
      {
        id: "news_coming_departments",
        title: "EMS and Mechanic Forms Soon",
        date: "Soon",
        summary: "More department applications are planned within the next few days."
      }
    ],
    maintenance: false,
    registrationOpen: true
  };
  const saved = readJson(RUNTIME_FILE, null);
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
    return defaults;
  }
  return {
    ...defaults,
    ...saved,
    homeHighlights: Array.isArray(saved.homeHighlights) ? saved.homeHighlights : defaults.homeHighlights,
    storePolicies: Array.isArray(saved.storePolicies) ? saved.storePolicies : defaults.storePolicies,
    heroNotices: Array.isArray(saved.heroNotices) ? saved.heroNotices : defaults.heroNotices,
    featuredDepartments: Array.isArray(saved.featuredDepartments) ? saved.featuredDepartments : defaults.featuredDepartments,
    featuredStoreProductIds: Array.isArray(saved.featuredStoreProductIds) ? saved.featuredStoreProductIds : defaults.featuredStoreProductIds,
    teamProfiles: saved.teamProfiles && typeof saved.teamProfiles === "object" && !Array.isArray(saved.teamProfiles) ? saved.teamProfiles : defaults.teamProfiles,
    news: Array.isArray(saved.news) ? saved.news : defaults.news
  };
}

function saveRuntime(runtime) {
  writeJson(RUNTIME_FILE, runtime);
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    discordId: user.discordId,
    discordUsername: user.discordUsername,
    displayName: user.displayName,
    avatar: user.avatar,
    bio: user.bio || "",
    steamHex: user.steamHex || "",
    role: user.role || "user",
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastWhitelistStatus: user.lastWhitelistStatus || "none",
    lastWhitelistApplicationId: user.lastWhitelistApplicationId || ""
  };
}

function publicStoreProduct(product) {
  return {
    id: product.id,
    slug: product.slug,
    category: product.category,
    name: product.name,
    badge: product.badge,
    subtitle: product.subtitle || "",
    tierLabel: product.tierLabel || "",
    priceBdt: Number(product.priceBdt || 0),
    compareAtBdt: Number(product.compareAtBdt || 0),
    status: product.status,
    description: product.description,
    deliveryType: product.deliveryType,
    deliveryEstimate: product.deliveryEstimate || "Staff-reviewed delivery",
    image: product.image || "/assets/images/sincity-logo.png",
    highlights: Array.isArray(product.highlights) ? product.highlights.slice(0, 4) : [],
    details: Array.isArray(product.details) ? product.details.slice(0, 8) : [],
    stockMode: normalizeStockMode(product.stockMode),
    stockQuantity: getProductRemainingStock(product),
    inStock: isProductInStock(product),
    stockLabel: getProductStockLabel(product),
    stockLevel: getProductStockLevel(product),
    sortOrder: Number(product.sortOrder || 0),
    visible: product.visible !== false,
    featured: product.featured === true,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt
  };
}

function publicStoreOrder(order) {
  const timeline = [
    { key: "pending_review", label: "Pending Review", at: order.pendingReviewAt || order.createdAt || "" },
    { key: "paid", label: "Paid", at: order.paidAt || "" },
    { key: "queued_delivery", label: "Queued Delivery", at: order.queuedDeliveryAt || "" },
    { key: "delivered", label: "Delivered", at: order.deliveredAt || "" }
  ];
  return {
    id: order.id,
    userId: order.userId,
    discordId: order.discordId,
    discordUsername: order.discordUsername,
    displayName: order.displayName,
    productId: order.productId,
    productName: order.productName,
    productCategory: order.productCategory,
    amountBdt: Number(order.amountBdt || 0),
    paymentMethod: order.paymentMethod,
    transactionId: order.transactionId,
    note: order.note || "",
    status: order.status,
    staffNote: order.staffNote || "",
    productSnapshot: order.productSnapshot || null,
    supportTicketId: order.supportTicketId || "",
    inventoryReserved: order.inventoryReserved === true,
    pendingReviewAt: order.pendingReviewAt || order.createdAt || "",
    paidAt: order.paidAt || "",
    queuedDeliveryAt: order.queuedDeliveryAt || "",
    deliveredAt: order.deliveredAt || "",
    failedAt: order.failedAt || "",
    refundedAt: order.refundedAt || "",
    timeline,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}

function applyStoreOrderStatusChange(order, status, staffNote) {
  const products = getStoreProducts();
  const product = products.find((entry) => entry.id === order.productId);
  const previousStatus = order.status || "pending_review";
  const shouldReleaseInventory = ["failed", "refunded"].includes(status) && order.inventoryReserved === true;
  const shouldReReserveInventory = ["pending_review", "paid", "queued_delivery", "delivered"].includes(status)
    && ["failed", "refunded"].includes(previousStatus)
    && order.inventoryReserved !== true;

  if (shouldReReserveInventory) {
    if (!product || !isProductInStock(product)) {
      throw new Error("Cannot move this order back into the active flow because the product has no stock left.");
    }
    if (hasLimitedStock(product)) {
      product.stockQuantity = Math.max(0, normalizeStockQuantity(product.stockQuantity) - 1);
      if (product.stockQuantity === 0 && product.status === "active") {
        product.status = "sold_out";
      }
      product.updatedAt = nowIso();
      order.inventoryReserved = true;
    }
  }

  if (shouldReleaseInventory && product && hasLimitedStock(product)) {
    product.stockQuantity = normalizeStockQuantity(product.stockQuantity) + 1;
    if (product.status === "sold_out") {
      product.status = "active";
    }
    product.updatedAt = nowIso();
    order.inventoryReserved = false;
  }

  order.status = status;
  order.staffNote = staffNote;
  order.updatedAt = nowIso();
  if (status === "pending_review" && !order.pendingReviewAt) order.pendingReviewAt = order.updatedAt;
  if (status === "paid" && !order.paidAt) order.paidAt = order.updatedAt;
  if (status === "queued_delivery" && !order.queuedDeliveryAt) order.queuedDeliveryAt = order.updatedAt;
  if (status === "delivered" && !order.deliveredAt) order.deliveredAt = order.updatedAt;
  if (status === "failed" && !order.failedAt) order.failedAt = order.updatedAt;
  if (status === "refunded" && !order.refundedAt) order.refundedAt = order.updatedAt;
  if (product) {
    order.productSnapshot = publicStoreProduct(product);
    saveStoreProducts(products);
  }
}

function getTicketWorkflowState(report) {
  if ((report.status || "open") === "closed") {
    return "closed";
  }
  const replies = Array.isArray(report.replies) ? report.replies : [];
  const lastReply = replies.length ? replies[replies.length - 1] : null;
  if (!lastReply) {
    return "waiting_on_staff";
  }
  return lastReply.authorRole === "staff" ? "waiting_on_citizen" : "waiting_on_staff";
}

function publicApplication(application, options = {}) {
  const includeInternal = Boolean(options.includeInternal);
  return {
    id: application.id,
    userId: application.userId,
    discordId: application.discordId,
    discordName: application.discordName,
    discordUsername: application.discordUsername,
    legalName: application.legalName,
    age: application.age,
    steamHex: application.steamHex,
    playstyle: application.playstyle,
    experienceLevel: application.experienceLevel || application.experience || "",
    availability: application.availability,
    rulesAccepted: application.rulesAccepted === true,
    attachmentUrl: application.attachmentUrl || "",
    attachmentName: application.attachmentName || "",
    status: application.status || "pending",
    feedback: application.feedback || "",
    reviewedAt: application.reviewedAt || "",
    reviewedBy: application.reviewedBy || "",
    createdAt: application.createdAt,
    updatedAt: application.updatedAt || application.createdAt,
    internalNotes: includeInternal
      ? (Array.isArray(application.internalNotes) ? application.internalNotes : []).map((note) => ({
          id: note.id,
          authorName: note.authorName,
          message: note.message,
          createdAt: note.createdAt
        }))
      : []
  };
}

function publicReport(report) {
  const hasUnreadStaffReply = Boolean(
    report.lastStaffReplyAt &&
    (!report.lastCitizenSeenAt || new Date(report.lastStaffReplyAt).getTime() > new Date(report.lastCitizenSeenAt).getTime())
  );
  const firstStaffReply = (report.replies || []).find((reply) => reply.authorRole === "staff");
  const workflowState = getTicketWorkflowState(report);
  return {
    id: report.id,
    userId: report.userId,
    discordId: report.discordId,
    discordUsername: report.discordUsername,
    displayName: report.displayName,
    type: report.type,
    ticketKind: report.ticketKind || "",
    orderId: report.orderId || "",
    subject: report.subject,
    message: report.message,
    referenceLinks: Array.isArray(report.referenceLinks) ? report.referenceLinks.slice(0, 5) : [],
    attachmentUrl: report.attachmentUrl || "",
    attachmentName: report.attachmentName || "",
    priority: report.priority || "normal",
    status: report.status || "open",
    workflowState,
    assignedStaffId: report.assignedStaffId || "",
    assignedStaffName: report.assignedStaffName || "",
    createdAt: report.createdAt,
    updatedAt: report.updatedAt || report.createdAt,
    lastStaffReplyAt: report.lastStaffReplyAt || "",
    lastCitizenSeenAt: report.lastCitizenSeenAt || "",
    firstStaffReplyAt: firstStaffReply?.createdAt || "",
    hasUnreadStaffReply,
    replies: (report.replies || []).map((reply) => ({
      id: reply.id,
      authorRole: reply.authorRole,
      authorName: reply.authorName,
      message: reply.message,
      createdAt: reply.createdAt
    })),
    staffNotes: (report.staffNotes || []).map((note) => ({
      id: note.id,
      authorName: note.authorName,
      message: note.message,
      createdAt: note.createdAt
    }))
  };
}

function createPurchaseSupportTicket(user, order) {
  const createdAt = nowIso();
  return {
    id: makeId("rpt"),
    userId: user.id,
    discordId: user.discordId,
    discordUsername: user.discordUsername,
    displayName: user.displayName,
    type: "purchase",
    ticketKind: "store_order",
    orderId: order.id,
    subject: `Purchase Ticket: ${order.productName}`,
    message: `Automatic purchase ticket created for ${order.productName}. Payment method: ${order.paymentMethod}. Transaction ID: ${order.transactionId}.${order.note ? ` Citizen note: ${order.note}` : ""}`,
    referenceLinks: [],
    attachmentUrl: "",
    attachmentName: "",
    priority: "normal",
    status: "open",
    replies: [],
    staffNotes: [],
    assignedStaffId: "",
    assignedStaffName: "",
    lastStaffReplyAt: "",
    lastCitizenSeenAt: createdAt,
    createdAt,
    updatedAt: createdAt
  };
}

function findUserById(id) {
  return getUsers().find((user) => user.id === id) || null;
}

function upsertUserFromDiscord(profile) {
  const users = getUsers();
  const avatar = profile.avatar
    ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=256`
    : "";
  const existing = users.find((user) => user.discordId === profile.id);
  const role = ADMIN_IDS.has(profile.id)
    ? "admin"
    : MOD_IDS.has(profile.id)
      ? "mod"
      : existing?.role || "user";

  if (existing) {
    existing.discordUsername = profile.username ? `${profile.username}${profile.discriminator && profile.discriminator !== "0" ? `#${profile.discriminator}` : ""}` : existing.discordUsername;
    existing.displayName = profile.global_name || profile.username || existing.displayName;
    existing.avatar = avatar || existing.avatar;
    existing.email = profile.email || existing.email || "";
    existing.role = role;
    existing.updatedAt = nowIso();
    saveUsers(users);
    return existing;
  }

  const user = {
    id: makeId("usr"),
    discordId: profile.id,
    discordUsername: profile.username ? `${profile.username}${profile.discriminator && profile.discriminator !== "0" ? `#${profile.discriminator}` : ""}` : "Unknown",
    displayName: profile.global_name || profile.username || "Citizen",
    avatar,
    email: profile.email || "",
    bio: "",
    steamHex: "",
    role,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    lastWhitelistStatus: "none",
    lastWhitelistApplicationId: ""
  };
  users.push(user);
  saveUsers(users);
  return user;
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ ok: false, authenticated: false, error: "Authentication required." });
  }
  next();
}

function requireStaff(req, res, next) {
  if (!req.user || !["admin", "mod"].includes(req.user.role)) {
    return res.status(403).json({ ok: false, error: "Staff access required." });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ ok: false, error: "Admin access required." });
  }
  next();
}

const storage = multer.diskStorage({
  destination: (_, __, callback) => callback(null, UPLOAD_DIR),
  filename: (req, file, callback) => {
    const ext = path.extname(file.originalname || "").toLowerCase() || ".png";
    callback(null, `${req.user.id}-${Date.now()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }
});

const botToken = process.env.DISCORD_BOT_TOKEN;
const discordBot = botToken
  ? new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.DirectMessages
      ]
    })
  : null;

if (discordBot) {
  discordBot.login(botToken).catch((error) => {
    console.error("Discord bot login failed:", error.message);
  });
}

async function sendDiscordNotification(application, action, reviewer) {
  if (!discordBot) return;
  try {
    const channelId =
      action === "submitted"
        ? process.env.DISCORD_STAFF_CHANNEL_ID || process.env.DISCORD_LOG_CHANNEL_ID
        : process.env.DISCORD_LOG_CHANNEL_ID || process.env.DISCORD_STAFF_CHANNEL_ID;
    if (!channelId) return;
    const channel = await discordBot.channels.fetch(channelId);
    if (!channel || !channel.isTextBased()) return;
    const actionLabel =
      action === "submitted"
        ? "Whitelist Application Received"
        : action === "approved"
          ? "Whitelist Application Approved"
          : action === "denied"
            ? "Whitelist Application Denied"
            : "Whitelist Application Needs Changes";
    const statusLabel =
      action === "submitted"
        ? "PENDING"
        : action === "approved"
          ? "APPROVED"
          : action === "denied"
            ? "DENIED"
            : "CHANGES REQUESTED";
    const accentColor =
      action === "approved" ? 0x57f287 : action === "denied" ? 0xed4245 : action === "submitted" ? 0x5865f2 : 0xfee75c;
    const embed = new EmbedBuilder()
      .setColor(accentColor)
      .setAuthor({ name: "Sincity Mainframe" })
      .setTitle(
        `${action === "approved" ? "✅" : action === "denied" ? "❌" : action === "submitted" ? "📨" : "🛠️"} ${actionLabel}`
      )
      .setDescription(
        action === "submitted"
          ? `Citizen ${application.discordName} has submitted a new whitelist application for staff review.`
          : action === "approved"
            ? `Citizen ${application.discordName} has been approved.`
            : action === "denied"
              ? `Citizen ${application.discordName} has been denied.`
              : `Citizen ${application.discordName} needs to update the application.`
      )
      .addFields(
        { name: "Applicant", value: trimEmbedValue(`${application.discordName} (${application.discordId})`, "Not available") },
        { name: "Discord User ID", value: trimEmbedValue(application.discordId, "Not available"), inline: true },
        { name: "Discord Username", value: trimEmbedValue(application.discordUsername, "Not available") },
        { name: "Application ID", value: trimEmbedValue(application.id, "Not available") },
        { name: "Discord Citizen", value: trimEmbedValue(application.discordUsername || application.discordName, "Not available"), inline: true },
        { name: "Status", value: statusLabel, inline: true },
        { name: "Steam Hex", value: trimEmbedValue(application.steamHex) },
        { name: "Experience", value: trimEmbedValue(application.experienceLevel || application.experience || "Not provided") },
        { name: "Playstyle", value: trimEmbedValue(application.playstyle) },
        { name: "Profile", value: trimEmbedValue(getAppUrl("/pages/profile.html")) }
      );

    if (action === "submitted") {
      embed.addFields(
        { name: "Availability", value: trimEmbedValue(application.availability) },
        { name: "Rules Accepted", value: application.rulesAccepted ? "Yes" : "No" }
      );
      if (application.attachmentUrl) {
        const attachmentUrl = getAbsoluteAssetUrl(application.attachmentUrl);
        embed.addFields({ name: "Attachment", value: trimEmbedValue(attachmentUrl) });
        if (attachmentUrl) {
          embed.setImage(attachmentUrl);
        }
      }
    }

    embed
      .setTimestamp(new Date(application.updatedAt || application.createdAt || Date.now()));

    if (reviewer) {
      embed.addFields({ name: "Reviewed By", value: trimEmbedValue(reviewer.displayName || reviewer.discordUsername || reviewer.discordId, "Not available") });
    }
    if (application.feedback) {
      embed.addFields({ name: "Feedback", value: trimEmbedValue(application.feedback) });
    }

    const mentionTarget = action === "submitted" && process.env.DISCORD_STAFF_ROLE_ID
      ? `<@&${process.env.DISCORD_STAFF_ROLE_ID}>`
      : undefined;
    await channel.send({
      content: mentionTarget,
      embeds: [embed],
      allowedMentions: process.env.DISCORD_STAFF_ROLE_ID ? { roles: [process.env.DISCORD_STAFF_ROLE_ID] } : undefined
    });

    if (application.discordId) {
      const user = await discordBot.users.fetch(application.discordId).catch(() => null);
      if (user) {
        const dmEmbed = new EmbedBuilder()
          .setColor(accentColor)
          .setAuthor({ name: "Sincity Mainframe" })
          .setTitle(
            `${action === "approved" ? "✅" : action === "denied" ? "❌" : "🛠️"} ${actionLabel}`
          )
          .setDescription(
            action === "submitted"
              ? "Your whitelist application has been received. Our staff will review it shortly. Stand by for further instructions."
              : action === "approved"
              ? "Your whitelist application has been approved. Welcome to the city."
              : action === "denied"
                ? "Your whitelist application has been denied. You may re-apply in 24 hours."
                : "Your whitelist application needs changes before it can be approved."
          )
          .addFields(
            { name: "Citizen", value: trimEmbedValue(application.discordName, "Not available"), inline: true },
            { name: "Status", value: statusLabel, inline: true }
          )
          .setTimestamp(new Date(application.updatedAt || application.createdAt || Date.now()));

        if (application.feedback) {
          dmEmbed.addFields({ name: "Staff Feedback", value: trimEmbedValue(application.feedback) });
        }

        await user.send({ embeds: [dmEmbed] }).catch(() => null);
      }
    }
  } catch (error) {
    console.error("Discord notification failed:", error.message);
  }
}

async function sendDiscordReportNotification(report) {
  if (!discordBot) return;
  try {
    const channelId =
      report.type === "feedback"
        ? process.env.DISCORD_FEEDBACK_CHANNEL_ID ||
          process.env.DISCORD_REPORT_CHANNEL_ID ||
          process.env.DISCORD_STAFF_CHANNEL_ID ||
          process.env.DISCORD_LOG_CHANNEL_ID
        :
      process.env.DISCORD_REPORT_CHANNEL_ID ||
      process.env.DISCORD_STAFF_CHANNEL_ID ||
      process.env.DISCORD_LOG_CHANNEL_ID;
    if (!channelId) return;
    const channel = await discordBot.channels.fetch(channelId);
    if (!channel || !channel.isTextBased()) return;
    const isPurchaseTicket = report.type === "purchase" || report.ticketKind === "store_order";
    const embed = new EmbedBuilder()
      .setColor(0xffc857)
      .setTitle(`${report.priority === "urgent" ? "Urgent " : ""}Citizen ${report.type.replaceAll("_", " ")} ticket`)
      .setDescription(
        isPurchaseTicket
          ? `${report.displayName} created or updated an automatic purchase support ticket from the store checkout flow.`
          : `${report.displayName} opened or updated a support ticket from the profile page.`
      )
      .addFields(
        { name: "Ticket ID", value: trimEmbedValue(report.id, "Not available"), inline: true },
        { name: "Priority", value: trimEmbedValue(report.priority || "normal"), inline: true },
        { name: "Citizen", value: trimEmbedValue(`${report.displayName} (${report.discordUsername || report.discordId})`, "Not available") },
        { name: "Discord User ID", value: trimEmbedValue(report.discordId, "Not available") },
        { name: "Report Type", value: trimEmbedValue(report.type.replaceAll("_", " "), "feedback") },
        { name: "Subject", value: trimEmbedValue(report.subject) },
        { name: "Message", value: trimEmbedValue(report.message) },
        { name: "Profile", value: trimEmbedValue(getAppUrl("/pages/profile.html")) }
      )
      .setTimestamp(new Date(report.createdAt));

    if (report.orderId) {
      embed.addFields({
        name: "Order ID",
        value: trimEmbedValue(report.orderId, "Not available"),
        inline: true
      });
    }

    if (Array.isArray(report.referenceLinks) && report.referenceLinks.length) {
      embed.addFields({
        name: "Reference Links",
        value: trimEmbedValue(report.referenceLinks.map((link) => `- ${link}`).join("\n"))
      });
    }
    if (report.attachmentUrl) {
      const attachmentUrl = getAbsoluteAssetUrl(report.attachmentUrl);
      embed.addFields({
        name: "Attachment",
        value: trimEmbedValue(attachmentUrl)
      });
      if (attachmentUrl) {
        embed.setImage(attachmentUrl);
      }
    }

    const mentionTarget = process.env.DISCORD_STAFF_ROLE_ID ? `<@&${process.env.DISCORD_STAFF_ROLE_ID}>` : undefined;
    await channel.send({
      content: mentionTarget,
      embeds: [embed],
      allowedMentions: process.env.DISCORD_STAFF_ROLE_ID ? { roles: [process.env.DISCORD_STAFF_ROLE_ID] } : undefined
    });
  } catch (error) {
    console.error("Discord report notification failed:", error.message);
  }
}

async function sendDiscordTicketReplyNotification(report, reply) {
  if (!discordBot || !report.discordId) return;
  try {
    const user = await discordBot.users.fetch(report.discordId).catch(() => null);
    if (!user) return;
    const embed = new EmbedBuilder()
      .setColor(reply.authorRole === "staff" ? 0x5865f2 : 0xffc857)
      .setAuthor({ name: "Sincity Support Desk" })
      .setTitle("New ticket reply")
      .setDescription(`Your ticket "${report.subject}" has a new reply.`)
      .addFields(
        { name: "Ticket ID", value: trimEmbedValue(report.id), inline: true },
        { name: "Ticket", value: trimEmbedValue(report.subject), inline: true },
        { name: "Status", value: trimEmbedValue((report.status || "open").replaceAll("_", " ")), inline: true },
        { name: "Priority", value: trimEmbedValue(report.priority || "normal"), inline: true },
        { name: "Reply From", value: trimEmbedValue(reply.authorName || "Staff") },
        { name: "Message", value: trimEmbedValue(reply.message) },
        { name: "Dashboard", value: trimEmbedValue(getAppUrl("/pages/profile.html")) }
      )
      .setTimestamp(new Date(reply.createdAt || Date.now()));
    await user.send({ embeds: [embed] }).catch(() => null);
  } catch (error) {
    console.error("Discord ticket reply notification failed:", error.message);
  }
}

async function syncWhitelistRole(discordId, shouldHaveRole) {
  if (!discordBot || !process.env.DISCORD_GUILD_ID || !process.env.DISCORD_WHITELIST_ROLE_ID || !discordId) return;
  try {
    const guild = await discordBot.guilds.fetch(process.env.DISCORD_GUILD_ID);
    const member = await guild.members.fetch(discordId);
    if (!member) return;
    if (shouldHaveRole) {
      await member.roles.add(process.env.DISCORD_WHITELIST_ROLE_ID).catch(() => null);
    } else {
      await member.roles.remove(process.env.DISCORD_WHITELIST_ROLE_ID).catch(() => null);
    }
  } catch (error) {
    console.error("Discord role sync failed:", error.message);
  }
}

async function hydrateDiscordTeamMember(discordId, section) {
  if (!discordId) return null;
  const users = getUsers();
  const runtime = getRuntime();
  const profileOverrides = runtime.teamProfiles?.[discordId] || {};
  const localUser = users.find((user) => user.discordId === discordId);
  let remoteUser = null;
  if (discordBot) {
    remoteUser = await discordBot.users.fetch(discordId).catch(() => null);
  }

  const avatarFromDiscord = remoteUser?.avatar
    ? `https://cdn.discordapp.com/avatars/${remoteUser.id}/${remoteUser.avatar}.png?size=256`
    : "";

  const displayName =
    localUser?.displayName ||
    remoteUser?.globalName ||
    remoteUser?.displayName ||
    remoteUser?.username ||
    discordId;

  const discordUsername =
    localUser?.discordUsername ||
    (remoteUser?.username
      ? `${remoteUser.username}${remoteUser.discriminator && remoteUser.discriminator !== "0" ? `#${remoteUser.discriminator}` : ""}`
      : "");

  return {
    discordId,
    name: profileOverrides.name || displayName,
    displayName: profileOverrides.name || displayName,
    discordUsername,
    avatar: profileOverrides.avatar || localUser?.avatar || avatarFromDiscord || "/assets/images/sincity-logo.png",
    bio: profileOverrides.bio || localUser?.bio || "Linked from the Sincity Discord team roster.",
    role: profileOverrides.role || inferTeamLabel(localUser, section),
    siteRole: localUser?.role || "",
    source: localUser ? "site" : remoteUser ? "discord" : "fallback"
  };
}

async function buildPublicTeamPayload() {
  const adminIds = TEAM_ADMIN_IDS.length ? TEAM_ADMIN_IDS : Array.from(ADMIN_IDS);
  const crewIds = TEAM_CREW_IDS.length ? TEAM_CREW_IDS : Array.from(MOD_IDS);
  const admins = (await Promise.all(adminIds.map((discordId) => hydrateDiscordTeamMember(discordId, "admins")))).filter(Boolean);
  const crew = (await Promise.all(crewIds.map((discordId) => hydrateDiscordTeamMember(discordId, "crew")))).filter(Boolean);
  return { admins, crew };
}

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser((id, done) => done(null, findUserById(id)));

passport.use(
  new DiscordStrategy(
    {
      clientID: process.env.DISCORD_CLIENT_ID || "",
      clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
      callbackURL: process.env.DISCORD_CALLBACK_URL || `${process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`}/auth/discord/callback`,
      scope: ["identify", "email"]
    },
    (_accessToken, _refreshToken, profile, done) => {
      try {
        const user = upsertUserFromDiscord(profile);
        done(null, user);
      } catch (error) {
        done(error);
      }
    }
  )
);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "sincity-dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 1000 * 60 * 60 * 24 * 7
    }
  })
);
app.use(passport.initialize());
app.use(passport.session());

app.get("/auth/discord", (req, res, next) => {
  passport.authenticate("discord", {
    callbackURL: getDiscordCallbackUrl(req)
  })(req, res, next);
});
app.get(
  "/auth/discord/callback",
  (req, res, next) => {
    passport.authenticate("discord", {
      callbackURL: getDiscordCallbackUrl(req),
      failureRedirect: "/pages/login.html?error=discord"
    })(req, res, next);
  },
  (_req, res) => {
    res.redirect("/pages/profile.html");
  }
);
app.get("/auth/logout", (req, res, next) => {
  req.logout((error) => {
    if (error) return next(error);
    req.session.destroy(() => {
      res.redirect("/pages/login.html");
    });
  });
});

app.get("/api/bootstrap", async (req, res) => {
  res.json({
    ok: true,
    runtime: getRuntime(),
    user: publicUser(req.user),
    team: await buildPublicTeamPayload()
  });
});

app.get("/api/team", async (_req, res) => {
  res.json({
    ok: true,
    team: await buildPublicTeamPayload()
  });
});

app.get("/api/news", (_req, res) => {
  const runtime = getRuntime();
  const news = Array.isArray(runtime.news) ? runtime.news : [];
  res.json({ ok: true, news });
});

app.get("/api/store/products", (_req, res) => {
  const products = getStoreProducts()
    .filter((product) => product.visible !== false && ["active", "sold_out"].includes(product.status))
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((product) => publicStoreProduct(product));
  const runtime = getRuntime();
  res.json({
    ok: true,
    products,
    payment: {
      bkashNumber: runtime.storeBkashNumber || "",
      nagadNumber: runtime.storeNagadNumber || "",
      instructions: runtime.storePaymentInstructions || ""
    }
  });
});

app.get("/api/me", (req, res) => {
  res.json({
    ok: true,
    authenticated: Boolean(req.user),
    user: publicUser(req.user)
  });
});

app.put("/api/me", requireAuth, (req, res) => {
  const users = getUsers();
  const user = users.find((entry) => entry.id === req.user.id);
  if (!user) {
    return res.status(404).json({ ok: false, error: "User not found." });
  }

  const displayName = String(req.body.displayName || "").trim();
  const bio = String(req.body.bio || "").trim();
  const steamHex = String(req.body.steamHex || "").trim();

  if (displayName) {
    user.displayName = displayName.slice(0, 60);
  }
  user.bio = bio.slice(0, 500);

  if (steamHex) {
    if (!isValidSteamHex(steamHex)) {
      return res.status(400).json({ ok: false, error: "Steam hex must look like steam:110000112345678." });
    }
    user.steamHex = normalizeSteamHex(steamHex);
  } else {
    user.steamHex = "";
  }

  user.updatedAt = nowIso();
  saveUsers(users);
  req.login(user, (error) => {
    if (error) {
      return res.status(500).json({ ok: false, error: "Session refresh failed." });
    }
    res.json({ ok: true, user: publicUser(user) });
  });
});

app.post("/api/me/avatar", requireAuth, upload.single("avatar"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: "No file uploaded." });
  }
  const users = getUsers();
  const user = users.find((entry) => entry.id === req.user.id);
  if (!user) {
    return res.status(404).json({ ok: false, error: "User not found." });
  }
  user.avatar = `/backend/uploads/${req.file.filename}`;
  user.updatedAt = nowIso();
  saveUsers(users);
  req.login(user, (error) => {
    if (error) {
      return res.status(500).json({ ok: false, error: "Session refresh failed." });
    }
    res.json({ ok: true, avatar: user.avatar, user: publicUser(user) });
  });
});

app.get("/api/whitelist", requireAuth, (req, res) => {
  const applications = getApplications()
    .filter((application) => application.userId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ ok: true, applications: applications.map((application) => publicApplication(application)) });
});

app.post("/api/whitelist", requireAuth, upload.single("attachment"), async (req, res) => {
  const payload = {
    legalName: String(req.body.legalName || "").trim(),
    age: String(req.body.age || "").trim(),
    steamHex: normalizeSteamHex(req.body.steamHex || ""),
    playstyle: String(req.body.playstyle || "").trim(),
    experienceLevel: String(req.body.experienceLevel || req.body.experience || "").trim().toLowerCase(),
    availability: String(req.body.availability || "").trim(),
    rulesAccepted: String(req.body.rulesAccepted || "").trim().toLowerCase() === "yes" || req.body.rulesAccepted === true || req.body.rulesAccepted === "on"
  };

  if (!payload.legalName || !payload.age || !payload.playstyle || !payload.experienceLevel || !payload.availability) {
    return res.status(400).json({ ok: false, error: "Please complete every whitelist field." });
  }
  if (!["new", "some", "experienced", "veteran"].includes(payload.experienceLevel)) {
    return res.status(400).json({ ok: false, error: "Please choose a valid roleplay experience level." });
  }
  if (!payload.rulesAccepted) {
    return res.status(400).json({ ok: false, error: "You must confirm that you have read and will follow the rules." });
  }
  if (req.file && !String(req.file.mimetype || "").startsWith("image/")) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ ok: false, error: "Whitelist attachments must be image files." });
  }
  if (!isValidSteamHex(payload.steamHex)) {
    return res.status(400).json({ ok: false, error: "Steam hex must look like steam:110000112345678." });
  }

  const applications = getApplications();
  const users = getUsers();
  const user = users.find((entry) => entry.id === req.user.id);
  if (!user) {
    return res.status(404).json({ ok: false, error: "User not found." });
  }

  const existingPending = applications.find((application) => application.userId === user.id && ["pending", "changes_requested"].includes(application.status));
  const application = existingPending || {
    id: makeId("app"),
    userId: user.id,
    discordId: user.discordId,
    internalNotes: [],
    createdAt: nowIso()
  };

  Object.assign(application, payload, {
    discordName: user.displayName,
    discordUsername: user.discordUsername,
    attachmentUrl: req.file ? `/backend/uploads/${req.file.filename}` : application.attachmentUrl || "",
    attachmentName: req.file?.originalname ? String(req.file.originalname).slice(0, 180) : application.attachmentName || "",
    status: "pending",
    feedback: "",
    reviewedAt: "",
    reviewedBy: "",
    internalNotes: Array.isArray(application.internalNotes) ? application.internalNotes : [],
    updatedAt: nowIso()
  });

  if (!existingPending) {
    applications.push(application);
  }

  user.steamHex = payload.steamHex;
  user.lastWhitelistStatus = "pending";
  user.lastWhitelistApplicationId = application.id;
  user.updatedAt = nowIso();

  saveApplications(applications);
  saveUsers(users);
  appendAuditEntry({
    category: "whitelist_submit",
    actorId: user.id,
    actorName: user.displayName || user.discordUsername || "Citizen",
    targetId: application.id,
    targetLabel: application.legalName,
    message: "Whitelist application submitted."
  });
  await sendDiscordNotification(application, "submitted");

  req.login(user, (error) => {
    if (error) {
      return res.status(500).json({ ok: false, error: "Session refresh failed." });
    }
    res.json({ ok: true, application: publicApplication(application), user: publicUser(user) });
  });
});

app.post("/api/reports", requireAuth, upload.single("attachment"), async (req, res) => {
  const type = String(req.body.type || "").trim().toLowerCase() || "feedback";
  const priority = String(req.body.priority || "").trim().toLowerCase() || "normal";
  const subject = String(req.body.subject || "").trim();
  const message = String(req.body.message || "").trim();
  const referenceLinks = parseReferenceLinks(req.body.referenceLinks || req.body.links || "");
  if (!subject || !message) {
    return res.status(400).json({ ok: false, error: "Please add both a subject and message." });
  }
  if (req.file && !String(req.file.mimetype || "").startsWith("image/")) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ ok: false, error: "Attachments must be image files." });
  }
  const validTypes = new Set(["feedback", "bug_report", "staff_report", "other"]);
  const validPriorities = new Set(["low", "normal", "high", "urgent"]);
  const reports = getReports();
  const createdAt = nowIso();
  const report = {
    id: makeId("rpt"),
    userId: req.user.id,
    discordId: req.user.discordId,
    discordUsername: req.user.discordUsername,
    displayName: req.user.displayName,
    type: validTypes.has(type) ? type : "feedback",
    subject: subject.slice(0, 120),
    message: message.slice(0, 2000),
    referenceLinks,
    attachmentUrl: req.file ? `/backend/uploads/${req.file.filename}` : "",
    attachmentName: req.file?.originalname ? String(req.file.originalname).slice(0, 180) : "",
    priority: validPriorities.has(priority) ? priority : "normal",
    status: "open",
    replies: [],
    lastStaffReplyAt: "",
    lastCitizenSeenAt: createdAt,
    createdAt,
    updatedAt: createdAt
  };
  reports.push(report);
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_create",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Citizen",
    targetId: report.id,
    targetLabel: report.subject,
    message: `Support ticket created (${report.type}, priority ${report.priority})${report.attachmentUrl ? " with image attachment" : ""}${referenceLinks.length ? " and links" : ""}.`
  });
  await sendDiscordReportNotification(report);
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/store/orders", requireAuth, (req, res) => {
  const productId = String(req.body.productId || "").trim();
  const paymentMethod = String(req.body.paymentMethod || "").trim().toLowerCase();
  const transactionId = String(req.body.transactionId || "").trim();
  const note = String(req.body.note || "").trim().slice(0, 500);
  if (!productId || !transactionId) {
    return res.status(400).json({ ok: false, error: "Product and transaction ID are required." });
  }
  if (!["bkash", "nagad"].includes(paymentMethod)) {
    return res.status(400).json({ ok: false, error: "Please choose bKash or Nagad." });
  }

  const products = getStoreProducts();
  const product = products.find((entry) => entry.id === productId && entry.visible !== false && entry.status === "active");
  if (!product) {
    return res.status(404).json({ ok: false, error: "Store product not found." });
  }
  if (!isProductInStock(product)) {
    return res.status(400).json({ ok: false, error: "This item is out of stock right now." });
  }

  const orders = getStoreOrders();
  const stockReserved = hasLimitedStock(product);
  if (stockReserved) {
    product.stockQuantity = Math.max(0, normalizeStockQuantity(product.stockQuantity) - 1);
    product.updatedAt = nowIso();
    if (product.stockQuantity === 0 && product.status === "active") {
      product.status = "sold_out";
    }
    saveStoreProducts(products);
  }
  const order = {
    id: makeId("ord"),
    userId: req.user.id,
    discordId: req.user.discordId,
    discordUsername: req.user.discordUsername,
    displayName: req.user.displayName,
    productId: product.id,
    productName: product.name,
    productCategory: product.category,
    amountBdt: Number(product.priceBdt || 0),
    paymentMethod,
    transactionId: transactionId.slice(0, 120),
    note,
    status: "pending_review",
    staffNote: "",
    productSnapshot: publicStoreProduct(product),
    supportTicketId: "",
    inventoryReserved: stockReserved,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    pendingReviewAt: nowIso(),
    paidAt: "",
    queuedDeliveryAt: "",
    deliveredAt: "",
    failedAt: "",
    refundedAt: ""
  };
  const reports = getReports();
  const purchaseTicket = createPurchaseSupportTicket(req.user, order);
  reports.push(purchaseTicket);
  saveReports(reports);
  order.supportTicketId = purchaseTicket.id;
  orders.push(order);
  saveStoreOrders(orders);
  appendAuditEntry({
    category: "store_order_create",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Citizen",
    targetId: order.id,
    targetLabel: order.productName,
    message: `Store order created via ${paymentMethod} for ${order.productName}.${stockReserved ? ` Stock reserved automatically (${getProductStockLabel(product)} remaining).` : ""}`
  });
  appendAuditEntry({
    category: "ticket_create",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Citizen",
    targetId: purchaseTicket.id,
    targetLabel: purchaseTicket.subject,
    message: `Automatic purchase ticket created for store order ${order.id}.`
  });
  sendDiscordReportNotification(purchaseTicket).catch(() => null);
  res.json({ ok: true, order: publicStoreOrder(order), ticket: publicReport(purchaseTicket) });
});

app.get("/api/store/orders", requireAuth, (req, res) => {
  const orders = getStoreOrders()
    .filter((order) => order.userId === req.user.id)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map((order) => publicStoreOrder(order));
  res.json({ ok: true, orders });
});

app.get("/api/reports", requireAuth, (req, res) => {
  const reports = getReports()
    .filter((report) => report.userId === req.user.id)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map((report) => publicReport(report));
  res.json({ ok: true, reports });
});

app.post("/api/reports/:id/reply", requireAuth, async (req, res) => {
  const message = String(req.body.message || "").trim();
  if (!message) {
    return res.status(400).json({ ok: false, error: "Reply message is required." });
  }
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id && entry.userId === req.user.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  const reply = {
    id: makeId("rpl"),
    authorRole: "citizen",
    authorName: req.user.displayName || req.user.discordUsername || "Citizen",
    message: message.slice(0, 2000),
    createdAt: nowIso()
  };
  report.replies = Array.isArray(report.replies) ? report.replies : [];
  report.replies.push(reply);
  report.status = "open";
  report.lastCitizenSeenAt = reply.createdAt;
  report.updatedAt = nowIso();
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_reply",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Citizen",
    targetId: report.id,
    targetLabel: report.subject,
    message: "Citizen replied to support ticket."
  });
  await sendDiscordReportNotification({
    ...report,
    subject: `[Citizen Reply] ${report.subject}`,
    message: reply.message,
    attachmentUrl: "",
    attachmentName: "",
    referenceLinks: []
  });
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/reports/:id/read", requireAuth, (req, res) => {
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id && entry.userId === req.user.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  report.lastCitizenSeenAt = nowIso();
  report.updatedAt = nowIso();
  saveReports(reports);
  res.json({ ok: true, report: publicReport(report) });
});

app.get("/api/staff/applications", requireStaff, (req, res) => {
  const applications = getApplications().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ ok: true, applications: applications.map((application) => publicApplication(application, { includeInternal: true })) });
});

app.get("/api/admin/overview", requireStaff, (req, res) => {
  const users = getUsers();
  const applications = getApplications();
  const reports = getReports();
  const storeProducts = getStoreProducts();
  const storeOrders = getStoreOrders();
  const unresolvedTickets = reports.filter((report) => (report.status || "open") !== "closed").length;
  const repliedTickets = reports.filter((report) => (report.replies || []).some((reply) => reply.authorRole === "staff"));
  const waitingOnStaff = reports.filter((report) => getTicketWorkflowState(report) === "waiting_on_staff");
  const myTickets = reports.filter((report) => report.assignedStaffId === req.user.id);
  const soldOutProducts = storeProducts.filter((product) => getProductStockLevel(product) === "sold_out").length;
  const lowStockProducts = storeProducts.filter((product) => getProductStockLevel(product) === "low_stock").length;
  const needsRestockProducts = storeProducts.filter((product) => getProductStockLevel(product) === "needs_restock").length;
  const avgResponseHours = repliedTickets.length
    ? repliedTickets.reduce((total, report) => {
        const firstStaffReply = (report.replies || []).find((reply) => reply.authorRole === "staff");
        return total + ((new Date(firstStaffReply.createdAt) - new Date(report.createdAt)) / (1000 * 60 * 60));
      }, 0) / repliedTickets.length
    : 0;
  const oldestWaitingHours = waitingOnStaff.length
    ? Math.max(...waitingOnStaff.map((report) => (Date.now() - new Date(report.updatedAt || report.createdAt).getTime()) / (1000 * 60 * 60)))
    : 0;
  res.json({
    ok: true,
    overview: {
      totalUsers: users.length,
      pendingApplications: applications.filter((application) => application.status === "pending").length,
      approvedApplications: applications.filter((application) => application.status === "approved").length,
      deniedApplications: applications.filter((application) => application.status === "denied").length,
      reports: reports.length,
      staffMembers: users.filter((user) => ["admin", "mod"].includes(user.role)).length,
      unresolvedTickets,
      urgentTickets: reports.filter((report) => report.priority === "urgent" && (report.status || "open") !== "closed").length,
      myTickets: myTickets.length,
      waitingOnStaff: waitingOnStaff.length,
      oldestWaitingHours: Number(oldestWaitingHours.toFixed(1)),
      avgResponseHours: Number(avgResponseHours.toFixed(1)),
      activeStoreProducts: storeProducts.filter((product) => product.visible !== false && product.status === "active").length,
      pendingStoreOrders: storeOrders.filter((order) => order.status === "pending_review").length,
      paidStoreOrders: storeOrders.filter((order) => ["paid", "queued_delivery", "delivered"].includes(order.status)).length,
      soldOutProducts,
      lowStockProducts,
      needsRestockProducts
    }
  });
});

app.get("/api/admin/users", requireStaff, (req, res) => {
  const users = getUsers()
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((user) => publicUser(user));
  res.json({ ok: true, users });
});

app.get("/api/admin/reports", requireStaff, (req, res) => {
  const reports = getReports()
    .slice()
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map((report) => publicReport(report));
  res.json({ ok: true, reports });
});

app.get("/api/admin/store-products", requireStaff, (req, res) => {
  const products = getStoreProducts()
    .slice()
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
    .map((product) => publicStoreProduct(product));
  res.json({ ok: true, products });
});

app.post("/api/admin/store-products", requireAdmin, (req, res) => {
  const products = getStoreProducts();
  const id = String(req.body.id || "").trim();
  const name = String(req.body.name || "").trim().slice(0, 80);
  const category = String(req.body.category || "").trim().toLowerCase();
  const badge = String(req.body.badge || "").trim().slice(0, 40);
  const subtitle = String(req.body.subtitle || "").trim().slice(0, 120);
  const tierLabel = String(req.body.tierLabel || "").trim().slice(0, 40);
  const status = String(req.body.status || "").trim().toLowerCase();
  const description = String(req.body.description || "").trim().slice(0, 400);
  const image = String(req.body.image || "").trim().slice(0, 240);
  const deliveryType = String(req.body.deliveryType || "").trim().toLowerCase() || "manual";
  const deliveryEstimate = String(req.body.deliveryEstimate || "").trim().slice(0, 80) || "Staff-reviewed delivery";
  const highlights = Array.isArray(req.body.highlights)
    ? req.body.highlights
    : String(req.body.highlights || "")
      .split(/\r?\n|,/)
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, 4);
  const details = Array.isArray(req.body.details)
    ? req.body.details
    : String(req.body.details || "")
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean)
      .slice(0, 8);
  const priceBdt = Number(req.body.priceBdt || 0);
  const compareAtBdt = Number(req.body.compareAtBdt || 0);
  const stockMode = normalizeStockMode(req.body.stockMode);
  const stockQuantity = normalizeStockQuantity(req.body.stockQuantity);
  const sortOrder = Number(req.body.sortOrder || products.length + 1);
  const visible = req.body.visible !== false && req.body.visible !== "false";
  const featured = req.body.featured === true || req.body.featured === "true" || req.body.featured === "on";

  if (!name || !["memberships", "edm-cars", "supporter-packs", "other-items"].includes(category)) {
    return res.status(400).json({ ok: false, error: "Valid store product name and category are required." });
  }
  if (!["active", "draft", "sold_out", "hidden"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid product status." });
  }

  const existing = products.find((product) => product.id === id);
  const product = existing || {
    id: id || makeId("prd"),
    createdAt: nowIso()
  };
  Object.assign(product, {
    slug: slugify(req.body.slug || name),
    category,
    name,
    badge: badge || "Store Item",
    subtitle,
    tierLabel,
    priceBdt: Number.isFinite(priceBdt) ? priceBdt : 0,
    compareAtBdt: Number.isFinite(compareAtBdt) ? compareAtBdt : 0,
    status,
    description,
    deliveryType,
    deliveryEstimate,
    image: image || "/assets/images/sincity-logo.png",
    highlights,
    details,
    stockMode,
    stockQuantity,
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : products.length + 1,
    visible: visible && status !== "hidden",
    featured,
    updatedAt: nowIso()
  });
  if (!existing) {
    products.push(product);
  }
  saveStoreProducts(products);
  appendAuditEntry({
    category: existing ? "store_product_update" : "store_product_create",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: product.id,
    targetLabel: product.name,
    message: existing ? "Store product updated." : "Store product created."
  });
  res.json({ ok: true, product: publicStoreProduct(product), products: products.map(publicStoreProduct) });
});

app.delete("/api/admin/store-products/:id", requireAdmin, (req, res) => {
  const products = getStoreProducts();
  const product = products.find((entry) => entry.id === req.params.id);
  if (!product) {
    return res.status(404).json({ ok: false, error: "Store product not found." });
  }
  const remaining = products.filter((entry) => entry.id !== req.params.id);
  saveStoreProducts(remaining);
  appendAuditEntry({
    category: "store_product_delete",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: product.id,
    targetLabel: product.name,
    message: "Store product deleted."
  });
  res.json({ ok: true, products: remaining.map(publicStoreProduct) });
});

app.get("/api/admin/store-orders", requireStaff, (req, res) => {
  const orders = getStoreOrders()
    .slice()
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .map((order) => publicStoreOrder(order));
  res.json({ ok: true, orders });
});

app.post("/api/admin/store-orders/:id/status", requireStaff, (req, res) => {
  const status = String(req.body.status || "").trim().toLowerCase();
  const staffNote = String(req.body.staffNote || "").trim().slice(0, 500);
  if (!["pending_review", "paid", "queued_delivery", "failed", "delivered", "refunded"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid order status." });
  }
  const orders = getStoreOrders();
  const order = orders.find((entry) => entry.id === req.params.id);
  if (!order) {
    return res.status(404).json({ ok: false, error: "Store order not found." });
  }
  try {
    applyStoreOrderStatusChange(order, status, staffNote);
  } catch (error) {
    return res.status(400).json({ ok: false, error: error.message || "Unable to update order status." });
  }
  saveStoreOrders(orders);
  appendAuditEntry({
    category: "store_order_status",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: order.id,
    targetLabel: order.productName,
    message: `Store order moved to ${status}.`
  });
  res.json({ ok: true, order: publicStoreOrder(order) });
});

app.post("/api/admin/reports/:id/assign", requireStaff, (req, res) => {
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  report.assignedStaffId = req.user.id;
  report.assignedStaffName = req.user.displayName || req.user.discordUsername || "Staff";
  report.updatedAt = nowIso();
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_assignment",
    actorId: req.user.id,
    actorName: report.assignedStaffName,
    targetId: report.id,
    targetLabel: report.subject,
    message: `Ticket assigned to ${report.assignedStaffName}.`
  });
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/admin/reports/:id/note", requireStaff, (req, res) => {
  const message = String(req.body.message || "").trim();
  if (!message) {
    return res.status(400).json({ ok: false, error: "Staff note is required." });
  }
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  const note = {
    id: makeId("note"),
    authorName: req.user.displayName || req.user.discordUsername || "Staff",
    message: message.slice(0, 2000),
    createdAt: nowIso()
  };
  report.staffNotes = Array.isArray(report.staffNotes) ? report.staffNotes : [];
  report.staffNotes.push(note);
  report.updatedAt = nowIso();
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_note",
    actorId: req.user.id,
    actorName: note.authorName,
    targetId: report.id,
    targetLabel: report.subject,
    message: "Private staff note added to ticket."
  });
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/admin/reports/:id/status", requireStaff, (req, res) => {
  const status = String(req.body.status || "").trim().toLowerCase();
  if (!["open", "answered", "closed"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid ticket status." });
  }
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  report.status = status;
  report.updatedAt = nowIso();
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_status",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: report.id,
    targetLabel: report.subject,
    message: `Ticket status updated to ${status}.`
  });
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/admin/reports/:id/priority", requireStaff, (req, res) => {
  const priority = String(req.body.priority || "").trim().toLowerCase();
  if (!["low", "normal", "high", "urgent"].includes(priority)) {
    return res.status(400).json({ ok: false, error: "Invalid ticket priority." });
  }
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  report.priority = priority;
  report.updatedAt = nowIso();
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_priority",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: report.id,
    targetLabel: report.subject,
    message: `Ticket priority updated to ${priority}.`
  });
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/admin/reports/:id/reply", requireStaff, async (req, res) => {
  const message = String(req.body.message || "").trim();
  const status = String(req.body.status || "").trim().toLowerCase() || "open";
  if (!message) {
    return res.status(400).json({ ok: false, error: "Reply message is required." });
  }
  if (!["open", "answered", "closed"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid ticket status." });
  }
  const reports = getReports();
  const report = reports.find((entry) => entry.id === req.params.id);
  if (!report) {
    return res.status(404).json({ ok: false, error: "Ticket not found." });
  }
  const reply = {
    id: makeId("rpl"),
    authorRole: "staff",
    authorName: req.user.displayName || req.user.discordUsername || "Staff",
    message: message.slice(0, 2000),
    createdAt: nowIso()
  };
  report.replies = Array.isArray(report.replies) ? report.replies : [];
  report.replies.push(reply);
  report.status = status;
  report.lastStaffReplyAt = reply.createdAt;
  report.updatedAt = nowIso();
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_reply",
    actorId: req.user.id,
    actorName: reply.authorName,
    targetId: report.id,
    targetLabel: report.subject,
    message: `Staff replied to ticket and set status to ${status}.`
  });
  await sendDiscordTicketReplyNotification(report, reply);
  res.json({ ok: true, report: publicReport(report) });
});

app.post("/api/admin/users/:id/role", requireAdmin, (req, res) => {
  const role = String(req.body.role || "").trim();
  if (!["user", "mod", "admin"].includes(role)) {
    return res.status(400).json({ ok: false, error: "Invalid role." });
  }
  const users = getUsers();
  const user = users.find((entry) => entry.id === req.params.id);
  if (!user) {
    return res.status(404).json({ ok: false, error: "User not found." });
  }
  const previousRole = user.role;
  user.role = role;
  user.updatedAt = nowIso();
  saveUsers(users);
  appendAuditEntry({
    category: "role_change",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: user.id,
    targetLabel: user.displayName,
    message: `Role changed from ${previousRole} to ${role}.`
  });
  res.json({ ok: true, user: publicUser(user) });
});

app.delete("/api/admin/users/:id", requireAdmin, (req, res) => {
  if (req.user.id === req.params.id) {
    return res.status(400).json({ ok: false, error: "You cannot delete your own admin account." });
  }
  const users = getUsers();
  const user = users.find((entry) => entry.id === req.params.id);
  if (!user) {
    return res.status(404).json({ ok: false, error: "User not found." });
  }
  const remainingUsers = users.filter((entry) => entry.id !== req.params.id);
  const remainingApplications = getApplications().filter((application) => application.userId !== req.params.id);
  const remainingReports = getReports().filter((report) => report.userId !== req.params.id);
  saveUsers(remainingUsers);
  saveApplications(remainingApplications);
  saveReports(remainingReports);
  appendAuditEntry({
    category: "user_delete",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: user.id,
    targetLabel: user.displayName,
    message: "User deleted by admin."
  });
  res.json({ ok: true });
});

app.get("/api/admin/settings", requireStaff, (req, res) => {
  const runtime = getRuntime();
  res.json({
    ok: true,
      settings: {
      siteName: runtime.siteName || "Sincity",
      tagline: runtime.tagline || "",
      discordInvite: runtime.discordInvite || "",
        maintenance: Boolean(runtime.maintenance),
        registrationOpen: runtime.registrationOpen !== false,
        discordBotStatus: discordBot?.isReady() ? "Online" : "Offline",
      discordWebhook: process.env.DISCORD_STAFF_CHANNEL_ID || process.env.DISCORD_LOG_CHANNEL_ID ? "Configured" : "Missing",
      reportChannel: process.env.DISCORD_REPORT_CHANNEL_ID ? "Configured" : "Using staff channel",
      feedbackChannel: process.env.DISCORD_FEEDBACK_CHANNEL_ID ? "Configured" : "Using report or staff channel",
      storeBkashNumber: runtime.storeBkashNumber || "",
      storeNagadNumber: runtime.storeNagadNumber || "",
      storePaymentInstructions: runtime.storePaymentInstructions || "",
      homeHighlights: Array.isArray(runtime.homeHighlights) ? runtime.homeHighlights : [],
      storePolicies: Array.isArray(runtime.storePolicies) ? runtime.storePolicies : [],
      heroNotices: Array.isArray(runtime.heroNotices) ? runtime.heroNotices : [],
      featuredDepartments: Array.isArray(runtime.featuredDepartments) ? runtime.featuredDepartments : [],
      featuredStoreProductIds: Array.isArray(runtime.featuredStoreProductIds) ? runtime.featuredStoreProductIds : [],
      newsCount: Array.isArray(runtime.news) ? runtime.news.length : 0
      }
    });
  });

app.post("/api/admin/settings", requireAdmin, (req, res) => {
  const runtime = getRuntime();
  runtime.siteName = String(req.body.siteName || runtime.siteName || "Sincity").trim().slice(0, 60) || "Sincity";
  runtime.tagline = String(req.body.tagline || runtime.tagline || "").trim().slice(0, 120);
  runtime.discordInvite = String(req.body.discordInvite || runtime.discordInvite || "").trim().slice(0, 200);
  runtime.storeBkashNumber = String(req.body.storeBkashNumber || runtime.storeBkashNumber || "").trim().slice(0, 40);
  runtime.storeNagadNumber = String(req.body.storeNagadNumber || runtime.storeNagadNumber || "").trim().slice(0, 40);
  runtime.storePaymentInstructions = String(req.body.storePaymentInstructions || runtime.storePaymentInstructions || "").trim().slice(0, 500);
  runtime.homeHighlights = (Array.isArray(req.body.homeHighlights) ? req.body.homeHighlights : String(req.body.homeHighlights || "").split(/\r?\n/))
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  runtime.storePolicies = (Array.isArray(req.body.storePolicies) ? req.body.storePolicies : String(req.body.storePolicies || "").split(/\r?\n/))
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  runtime.heroNotices = (Array.isArray(req.body.heroNotices) ? req.body.heroNotices : String(req.body.heroNotices || "").split(/\r?\n/))
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 6);
  runtime.featuredDepartments = (Array.isArray(req.body.featuredDepartments) ? req.body.featuredDepartments : String(req.body.featuredDepartments || "").split(/\r?\n|,/))
    .map((item) => String(item || "").trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 8);
  runtime.featuredStoreProductIds = (Array.isArray(req.body.featuredStoreProductIds) ? req.body.featuredStoreProductIds : String(req.body.featuredStoreProductIds || "").split(/\r?\n|,/))
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 12);
  runtime.maintenance = Boolean(req.body.maintenance);
  runtime.registrationOpen = Boolean(req.body.registrationOpen);
  saveRuntime(runtime);
  appendAuditEntry({
    category: "settings_update",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: "runtime",
    targetLabel: runtime.siteName,
    message: "System settings updated."
  });
  res.json({ ok: true, settings: runtime });
});

app.get("/api/admin/team-profiles", requireStaff, async (_req, res) => {
  const runtime = getRuntime();
  const team = await buildPublicTeamPayload();
  res.json({
    ok: true,
    team,
    teamProfiles: runtime.teamProfiles || {}
  });
});

app.post("/api/admin/team-profiles", requireAdmin, (req, res) => {
  const runtime = getRuntime();
  const discordId = String(req.body.discordId || "").trim();
  if (!discordId) {
    return res.status(400).json({ ok: false, error: "Discord ID is required." });
  }
  const profile = {
    name: String(req.body.name || "").trim().slice(0, 80),
    role: String(req.body.role || "").trim().slice(0, 80),
    bio: String(req.body.bio || "").trim().slice(0, 500),
    avatar: String(req.body.avatar || "").trim().slice(0, 240)
  };
  runtime.teamProfiles = runtime.teamProfiles || {};
  runtime.teamProfiles[discordId] = profile;
  saveRuntime(runtime);
  appendAuditEntry({
    category: "team_profile_update",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: discordId,
    targetLabel: profile.name || discordId,
    message: "About team profile updated."
  });
  res.json({ ok: true, teamProfiles: runtime.teamProfiles });
});

app.post("/api/admin/store-orders/bulk-status", requireStaff, (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map((item) => String(item || "").trim()).filter(Boolean) : [];
  const status = String(req.body.status || "").trim().toLowerCase();
  const staffNote = String(req.body.staffNote || "").trim().slice(0, 500);
  if (!ids.length) {
    return res.status(400).json({ ok: false, error: "Select at least one order." });
  }
  if (!["pending_review", "paid", "queued_delivery", "failed", "delivered", "refunded"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid order status." });
  }
  const orders = getStoreOrders();
  const selected = orders.filter((order) => ids.includes(order.id));
  if (!selected.length) {
    return res.status(404).json({ ok: false, error: "No matching orders found." });
  }
  try {
    selected.forEach((order) => applyStoreOrderStatusChange(order, status, staffNote || order.staffNote || ""));
  } catch (error) {
    return res.status(400).json({ ok: false, error: error.message || "Unable to update selected orders." });
  }
  saveStoreOrders(orders);
  appendAuditEntry({
    category: "store_order_bulk_status",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: ids.join(","),
    targetLabel: `${selected.length} orders`,
    message: `Bulk order status update to ${status}.`
  });
  res.json({ ok: true, orders: selected.map((order) => publicStoreOrder(order)) });
});

app.post("/api/admin/reports/bulk", requireStaff, (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map((item) => String(item || "").trim()).filter(Boolean) : [];
  const action = String(req.body.action || "").trim().toLowerCase();
  const value = String(req.body.value || "").trim().toLowerCase();
  if (!ids.length) {
    return res.status(400).json({ ok: false, error: "Select at least one ticket." });
  }
  const reports = getReports();
  const selected = reports.filter((report) => ids.includes(report.id));
  if (!selected.length) {
    return res.status(404).json({ ok: false, error: "No matching tickets found." });
  }
  if (action === "assign_me") {
    selected.forEach((report) => {
      report.assignedStaffId = req.user.id;
      report.assignedStaffName = req.user.displayName || req.user.discordUsername || "Staff";
      report.updatedAt = nowIso();
    });
  } else if (action === "status" && ["open", "answered", "closed"].includes(value)) {
    selected.forEach((report) => {
      report.status = value;
      report.updatedAt = nowIso();
    });
  } else if (action === "priority" && ["low", "normal", "high", "urgent"].includes(value)) {
    selected.forEach((report) => {
      report.priority = value;
      report.updatedAt = nowIso();
    });
  } else {
    return res.status(400).json({ ok: false, error: "Invalid bulk ticket action." });
  }
  saveReports(reports);
  appendAuditEntry({
    category: "ticket_bulk_update",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: ids.join(","),
    targetLabel: `${selected.length} tickets`,
    message: `Bulk ticket action applied: ${action}${value ? ` (${value})` : ""}.`
  });
  res.json({ ok: true, reports: selected.map((report) => publicReport(report)) });
});

app.post("/api/staff/applications/bulk-review", requireStaff, async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map((item) => String(item || "").trim()).filter(Boolean) : [];
  const status = String(req.body.status || "").trim().toLowerCase();
  const feedback = String(req.body.feedback || "").trim().slice(0, 1200);
  if (!ids.length) {
    return res.status(400).json({ ok: false, error: "Select at least one application." });
  }
  if (!["approved", "denied", "changes_requested"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid review status." });
  }
  const applications = getApplications();
  const users = getUsers();
  const selected = applications.filter((application) => ids.includes(application.id));
  if (!selected.length) {
    return res.status(404).json({ ok: false, error: "No matching applications found." });
  }
  for (const application of selected) {
    application.status = status;
    application.feedback = feedback || application.feedback || "";
    application.reviewedAt = nowIso();
    application.reviewedBy = req.user.id;
    application.updatedAt = nowIso();
    const user = users.find((entry) => entry.id === application.userId);
    if (user) {
      user.lastWhitelistStatus = status;
      user.lastWhitelistApplicationId = application.id;
      user.updatedAt = nowIso();
    }
    await syncWhitelistRole(application.discordId, status === "approved");
    await sendDiscordNotification(application, status, req.user);
  }
  saveApplications(applications);
  saveUsers(users);
  appendAuditEntry({
    category: "whitelist_bulk_review",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: ids.join(","),
    targetLabel: `${selected.length} applications`,
    message: `Bulk whitelist review applied: ${status}.`
  });
  res.json({ ok: true, applications: selected.map((application) => publicApplication(application, { includeInternal: true })) });
});

app.get("/api/admin/logs", requireStaff, (req, res) => {
  const category = String(req.query.category || "").trim().toLowerCase();
  const logs = getAuditLog()
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .filter((entry) => !category || category === "all" || String(entry.category || "").toLowerCase().includes(category))
    .slice(0, 120)
    .map((entry) => ({
      id: entry.id,
      level: entry.category.includes("delete") || entry.category.includes("revoke") ? "warning" : "info",
      timestamp: entry.createdAt,
      message: entry.message,
      user: entry.actorName || "System",
      category: entry.category,
      targetLabel: entry.targetLabel || ""
    }));
  res.json({ ok: true, logs });
});

app.get("/api/admin/news", requireStaff, (req, res) => {
  const runtime = getRuntime();
  res.json({ ok: true, news: Array.isArray(runtime.news) ? runtime.news : [] });
});

app.post("/api/admin/news", requireAdmin, (req, res) => {
  const runtime = getRuntime();
  const title = String(req.body.title || "").trim().slice(0, 120);
  const date = String(req.body.date || "").trim().slice(0, 40);
  const summary = String(req.body.summary || "").trim().slice(0, 260);
  if (!title || !summary) {
    return res.status(400).json({ ok: false, error: "Title and summary are required." });
  }
  runtime.news = Array.isArray(runtime.news) ? runtime.news : [];
  runtime.news.unshift({
    id: req.body.id ? String(req.body.id).trim() : makeId("news"),
    title,
    date: date || new Date().toLocaleDateString(),
    summary
  });
  runtime.news = runtime.news.slice(0, 20);
  saveRuntime(runtime);
  appendAuditEntry({
    category: "news_update",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: "news",
    targetLabel: title,
    message: "Announcement created."
  });
  res.json({ ok: true, news: runtime.news });
});

app.delete("/api/admin/news/:id", requireAdmin, (req, res) => {
  const runtime = getRuntime();
  runtime.news = Array.isArray(runtime.news) ? runtime.news : [];
  const entry = runtime.news.find((item) => item.id === req.params.id);
  runtime.news = runtime.news.filter((item) => item.id !== req.params.id);
  saveRuntime(runtime);
  appendAuditEntry({
    category: "news_delete",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Admin",
    targetId: req.params.id,
    targetLabel: entry?.title || "Announcement",
    message: "Announcement removed."
  });
  res.json({ ok: true, news: runtime.news });
});

app.get("/api/admin/analytics", requireStaff, (req, res) => {
  const users = getUsers();
  const applications = getApplications();
  const last7Days = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentUsers = users
    .filter((user) => new Date(user.createdAt).getTime() >= last7Days)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 5)
    .map((user) => publicUser(user));
  const recentApplications = applications
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 5)
    .map((application) => ({
      id: application.id,
      displayName: application.discordName,
      status: application.status,
      createdAt: application.createdAt
    }));
  const staffPerformance = applications.reduce((accumulator, application) => {
    if (!application.reviewedBy) return accumulator;
    const reviewer = users.find((user) => user.id === application.reviewedBy);
    const name = reviewer?.displayName || reviewer?.discordUsername || application.reviewedBy;
    if (!accumulator[name]) {
      accumulator[name] = { total: 0, approved: 0, denied: 0, revisions: 0 };
    }
    accumulator[name].total += 1;
    if (application.status === "approved") accumulator[name].approved += 1;
    if (application.status === "denied") accumulator[name].denied += 1;
    if (application.status === "changes_requested") accumulator[name].revisions += 1;
    return accumulator;
  }, {});
  res.json({
    ok: true,
    analytics: {
      totalUsers: users.length,
      totalApplications: applications.length,
      pendingApplications: applications.filter((application) => application.status === "pending").length,
      approvedApplications: applications.filter((application) => application.status === "approved").length,
      deniedApplications: applications.filter((application) => application.status === "denied").length,
      userGrowth: {
        last7Days: recentUsers.length
      },
      staffPerformance,
      recentUsers,
      recentApplications
    }
  });
});

app.post("/api/staff/applications/:id/review", requireStaff, async (req, res) => {
  const applications = getApplications();
  const users = getUsers();
  const application = applications.find((entry) => entry.id === req.params.id);
  if (!application) {
    return res.status(404).json({ ok: false, error: "Application not found." });
  }

  const status = String(req.body.status || "").trim();
  const feedback = String(req.body.feedback || "").trim();
  if (!["approved", "denied", "changes_requested"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid review status." });
  }

  application.status = status;
  application.feedback = feedback.slice(0, 1200);
  application.reviewedAt = nowIso();
  application.reviewedBy = req.user.id;
  application.updatedAt = nowIso();

  const user = users.find((entry) => entry.id === application.userId);
  if (user) {
    user.lastWhitelistStatus = status;
    user.lastWhitelistApplicationId = application.id;
    user.updatedAt = nowIso();
  }

  saveApplications(applications);
  saveUsers(users);
  appendAuditEntry({
    category: "whitelist_review",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: application.id,
    targetLabel: application.legalName,
    message: `Whitelist application marked as ${status}.`
  });
  await syncWhitelistRole(application.discordId, status === "approved");
  await sendDiscordNotification(application, status, req.user);

  res.json({ ok: true, application: publicApplication(application, { includeInternal: true }) });
});

app.post("/api/staff/applications/:id/internal-note", requireStaff, (req, res) => {
  const message = String(req.body.message || "").trim();
  if (!message) {
    return res.status(400).json({ ok: false, error: "Internal note is required." });
  }
  const applications = getApplications();
  const application = applications.find((entry) => entry.id === req.params.id);
  if (!application) {
    return res.status(404).json({ ok: false, error: "Application not found." });
  }
  application.internalNotes = Array.isArray(application.internalNotes) ? application.internalNotes : [];
  application.internalNotes.push({
    id: makeId("wlnote"),
    authorName: req.user.displayName || req.user.discordUsername || "Staff",
    message: message.slice(0, 2000),
    createdAt: nowIso()
  });
  application.updatedAt = nowIso();
  saveApplications(applications);
  appendAuditEntry({
    category: "whitelist_internal_note",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: application.id,
    targetLabel: application.legalName,
    message: "Internal whitelist note added."
  });
  res.json({ ok: true, application: publicApplication(application, { includeInternal: true }) });
});

app.post("/api/staff/applications/:id/revoke", requireStaff, async (req, res) => {
  const applications = getApplications();
  const users = getUsers();
  const application = applications.find((entry) => entry.id === req.params.id);
  if (!application) {
    return res.status(404).json({ ok: false, error: "Application not found." });
  }
  const feedback = String(req.body.feedback || "").trim().slice(0, 1200);
  application.status = "revoked";
  application.feedback = feedback || "Whitelist access was revoked by staff.";
  application.reviewedAt = nowIso();
  application.reviewedBy = req.user.id;
  application.updatedAt = nowIso();

  const user = users.find((entry) => entry.id === application.userId);
  if (user) {
    user.lastWhitelistStatus = "revoked";
    user.lastWhitelistApplicationId = application.id;
    user.updatedAt = nowIso();
  }

  saveApplications(applications);
  saveUsers(users);
  appendAuditEntry({
    category: "whitelist_revoke",
    actorId: req.user.id,
    actorName: req.user.displayName || req.user.discordUsername || "Staff",
    targetId: application.id,
    targetLabel: application.legalName,
    message: "Whitelist access revoked."
  });
  await syncWhitelistRole(application.discordId, false);
  await sendDiscordNotification({ ...application, feedback: application.feedback }, "denied", req.user);
  res.json({ ok: true, application: publicApplication(application, { includeInternal: true }) });
});

app.get("/api/whitelist/check", (req, res) => {
  const steamHex = normalizeSteamHex(req.query.steamHex || "");
  const discordId = String(req.query.discordId || "").trim();
  const applications = getApplications();
  const approved = applications.find((application) => {
    if (application.status !== "approved") return false;
    if (steamHex && application.steamHex === steamHex) return true;
    if (discordId && application.discordId === discordId) return true;
    return false;
  });
  res.json({ ok: true, whitelisted: Boolean(approved), application: approved || null });
});

app.use("/backend/uploads", express.static(UPLOAD_DIR));
app.use("/backend", (_req, res) => {
  res.status(404).send("Not found.");
});
app.use(express.static(ROOT_DIR, { index: false }));

app.get("/", (_req, res) => res.sendFile(path.join(ROOT_DIR, "index.html")));
app.get("/pages/login.html", (_req, res) => res.sendFile(path.join(ROOT_DIR, "pages", "login.html")));
app.get("/pages/profile.html", (_req, res) => res.sendFile(path.join(ROOT_DIR, "pages", "profile.html")));
app.get("/pages/staff-review.html", (_req, res) => res.sendFile(path.join(ROOT_DIR, "pages", "staff-review.html")));
app.get("/pages/admin-panel.html", (_req, res) => res.sendFile(path.join(ROOT_DIR, "pages", "admin-panel.html")));

app.listen(PORT, () => {
  console.log(`Sincity server running at http://localhost:${PORT}`);
  console.log(`Discord callback base: ${process.env.PUBLIC_BASE_URL || "dynamic from request host"}`);
  console.log(`Discord callback URL override: ${process.env.DISCORD_CALLBACK_URL || "not set"}`);
});
