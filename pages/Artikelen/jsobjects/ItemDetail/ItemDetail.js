export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  // mode : "idle"   → niets geselecteerd
  //        "edit"   → bestaande rij in bewerkmodus
  //        "create" → nieuw item aan het aanmaken
  // _id  : Mongo _id van het geselecteerde item (string)
  // type : HOUT / NAGEL / PALLET (laatste gekozen type)
  state: { mode: "idle", _id: null, type: null },

  // ----------------------------------------------------
  // MODE HELPERS
  // ----------------------------------------------------
  isEditMode() {
    return this.state.mode === "edit" && !!this.state._id;
  },

  isCreateMode() {
    return this.state.mode === "create";
  },

  // ----------------------------------------------------
  // HELPER: CORE FIELDS RESETTEN (SKU, NAAM, TYPE, ...)
  // Enkel gebruikt in initNew() om een lege form te krijgen.
  // ----------------------------------------------------
  _resetCoreFields() {
    resetWidget("Inp_Edit_Sku");
    resetWidget("Inp_Edit_Name");
    resetWidget("Sel_Edit_Type");
    resetWidget("Sel_Edit_Uom");
    resetWidget("Chk_Edit_IsSalable");
    resetWidget("Chk_Edit_IsPurchasable");
    resetWidget("Inp_Edit_StdCost");
		resetWidget("Inp_Edit_VatRate");
		resetWidget("Inp_Edit_MinReq");
		resetWidget("Chk_Edit_ShowInProduction");
  },

  // ----------------------------------------------------
  // HELPER: HOUT-FIELDS RESETTEN
  // ----------------------------------------------------
  _resetHoutFields() {
    resetWidget("Inp_HOUT_Dikte");
    resetWidget("Inp_HOUT_Breedte");
    resetWidget("Inp_HOUT_Lengte");
    resetWidget("Sel_HOUT_Houtsoort");
    resetWidget("Sel_HOUT_HTStatus");
    resetWidget("Sel_HOUT_Droogheid");
  },

  // ----------------------------------------------------
  // HELPER: NAGEL-FIELDS RESETTEN
  // ----------------------------------------------------
  _resetNagelFields() {
    resetWidget("Inp_NAGEL_Lengte");
    resetWidget("Sel_NAGEL_Type");
    resetWidget("Sel_NAGEL_Verpakking");
    resetWidget("Sel_NAGEL_Systeem");
  },

  // ----------------------------------------------------
  // HELPER: PALLET-FIELDS RESETTEN
  // ----------------------------------------------------
  _resetPalletFields() {
    resetWidget("Inp_Pallet_Dikte");
    resetWidget("Inp_Pallet_Breedte");
    resetWidget("Inp_Pallet_Lengte");
  },

  // ----------------------------------------------------
  // LOAD EXISTING (EDIT MODE)
  //
  // Wordt aangeroepen in onRowSelected van de tabel.
  // Zet state in "edit" + onthoudt _id en type.
  // LET OP: we resetten hier GEEN widgets meer; die halen
  // hun default uit Items_Table.selectedRow.
  // ----------------------------------------------------
  loadFromSelected() {
		const row = Items_Table.selectedRow;

		if (!row) {
			this.state = { mode: "idle", _id: null, type: null };
			return;
		}

		this.state = {
			mode: "edit",
			_id: row._id?.$oid || row._id,
			type: row.type
		};
	},

  // ----------------------------------------------------
  // INIT NEW (CREATE MODE)
  //
  // Wordt aangeroepen bij de "Nieuw" knop.
  // - Zet mode op "create"
  // - Leegt de volledige form via resetWidget(...)
  // ----------------------------------------------------
  initNew() {
		this.state = { mode: "create", _id: null, type: null };

		this._resetCoreFields();
		this._resetHoutFields();
		this._resetNagelFields();
		this._resetPalletFields();
	},
	
	// ----------------------------------------------------
  // HELPER: PALLET VOLUME (m³) BEREKENEN
  //
  // Verwacht dikte/breedte/lengte in mm,
  // geeft volume in m³ terug (of null als onvolledig).
  // ----------------------------------------------------
  computePalletVolume() {
    const d = Number(Inp_Pallet_Dikte.text || 0);
    const b = Number(Inp_Pallet_Breedte.text || 0);
    const l = Number(Inp_Pallet_Lengte.text || 0);

    if (!d || !b || !l) return null; // één of meer ontbreken

    // mm³ → m³ = / 1 000 000 000
    const vol = (d * b * l) / 1000000000;

    return vol;
  },
	// ----------------------------------------------------
	// HELPER: HOUT VOLUME (m³) BEREKENEN
	// Verwacht dikte/breedte/lengte in mm,
	// geeft volume in m³ terug (of null als onvolledig).
	// ----------------------------------------------------
	computeHoutVolume() {
		const d = Number(Inp_HOUT_Dikte.text || 0);
		const b = Number(Inp_HOUT_Breedte.text || 0);
		const l = Number(Inp_HOUT_Lengte.text || 0);

		if (!d || !b || !l) return null;

		return (d * b * l) / 1000000000;
	},

  // ----------------------------------------------------
  // BUILD ATTRIBUTES (RECHT UIT DE FORM)
  //
  // Leest type-specifieke velden uit de form en bouwt
  // het 'attributes' object voor opslag in Mongo.
  // ----------------------------------------------------
  buildAttributes(type) {
    const attrs = {};

    if (type === "HOUT") {
			const dikte   = Inp_HOUT_Dikte.text   ? Number(Inp_HOUT_Dikte.text)   : null;
			const breedte = Inp_HOUT_Breedte.text ? Number(Inp_HOUT_Breedte.text) : null;
			const lengte  = Inp_HOUT_Lengte.text  ? Number(Inp_HOUT_Lengte.text)  : null;

			const vol = this.computeHoutVolume();

			attrs.dikte   = dikte;
			attrs.breedte = breedte;
			attrs.lengte  = lengte;
			attrs.volume  = vol !== null ? vol : null;

			attrs.houtsoort  = Sel_HOUT_Houtsoort.selectedOptionValue || null;
			attrs.htStatus   = Sel_HOUT_HTStatus.selectedOptionValue  || null;
			attrs.droogheid  = Sel_HOUT_Droogheid.selectedOptionValue || null;
		}

    if (type === "NAGEL") {
      attrs.lengte     = Inp_NAGEL_Lengte.text ? Number(Inp_NAGEL_Lengte.text) : null;
      attrs.type       = Sel_NAGEL_Type.selectedOptionValue       || null;
      attrs.verpakking = Sel_NAGEL_Verpakking.selectedOptionValue || null;
      attrs.systeem    = Sel_NAGEL_Systeem.selectedOptionValue    || null;
    }
		
	if (type === "PALLET") {
			const dikte   = Inp_Pallet_Dikte.text   ? Number(Inp_Pallet_Dikte.text)   : null;
			const breedte = Inp_Pallet_Breedte.text ? Number(Inp_Pallet_Breedte.text) : null;
			const lengte  = Inp_Pallet_Lengte.text  ? Number(Inp_Pallet_Lengte.text)  : null;

			// volume blijft via helper berekend
			const vol = this.computePalletVolume();

			const genest       = Chk_Pallet_Genest.isChecked;
			const qtyPerStapel = Inp_Pallet_QtyPerStapel.text
														? Number(Inp_Pallet_QtyPerStapel.text)
														: null;

			// ↳ nieuwe input: Inp_Pallet_GenesteHoogte
			//   - bij NIET genest → altijd 2 × dikte
			//   - bij WEL genest → user value, fallback 2 × dikte
			let gestapeldeHoogte2 = null;
			if (!genest) {
				gestapeldeHoogte2 = dikte ? dikte * 2 : null;
			} else {
				const raw = Inp_Pallet_GenesteHoogte.text;
				const h2  = raw ? Number(raw) : null;
				gestapeldeHoogte2 = h2 || (dikte ? dikte * 2 : null);
			}

			attrs.dikte   = dikte;
			attrs.breedte = breedte;
			attrs.lengte  = lengte;
			attrs.volume  = vol !== null ? vol : null;

			attrs.genest          = genest;
			attrs.qtyPerStapel    = qtyPerStapel;
			attrs.gestapeldeHoogte2 = gestapeldeHoogte2;
	}


    return attrs;
  },

  // ----------------------------------------------------
  // BUILD INSERT OBJECT (NIEUW ITEM)
  //
  // Wordt alleen gebruikt in create-mode.
  // Leest ALLE velden uit de form en bouwt 1 volledig
  // Mongo-document voor Item_Insert.
  // ----------------------------------------------------
  buildInsertFromForm() {
    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";
		const customerId = Sel_Edit_DefaultCustomer.selectedOptionValue  || null;
		const customerRef = Inp_Edit_CustomerRef.text?.trim() || null;
    const type  = Sel_Edit_Type.selectedOptionValue || null;
    const attrs = this.buildAttributes(type);

    const doc = {
      // Header-velden
      sku:  Inp_Edit_Sku.text?.trim()  || null,
      name: Inp_Edit_Name.text?.trim() || null,
      type: type,
			uom: Sel_Edit_Uom.selectedOptionValue || "PCS",

			customerId: customerId ? { $oid: customerId } : null,
			customerRef: customerRef,
			active: Chk_Edit_IsActive.isChecked,
			
			minReqQty: Inp_Edit_MinReq.text ? Number(Inp_Edit_MinReq.text) : null,
			showInProduction: Chk_Edit_ShowInProduction.isChecked,

      // Flags
      isSalable:      Chk_Edit_IsSalable.isChecked,
      isPurchasable:  Chk_Edit_IsPurchasable.isChecked,

      // Kostprijs
      stdCost: Inp_Edit_StdCost.text ? Number(Inp_Edit_StdCost.text) : 0,
			// VatRate
			vatRate: Inp_Edit_VatRate.text ? Number(Inp_Edit_VatRate.text) : 21,

      // Type-specifieke attributes
      attributes: attrs,

      // Meta
      createdAt:         { $date: now },
      createdBy:         user,
      lastEditedDateTime: { $date: now },
      lastEditedUser:     user
    };

    return doc;
  },

  // ----------------------------------------------------
  // BUILD UPDATE PAYLOAD (BESTAAND ITEM)
  //
  // Wordt alleen gebruikt in edit-mode.
  // Bouwt een Mongo-update document:
  //   { $set: {...}, $currentDate: { lastEditedDateTime: true } }
  // ----------------------------------------------------
  buildUpdatePayload() {
    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    const type  = Sel_Edit_Type.selectedOptionValue || this.state.type || null;
    const attrs = this.buildAttributes(type);
		const customerId = Sel_Edit_DefaultCustomer.selectedOptionValue || null;
		const customerRef = Inp_Edit_CustomerRef.text?.trim() || null;

    const set = {
      // Header-velden
      sku:  Inp_Edit_Sku.text?.trim()  || null,
      name: Inp_Edit_Name.text?.trim() || null,
      type: type,
			uom: Sel_Edit_Uom.selectedOptionValue || "PCS",

			active: Chk_Edit_IsActive.isChecked, 
			customerId: customerId ? { $oid: customerId } : null,
			customerRef: customerRef,
			
			minReqQty: Inp_Edit_MinReq.text ? Number(Inp_Edit_MinReq.text) : null,
			showInProduction: Chk_Edit_ShowInProduction.isChecked,

      // Flags
      isSalable:      Chk_Edit_IsSalable.isChecked,
      isPurchasable:  Chk_Edit_IsPurchasable.isChecked,

      // Kostprijs
      stdCost: Inp_Edit_StdCost.text ? Number(Inp_Edit_StdCost.text) : 0,
			// VatRate
      vatRate: Inp_Edit_VatRate.text ? Number(Inp_Edit_VatRate.text) : 21,

      // Type-specifieke attributes
      attributes: attrs,

      // Meta
      lastEditedUser: user
      // lastEditedDateTime wordt door $currentDate gezet
    };

    return {
      $set: set,
      $currentDate: { lastEditedDateTime: true }
    };
  },

  // ----------------------------------------------------
  // RESET
  //
  // Wordt gebruikt door "Reset" knop in de UI:
  // - in edit-mode: terug naar geselecteerde rij
  // - in create-mode: alles leegmaken
  // ----------------------------------------------------
  reset() {
    if (this.isEditMode()) {
      this.loadFromSelected();
    } else {
      this.initNew();
    }
  },

  // ----------------------------------------------------
  // DIRTY CHECK
  //
  // Wordt gebruikt om knoppen te disablen (bv. Save/Reset)
  // - create-mode: form is "dirty" zodra er iets ingevuld is
  // - edit-mode: vergelijkt form-waarden met de geselecteerde rij
  // ----------------------------------------------------
  isDirty() {
		// ----------------------------
		// CREATE MODE
		// ----------------------------
		if (this.isCreateMode()) {

			return !!(
				// Header
				Inp_Edit_Sku.text ||
				Inp_Edit_Name.text ||
				Sel_Edit_Type.selectedOptionValue ||
				Sel_Edit_Uom.selectedOptionValue ||
				Inp_Edit_StdCost.text ||
				Inp_Edit_VatRate.text ||

				// Flags
				Chk_Edit_IsSalable.isChecked ||
				Chk_Edit_IsPurchasable.isChecked ||
				Chk_Edit_IsActive.isChecked ||
				Inp_Edit_MinReq.text ||
				Chk_Edit_ShowInProduction.isChecked ||


				// HOUT
				Inp_HOUT_Dikte.text ||
				Inp_HOUT_Breedte.text ||
				Inp_HOUT_Lengte.text ||
				Sel_HOUT_Houtsoort.selectedOptionValue ||
				Sel_HOUT_HTStatus.selectedOptionValue ||
				Sel_HOUT_Droogheid.selectedOptionValue ||

				// NAGEL
				Inp_NAGEL_Lengte.text ||
				Sel_NAGEL_Type.selectedOptionValue ||
				Sel_NAGEL_Verpakking.selectedOptionValue ||
				Sel_NAGEL_Systeem.selectedOptionValue ||

				// PALLET
				Inp_Pallet_Dikte.text ||
				Inp_Pallet_Breedte.text ||
				Inp_Pallet_Lengte.text ||
				Chk_Pallet_Genest.isChecked ||
				Inp_Pallet_QtyPerStapel.text ||
				Inp_Pallet_GenesteHoogte.text ||

				// Customer
				Sel_Edit_DefaultCustomer.selectedOptionValue ||
				Inp_Edit_CustomerRef.text
			);
		}

		// ----------------------------
		// NOT EDIT MODE
		// ----------------------------
		if (!this.isEditMode()) return false;

		const row   = Items_Table.selectedRow || {};
		const attrs = row.attributes || {};

		// ----------------------------
		// Header fields
		// ----------------------------
		if ((Inp_Edit_Sku.text  || "") !== (row.sku  || "")) return true;
		if ((Inp_Edit_Name.text || "") !== (row.name || "")) return true;

		const tSel = Sel_Edit_Type.selectedOptionValue || row.type || "";
		if (tSel !== (row.type || "")) return true;

		const uSel = Sel_Edit_Uom.selectedOptionValue || row.uom || "";
		if (uSel !== (row.uom || "")) return true;

		// ----------------------------
		// Flags
		// ----------------------------
		if (Chk_Edit_IsSalable.isChecked     !== row.isSalable)     return true;
		if (Chk_Edit_IsPurchasable.isChecked !== row.isPurchasable) return true;
		if (Chk_Edit_IsActive.isChecked      !== row.active)        return true;
		if (Number(Inp_Edit_MinReq.text || 0) !== Number(row.minReqQty || 0)) return true;
		if (Chk_Edit_ShowInProduction.isChecked !== !!row.showInProduction) return true;


		// ----------------------------
		// Customer fields
		// ----------------------------
		if ((Inp_Edit_CustomerRef.text || "") !== (row.customerRef || "")) return true;

		const rowCust = row.customerId?.$oid || row.customerId || "";
		const selCust = Sel_Edit_DefaultCustomer.selectedOptionValue || "";
		if (selCust !== rowCust) return true;

		// ----------------------------
		// Costs
		// ----------------------------
		if (Number(Inp_Edit_StdCost.text || 0) !== Number(row.stdCost || 0)) return true;
		if (Number(Inp_Edit_VatRate.text || 0) !== Number(row.vatRate || 0)) return true;

		// ----------------------------
		// Attributes by type
		// ----------------------------
		const type = tSel;

		if (type === "HOUT") {
			if (Number(Inp_HOUT_Dikte.text   || 0) !== Number(attrs.dikte   || 0)) return true;
			if (Number(Inp_HOUT_Breedte.text || 0) !== Number(attrs.breedte || 0)) return true;
			if (Number(Inp_HOUT_Lengte.text  || 0) !== Number(attrs.lengte  || 0)) return true;

			if ((Sel_HOUT_Houtsoort.selectedOptionValue || "") !== (attrs.houtsoort || "")) return true;
			if ((Sel_HOUT_HTStatus.selectedOptionValue  || "") !== (attrs.htStatus  || "")) return true;
			if ((Sel_HOUT_Droogheid.selectedOptionValue || "") !== (attrs.droogheid || "")) return true;
			
			const liveVol = this.computeHoutVolume() || 0;
			if (Number(liveVol) !== Number(attrs.volume || 0)) return true;
		}

		if (type === "NAGEL") {
			if (Number(Inp_NAGEL_Lengte.text || 0) !== Number(attrs.lengte || 0)) return true;

			if ((Sel_NAGEL_Type.selectedOptionValue       || "") !== (attrs.type       || "")) return true;
			if ((Sel_NAGEL_Verpakking.selectedOptionValue || "") !== (attrs.verpakking || "")) return true;
			if ((Sel_NAGEL_Systeem.selectedOptionValue    || "") !== (attrs.systeem    || "")) return true;
		}

		if (type === "PALLET") {
			if (Number(Inp_Pallet_Dikte.text   || 0) !== Number(attrs.dikte   || 0)) return true;
			if (Number(Inp_Pallet_Breedte.text || 0) !== Number(attrs.breedte || 0)) return true;
			if (Number(Inp_Pallet_Lengte.text  || 0) !== Number(attrs.lengte  || 0)) return true;

			// volume computed, compare live computed with saved
			const liveVol = this.computePalletVolume() || 0;
			if (Number(liveVol || 0) !== Number(attrs.volume || 0)) return true;

			if (Chk_Pallet_Genest.isChecked !== attrs.genest) return true;
			if (Number(Inp_Pallet_QtyPerStapel.text || 0) !== Number(attrs.qtyPerStapel || 0)) return true;

			if (Number(Inp_Pallet_GenesteHoogte.text || 0) !== Number(attrs.gestapeldeHoogte2 || 0)) return true;
		}
		return false;
	}
};
