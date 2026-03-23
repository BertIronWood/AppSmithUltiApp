export default {
  NAV: [
    { key: "Home",       label: "Hoofdpagina",              page: "Hoofdpagina", roles: ["All"] },
    { key: "Partners",   label: "Klanten & Leveranciers",   page: "Klanten & Leveranciers", roles: ["Admin","Sales","Backoffice"] },
    { key: "Items",      label: "Artikelen",                page: "Artikelen",  roles: ["Admin","Sales","Backoffice"] },
    { key: "Sales",      label: "Verkoop",                  page: "Verkoop",    roles: ["Admin","Sales","Backoffice"] },
    { key: "Purchase",   label: "Aankoop",                  page: "Aankoop",     roles: ["Admin","Backoffice"] },
    { key: "Production", label: "Productie",                page: "Productie",  roles: ["Admin","Production","Backoffice"] },
    { key: "Warehouse",  label: "Voorraadbeheer",           page: "Voorraadbeheer", roles: ["Admin","Production","Backoffice","Sales"] },
    { key: "Shipments",  label: "Zendingen",                page: "Zendingen",  roles: ["Admin","Production","Backoffice","Sales"] },
    { key: "Reports",    label: "Rapporten",                page: "Rapporten",  roles: ["Admin","Backoffice"] },
    { key: "Admin",      label: "Beheer",                   page: "Beheer",     roles: ["Admin"] },
  ],
  NAV_MAP() {
    return this.NAV.reduce((acc, it) => { acc[it.key] = it; return acc; }, {});
  },
	UOM_OPTIONS: [
		{ label: "Stuks", value: "PCS" },
		{ label: "Gram", value: "GR" },
		{ label: "Kilogram", value: "KG" },
		{ label: "Millimeter", value: "MM" },
		{ label: "Kubieke meter", value: "M3" }
	]
};
