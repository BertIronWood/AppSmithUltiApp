export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  // mode : "idle" | "edit" | "create"
  // _id  : Mongo _id van geselecteerde PurchTable (string $oid)
  // purchId : AO-xxxxx
  state: { mode: "idle", _id: null, purchId: null },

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
			const ord = Number(line.QtyOrdered || 0);
			const rec = Number(line.QtyReceived || 0);
			const can = Number(line.QtyCancelled || 0);
			return ord - rec - can;
		},

  // ----------------------------------------------------
  // MODE HELPERS
  // ----------------------------------------------------
  isEditMode() {
    return this.state.mode === "edit" && !!this.state._id && !!this.state.purchId;
  },

  isCreateMode() {
    return this.state.mode === "create";
  },
	
	async initPage() {
		// 1) Data laden (vermijd double run)
		if (!Array.isArray(PurchTable_Find.data) || PurchTable_Find.data.length === 0) {
			await PurchTable_Find.run();
		}
		/*
		if (PurchTable_Find.data.length > 0) {
			Purch_Table.setSelectedRowIndex(0);
			this.onPurchSelected();
		}*/
		this.onPurchSelected();

	},
	deliveryRefsMap() {
		const dels = PurchDelivery_FindRefsByPrchId.data || [];
		const map = {};

		for (const d of dels) {
			const pid = (d.PurchId || "").trim();
			const ref = (d.Reference || "").trim();
			if (!pid || !ref) continue;

			map[pid] = map[pid] || [];
			map[pid].push(ref);
		}

		// unique per PO
		for (const pid of Object.keys(map)) {
			map[pid] = [...new Set(map[pid])];
		}

		return map;
	},

  // ----------------------------------------------------
  // FORM RESET / FILL
  // ----------------------------------------------------
  resetForm() {
    resetWidget("PO_Supplier_Sel");
    resetWidget("PO_Location_Sel");
    resetWidget("PO_Street_Inp");
    resetWidget("PO_Zip_Inp");
    resetWidget("PO_City_Inp");
		PO_RequestedRecieptDate.setValue(null);
    resetWidget("PO_ReqDelivText_Inp");
		resetWidget("PO_Note_Inp");
  },
	
	async onPurchSelected(opts = {}) {
    const {
      preferDeliveryIndex = 0,   // standaard: eerste delivery
      clearIfNoDelivery = true
    } = opts;

    // 0) Guard: als er geen selectedRow is, alles leegmaken
    const purch = Purch_Table.selectedRow;
    const purchId = purch?.PurchId;
		
    if (!purchId) {
      // optioneel: clear tables/state
      await PurchLine_FindByPurchId.run({ PurchId: "__none__" }).catch(() => {});
      await PurchDelivery_FindByPurchId.run({ PurchId: "__none__" }).catch(() => {});
      await PurchDeliveryLine_FindByDelId.run({ DeliveryId: "__none__" }).catch(() => {});
      PD_Table.setSelectedRowIndex(-1);
			this._setState({ mode: "idle", _id: null, purchId: null });
      this.resetForm();
      return;
    }

    // 1) context/state laden (jouw bestaande functie)
		const idKey = this._oid(Purch_Table.selectedRow._id);
		this._setState({ mode: "edit", _id: idKey, purchId });
    //await PurchFunctions.loadFromSelected();

    // 2) lines + deliveries ophalen voor deze PurchId
    await PurchLine_FindByPurchId.run({ PurchId: purchId });
		await PDL_FindPlannedByPurchId.run();
    await PurchDelivery_FindByPurchId.run({ PurchId: purchId });

    const dels = PurchDelivery_FindByPurchId.data || [];

    if (dels.length) {
      // 3) kies een delivery (meestal 0)
      const idx = Math.max(0, Math.min(preferDeliveryIndex, dels.length - 1));
      PD_Table.setSelectedRowIndex(idx);

      // 4) NIET vertrouwen op PD_Table.onRowSelected → expliciet lines laden
      const del = dels[idx];
      const delId = del?.DeliveryId;
      if (delId) {
        await PurchDeliveryLine_FindByDelId.run({ DeliveryId: delId });
      } else {
        // rare case: delivery zonder id
        await PurchDeliveryLine_FindByDelId.run({ DeliveryId: "__none__" }).catch(() => {});
      }
    } else {
      PD_Table.setSelectedRowIndex(-1);

      if (clearIfNoDelivery) {
        // leegmaken delivery lines (zorgt dat je PDL_Table leeg toont)
        await PurchDeliveryLine_FindByDelId.run({ DeliveryId: "__none__" }).catch(() => {});
      }
    }
  },
  // ----------------------------------------------------
  // INIT NEW (CREATE MODE)
  // onClick Purch_New_Btn
  // ----------------------------------------------------
  initNew() {
    this._setState({ mode: "create", _id: null, purchId: null });
    this.resetForm();

    // default locatie = eerste actieve locatie
    const first = (Invent_Locations_FindAll.data || []).find(l => l.IsActive !== false);
    if (first?.InventLocationId) {
      PO_Location_Sel.setSelectedOption(first.InventLocationId);
      this.autofillAddressFromLocation();
    }
  },

  // ----------------------------------------------------
  // Autofill address from Invent_Locations
  // onOptionChange PO_Location_Sel
  // ----------------------------------------------------
  autofillAddressFromLocation() {
    const locId = PO_Location_Sel.selectedOptionValue;
    const locs = Invent_Locations_FindAll.data || [];
    const loc = locs.find(x => x.InventLocationId === locId) || null;
    if (!loc) return;

    const a = loc.Address || {};
    PO_Street_Inp.setValue(a.Street || "");
    PO_Zip_Inp.setValue(a.ZipCode || "");
    PO_City_Inp.setValue(a.City || "");
  },

  // ----------------------------------------------------
  // BUILD INSERT / UPDATE (PurchTable)
  // ----------------------------------------------------
  _supplierNameById(supplierId) {
    const sid = (supplierId || "").trim();
    if (!sid) return "";
    const sup = (BusinessPartner_FindSuppliers.data || [])
      .find(x => (this._oid(x._id) === sid));
    return sup?.Name || "";
  },
	async updateOrderStage(id, fromStage, toStage) {
		// 🔑 normaliseer ALTIJD naar value
		const next = this.purchOrderStageValue(toStage);

		if (next === "Completed") {
			const receipt = String(Purch_Table.triggeredRow?.ReceiptStatus || "");
			if (receipt !== "Volledig ontvangen") {
				showAlert(
					"Je kan pas 'Gereed' zetten wanneer alles volledig ontvangen is.",
					"warning"
				);
				return;
			}
		}

		await PurchTable_Update.run({
			query: { _id: { "$oid": this._oid(id) } },
			update: {
				$set: {
					OrderStage: next,
					LastEditedDateTime: this._now(),
					LastEditedUser: this._user()
				}
			}
		});

		await PurchTable_Find.run();
		this.reselectCurrentRowOnly();
	},
	
	purchOrderStageValue(x) {
		const s = String(x || "");

		// 1) als het al een geldige value is → meteen terug
		const direct = Domain.PURCH_ORDER_STAGES.find(o => o.value === s);
		if (direct) return direct.value;

		// 2) anders proberen matchen op label
		const byLabel = Domain.PURCH_ORDER_STAGES.find(o => o.label === s);
		if (byLabel) return byLabel.value;

		// 3) fallback (laatste redmiddel)
		return s;
	},

  buildInsertFromForm(purchId) {
    const now = this._now();
    const user = this._user();

    const supplierId = (PO_Supplier_Sel.selectedOptionValue || "").trim();

    return {
      PurchId: purchId,

      SupplierId: supplierId ? { "$oid": supplierId } : null,
      SupplierName: this._supplierNameById(supplierId),

      DeliveryInventLocationId: PO_Location_Sel.selectedOptionValue || "",
      DeliveryAddress: {
        Street: PO_Street_Inp.text || "",
        ZipCode: PO_Zip_Inp.text || "",
        City: PO_City_Inp.text || ""
      },

			Note: PO_Note_Inp.text,
      RequestedDeliveryDate: PO_RequestedRecieptDate.selectedDate || null,
			RequestedDeliveryDateText: PO_ReqDelivText_Inp.text,

      OrderStage: "Draft",
      ReceiptStatus: "Open",

      Totals: {
        AmountExcl: 0,
        VAT: 0,
        AmountIncl: 0,
        VATByRate: []
      },

      CreatedDateTime: now,
      CreatedUser: user,
      LastEditedDateTime: now,
      LastEditedUser: user
    };
  },

  buildUpdatePayload() {
    const now = this._now();
    const user = this._user();

    const supplierId = (PO_Supplier_Sel.selectedOptionValue || "").trim();

    return {
      $set: {
        SupplierId: supplierId ? { "$oid": supplierId } : null,
        SupplierName: this._supplierNameById(supplierId),

        DeliveryInventLocationId: PO_Location_Sel.selectedOptionValue || "",
        DeliveryAddress: {
          Street: PO_Street_Inp.text || "",
          ZipCode: PO_Zip_Inp.text || "",
          City: PO_City_Inp.text || ""
        },

				Note: PO_Note_Inp.text,
        RequestedDeliveryDate: PO_RequestedRecieptDate.selectedDate || null,
				RequestedDeliveryDateText: PO_ReqDelivText_Inp.text,

        LastEditedDateTime: now,
        LastEditedUser: user
      }
    };
  },

  // ----------------------------------------------------
  // TOTALS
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
      const excl = Number(l.LineAmountExcl ?? (Number(l.QtyOrdered || 0) * Number(l.PurchPrice || 0)) ?? 0);
      const vr   = Number(l.VatRate ?? 0);
      const lv   = Number(l.LineVAT ?? (excl * vr / 100) ?? 0);
      const li   = Number(l.LineAmountIncl ?? (excl + lv) ?? 0);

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

  computeReceiptStatus(lines) {
		const rows = Array.isArray(lines) ? lines : [];
		if (!rows.length) return "Open";

		const anyReceived = rows.some(l => Number(l.QtyReceived || 0) > 0);

		// "Closed" = niets meer open (ordered - received - cancelled <= 0)
		const allClosed = rows.every(l => this._qtyOpen(l) <= 0);
		const anyOpen   = rows.some(l => this._qtyOpen(l) > 0);

		if (allClosed) return "Received";
		if (anyOpen && !anyReceived) return "Open";
		return "PartiallyReceived";
	},


  // ----------------------------------------------------
  // TABLE RESELECT (no side effects)
  // ----------------------------------------------------
  reselectCurrentRowOnly() {
    const pid = this.state.purchId;
    if (!pid) return;

    const rows = PurchTable_Find.data || [];
    const idx = rows.findIndex(r => (r.PurchId || "") === pid);
    if (idx >= 0) Purch_Table.setSelectedRowIndex(idx);
		
  },

  // ----------------------------------------------------
  // SAVE (CREATE + EDIT)
  // ----------------------------------------------------
  async save() {
    try {
      const isCreate = this.isCreateMode();

      const supplierId = (PO_Supplier_Sel.selectedOptionValue || "").trim();
      if (!supplierId) {
        showAlert("Leverancier is verplicht.", "warning");
        return;
      }
			
			const hasDate = !!PO_RequestedRecieptDate.selectedDate;
			const hasText = !!(PO_ReqDelivText_Inp.text || "").trim();

			if (!hasDate && !hasText) {
				showAlert(
					"Geef een leveringsdatum of een leveringsperiode op.",
					"warning"
				);
				return;
			}

      // CREATE
      if (isCreate) {
        const purchId = await NumberSeries.next("PURCHTABLE"); // PO-xxxxx
        const doc = this.buildInsertFromForm(purchId);

        const res = await PurchTable_Insert.run({ docs: [doc] });
        const n = res?.insertedCount ?? res?.n ?? 0;
        if (n < 1) {
          showAlert("Aankooporder niet aangemaakt.", "warning");
          return;
        }

        // Refresh headerlijst (nieuwste bovenaan door sort CreatedDateTime:-1)
				await PurchTable_Find.run();

				// Selecteer rij 0 (= nieuwste) en laad cascade (lines/deliveries)
				Purch_Table.setSelectedRowIndex(0);
				await this.onPurchSelected({ preferDeliveryIndex: 0 });

				// Zorg dat we zeker edit-mode hebben op de echte geselecteerde rij
				const sel = Purch_Table.selectedRow || {};
				this._setState({
					mode: "edit",
					_id: this._oid(sel._id),
					purchId: sel.PurchId || purchId
				});

				showAlert(`Aankooporder ${purchId} aangemaakt.`, "success");
      }

      // UPDATE
      else if (this.isEditMode()) {
        const idKey = this.state._id;
        if (!idKey) {
          showAlert("Geen ID in edit-mode.", "error");
          return;
        }

        const payload = this.buildUpdatePayload();
        await PurchTable_Update.run({
          query: { _id: { "$oid": idKey } },
          update: payload
        });

        showAlert("Aankooporder opgeslagen.", "success");
      }

      // Totals updaten (op basis van huidige lines in memory)
      await this.recalcAndSaveTotals({ refreshHeaderList: true });

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan aankooporder.", "error");
    }
  },

  // ----------------------------------------------------
  // Totals & ReceiptStatus opslaan op PurchTable
  // opts.refreshHeaderList default true
  // ----------------------------------------------------
  async recalcAndSaveTotals(opts) {
    const options = { refreshHeaderList: true, ...(opts || {}) };

    const purchId = this.state.purchId || Purch_Table.selectedRow?.PurchId;
    if (!purchId) return;

    const lines = PurchLine_FindByPurchId.data || [];
    const totals = this.computeTotals(lines);
    const receiptStatus = this.computeReceiptStatus(lines);

    const idKey =
      this.state._id ||
      this._oid(Purch_Table.selectedRow?._id) ||
      null;

    if (!idKey) return;

    const update = {
      $set: {
        Totals: totals,
        ReceiptStatus: receiptStatus,
        LastEditedDateTime: this._now(),
        LastEditedUser: this._user()
      }
    };

    await PurchTable_Update.run({
      query: { _id: { "$oid": idKey } },
      update
    });

    // Alleen de headerlijst refreshen (geen loadFromSelected → voorkomt PurchLine extra refresh)
    if (options.refreshHeaderList) {
      await PurchTable_Find.run();
      this.reselectCurrentRowOnly();
    }
  },

  // ----------------------------------------------------
  // DELETE (simpel – later validations/cascade)
  // ----------------------------------------------------
  async delete() {
    try {
      const row = Purch_Table.selectedRow;
      const idKey = this._oid(row?._id);

      if (!idKey) {
        showAlert("Geen aankooporder geselecteerd.", "warning");
        return;
      }

      await PurchTable_Delete.run({ query: { _id: { "$oid": idKey } } });

      await PurchTable_Find.run();

      // terug naar idle (geen initNew auto)
      this._setState({ mode: "idle", _id: null, purchId: null });
      this.resetForm();

      // lines leeg tonen
      await PurchLine_FindByPurchId.run();

      showAlert("Aankooporder verwijderd.", "success");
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
        PO_Supplier_Sel.selectedOptionValue ||
        PO_Location_Sel.selectedOptionValue ||
        PO_Street_Inp.text ||
        PO_Zip_Inp.text ||
        PO_City_Inp.text ||
				PO_Note_Inp.text ||
        PO_RequestedRecieptDate.selectedDate ||
				PO_ReqDelivText_Inp.text
      );
    }

    // GEEN edit-mode → nooit dirty
    if (!this.isEditMode()) return false;

    const row = Purch_Table.selectedRow || {};
    const a = row.DeliveryAddress || {};

    const curSup = PO_Supplier_Sel.selectedOptionValue || "";
    const rowSup = this._oid(row.SupplierId) || "";
    if (curSup !== rowSup) return true;

    if ((PO_Location_Sel.selectedOptionValue || "") !== (row.DeliveryInventLocationId || "")) return true;

    if ((PO_Street_Inp.text || "") !== (a.Street || "")) return true;
    if ((PO_Zip_Inp.text || "") !== (a.ZipCode || "")) return true;
    if ((PO_City_Inp.text || "") !== (a.City || "")) return true;
		if ((PO_Note_Inp.text || "") !== (row.Note || "")) return true;
		if ((PO_ReqDelivText_Inp.text || "") !==(row.RequestedDeliveryDateText || "")) return true;
    const curDate = PO_RequestedRecieptDate.selectedDate || null;
    const rowDate = row.RequestedDeliveryDate || null;
    if (String(curDate || "") !== String(rowDate || "")) return true;

    return false;
  }
};
