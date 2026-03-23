export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  state: {
    journalId: null,
    locationId: null,
    onHandRows: [],
    // cache edits loaded from DB (key -> { countedQty, reason, notes, onHandSnapshot, lineNo })
    lineEdits: {}
  },

  // ----------------------------------------------------
  // HELPERS
  // ----------------------------------------------------
  _now() { return new Date().toISOString(); },
  _num(x) { const n = Number(x); return Number.isFinite(n) ? n : 0; },
  _lot(x) { return (x ?? ""); },

  // Normalize ItemId so keys stay stable even if type differs
  _idStr(x) {
    if (!x) return "";
    // if already {$oid: "..."} or {"$oid": "..."}
    if (typeof x === "object") {
      if (x.$oid) return String(x.$oid);
      if (x["$oid"]) return String(x["$oid"]);
    }
    return String(x);
  },

  // Convert possible string -> {$oid: "..."} for Mongo RAW inserts/updates
  _toOid(x) {
    if (!x) return x;
    if (typeof x === "string") return { $oid: x };
    // already in oid wrapper or actual object => keep
    return x;
  },

  _key(r) {
    // Important: use normalized ItemId
    return `${this._idStr(r.ItemId)}|${r.InventLocationId}|${this._lot(r.LotKey)}`;
  },

  _lineNoFromIndex(i) { return (i + 1) * 10; },

  // ----------------------------------------------------
  // JOURNAL LIST
  // ----------------------------------------------------
  async refreshOpenJournals() {
    const locationId = IJ_Location_Sel.selectedOptionValue;
    if (!locationId) return [];
    return await Invent_Journals_FindOpen.run({ InventLocationId: locationId });
  },

  // ----------------------------------------------------
  // LOAD ONHAND
  // ----------------------------------------------------
  async loadOnHand() {
    const locationId = IJ_Location_Sel.selectedOptionValue;
    if (!locationId) {
      showAlert("Kies eerst een locatie.", "warning");
      return [];
    }

    // Close journal only if user changed location away from the journal's location
    if (this.state.journalId && this.state.locationId && this.state.locationId !== locationId) {
      showAlert("Locatie gewijzigd — huidig journaal gesloten.", "info");
      this.state.journalId = null;
      this.state.lineEdits = {};
    }

    // toggle defaults
    IJ_Toggle_NonZero.setValue(true);
    IJ_Toggle_OnlyDelta.setValue(false);

    this.state.locationId = locationId;

    //const res = await InventTx_OnHand_RAW.run({ InventLocationId: locationId });
		const res = await InventTx_OnHandOrItems_RAW.run({ InventLocationId: locationId });
    const rows = Array.isArray(res) ? res : (res?.cursor?.firstBatch ?? res ?? []);
    this.state.onHandRows = rows;

    // if journal open: load existing edits
    if (this.state.journalId) {
      await this._loadJournalEdits(this.state.journalId);
    }

    return rows;
  },

  // ----------------------------------------------------
  // JOURNAL HEADER
  // ----------------------------------------------------
  async createJournal() {
    const locationId = IJ_Location_Sel.selectedOptionValue;
    if (!locationId) {
      showAlert("Kies eerst een locatie.", "warning");
      return;
    }

    const journalId = await NumberSeries.nextId("INVENT.JOURNAL");
    const now = this._now();
    const user = appsmith.user.email;

    await Invent_Journals_Insert.run({
      JournalId: journalId,
      InventLocationId: locationId,
      Notes: "",
      CreatedAt: now,
      CreatedBy: user
    });

    this.state.journalId = journalId;
    this.state.locationId = locationId;
    this.state.lineEdits = {}; // reset cache

    await this.refreshOpenJournals();

    showAlert(`Journaal ${journalId} aangemaakt.`, "success");
    return journalId;
  },

  async openJournal() {
    const journalId = IJ_Journal_Select.selectedOptionValue;
    if (!journalId) {
      showAlert("Kies een journaal.", "warning");
      return;
    }

    this.state.journalId = journalId;

    // Keep location as-is; optionally could read header to enforce location
    await this._loadJournalEdits(journalId);
    await this.refreshOpenJournals();

    showAlert(`Journaal ${journalId} geopend.`, "info");
  },

  async _loadJournalEdits(journalId) {
    const lines = await Invent_JournalLines_FindByJour.run({ JournalId: journalId });
    const arr = Array.isArray(lines) ? lines : (lines ?? []);

    const map = {};
    for (const l of arr) {
      const key = `${this._idStr(l.ItemId)}|${l.InventLocationId}|${(l.LotKey ?? "")}`;
      map[key] = {
        countedQty: l.CountedQty,
        reason: l.Reason ?? "",
        notes: l.Notes ?? "",
        onHandSnapshot: l.OnHandQtySnapshot,
        lineNo: l.LineNo
      };
    }
    this.state.lineEdits = map;
  },

  // ----------------------------------------------------
  // VIEW MODEL FOR TABLE
  // ----------------------------------------------------
  viewRows() {
    const search = String(IJ_Search_Inp?.text || "").trim().toLowerCase();
    const nonZero = !!IJ_Toggle_NonZero?.isSwitchedOn;
    const onlyDelta = !!IJ_Toggle_OnlyDelta?.isSwitchedOn;

    const rows = (this.state.onHandRows || []).map((r, idx) => {
      const key = this._key(r);
      const edit = this.state.lineEdits[key] || {};

      const onHandQty = this._num(r.onHandQty);
      const countedQty = (edit.countedQty ?? null);

      const deltaQty =
        countedQty === null || countedQty === "" || typeof countedQty === "undefined"
          ? null
          : (this._num(countedQty) - onHandQty);

      return {
        ...r,
        countedQty,
        deltaQty,
        reason: edit.reason ?? "",
        notes: edit.notes ?? "",
        _lineNo: edit.lineNo ?? this._lineNoFromIndex(idx)
      };
    });

    return rows
      .filter(r => (nonZero ? this._num(r.onHandQty) !== 0 : true))
      .filter(r => (onlyDelta ? (r.deltaQty !== null && this._num(r.deltaQty) !== 0) : true))
      .filter(r => {
        if (!search) return true;
        const hay = `${r.ItemSku ?? ""} ${r.ItemName ?? ""} ${r.LotKey ?? ""}`.toLowerCase();
        return hay.includes(search);
      });
  },

  // ----------------------------------------------------
  // SAVE ONE LINE (Table onSubmit)
  // ----------------------------------------------------
  async saveRow(row) {
    const journalId = this.state.journalId;
    if (!journalId) {
      showAlert("Open eerst een journaal.", "warning");
      return;
    }

    const now = this._now();
    const user = appsmith.user.email;

    const onHand = this._num(row.onHandQty);
    const counted =
      row.countedQty === "" || typeof row.countedQty === "undefined"
        ? null
        : row.countedQty;

    if (counted === null) {
      showAlert("Vul eerst 'Geteld' in (of gebruik 0).", "warning");
      return;
    }

    const delta = this._num(counted) - onHand;

    // ✅ ItemId fix: ensure we store ObjectId-like wrapper if needed
    const itemIdFixed = this._toOid(row.ItemId);

    await Invent_JournalLines_UpsertOne.run({
      JournalId: journalId,
      InventLocationId: row.InventLocationId,
      ItemId: itemIdFixed,
      LotKey: row.LotKey ?? "",
      LineNo: row._lineNo,

      ItemSku: row.ItemSku,
      ItemName: row.ItemName,
      UOM: row.UOM,

      OnHandQtySnapshot: onHand,
      CountedQty: this._num(counted),
      DeltaQty: delta,

      Reason: row.reason ?? "",
      Notes: row.notes ?? "",

      LastEditedAt: now,
      LastEditedBy: user,
      CreatedAt: now,
      CreatedBy: user
    });

    // update local cache (use normalized key)
    const key = `${this._idStr(row.ItemId)}|${row.InventLocationId}|${(row.LotKey ?? "")}`;
    this.state.lineEdits[key] = {
      countedQty: this._num(counted),
      reason: row.reason ?? "",
      notes: row.notes ?? "",
      onHandSnapshot: onHand,
      lineNo: row._lineNo
    };
  },

  // ----------------------------------------------------
  // POST JOURNAL
  // ----------------------------------------------------
  async post() {
    const journalId = this.state.journalId;
    if (!journalId) {
      showAlert("Geen journaal geopend.", "warning");
      return;
    }

    const lines = await Invent_JournalLines_FindByJour.run({ JournalId: journalId });
    const arr = Array.isArray(lines) ? lines : (lines ?? []);

    const toPost = arr.filter(l => this._num(l.DeltaQty) !== 0);
    if (toPost.length === 0) {
      showAlert("Geen verschillen om te boeken.", "info");
      return;
    }

    const now = this._now();
    const user = appsmith.user.email;

    const docs = toPost.map(l => ({
      // ✅ ItemId fix here as well (lines might still contain string ItemId)
      ItemId: this._toOid(l.ItemId),
      ItemCode: l.ItemSku, // ok zolang je ItemCode = sku wil
      CreatedBy: user,
      CreatedAt: now,
      TxType: "INVENT_MUTATION",
      LotKey: l.LotKey ?? "",
      Source: { JournalId: journalId, LineNo: l.LineNo },
      GroupId: journalId,
      GroupType: "InventJournal",
      InventLocationId: l.InventLocationId,
      RefType: "InventJournalLine",
      RefId: `${journalId}-${l.LineNo}`,
      UOM: l.UOM,
      Qty: this._num(l.DeltaQty),
      TxDateTime: now
    }));

    if (!docs.length) {
      showAlert("Geen verschillen om te boeken.", "info");
      return;
    }

    await InventTx_InsertMany.run({ documents: docs });

    await Invent_Journals_MarkPosted.run({
      JournalId: journalId,
      PostedAt: now,
      PostedBy: user
    });

    showAlert(`Journaal ${journalId} geboekt (${docs.length} mutaties).`, "success");

    // Refresh UI
    await this.loadOnHand();
    await this.refreshOpenJournals();
  }
};