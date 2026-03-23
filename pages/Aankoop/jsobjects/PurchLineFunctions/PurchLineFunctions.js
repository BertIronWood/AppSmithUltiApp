export default {
  // ----------------------------------------------------
  // STATE (voor sync locks)
  // ----------------------------------------------------
  state: {
    syncing: false
  },

  // ----------------------------------------------------
  // BASIC HELPERS
  // ----------------------------------------------------
  _num(x) {
    const n = Number(x);
    return isFinite(n) ? n : 0;
  },

  _round(x, d = 3) {
    const n = this._num(x);
    const p = Math.pow(10, d);
    return Math.round(n * p) / p;
  },

  _oid(x) {
    return x?.$oid || x || null;
  },

  _user() {
    return appsmith.user.email || "unknown";
  },

  _now() {
    return moment().toISOString();
  },

  // ----------------------------------------------------
  // ITEM LOOKUP
  // ----------------------------------------------------
  findItemBySku(sku) {
    const s = String(sku || "").trim();
    if (!s) return null;
    return (Items_FindPurchaseable.data || []).find(i => (i.sku || "") === s) || null;
  },

  modalSelectedSku() {
    return String(PL_Item_Sel.selectedOptionValue || "").trim();
  },

  modalSelectedItem() {
    const sku = this.modalSelectedSku();
    return sku ? this.findItemBySku(sku) : null;
  },

  _itemVolumeM3() {
    const item = this.modalSelectedItem();
    const v = Number(item?.attributes?.volume || 0);
    return v > 0 ? v : 0; // m3 per stuk
  },

  _isWoodWithVolume() {
    const item = this.modalSelectedItem();
    return item?.type === "HOUT" && this._itemVolumeM3() > 0;
  },

  // Snapshotvelden die we op PurchLine willen bewaren (historisch correct)
  snapshotFromItem(item) {
    if (!item) return null;
    return {
      ItemId: this._oid(item._id) ? { "$oid": this._oid(item._id) } : null,
      ItemCode: item.sku,
      ItemName: item.name || "",
      UOM: item.uom || "",
      VatRate: Number(item.vatRate ?? 21)
    };
  },

  // ----------------------------------------------------
  // CALCULATIONS
  // ----------------------------------------------------
  calcAmounts(qty, price, rate) {
    const q = this._num(qty);
    const p = this._num(price);
    const r = this._num(rate ?? 21);

    const excl = this._round(q * p, 2);
    const vat  = this._round(excl * r / 100, 2);
    const incl = this._round(excl + vat, 2);

    return { excl, vat, incl, rate: r };
  },

  qtyOpen(row) {
    return (
      this._num(row?.QtyOrdered || 0)
      - this._num(row?.QtyReceived || 0)
      - this._num(row?.QtyCancelled || 0)
    );
  },

  qtyOpenBg(row) {
    return this.qtyOpen(row) > 0
      ? "rgba(255, 152, 0, 0.15)"   // oranje pastel
      : "rgba(76, 175, 80, 0.15)";  // groen pastel
  },

  // ----------------------------------------------------
  // LINE NUM
  // ----------------------------------------------------
  nextLineNum() {
    const lines = PurchLine_FindByPurchId.data || [];
    const maxLine = lines.reduce((m, x) => Math.max(m, Number(x.LineNum || 0)), 0);
    return maxLine ? (maxLine + 1) : 1;
  },

  // ----------------------------------------------------
  // BUILD INSERT / UPDATE (table inline)
  // ----------------------------------------------------
  buildInsertDocFromRow(row) {
    const purchId = PurchFunctions.state.purchId;
    if (!purchId) throw new Error("Selecteer eerst een aankooporder.");

    const r = row || {};
    const sku = String(r.ItemCode || r.sku || "").trim();
    const item = this.findItemBySku(sku);
    if (!item) throw new Error("Kies een geldig artikel (SKU).");

    const snap = this.snapshotFromItem(item);
    const qty = this._num(r.QtyOrdered || 0);
    const price = this._num(r.PurchPrice || 0);

    const { excl, vat, incl, rate } = this.calcAmounts(qty, price, snap.VatRate);

    // m3 snapshot indien hout + volume
    const v = Number(item?.attributes?.volume || 0);
    const qtyM3 = item?.type === "HOUT" && v > 0 ? this._round(qty * v, 3) : 0;

    return {
      PurchId: purchId,
      LineNum: this.nextLineNum(),

      ...snap,

      QtyOrdered: qty,
      QtyOrderedM3: qtyM3,

      PurchPrice: price,

      LineAmountExcl: excl,
      LineVAT: vat,
      LineAmountIncl: incl,

      QtyReceived: this._num(r.QtyReceived || 0),
      QtyCancelled: this._num(r.QtyCancelled || 0)
    };
  },

  buildUpdatePayloadFromRow(row) {
    const r = row || {};
    const sku = String(r.ItemCode || r.sku || "").trim();
    const item = this.findItemBySku(sku);
    if (!item) throw new Error("Kies een geldig artikel (SKU).");

    const snap = this.snapshotFromItem(item);
    const qty = this._num(r.QtyOrdered || 0);
    const price = this._num(r.PurchPrice || 0);

    const { excl, vat, incl, rate } = this.calcAmounts(qty, price, snap.VatRate);

    // m3 snapshot opnieuw berekenen (historisch blijft dit bij update mee in lijn)
    const v = Number(item?.attributes?.volume || 0);
    const qtyM3 = item?.type === "HOUT" && v > 0 ? this._round(qty * v, 3) : 0;

    return {
      $set: {
        ...snap,
        VatRate: rate,

        QtyOrdered: qty,
        QtyOrderedM3: qtyM3,

        PurchPrice: price,
        LineAmountExcl: excl,
        LineVAT: vat,
        LineAmountIncl: incl,

        LastEditedDateTime: this._now(),
        LastEditedUser: this._user()
      }
    };
  },

  // ----------------------------------------------------
  // SAVE INLINE (TABLE)
  // ----------------------------------------------------
  async saveRow(row) {
    try {
      if (!PurchFunctions.isEditMode()) {
        showAlert("Sla eerst de aankooporder header op.", "warning");
        return;
      }
      if (!row) return;

      if (!row._id) {
        const doc = this.buildInsertDocFromRow(row);
        await PurchLine_Insert.run({ docs: [doc] });
      } else {
        const idKey = this._oid(row._id);
        if (!idKey) throw new Error("Geen PurchLine _id.");

        await PurchLine_Update.run({
          query: { _id: { "$oid": idKey } },
          update: this.buildUpdatePayloadFromRow(row)
        });
      }

      await PurchLine_FindByPurchId.run();
      await PurchFunctions.recalcAndSaveTotals({ refreshHeaderList: true });

      showAlert("Regel opgeslagen.", "success");
    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan regel.", "error");
    }
  },

  // ----------------------------------------------------
  // MODAL: INIT/OPEN/CLOSE
  // ----------------------------------------------------
  async openAddModal() {
    if (!PurchFunctions.isEditMode()) {
      showAlert("Selecteer eerst een aankooporder.", "warning");
      return;
    }

    if (!Array.isArray(Items_FindPurchaseable.data) || Items_FindPurchaseable.data.length === 0) {
      await Items_FindPurchaseable.run();
    }

    PL_Item_Sel.setSelectedOption("");
    PL_Qty_Inp.setValue(1);
    PL_QtyM3_Inp.setValue("");
    PL_Price_Inp.setValue(0);
    PL_PriceM3_Inp.setValue("");

    showModal(PL_Add_Modal.name);
  },

  closeAddModal() {
    closeModal(PL_Add_Modal.name);
  },

  // ----------------------------------------------------
  // MODAL: SYNC (Qty<->M3, Price<->PriceM3)
  // ----------------------------------------------------
  _withSyncLock(fn) {
    if (this.state.syncing) return;
    this.state = { ...(this.state || {}), syncing: true };
    try {
      fn();
    } finally {
      this.state = { ...(this.state || {}), syncing: false };
    }
  },

  // call this on PL_Item_Sel onOptionChange
  onModalItemChange() {
    this._withSyncLock(() => {
      // reset derived fields
      if (!this._isWoodWithVolume()) {
        PL_QtyM3_Inp.setValue("");
        PL_PriceM3_Inp.setValue("");
        return;
      }
      // init m3 + price/m3 from existing pcs/price
      this.syncFromQty();
      this.syncFromPrice();
    });
  },

  // call this on PL_Qty_Inp onSubmit
  syncFromQty() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        PL_QtyM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const qty = this._num(PL_Qty_Inp.value || 0);
      PL_QtyM3_Inp.setValue(this._round(qty * v, 3));
    });
  },

  // call this on PL_QtyM3_Inp onSubmit
  syncFromQtyM3() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        showAlert("m³ ingave kan enkel voor HOUT met volume.", "warning");
        PL_QtyM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const qtyM3 = this._num(PL_QtyM3_Inp.value || 0);

      // stuks: afronden naar integer (pas aan als je decimals wil)
      const qty = qtyM3 / v;
      PL_Qty_Inp.setValue(Math.round(qty));

      // normaliseer m3
      PL_QtyM3_Inp.setValue(this._round(qtyM3, 3));
    });
  },

  // call this on PL_Price_Inp onSubmit
  syncFromPrice() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        PL_PriceM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const price = this._num(PL_Price_Inp.value || 0);
      PL_PriceM3_Inp.setValue(price ? this._round(price / v, 6) : "");
    });
  },

  // call this on PL_PriceM3_Inp onSubmit
  syncFromPriceM3() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        showAlert("€/m³ kan enkel voor HOUT met volume.", "warning");
        PL_PriceM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const priceM3 = this._num(PL_PriceM3_Inp.value || 0);
      PL_Price_Inp.setValue(priceM3 ? this._round(priceM3 * v, 6) : "");
    });
  },

  // ----------------------------------------------------
  // INSERT FROM MODAL
  // ----------------------------------------------------
  async insertFromModal() {
    try {
      if (!PurchFunctions.isEditMode()) {
        showAlert("Selecteer eerst een aankooporder.", "warning");
        return;
      }

      const purchId = PurchFunctions.state.purchId;
      const item = this.modalSelectedItem();
      if (!item) {
        showAlert("Kies een geldig artikel.", "warning");
        return;
      }

      const qty = this._num(PL_Qty_Inp.value || 0);
      const price = this._num(PL_Price_Inp.value || 0);
      if (qty <= 0) {
        showAlert("Aantal moet groter zijn dan 0.", "warning");
        return;
      }

      const snap = this.snapshotFromItem(item);
      const lineNum = this.nextLineNum();
      const { excl, vat, incl, rate } = this.calcAmounts(qty, price, snap.VatRate);

      // QtyOrderedM3: neem input indien hout+volume, anders 0
      const isWood = item?.type === "HOUT";
      const v = Number(item?.attributes?.volume || 0);
      const qtyM3 =
        isWood && v > 0
          ? (this._num(PL_QtyM3_Inp.value || 0) || this._round(qty * v, 3))
          : 0;

      const now = this._now();
      const user = this._user();

      const doc = {
        PurchId: purchId,
        LineNum: lineNum,

        ...snap,
        VatRate: rate,

        QtyOrdered: qty,
        QtyOrderedM3: qtyM3,

        PurchPrice: price,

        LineAmountExcl: excl,
        LineVAT: vat,
        LineAmountIncl: incl,

        QtyReceived: 0,
        QtyCancelled: 0,

        CreatedDateTime: now,
        CreatedUser: user,
        LastEditedDateTime: now,
        LastEditedUser: user
      };

      await PurchLine_Insert.run({ docs: [doc] });
      await PurchLine_FindByPurchId.run();
      await PurchFunctions.recalcAndSaveTotals({ refreshHeaderList: true });

      this.closeAddModal();
      showAlert("Regel toegevoegd.", "success");
    } catch (e) {
      showAlert(e?.message || "Fout bij toevoegen regel.", "error");
    }
  },
	plannedDraftMap() {
		const rows = PDL_FindPlannedByPurchId.data || [];
		const map = {};
		for (const r of rows) {
			const id = (r.PurchLineId?.$oid || r.PurchLineId || "").toString();
			if (!id) continue;
			map[id] = Number(r.QtyPlannedDraft || 0);
		}
		return map;
	},

	qtyPlannedDraft(line) {
		const id = (line?._id?.$oid || line?._id || "").toString();
		if (!id) return 0;
		const map = this.plannedDraftMap();
		return Number(map[id] || 0);
	},

	qtyAvailableToPlan(line) {
		return this.qtyOpen(line) - this.qtyPlannedDraft(line);
	},

	qtyPlannedBg(line) {
		return this.qtyPlannedDraft(line) > 0
			? "rgba(255, 152, 0, 0.12)"
			: "transparent";
	}
};
