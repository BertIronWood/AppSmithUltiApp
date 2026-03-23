export default {
  userRole() {
    return appsmith.store?.UserRole || "Admin";
  },
  setUserRole(role) {
    return storeValue("UserRole", role, true);
  },
  go(pageName, params = {}) {
    return navigateTo(pageName, params);
  },
  quickNew(type) {
    switch (type) {
      case "SalesOrder":    return this.go("Verkoop",    { create: true, kind: "SO" });
      case "PurchaseOrder": return this.go("Inkoop",     { create: true, kind: "PO" });
      case "WorkOrder":     return this.go("Productie",  { create: true, kind: "WO" });
      case "Partner":       return this.go("Klanten & Leveranciers", { create: true, kind: "BP" });
      case "Item":          return this.go("Artikelen",  { create: true, kind: "ITEM" });
      default: return;
    }
  }
};
