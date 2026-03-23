export default {
  state: {
    mode: "create",     // "create" | "edit"
    sawOrderId: null,
    hasPOs: false
  },

  _now() { return moment().toISOString(); },
  _user() { return appsmith.user.email || "unknown"; },

  _rowId(row) {
    return row?.SawOrderId || row?.sawOrderId || null;
  },

  _num(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  },

  // Appsmith Input = .text, NumberInput = .value
  _readQtyPlanned() {
    const w = SO_QtyPlanned_Inp;
    const raw = (w?.value ?? w?.text ?? w?.selectedOptionValue ?? 0);
    return this._num(raw, 0);
  },

  isEditMode() { return this.state.mode === "edit"; },
  hasStartedProduction() { return !!this.state.hasPOs; },

  async _refreshHasPOs(SawOrderId) {
    if (!SawOrderId) { this.state.hasPOs = false; return false; }

    // jouw query heet (volgens je lijst) ProdPO_FindBySOId
    // we sturen beide param keys mee zodat je query zeker matcht
    await ProdPO_FindBySawOrderId.run({
      sawOrderId: SawOrderId,
      SawOrderId: SawOrderId
    });

    const pos = ProdPO_FindBySawOrderId.data || [];
    this.state.hasPOs = Array.isArray(pos) && pos.length > 0;
    return this.state.hasPOs;
  },

  _findSawListByObjId(objId) {
    const id = String(objId || "");
    const arr = SawLists_FindAllActive_RAW.data || [];
    return arr.find(x => String(x._id?.$oid || x._id || "") === id) || null;
  },

  async _loadViewerForSawListObjId(objId) {
    const id = String(objId || "");
    if (id.length !== 24) return;

    await SawLists_FindById_RAW.run({ _id: id });
    const sl = (SawLists_FindById_RAW.data && SawLists_FindById_RAW.data[0]) ? SawLists_FindById_RAW.data[0] : null;

    const rawId = String(sl?.rawItemId?.$oid || sl?.rawItemId || "");
    if (rawId.length === 24) {
      await Items_FindById_RAW.run({ _id: rawId });
    }
  },
	async loadTablePreview(row) {
		const r = row || SO_Table.selectedRow;
		const objId = String(r?.SawListObjId?.$oid || r?.SawListObjId || "");

		if (objId.length !== 24) return;

		await SawLists_FindById_RAW.run({ _id: objId });
		const sl = (SawLists_FindById_RAW.data && SawLists_FindById_RAW.data[0]) ? SawLists_FindById_RAW.data[0] : null;

		const rawId = String(sl?.rawItemId?.$oid || sl?.rawItemId || "");
		if (rawId.length === 24) {
			await Items_FindById_RAW.run({ _id: rawId });
		}
	},

  async startCreate() {
    this.state.mode = "create";
    this.state.sawOrderId = null;
    this.state.hasPOs = false;

    SO_SawList_Sel.setSelectedOption("");
    SO_QtyPlanned_Inp.setValue(1);
    SO_DueDate_Dp.setValue(null);
    SO_Status_Sel.setSelectedOption("Open");
    SO_Notes_Inp.setValue("");

    await SawLists_FindAllActive_RAW.run();
    showModal(SO_Mdl.name);
  },

  async startEdit(row) {
		const r = row || SO_Table.selectedRow;
		const sawOrderId = this._rowId(r);
		if (!sawOrderId) {
			showAlert("Selecteer eerst een zaagorder.", "warning");
			return;
		}

		this.state.mode = "edit";
		this.state.sawOrderId = sawOrderId;

		await this._refreshHasPOs(sawOrderId);
		await SawLists_FindAllActive_RAW.run();

		const objId = String(r.SawListObjId?.$oid || r.SawListObjId || "");
		if (objId.length === 24) {
			SO_SawList_Sel.setSelectedOption(objId);
			await this._loadViewerForSawListObjId(objId);
		} else {
			SO_SawList_Sel.setSelectedOption("");
		}

		SO_QtyPlanned_Inp.setValue(this._num(r.QtyPlanned, 0));
		SO_DueDate_Dp.setValue(r.DueDate || null);
		SO_Status_Sel.setSelectedOption(r.RawStatus || "Open");
		SO_Notes_Inp.setValue(String(r.Notes || ""));

		showModal(SO_Mdl.name);
	},

  async saveFromModal() {
    const sawListObjId = String(SO_SawList_Sel.selectedOptionValue || "");
    const qty = this._readQtyPlanned();
    const status = SO_Status_Sel.selectedOptionValue || "Open";
    const due = SO_DueDate_Dp.selectedDate || null;
    const notes = (SO_Notes_Inp?.text || SO_Notes_Inp?.value || "").trim();

    if (sawListObjId.length !== 24) return showAlert("Kies een zaaglijst.", "warning");

    const sl = this._findSawListByObjId(sawListObjId);
    if (!sl) return showAlert("Zaaglijst niet gevonden (refresh).", "error");

    const rawItemId = String(sl.rawItemId?.$oid || sl.rawItemId || "");
    const rawSku = String(sl.rawSku || "");
    const kerfMm = this._num(sl.kerfMm ?? 3, 3);

    const now = this._now();
    const user = this._user();

    // CREATE
    if (!this.isEditMode()) {
      if (qty <= 0) return showAlert("Aantal moet > 0 zijn.", "warning");

      const soId = await NumberSeries.next("PROD.SO");

      const doc = {
        SawOrderId: soId,
        Status: status,
        InventLocationId: "DWK-001",

        SawListObjId: { "$oid": sawListObjId },
        SawListId: String(sl.SawListId || ""),

        RawItemId: rawItemId ? { "$oid": rawItemId } : null,
        RawSku: rawSku,
        KerfMm: kerfMm,

        QtyPlanned: qty,
        QtyCompleted: 0,

        DueDate: due,
        Notes: notes,

        CreatedAt: now,
        CreatedBy: user,
        LastEditedAt: now,
        LastEditedBy: user
      };

      await SawOrder_Insert.run({ doc });

      closeModal(SO_Mdl.name);
      await SawOrder_FindOpen.run();
      showAlert(`Zaagorder ${soId} aangemaakt.`, "success");
      return;
    }

    // EDIT
    const SawOrderId = this.state.sawOrderId;
    if (!SawOrderId) return showAlert("SawOrderId ontbreekt.", "error");

    await this._refreshHasPOs(SawOrderId);
		


    // no PO: qty editable
    if (qty <= 0) return showAlert("Aantal moet > 0 zijn.", "warning");

    const update = {
      $set: {
        Status: status,
        QtyPlanned: qty,
        DueDate: due,
        Notes: notes,

        SawListObjId: { "$oid": sawListObjId },
        SawListId: String(sl.SawListId || ""),
        RawItemId: rawItemId ? { "$oid": rawItemId } : null,
        RawSku: rawSku,
        KerfMm: kerfMm,

        LastEditedAt: now,
        LastEditedBy: user
      }
    };

    await SawOrder_Update.run({ SawOrderId, update });
    
    closeModal(SO_Mdl.name);
    await SawOrder_FindOpen.run();
    showAlert(`Zaagorder ${SawOrderId} bijgewerkt.`, "success");
  },

  async deleteRow(row) {
    const r = row || SO_Table.selectedRow;
    const SawOrderId = this._rowId(r);
    if (!SawOrderId) return showAlert("Selecteer eerst een zaagorder.", "warning");

    await this._refreshHasPOs(SawOrderId);
    if (this.state.hasPOs) {
      showAlert("Kan niet verwijderen: er zijn al productieorders gestart voor dit zaagorder.", "warning");
      return;
    }

    const st = String(r.Status || "");
    if (!["Draft", "Open", "Cancelled"].includes(st)) {
      showAlert("Kan enkel verwijderen als status Draft/Open/Cancelled is.", "warning");
      return;
    }

    await SawOrder_Delete.run({ SawOrderId });
    await SawOrder_FindOpen.run();
    showAlert(`Zaagorder ${SawOrderId} verwijderd.`, "success");
  },

allowedStatuses() {
  const isEdit = this.isEditMode();
  const hasPOs = this.hasStartedProduction();

  if (!isEdit) return ["Open", "Released"];
  if (!hasPOs) return ["Open", "Released", "Cancelled"];
  return ["Released", "Done", "Cancelled"];
},
};