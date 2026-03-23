export default {
  state: {
    mode: "create",     // "create" | "edit"
    workOrderId: null,
    hasPOs: false,
    linkedPOs: []
  },

  _now() {
    return moment().toISOString();
  },

  _user() {
    return appsmith.user.email || "unknown";
  },

  _findPalletBySku(sku) {
    const s = String(sku || "").trim();
    return (Items_FindPallets.data || []).find(i => String(i.sku || "").trim() === s) || null;
  },

  _rowWorkOrderId(row) {
    return row?.WorkOrderId || row?.workOrderId || null;
  },

  _num(v) {
    const n = Number(v || 0);
    return Number.isFinite(n) ? n : 0;
  },

  _escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  _statusLabel(statusValue) {
    const hit = (Domain.WO_STATUS || []).find(x => String(x.value) === String(statusValue));
    return hit?.label || statusValue || "";
  },

  isEditMode() {
    return this.state.mode === "edit";
  },

  hasStartedProduction() {
    return !!this.state.hasPOs;
  },

  async _refreshHasPOs(workOrderId) {
    await ProdPO_FindByWorkOrderId.run({ workOrderId });

    const pos = Array.isArray(ProdPO_FindByWorkOrderId.data)
      ? ProdPO_FindByWorkOrderId.data
      : [];

    this.state.linkedPOs = pos;
    this.state.hasPOs = pos.length > 0;

    return this.state.hasPOs;
  },

  getLinkedPOs() {
    return Array.isArray(this.state.linkedPOs) ? this.state.linkedPOs : [];
  },

  async startCreate() {
    this.state.mode = "create";
    this.state.workOrderId = null;
    this.state.hasPOs = false;
    this.state.linkedPOs = [];

    WO_PalletSku_Sel.setSelectedOption("");
    WO_QtyPlanned_Inp.setValue(0);
    WO_DueDate_Dp.setValue(null);
    WO_Status_Sel.setSelectedOption("Open");
    WO_Notes_Inp.setValue("");

    showModal(WO_Mdl.name);
  },

  async startEdit(row) {
    const r = row || WO_Table.selectedRow;
    const workOrderId = this._rowWorkOrderId(r);

    if (!workOrderId) {
      showAlert("Selecteer eerst een werkorder.", "warning");
      return;
    }

    this.state.mode = "edit";
    this.state.workOrderId = workOrderId;

    await this._refreshHasPOs(workOrderId);

    WO_PalletSku_Sel.setSelectedOption(r.PalletSku || "");
    WO_QtyPlanned_Inp.setValue(this._num(r.QtyPlanned));
    WO_DueDate_Dp.setValue(r.DueDate || null);
		WO_Status_Sel.setSelectedOption( r.RawStatus);
    WO_Notes_Inp.setValue(String(r.Notes || ""));

    showModal(WO_Mdl.name);
  },

  async saveFromModal() {
    try {
      const sku = WO_PalletSku_Sel.selectedOptionValue;
      const qty = this._num(WO_QtyPlanned_Inp.value);
      const status = WO_Status_Sel.selectedOptionValue || "Open";
      const due = WO_DueDate_Dp.selectedDate || null;
      const notes = String(WO_Notes_Inp?.text || WO_Notes_Inp?.value || "").trim();

      if (!sku) {
        return showAlert("Kies een pallet artikel.", "warning");
      }

      if (qty <= 0) {
        return showAlert("Aantal moet > 0 zijn.", "warning");
      }

      const now = this._now();
      const user = this._user();

      // CREATE
      if (!this.isEditMode()) {
        const pallet = this._findPalletBySku(sku);
        if (!pallet) {
          return showAlert("Pallet niet gevonden in Items.", "error");
        }

        const woId = await NumberSeries.next("PROD.WO");

        const doc = {
          WorkOrderId: woId,
          Status: status,
          InventLocationId: "DWK-001",

          PalletItemId: pallet._id?.$oid
            ? { "$oid": String(pallet._id.$oid) }
            : { "$oid": String(pallet._id) },

          PalletSku: pallet.sku,
          PalletName: pallet.name || "",

          QtyPlanned: qty,
          QtyCompleted: 0,

          DueDate: due,
          Notes: notes,

          CreatedAt: now,
          CreatedBy: user,
          LastEditedAt: now,
          LastEditedBy: user
        };

        if (status === "Closed") {
          doc.ClosedAt = now;
          doc.ClosedBy = user;
        } else if (status === "Cancelled") {
          doc.CancelledAt = now;
          doc.CancelledBy = user;
        }

        await ProdWO_Insert.run({ doc });
        closeModal(WO_Mdl.name);
        await ProdWO_FindOpen.run();
        showAlert(`Werkorder ${woId} aangemaakt.`, "success");
        return;
      }

      // EDIT
      const workOrderId = this.state.workOrderId;
      if (!workOrderId) {
        return showAlert("WorkOrderId ontbreekt.", "error");
      }

      await this._refreshHasPOs(workOrderId);

      const updateSet = {
        Status: status,
        QtyPlanned: qty,
        DueDate: due,
        Notes: notes,
        LastEditedAt: now,
        LastEditedBy: user
      };

      // optionele auditvelden
      if (status === "Closed") {
        updateSet.ClosedAt = now;
        updateSet.ClosedBy = user;
      }

      if (status === "Cancelled") {
        updateSet.CancelledAt = now;
        updateSet.CancelledBy = user;
      }

      const update = { $set: updateSet };

      await ProdWO_Update.run({ workOrderId, update });

      closeModal(WO_Mdl.name);
      await ProdWO_FindOpen.run();
      showAlert(`Werkorder ${workOrderId} bijgewerkt.`, "success");
    } catch (e) {
      console.log("PROD_WO_SAVE_ERR", e);
      showAlert(e?.message || "Bewaren van werkorder mislukt.", "error");
    }
  },

  async deleteRow(row) {
    const r = row || WO_Table.selectedRow;
    const workOrderId = this._rowWorkOrderId(r);

    if (!workOrderId) {
      return showAlert("Selecteer eerst een werkorder.", "warning");
    }

    const hasPOs = await this._refreshHasPOs(workOrderId);
    if (hasPOs) {
      showAlert("Kan niet verwijderen: er zijn al productieorders gestart voor dit werkorder.", "warning");
      return;
    }

    const st = String(r.Status || r.RawStatus || "");
    if (!["Draft", "Open", "Cancelled", "Closed"].includes(st)) {
      showAlert("Kan enkel verwijderen als status Draft/Open/Cancelled/Closed is.", "warning");
      return;
    }

    await ProdWO_Delete.run({ workOrderId });
    await ProdWO_FindOpen.run();
    showAlert(`Werkorder ${workOrderId} verwijderd.`, "success");
  },

  allowedStatuses() {
    return (Domain.WO_STATUS || []).map(x => x.value);
  }
};