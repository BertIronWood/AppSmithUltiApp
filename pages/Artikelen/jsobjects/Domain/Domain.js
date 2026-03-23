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

	ITEM_TYPE: ["HOUT", "NAGEL", "PALLET", "DIENST"],

  ITEM_TYPE_OPTIONS: [
    { label: "Hout", value: "HOUT" },
    { label: "Nagel", value: "NAGEL" },
    { label: "Pallet", value: "PALLET" },
		{ label: "Dienst", value: "DIENST" },
  ],
	
	  ITEM_ATTRIBUTES: {
    HOUT: [
      { key: "dikte",    label: "Dikte (mm)",        widget: "number" },
      { key: "breedte",  label: "Breedte (mm)",      widget: "number" },
      { key: "lengte",   label: "Lengte (mm)",       widget: "number" },
      { key: "htStatus", label: "HT status",         widget: "select", options: ["HT", "NON-HT"] },
      { key: "droogheid",label: "Droogheid",         widget: "select", options: ["ovengedroogd", "niet-ovengedroogd"] },
      { key: "houtsoort",label: "Houtsoort",         widget: "select", options: ["hardhout", "zachthout"] }
    ],

    NAGEL: [
      { key: "lengte",     label: "Lengte (mm)",          widget: "number" },
      { key: "type",       label: "Type",                 widget: "select", options: ["Ringnagel", "Schroefnagel", "Glad"] },
      { key: "verpakking", label: "Verpakkingseenheid",   widget: "select", options: ["doos", "rol", "aantal"] },
      { key: "systeem",    label: "Schiet-systeem",       widget: "select", options: ["BEA", "Bostitch"] }
    ]
  },

  UOM: ["PCS", "GR", "MM", "M3", "KG"],

	UOM_OPTIONS: [
		{ label: "Stuks", value: "PCS" },
		{ label: "Gram", value: "GR" },
		{ label: "Kilogram", value: "KG" },
		{ label: "Millimeter", value: "MM" },
		{ label: "Kubieke meter", value: "M3" }
	]

};
