export default {
  state: {
    types: ["Sales", "Purch"],
    statuses: ["Draft", "Posted"],
    from: null,
    to: null,
    partnerId: "",
    search: "",
    limit: 200,

    selected: null,
    selectedLines: [],

    txFrom: null,
    txTo: null,
    txMode: "GLOBAL",
    busy: false
  },

  // --------------------------------------------------
  // HELPERS
  // --------------------------------------------------
  _now() { return new Date().toISOString(); },

  _num(x) {
    const n = Number(x);
    return Number.isFinite(n) ? n : NaN;
  },

  _safeStr(x) { return (x ?? "").toString(); },
  _trim(x) { return this._safeStr(x).trim(); },

  _iso(x) {
    if (!x) return null;
    try { return new Date(x).toISOString(); } catch(e) { return null; }
  },

  _eventDate(d) {
    if (!d) return null;
    if (d.Status === "Posted") return d.PostedDateTime || d.LastEditedDateTime || d.PlannedDateTime || d.CreatedDateTime || null;
    return d.PlannedDateTime || d.LastEditedDateTime || d.CreatedDateTime || null;
  },

  _asOidOrString(x) {
    if (!x) return null;
    if (typeof x === "string") return x;
    if (x?.$oid) return x.$oid;
    return String(x);
  },

  _orderIds(d) {
    // Ondersteunt zowel nieuw (OrderIds array) als oud (PurchId/SalesId string)
    if (Array.isArray(d.OrderIds) && d.OrderIds.length > 0) return d.OrderIds;
    if (d.PurchId) return [d.PurchId];
    if (d.SalesId) return [d.SalesId];
    return [];
  },

  _orderLabel(d) {
    const ids = this._orderIds(d);
    if (!ids.length) return "";
    if (ids.length === 1) return ids[0];
    return `${ids[0]} +${ids.length - 1}`;
  },

  // --------------------------------------------------
  // INIT
  // --------------------------------------------------
  init() {
    this.setPreset("ALL_TIME");
    this.state.types = ["Sales", "Purch"];
    this.state.statuses = ["Draft", "Posted"];
    this.state.partnerId = "";
    this.state.search = "";
    this.state.limit = 200;
    return this.refreshFeed();
  },

  // --------------------------------------------------
  // PRESETS
  // --------------------------------------------------
  setPreset(preset) {
    const now = new Date();
    const iso = (d) => d.toISOString();
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    const endOfDay   = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);

    let from = null, to = null;

    if      (preset === "ALL_TIME")  { from = null; to = null; }
    else if (preset === "LAST_2H")   { from = iso(new Date(now.getTime() - 2 * 3600 * 1000)); to = iso(now); }
    else if (preset === "LAST_48H")  { from = iso(new Date(now.getTime() - 48 * 3600 * 1000)); to = iso(now); }
    else if (preset === "LAST_7D")   { from = iso(new Date(now.getTime() - 7 * 24 * 3600 * 1000)); to = iso(now); }
    else if (preset === "TODAY")     { from = iso(startOfDay(now)); to = iso(endOfDay(now)); }
    else if (preset === "YESTERDAY") {
      const y = new Date(now.getTime() - 24 * 3600 * 1000);
      from = iso(startOfDay(y)); to = iso(endOfDay(y));
    }

    this.state.from = from;
    this.state.to = to;
    this.state.txFrom = from;
    this.state.txTo = to;
  },

  // --------------------------------------------------
  // FEED ROWS
  // --------------------------------------------------
  feedRows() {
    const sales = Array.isArray(SD_FindForLogistiek_RAW.data) ? SD_FindForLogistiek_RAW.data : [];
    const purch = (typeof PD_FindForLogistiek_RAW !== "undefined" && Array.isArray(PD_FindForLogistiek_RAW.data))
      ? PD_FindForLogistiek_RAW.data : [];

    const norm = (v) => String(v ?? "").trim().toLowerCase();

    const s = sales.map(d => ({
      Type: "Sales",
      Soort: "Zending",
      DeliveryId: d.DeliveryId || "",
      Status: d.Status || "",
      OrderId: d.SalesId || (Array.isArray(d.OrderIds) ? d.OrderIds[0] : "") || "",
      OrderIds: this._orderIds(d),
      OrderLabel: this._orderLabel(d),
      PartnerId: this._asOidOrString(d.PartnerId || d.CustomerId),
      PartnerName: (d.PartnerName || d.CustomerName || "").trim(),
      InventLocationId: d.InventLocationId || "",
      Reference: d.Reference || "",
      Notes: d.Notes || "",
      TransporterId: d.TransporterId || "",
      TransporterName: d.TransporterName || "",
      TransportCost: d.TransportCost ?? null,
      PlannedDateTime: d.PlannedDateTime || null,
      ETA: d.ETA || null,
      DeliveryDateTime: d.DeliveryDateTime || null,
      PostedDateTime: d.PostedDateTime || null,
      PostedUser: d.PostedUser || "",
      LastEditedDateTime: d.LastEditedDateTime || null,
      LastEditedUser: d.LastEditedUser || "",
      HasCorrection: d.HasCorrection || false,
      LastCorrectionId: d.LastCorrectionId || "",
      AdjustCount: d.AdjustCount || 0,
      EventDateTime: this._eventDate(d),
      SalesId: d.SalesId || (Array.isArray(d.OrderIds) ? d.OrderIds[0] : "") || "",
      PurchId: null
    }));

    const p = purch.map(d => ({
      Type: "Purch",
      Soort: "Levering",
      DeliveryId: d.DeliveryId || "",
      Status: d.Status || "",
      OrderId: d.PurchId || (Array.isArray(d.OrderIds) ? d.OrderIds[0] : "") || "",
      OrderIds: this._orderIds(d),
      OrderLabel: this._orderLabel(d),
      PartnerId: this._asOidOrString(d.PartnerId || d.SupplierId),
      PartnerName: (d.PartnerName || d.SupplierName || "").trim(),
      InventLocationId: d.InventLocationId || "",
      Reference: d.Reference || "",
      Notes: d.Notes || "",
      TransporterId: d.TransporterId || "",
      TransporterName: d.TransporterName || "",
      TransportCost: d.TransportCost ?? null,
      PlannedDateTime: d.PlannedDateTime || null,
      ETA: d.ETA || null,
      ReceiptDateTime: d.ReceiptDateTime || null,
      PostedDateTime: d.PostedDateTime || null,
      PostedUser: d.PostedUser || "",
      LastEditedDateTime: d.LastEditedDateTime || null,
      LastEditedUser: d.LastEditedUser || "",
      HasCorrection: d.HasCorrection || false,
      LastCorrectionId: d.LastCorrectionId || "",
      AdjustCount: d.AdjustCount || 0,
      EventDateTime: this._eventDate(d),
      SalesId: null,
      PurchId: d.PurchId || (Array.isArray(d.OrderIds) ? d.OrderIds[0] : "") || ""
    }));

    const all = s.concat(p);

    const types    = Array.isArray(this.state.types)    ? this.state.types    : ["Sales", "Purch"];
    const statuses = Array.isArray(this.state.statuses) ? this.state.statuses : ["Draft", "Posted"];
    const typesLC    = types.map(norm);
    const statusesLC = statuses.map(norm);
    const pid = String(this.state.partnerId || "").trim();

    let out = all.filter(r =>
      typesLC.includes(norm(r.Type)) &&
      statusesLC.includes(norm(r.Status))
    );

    if (pid) {
      out = out.filter(r => String(r.PartnerId || "") === pid);
    }

    out.sort((a, b) => {
      const da = a.EventDateTime ? new Date(a.EventDateTime).getTime() : 0;
      const db = b.EventDateTime ? new Date(b.EventDateTime).getTime() : 0;
      return db - da;
    });

    return out;
  },

  // --------------------------------------------------
  // REFRESH
  // --------------------------------------------------
  async refreshFeed() {
    try {
      if (this.state.busy) return;
      this.state.busy = true;

      const types    = Array.isArray(this.state.types)    ? this.state.types    : ["Sales", "Purch"];
      const statuses = Array.isArray(this.state.statuses) ? this.state.statuses : ["Draft", "Posted"];
      const statusParam = (statuses.length === 1) ? statuses[0] : null;

      const paramsCommon = {
        status:    statusParam,
        from:      this.state.from,
        to:        this.state.to,
        partnerId: (this.state.partnerId || "").trim(),
        search:    this._trim(this.state.search),
        limit:     this.state.limit || 200
      };

      if (types.includes("Sales")) await SD_FindForLogistiek_RAW.run(paramsCommon);
      if (types.includes("Purch")) await PD_FindForLogistiek_RAW.run(paramsCommon);

      if (this.state.selected?.DeliveryId) await this.refreshSelected();
      await this.refreshLogbook();

    } catch (e) {
      console.log("refreshFeed_ERR", e);
      showAlert("Refresh mislukt. Check console.", "error");
    } finally {
      this.state.busy = false;
    }
  },

	async selectDelivery(row) {
		this.state.selected = row || null;
		await this.refreshSelected();
		await this.refreshLogbook();
	},

	async openEditWizard(row) {
		this.state.selected = row || null;
		await this.refreshSelected();
		await this.refreshLogbook();
		if (row?.DeliveryId) {
			await DeliveryWizard.startEdit(row);
			showModal(Log_DeliveryWizard_Modal.name);
		}
	},

  async refreshSelected() {
    const sel = this.state.selected;
    if (!sel?.DeliveryId) {
      this.state.selectedLines = [];
      return;
    }

    const deliveryId = sel.DeliveryId;

    if (sel.Type === "Sales") {
      await SDL_FindByDeliveryId_RAW.run({ deliveryId });
      this.state.selectedLines = Array.isArray(SDL_FindByDeliveryId_RAW.data)
        ? SDL_FindByDeliveryId_RAW.data : [];
      return;
    }

    if (sel.Type === "Purch") {
      await PDL_FindByDeliveryId_RAW.run({ deliveryId });
      this.state.selectedLines = Array.isArray(PDL_FindByDeliveryId_RAW.data)
        ? PDL_FindByDeliveryId_RAW.data : [];
      return;
    }

    this.state.selectedLines = [];
  },

  selectedLines() {
    return Array.isArray(this.state.selectedLines) ? this.state.selectedLines : [];
  },

  // --------------------------------------------------
  // LOGBOOK
  // --------------------------------------------------
  async refreshLogbook() {
    const from = this.state.txFrom ?? this.state.from;
    const to   = this.state.txTo   ?? this.state.to;

    const txTypes = ["SALES_ISSUE", "SALES_ADJ", "PURCH_RECEIPT", "PURCH_ADJ"];

    const params = {
      from,
      to,
      txTypes,
      search: "",
      inventLocationId: this.state.selected?.InventLocationId || null
    };

    if (this.state.txMode === "SELECTED" && this.state.selected?.DeliveryId) {
      params.search = this.state.selected.DeliveryId;
    } else {
      params.search = this._trim(this.state.search);
    }

    await InventTx_FindLogbook_RAW.run(params);
  },

  // --------------------------------------------------
  // DRAFT LINE EDITS (geen InventTx)
  // --------------------------------------------------
  async editDraftSalesLineQty(lineRow, newQtyInput) {
    const user = appsmith.user.email;
    const now  = this._now();
    const newQty = this._num(newQtyInput);

    if (!Number.isFinite(newQty) || newQty < 0) {
      showAlert("QtyReceived moet een getal >= 0 zijn.", "warning");
      return;
    }

    const lineOid = String(lineRow._id?.$oid || lineRow._id || "");
    if (!lineOid) { showAlert("Line _id ontbreekt.", "error"); return; }

    await SDL_UpdateQtyReceived.run({ lineOid, newQty, now, user });
    showAlert("Opgeslagen (Draft).", "success");
    await this.refreshSelected();
  },

  async editDraftPurchLineQty(lineRow, newQtyInput) {
    const user = appsmith.user.email;
    const now  = this._now();
    const newQty = this._num(newQtyInput);

    if (!Number.isFinite(newQty) || newQty < 0) {
      showAlert("QtyReceived moet een getal >= 0 zijn.", "warning");
      return;
    }

    const lineOid = String(lineRow._id?.$oid || lineRow._id || "");
    if (!lineOid) { showAlert("Line _id ontbreekt.", "error"); return; }

    await PDL_UpdateQtyReceived.run({ lineOid, newQty, now, user });
    showAlert("Opgeslagen (Draft).", "success");
    await this.refreshSelected();
  },

  // --------------------------------------------------
  // POSTED LINE EDITS (InventTx delta)
  // --------------------------------------------------
  async editPostedSalesLineQty(lineRow, newQtyInput) {
    const user = appsmith.user.email;
    const now  = this._now();
    const newQty = this._num(newQtyInput);

    if (!Number.isFinite(newQty) || newQty < 0) {
      showAlert("QtyReceived moet een getal >= 0 zijn.", "warning");
      return;
    }

    const lineOid = String(lineRow._id?.$oid || lineRow._id || "");
    if (!lineOid) { showAlert("Line _id ontbreekt.", "error"); return; }

    const oldRes  = await SDL_ReadOne.run({ lineOid });
    const oldLine = oldRes || {};
    const oldQty  = Number(oldLine.QtyReceived || 0);
    const delta   = newQty - oldQty;

    if (delta === 0) { showAlert("Geen wijziging.", "info"); return; }

    await SDL_UpdateQtyReceived.run({ lineOid, newQty, now, user });

    const txQty      = -delta;
    const deliveryId = oldLine.DeliveryId || lineRow.DeliveryId;
    const lineNum    = oldLine.LineNum ?? lineRow.LineNum ?? null;

    await InventTx_Insert.run({
      doc: {
        ItemCode: oldLine.ItemCode || lineRow.ItemCode || "",
        ItemId:   oldLine.ItemId   || lineRow.ItemId   || null,
        CreatedBy: user,
        TxType:   "SALES_ADJ",
        CreatedAt: now,
        TxDateTime: now,
        LotKey: null,
        Source: {
          DeliveryId: deliveryId,
          SalesId:    oldLine.SalesId || lineRow.SalesId || this.state.selected?.SalesId || null,
          SalesLineId: String(oldLine.SalesLineId?.$oid || oldLine.SalesLineId || lineRow.SalesLineId?.$oid || lineRow.SalesLineId || ""),
          SalesLineNum: lineNum
        },
        GroupId:         deliveryId,
        InventLocationId: oldLine.InventLocationId || lineRow.InventLocationId || this.state.selected?.InventLocationId || "DWK-001",
        RefType:   "SalesDeliveryLineAdjust",
        GroupType: "SalesDelivery",
        Qty: txQty,
        UOM: oldLine.UOM || lineRow.UOM || "PCS",
        RefId: `${deliveryId}-${lineNum ?? ""}`
      }
    });

    await SD_UpdateAdjustMeta.run({ deliveryId, now, user });
    showAlert(`Opgeslagen (Posted). Delta voorraad: ${txQty}`, "success");
    await this.refreshSelected();
    await this.refreshLogbook();
  },

  async editPostedPurchLineQty(lineRow, newQtyInput) {
    const user = appsmith.user.email;
    const now  = this._now();
    const newQty = this._num(newQtyInput);

    if (!Number.isFinite(newQty) || newQty < 0) {
      showAlert("QtyReceived moet een getal >= 0 zijn.", "warning");
      return;
    }

    const lineOid = String(lineRow._id?.$oid || lineRow._id || "");
    if (!lineOid) { showAlert("Line _id ontbreekt.", "error"); return; }

    const oldRes  = await PDL_ReadOne.run({ lineOid });
    const oldLine = oldRes || {};
    const oldQty  = Number(oldLine.QtyReceived || 0);
    const delta   = newQty - oldQty;

    if (delta === 0) { showAlert("Geen wijziging.", "info"); return; }

    await PDL_UpdateQtyReceived.run({ lineOid, newQty, now, user });

    const txQty      = delta;
    const deliveryId = oldLine.DeliveryId || lineRow.DeliveryId;
    const lineNum    = oldLine.PurchLineNum ?? lineRow.PurchLineNum ?? null;

    await InventTx_Insert.run({
      doc: {
        ItemCode: oldLine.ItemCode || lineRow.ItemCode || "",
        ItemId:   oldLine.ItemId   || lineRow.ItemId   || null,
        CreatedBy: user,
        TxType:   "PURCH_ADJ",
        CreatedAt: now,
        TxDateTime: now,
        LotKey: oldLine.LotKey ?? lineRow.LotKey ?? null,
        Source: {
          DeliveryId: deliveryId,
          PurchId:    oldLine.PurchId || lineRow.PurchId || this.state.selected?.PurchId || null,
          PurchLineId: String(oldLine.PurchLineId?.$oid || oldLine.PurchLineId || lineRow.PurchLineId?.$oid || lineRow.PurchLineId || ""),
          PurchLineNum: lineNum
        },
        GroupId:         deliveryId,
        InventLocationId: oldLine.InventLocationId || lineRow.InventLocationId || this.state.selected?.InventLocationId || "DWK-001",
        RefType:   "PurchDeliveryLineAdjust",
        GroupType: "PurchDelivery",
        Qty: txQty,
        UOM: oldLine.UOM || lineRow.UOM || "PCS",
        RefId: (oldLine.LotKey || lineRow.LotKey || `${deliveryId}-${lineNum ?? ""}`)
      }
    });

    await PD_UpdateAdjustMeta.run({ deliveryId, now, user });
    showAlert(`Opgeslagen (Posted). Delta voorraad: +${txQty}`, "success");
    await this.refreshSelected();
    await this.refreshLogbook();
  },

  // --------------------------------------------------
  // UNIFIED SAVE HANDLER
  // --------------------------------------------------
  async onSaveLineQty(lineRow, newQtyInput) {
    const sel = this.state.selected;
    if (!sel?.DeliveryId) {
      showAlert("Geen delivery geselecteerd.", "warning");
      return;
    }

    if (sel.Status === "Posted") {
      if (sel.Type === "Sales") return this.editPostedSalesLineQty(lineRow, newQtyInput);
      if (sel.Type === "Purch") return this.editPostedPurchLineQty(lineRow, newQtyInput);
      showAlert("Onbekend type.", "warning");
      return;
    }

    if (sel.Type === "Sales") return this.editDraftSalesLineQty(lineRow, newQtyInput);
    if (sel.Type === "Purch") return this.editDraftPurchLineQty(lineRow, newQtyInput);
    showAlert("Onbekend type.", "warning");
  },

  // --------------------------------------------------
  // NORMALIZED LINES
  // --------------------------------------------------
  normalizedLines() {
    const sel  = this.state.selected;
    const rows = Array.isArray(this.state.selectedLines) ? this.state.selectedLines : [];
    if (!sel) return [];

    if (sel.Type === "Sales") {
      return rows.map(r => ({
        Type:       "Sales",
        DeliveryId: r.DeliveryId,
        LineNum:    r.LineNum ?? null,
        OrderId:    r.SalesId ?? sel.SalesId ?? sel.OrderId ?? null,
        OrderLineId: String(r.SalesLineId?.$oid || r.SalesLineId || ""),
        ItemCode:   r.ItemCode   || "",
        ItemName:   r.ItemName   || "",
        UOM:        r.UOM        || "",
        LotKey:     r.LotKey     || "",
        QtyPlanned:  Number(r.QtyPlanned  || 0),
        QtyReceived: Number(r.QtyReceived || 0),
        VatRate: r.VatRate ?? null,
        _id:  r._id,
        _raw: r
      }));
    }

    if (sel.Type === "Purch") {
      return rows.map(r => ({
        Type:       "Purch",
        DeliveryId: r.DeliveryId,
        LineNum:    r.PurchLineNum ?? null,
        OrderId:    r.PurchId ?? sel.PurchId ?? sel.OrderId ?? null,
        OrderLineId: String(r.PurchLineId?.$oid || r.PurchLineId || ""),
        ItemCode:   r.ItemCode   || "",
        ItemName:   r.ItemName   || "",
        UOM:        r.UOM        || "",
        LotKey:     r.LotKey     || "",
        QtyPlanned:  Number(r.QtyPlanned  || 0),
        QtyReceived: Number(r.QtyReceived || 0),
        VatRate: r.VatRate ?? null,
        _id:  r._id,
        _raw: r
      }));
    }

    return [];
  }
};