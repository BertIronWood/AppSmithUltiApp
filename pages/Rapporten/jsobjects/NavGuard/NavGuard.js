export default {
  pageKeyFromName(name) {
    const map = {
      "Hoofdpagina": "Home",
      "Klanten & Leveranciers": "Partners",
      "Artikelen": "Items",
      "Verkoop": "Sales",
      "Inkoop": "Purchase",
      "Productie": "Production",
      "Voorraadbeheer": "Warehouse",
      "Zendingen": "Shipments",
      "Rapporten": "Reports",
      "Beheer": "Admin",
    };
    return map[name] || name;
  },

  userRole() {
    return appsmith.store?.UserRole || "Sales";
  },

  canAccess(pageName) {
    const key = this.pageKeyFromName(pageName);
    const item = Domain.NAV.find(n => n.key === key || n.page === key);
    if (!item) return true;
    const role = this.userRole();
    return item.roles.includes("All") || item.roles.includes(role);
  },

  enforceAccess() {
    const page = appsmith.currentPageName;
    if (!this.canAccess(page)) {
      showAlert("Je hebt geen toegang tot deze pagina.", "warning");
      navigateTo("Hoofdpagina");
    }
  }
};
