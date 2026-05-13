import { ensureHeadBranding, bootstrap, initNav, renderLoginPage } from "./shared.js?v=20260513b";
import {
  renderHome,
  renderProductsPage,
  renderProductDetail,
  renderRulesPage,
  renderAboutPage
} from "./public-pages.js?v=20260513b";
import {
  renderStorePage,
  renderProfilePage,
  renderJoinPage
} from "./account-pages.js?v=20260513b";
import {
  renderStaffPage,
  renderAdminPanel
} from "./operations-pages.js?v=20260513b";

async function init() {
  ensureHeadBranding();
  await bootstrap();
  initNav();
  renderHome();
  renderAboutPage();
  renderProductsPage();
  renderProductDetail();
  renderRulesPage();
  renderLoginPage();
  await renderStorePage();
  await renderProfilePage();
  await renderJoinPage();
  await renderStaffPage();
  await renderAdminPanel();
}

init();
