export default {
  // ----------------------------------------------------
  // STATE (voor sync locks)
  // ----------------------------------------------------
  state: { syncing: false },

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
    return (Items_FindSalable.data || []).find(i => (i.sku || "") === s) || null;
  },

  modalSelectedSku() {
    return String(SL_Item_Sel.selectedOptionValue || "").trim();
  },

  modalSelectedItem() {
    const sku = this.modalSelectedSku();
    return sku ? this.findItemBySku(sku) : null;
  },

  // ----------------------------------------------------
  // LOCATION (SalesLine niveau)
  // ----------------------------------------------------
  modalSelectedLocationId() {
    // Pas deze widgetnaam aan als jij een andere gebruikt
    // bv: SL_InventLocation_Sel, SO_LineLocation_Sel, ...
    return String(SL_Location_Sel?.selectedOptionValue || "").trim();
  },

  // ----------------------------------------------------
  // VOLUME HELPERS (zelfde logica als Purch)
  // ----------------------------------------------------
  _itemVolumeM3() {
    const item = this.modalSelectedItem();
    const v = Number(item?.attributes?.volume || 0);
    return v > 0 ? v : 0; // m3 per stuk
  },

  _isWoodWithVolume() {
    const item = this.modalSelectedItem();
    return item?.type === "HOUT" && this._itemVolumeM3() > 0;
  },

  // Snapshotvelden die we op SalesLine willen bewaren (historisch correct)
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
    const lines = SalesLine_FindBySalesId.data || [];
    const maxLine = lines.reduce((m, x) => Math.max(m, Number(x.LineNum || 0)), 0);
    return maxLine ? (maxLine + 1) : 1;
  },

  // ----------------------------------------------------
  // BUILD INSERT / UPDATE (table inline)
  // ----------------------------------------------------
  buildInsertDocFromRow(row) {
    const salesId = SalesFunctions.state.salesId;
    if (!salesId) throw new Error("Selecteer eerst een verkooporder.");

    const r = row || {};
    const sku = String(r.ItemCode || r.sku || "").trim();
    const item = this.findItemBySku(sku);
    if (!item) throw new Error("Kies een geldig artikel (SKU).");

    const snap = this.snapshotFromItem(item);
    const qty = this._num(r.QtyOrdered || 0);

    // SALES: SalesPrice
    const price = this._num(r.SalesPrice || 0);
    const { excl, vat, incl, rate } = this.calcAmounts(qty, price, snap.VatRate);

    // m3 snapshot indien hout + volume
    const v = Number(item?.attributes?.volume || 0);
    const qtyM3 = item?.type === "HOUT" && v > 0 ? this._round(qty * v, 3) : 0;

    return {
      SalesId: salesId,
      LineNum: this.nextLineNum(),

      // location op lijn
      InventLocationId: String(r.InventLocationId || "").trim() || null,

      ...snap,
      VatRate: rate,

      QtyOrdered: qty,
      QtyOrderedM3: qtyM3,

      SalesPrice: price,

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

    // SALES: SalesPrice
    const price = this._num(r.SalesPrice || 0);
    const { excl, vat, incl, rate } = this.calcAmounts(qty, price, snap.VatRate);

    const v = Number(item?.attributes?.volume || 0);
    const qtyM3 = item?.type === "HOUT" && v > 0 ? this._round(qty * v, 3) : 0;

    return {
      $set: {
        // location kan aangepast worden
        InventLocationId: String(r.InventLocationId || "").trim() || null,

        ...snap,
        VatRate: rate,

        QtyOrdered: qty,
        QtyOrderedM3: qtyM3,

        SalesPrice: price,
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
      if (!SalesFunctions.isEditMode()) {
        showAlert("Sla eerst de verkooporder header op.", "warning");
        return;
      }
      if (!row) return;

      if (!row._id) {
        const doc = this.buildInsertDocFromRow(row);
        await SalesLine_Insert.run({ docs: [doc] });
      } else {
        const idKey = this._oid(row._id);
        if (!idKey) throw new Error("Geen SalesLine _id.");

        await SalesLine_Update.run({
          query: { _id: { "$oid": idKey } },
          update: this.buildUpdatePayloadFromRow(row)
        });
      }

      await SalesLine_FindBySalesId.run({ SalesId: SalesFunctions.state.salesId });
      await SalesFunctions.recalcAndSaveTotals({ refreshHeaderList: true });

      showAlert("Regel opgeslagen.", "success");
    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan regel.", "error");
    }
  },

  // ----------------------------------------------------
  // MODAL: INIT/OPEN/CLOSE
  // ----------------------------------------------------
  async openAddModal() {
    if (!SalesFunctions.isEditMode()) {
      showAlert("Selecteer eerst een verkooporder.", "warning");
      return;
    }

    if (!Array.isArray(Items_FindSalable.data) || Items_FindSalable.data.length === 0) {
      await Items_FindSalable.run();
    }

    // locations (indien je die selector gebruikt)
    if (typeof Invent_Locations_FindAll?.run === "function") {
      if (!Array.isArray(Invent_Locations_FindAll.data) || Invent_Locations_FindAll.data.length === 0) {
        await Invent_Locations_FindAll.run();
      }
    }

    SL_Item_Sel.setSelectedOption("");
    SL_Qty_Inp.setValue(1);
    SL_QtyM3_Inp.setValue("");
    SL_Price_Inp.setValue(0);
    SL_PriceM3_Inp.setValue("");

    // default location: probeer eerst table last value, anders niets
    if (SL_Location_Sel?.setSelectedOption) {
      SL_Location_Sel.setSelectedOption(SL_Location_Sel.selectedOptionValue || "");
    }

    showModal(SL_Add_Modal.name);
  },

  closeAddModal() {
    closeModal(SL_Add_Modal.name);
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

  onModalItemChange() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        SL_QtyM3_Inp.setValue("");
        SL_PriceM3_Inp.setValue("");
        return;
      }
      this.syncFromQty();
      this.syncFromPrice();
    });
  },

  syncFromQty() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        SL_QtyM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const qty = this._num(SL_Qty_Inp.value || 0);
      SL_QtyM3_Inp.setValue(this._round(qty * v, 3));
    });
  },

  syncFromQtyM3() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        showAlert("m³ ingave kan enkel voor HOUT met volume.", "warning");
        SL_QtyM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const qtyM3 = this._num(SL_QtyM3_Inp.value || 0);

      const qty = qtyM3 / v;
      SL_Qty_Inp.setValue(Math.round(qty));
      SL_QtyM3_Inp.setValue(this._round(qtyM3, 3));
    });
  },

  syncFromPrice() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        SL_PriceM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const price = this._num(SL_Price_Inp.value || 0);
      SL_PriceM3_Inp.setValue(price ? this._round(price / v, 6) : "");
    });
  },

  syncFromPriceM3() {
    this._withSyncLock(() => {
      if (!this._isWoodWithVolume()) {
        showAlert("€/m³ kan enkel voor HOUT met volume.", "warning");
        SL_PriceM3_Inp.setValue("");
        return;
      }
      const v = this._itemVolumeM3();
      const priceM3 = this._num(SL_PriceM3_Inp.value || 0);
      SL_Price_Inp.setValue(priceM3 ? this._round(priceM3 * v, 6) : "");
    });
  },

  // ----------------------------------------------------
  // INSERT FROM MODAL
  // ----------------------------------------------------
  async insertFromModal() {
    try {
      if (!SalesFunctions.isEditMode()) {
        showAlert("Selecteer eerst een verkooporder.", "warning");
        return;
      }

      const salesId = SalesFunctions.state.salesId;
      const item = this.modalSelectedItem();
      if (!item) {
        showAlert("Kies een geldig artikel.", "warning");
        return;
      }

      const locId = this.modalSelectedLocationId();
      if (!locId) {
        showAlert("Kies een voorraadlocatie.", "warning");
        return;
      }

      const qty = this._num(SL_Qty_Inp.value || 0);
      const price = this._num(SL_Price_Inp.value || 0);

      if (qty <= 0) {
        showAlert("Aantal moet groter zijn dan 0.", "warning");
        return;
      }

      const snap = this.snapshotFromItem(item);
      const lineNum = this.nextLineNum();
      const { excl, vat, incl, rate } = this.calcAmounts(qty, price, snap.VatRate);

      const isWood = item?.type === "HOUT";
      const v = Number(item?.attributes?.volume || 0);
      const qtyM3 =
        isWood && v > 0
          ? (this._num(SL_QtyM3_Inp.value || 0) || this._round(qty * v, 3))
          : 0;

      const now = this._now();
      const user = this._user();

      const doc = {
        SalesId: salesId,
        LineNum: lineNum,

        InventLocationId: locId,

        ...snap,
        VatRate: rate,

        QtyOrdered: qty,
        QtyOrderedM3: qtyM3,

        SalesPrice: price,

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

      await SalesLine_Insert.run({ docs: [doc] });
      await SalesLine_FindBySalesId.run({ SalesId: salesId });
      await SalesFunctions.recalcAndSaveTotals({ refreshHeaderList: true });

      this.closeAddModal();
      showAlert("Regel toegevoegd.", "success");
    } catch (e) {
      showAlert(e?.message || "Fout bij toevoegen regel.", "error");
    }
  },

  // ----------------------------------------------------
  // PLANNED DRAFT (Sales deliveries)
  // ----------------------------------------------------
  plannedDraftMap() {
    const rows = SDL_FindPlannedBySalesId.data || [];
    const map = {};

    for (const r of rows) {
      // SDL_FindPlannedBySalesId projecteert: SalesLineId, QtyPlannedDraft
      const sid = (r.SalesLineId?.$oid || r.SalesLineId || "").toString();
      if (!sid) continue;
      map[sid] = Number(r.QtyPlannedDraft || 0);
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