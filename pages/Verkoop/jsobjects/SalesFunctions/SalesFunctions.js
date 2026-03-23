export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  // mode : "idle" | "edit" | "create"
  // _id  : Mongo _id van geselecteerde SalesTable (string $oid)
  // salesId : SO-xxxxx
  state: { mode: "idle", _id: null, salesId: null },

  // ----------------------------------------------------
  // SMALL HELPERS
  // ----------------------------------------------------
  _oid(x) {
    return x?.$oid || x || null;
  },

  _now() {
    return moment().toISOString();
  },

  _user() {
    return appsmith.user.email || "unknown";
  },

  _setState(next) {
    this.state = { ...(this.state || {}), ...(next || {}) };
  },

  _qtyOpen(line) {
    const ord = Number(line?.QtyOrdered || 0);
    const rec = Number(line?.QtyReceived || 0);
    const can = Number(line?.QtyCancelled || 0);
    return ord - rec - can;
  },

  // ----------------------------------------------------
  // MODE HELPERS
  // ----------------------------------------------------
  isEditMode() {
    return this.state.mode === "edit" && !!this.state._id && !!this.state.salesId;
  },

  isCreateMode() {
    return this.state.mode === "create";
  },

  // ----------------------------------------------------
  // INIT
  // ----------------------------------------------------
  async initPage() {
    // vermijd double-run
    if (!Array.isArray(SalesTable_Find.data) || SalesTable_Find.data.length === 0) {
      await SalesTable_Find.run();
    }

    // als er al een selectedRow is (Appsmith restore), respecteer die; anders index 0
    const rows = SalesTable_Find.data || [];
    if (!rows.length) return;

    if (!Sales_Table.selectedRow?.SalesId) {
      Sales_Table.setSelectedRowIndex(0);
    }

    await this.loadFromSelected({ reloadLines: true });
  },

  // (optioneel) refs map voor weergave in header table
  deliveryRefsMap() {
    const dels = SalesDelivery_FindRefsBySaleId.data || [];
    const map = {};

    for (const d of dels) {
      const sid = (d.SalesId || "").trim();
      const ref = (d.Reference || "").trim();
      if (!sid || !ref) continue;

      map[sid] = map[sid] || [];
      map[sid].push(ref);
    }

    // unique per SO
    for (const sid of Object.keys(map)) {
      map[sid] = [...new Set(map[sid])];
    }

    return map;
  },

  // ----------------------------------------------------
  // FORM RESET / FILL
  // ----------------------------------------------------
  resetForm() {
    resetWidget("SO_Customer_Sel");
    resetWidget("SO_Street_Inp");
    resetWidget("SO_Zip_Inp");
    resetWidget("SO_City_Inp");
    SO_RequestedRecieptDate.setValue(null);
    resetWidget("SO_Note_Inp");
    resetWidget("SO_ReqDelivText_Inp");
  },

  fillFormFromRow(row) {
    const r = row || {};
    const a = r.DeliveryAddress || {};

    SO_Customer_Sel.setSelectedOption(this._oid(r.CustomerId) || "");
    SO_Note_Inp.setValue(r.Note || "");
    SO_Street_Inp.setValue(a.Street || "");
    SO_Zip_Inp.setValue(a.ZipCode || "");
    SO_City_Inp.setValue(a.City || "");

    SO_RequestedRecieptDate.setValue(r.RequestedDeliveryDate || null);
    SO_ReqDelivText_Inp.setValue(r.RequestedDeliveryDateText || "");
  },

  // ----------------------------------------------------
  // LOAD SELECTED (EDIT MODE)
  // onRowSelected Sales_Table
  // ----------------------------------------------------
  async loadFromSelected(opts) {
    const options = { reloadLines: true, ...(opts || {}) };

    const row = Sales_Table.selectedRow;
    const salesId = row?.SalesId || null;

    if (!row || !salesId) {
      this._setState({ mode: "idle", _id: null, salesId: null });
      this.resetForm();

      // optioneel: leeg de child tables
      try { await SalesLine_FindBySalesId.run({ SalesId: "__none__" }); } catch (e) {}
      try { await SalesDelivery_FindBySalesId.run({ SalesId: "__none__" }); } catch (e) {}

      return;
    }

    const idKey = this._oid(row._id);

    this._setState({ mode: "edit", _id: idKey, salesId });
    this.fillFormFromRow(row);

    if (options.reloadLines) {
      await SalesLine_FindBySalesId.run({ SalesId: salesId });
      await SalesDelivery_FindBySalesId.run({ SalesId: salesId });
    }
  },

  // ----------------------------------------------------
  // INIT NEW (CREATE MODE)
  // ----------------------------------------------------
  initNew() {
    this._setState({ mode: "create", _id: null, salesId: null });
    this.resetForm();
  },

  // ----------------------------------------------------
  // Autofill address from selected Customer (BusinessPartner)
  // onOptionChange SO_Customer_Sel
  // ----------------------------------------------------
  autofillAddressFromCustomer() {
    const cid = (SO_Customer_Sel.selectedOptionValue || "").trim();
    if (!cid) return;

    const bp = (BusinessPartner_FindCustomers.data || [])
      .find(x => String(this._oid(x._id)) === String(cid));

    if (!bp) return;

    const addrs = Array.isArray(bp.Addresses) ? bp.Addresses : [];
    if (!addrs.length) return;

    // voorkeur: IsDefault === true, anders eerste adres
    const a = addrs.find(x => x.IsDefault) || addrs[0];

    SO_Street_Inp.setValue(a.Street || "");
    SO_Zip_Inp.setValue(a.ZipCode || "");
    SO_City_Inp.setValue(a.City || "");
  },

  // ----------------------------------------------------
  // BUILD INSERT / UPDATE (SalesTable)
  // ----------------------------------------------------
  _customerNameById(customerId) {
    const sid = (customerId || "").trim();
    if (!sid) return "";
    const c = (BusinessPartner_FindCustomers.data || []).find(x => (this._oid(x._id) === sid));
    return c?.Name || "";
  },

  buildInsertFromForm(salesId) {
    const now = this._now();
    const user = this._user();

    const customerId = (SO_Customer_Sel.selectedOptionValue || "").trim();

    return {
      // identity
      SalesId: salesId,

      // customer
      CustomerId: customerId ? { $oid: customerId } : null,
      CustomerName: this._customerNameById(customerId),

      // address (filled from customer, but editable)
      DeliveryAddress: {
        Street: SO_Street_Inp.text || "",
        ZipCode: SO_Zip_Inp.text || "",
        City: SO_City_Inp.text || ""
      },

      // request info
      Note: SO_Note_Inp.text || "",
      RequestedDeliveryDate: SO_RequestedRecieptDate.selectedDate || null,
      RequestedDeliveryDateText: (SO_ReqDelivText_Inp.text || "").trim(),

      // status
      OrderStage: "Draft",
      DeliveryStatus: "Open",

      // totals
      Totals: {
        AmountExcl: 0,
        VAT: 0,
        AmountIncl: 0,
        VATByRate: []
      },

      // audit
      CreatedDateTime: now,
      CreatedUser: user,
      LastEditedDateTime: now,
      LastEditedUser: user
    };
  },

  buildUpdatePayload() {
    const now = this._now();
    const user = this._user();

    const customerId = (SO_Customer_Sel.selectedOptionValue || "").trim();

    return {
      $set: {
        CustomerId: customerId ? { $oid: customerId } : null,
        CustomerName: this._customerNameById(customerId),

        DeliveryAddress: {
          Street: SO_Street_Inp.text || "",
          ZipCode: SO_Zip_Inp.text || "",
          City: SO_City_Inp.text || ""
        },

        Note: SO_Note_Inp.text || "",
        RequestedDeliveryDate: SO_RequestedRecieptDate.selectedDate || null,
        RequestedDeliveryDateText: (SO_ReqDelivText_Inp.text || "").trim(),

        LastEditedDateTime: now,
        LastEditedUser: user
      }
    };
  },

  // ----------------------------------------------------
  // TOTALS + STATUS
  // ----------------------------------------------------
  _round2(x) {
    const n = Number(x || 0);
    return Math.round(n * 100) / 100;
  },

  computeTotals(lines) {
    const rows = Array.isArray(lines) ? lines : [];
    let amountExcl = 0, vat = 0, amountIncl = 0;
    const byRate = {};

    rows.forEach(l => {
      // sales: QtyOrdered * SalesPrice
      const excl = Number(
        l.LineAmountExcl ??
        (Number(l.QtyOrdered || 0) * Number(l.SalesPrice || 0)) ??
        0
      );

      const vr = Number(l.VatRate ?? 0);
      const lv = Number(l.LineVAT ?? (excl * vr / 100) ?? 0);
      const li = Number(l.LineAmountIncl ?? (excl + lv) ?? 0);

      amountExcl += excl;
      vat += lv;
      amountIncl += li;

      const key = String(vr);
      if (!byRate[key]) byRate[key] = { Rate: vr, Base: 0, VAT: 0 };
      byRate[key].Base += excl;
      byRate[key].VAT  += lv;
    });

    const VATByRate = Object.values(byRate)
      .map(x => ({ Rate: x.Rate, Base: this._round2(x.Base), VAT: this._round2(x.VAT) }))
      .sort((a, b) => a.Rate - b.Rate);

    return {
      AmountExcl: this._round2(amountExcl),
      VAT: this._round2(vat),
      AmountIncl: this._round2(amountIncl),
      VATByRate
    };
  },

  computeDeliveryStatus(lines) {
    const rows = Array.isArray(lines) ? lines : [];
    if (!rows.length) return "Open";

    const anyDelivered = rows.some(l => Number(l.QtyReceived || 0) > 0);

    // "Closed" = niets meer open (ordered - received - cancelled <= 0)
    const allClosed = rows.every(l => this._qtyOpen(l) <= 0);
    const anyOpen   = rows.some(l => this._qtyOpen(l) > 0);

    if (allClosed) return "Delivered";
    if (anyOpen && !anyDelivered) return "Open";
    return "PartiallyDelivered";
  },

  // ----------------------------------------------------
  // TABLE RESELECT (no side effects)
  // ----------------------------------------------------
  reselectCurrentRowOnly() {
    const sid = this.state.salesId;
    if (!sid) return;

    const rows = SalesTable_Find.data || [];
    const idx = rows.findIndex(r => (r.SalesId || "") === sid);
    if (idx >= 0) Sales_Table.setSelectedRowIndex(idx);
  },

  // ----------------------------------------------------
  // SAVE (CREATE + EDIT)
  // ----------------------------------------------------
  async save() {
    try {
      const isCreate = this.isCreateMode();

      const customerId = (SO_Customer_Sel.selectedOptionValue || "").trim();
      if (!customerId) {
        showAlert("Klant is verplicht.", "warning");
        return;
      }

      const hasDate = !!SO_RequestedRecieptDate.selectedDate;
      const hasText = !!(SO_ReqDelivText_Inp.text || "").trim();
      if (!hasDate && !hasText) {
        showAlert("Geef een leveringsdatum of leveringsperiode op.", "warning");
        return;
      }

      // CREATE
      if (isCreate) {
        const salesId = await NumberSeries.next("SALESTABLE"); // SO-xxxxx
        const doc = this.buildInsertFromForm(salesId);

        const res = await SalesTable_Insert.run({ docs: [doc] });
        const n = res?.insertedCount ?? res?.n ?? 0;
        if (n < 1) {
          showAlert("Verkooporder niet aangemaakt.", "warning");
          return;
        }

        // Refresh headerlijst (nieuwste bovenaan door sort CreatedDateTime:-1)
        await SalesTable_Find.run();

        // Selecteer rij 0 (= nieuwste) en laad cascade (lines/deliveries)
        Sales_Table.setSelectedRowIndex(0);
        await this.loadFromSelected({ reloadLines: true });

        // Zorg dat we zeker edit-mode hebben op de echte geselecteerde rij
        const sel = Sales_Table.selectedRow || {};
        this._setState({
          mode: "edit",
          _id: this._oid(sel._id),
          salesId: sel.SalesId || salesId
        });

        showAlert(`Verkooporder ${salesId} aangemaakt.`, "success");
      }

      // UPDATE
      else if (this.isEditMode()) {
        const idKey = this.state._id;
        if (!idKey) {
          showAlert("Geen ID in edit-mode.", "error");
          return;
        }

        const payload = this.buildUpdatePayload();
        await SalesTable_Update.run({
          query: { _id: { $oid: idKey } },
          update: payload
        });

        showAlert("Verkooporder opgeslagen.", "success");
      }

      // Totals updaten (op basis van huidige lines in memory)
      await this.recalcAndSaveTotals({ refreshHeaderList: true });

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan verkooporder.", "error");
    }
  },

  // ----------------------------------------------------
  // Totals & DeliveryStatus opslaan op SalesTable
  // opts.refreshHeaderList default true
  // ----------------------------------------------------
  async recalcAndSaveTotals(opts) {
    const options = { refreshHeaderList: true, ...(opts || {}) };

    const salesId = this.state.salesId || Sales_Table.selectedRow?.SalesId;
    if (!salesId) return;

    const lines = SalesLine_FindBySalesId.data || [];
    const totals = this.computeTotals(lines);
    const deliveryStatus = this.computeDeliveryStatus(lines);

    const idKey =
      this.state._id ||
      this._oid(Sales_Table.selectedRow?._id) ||
      null;

    if (!idKey) return;

    await SalesTable_Update.run({
      query: { _id: { $oid: idKey } },
      update: {
        $set: {
          Totals: totals,
          DeliveryStatus: deliveryStatus,
          LastEditedDateTime: this._now(),
          LastEditedUser: this._user()
        }
      }
    });

    if (options.refreshHeaderList) {
      await SalesTable_Find.run();
      this.reselectCurrentRowOnly();
    }
  },

  // ----------------------------------------------------
  // DELETE (simpel – later validations/cascade)
  // ----------------------------------------------------
  async delete() {
    try {
      const row = Sales_Table.selectedRow;
      const idKey = this._oid(row?._id);

      if (!idKey) {
        showAlert("Geen verkooporder geselecteerd.", "warning");
        return;
      }

      await SalesTable_Delete.run({ query: { _id: { $oid: idKey } } });

      await SalesTable_Find.run();

      this._setState({ mode: "idle", _id: null, salesId: null });
      this.resetForm();

      // lines/deliveries leeg tonen
      try { await SalesLine_FindBySalesId.run({ SalesId: "__none__" }); } catch (e) {}
      try { await SalesDelivery_FindBySalesId.run({ SalesId: "__none__" }); } catch (e) {}

      showAlert("Verkooporder verwijderd.", "success");
    } catch (e) {
      showAlert(e?.message || "Verwijderen gefaald.", "error");
    }
  },

  // ----------------------------------------------------
  // isDirty
  // ----------------------------------------------------
  isDirty() {
    // CREATE MODE → dirty zodra iets ingevuld is
    if (this.isCreateMode()) {
      return !!(
        SO_Customer_Sel.selectedOptionValue ||
        SO_Street_Inp.text ||
        SO_Zip_Inp.text ||
        SO_City_Inp.text ||
        SO_Note_Inp.text ||
        SO_RequestedRecieptDate.selectedDate ||
        SO_ReqDelivText_Inp.text
      );
    }

    // geen edit-mode → nooit dirty
    if (!this.isEditMode()) return false;

    const row = Sales_Table.selectedRow || {};
    const a = row.DeliveryAddress || {};

    const curCust = SO_Customer_Sel.selectedOptionValue || "";
    const rowCust = this._oid(row.CustomerId) || "";
    if (curCust !== rowCust) return true;

    if ((SO_Street_Inp.text || "") !== (a.Street || "")) return true;
    if ((SO_Zip_Inp.text || "") !== (a.ZipCode || "")) return true;
    if ((SO_City_Inp.text || "") !== (a.City || "")) return true;

    if ((SO_Note_Inp.text || "") !== (row.Note || "")) return true;
    if ((SO_ReqDelivText_Inp.text || "") !== (row.RequestedDeliveryDateText || "")) return true;

    const curDate = SO_RequestedRecieptDate.selectedDate || null;
    const rowDate = row.RequestedDeliveryDate || null;
    if (String(curDate || "") !== String(rowDate || "")) return true;

    return false;
  },
	// ----------------------------------------------------
	// CUSTOMER -> ADDRESS select + autofill
	// ----------------------------------------------------
	onCustomerChanged() {
		const cid = (SO_Customer_Sel.selectedOptionValue || "").trim();
		if (!cid) {
			// optioneel: clear adres select + velden
			// SO_Address_Sel.setSelectedOptionValue("");
			// SO_Street_Inp.setValue("");
			// SO_Zip_Inp.setValue("");
			// SO_City_Inp.setValue("");
			return;
		}

		const opts = this.addressOptionsForSelectedCustomer();
		// Belangrijk: als er geen adressen zijn, reset selectie en velden
		if (!opts.length) {
			try { SO_Address_Sel.setSelectedOption(""); } catch (e1) {
				try { SO_Address_Sel.setSelectedOption(""); } catch (e2) {}
			}

			SO_Street_Inp.setValue("");
			SO_Zip_Inp.setValue("");
			SO_City_Inp.setValue("");
			return;
		}

		// Default keuze: delivery + IsDefault (per type), anders eerste delivery, anders eerste
		const def =
			opts.find(o => o.Type === "delivery" && o.IsDefault) ||
			opts.find(o => o.Type === "delivery") ||
			opts[0];

		// Zet dropdown selectie en vul velden
		// (Appsmith select heeft meestal setSelectedOptionValue)
		if (def?.value) {
			SO_Address_Sel.setSelectedOption({ label: def.label, value: def.value });
			this.autofillAddressFromSelectedAddress(def.value);
		}
		
		console.log("ADDR OPTS", opts);
		console.log("PICKED", def);
	},
	addressOptionsForSelectedCustomer() {
		const cid = String(SO_Customer_Sel.selectedOptionValue || "").trim();
		if (!cid) return [];

		const list = Array.isArray(BusinessPartner_FindCustomers.data)
			? BusinessPartner_FindCustomers.data
			: [];

		const bp = list.find(x => String(this._oid(x._id)) === String(cid));
		if (!bp) return [];

		const addrsRaw = Array.isArray(bp.Addresses) ? bp.Addresses : [];

		// Filter lege adressen weg
		const addrs = addrsRaw.filter(a => a && (a.Street || a.ZipCode || a.City));
		if (!addrs.length) return [];

		const typeLabel = (t) => {
			if (t === "delivery") return "Levering";
			if (t === "invoicing") return "Facturatie";
			return t ? String(t) : "Adres";
		};

		const safe = (x) => String(x || "").trim();

		return addrs.map((a, idx) => {
			const street = safe(a.Street);
			const zip    = safe(a.ZipCode);
			const city   = safe(a.City);

			const line  = [street, [zip, city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
			const star  = a.IsDefault ? " ★" : "";
			const label = `${typeLabel(a.Type)}${star} — ${line || "—"}`;

			const value = [ safe(a.Type), street, zip, city, idx ].join("|");

			return {
				label,
				value,
				Type: safe(a.Type),          // <— BELANGRIJK
				IsDefault: !!a.IsDefault,    // <— BELANGRIJK
				idx
			};
		});
	},
	// onOptionChange van SO_Address_Sel
	autofillAddressFromSelectedAddress(forcedValue) {
		const val = (forcedValue ?? SO_Address_Sel.selectedOptionValue ?? "").trim();
		if (!val) return;

		const cid = (SO_Customer_Sel.selectedOptionValue || "").trim();
		if (!cid) return;

		const bp = (BusinessPartner_FindCustomers.data || [])
			.find(x => String(this._oid(x._id)) === String(cid));
		if (!bp) return;

		const addrs = Array.isArray(bp.Addresses) ? bp.Addresses : [];
		if (!addrs.length) return;

		// match via dezelfde value builder
		const found = (() => {
			for (let idx = 0; idx < addrs.length; idx++) {
				const a = addrs[idx];
				const key = [
					a.Type || "",
					a.Street || "",
					a.ZipCode || "",
					a.City || "",
					idx
				].join("|");
				if (String(key) === String(val)) return a;
			}
			return null;
		})();

		const a = found || addrs.find(x => x.IsDefault) || addrs[0];
		if (!a) return;

		SO_Street_Inp.setValue(a.Street || "");
		SO_Zip_Inp.setValue(a.ZipCode || "");
		SO_City_Inp.setValue(a.City || "");
	}
};