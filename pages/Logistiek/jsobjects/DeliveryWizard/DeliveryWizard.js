export default {
  state: {
    mode: null,
    flow: "Purch",
    deliveryId: null,
    status: null,
    _overdeliveryArmed: false,
    dirty: false,
    bucketCount: 0,
    widgetResetToken: 0,

    partnerId: "",
    partnerName: "",

    header: {
      InventLocationId: "",
      PlannedDateTime: null,
      ETA: null,
      Reference: "",
      Notes: "",
      TransporterId: "",
      TransporterName: "",
      TransportCost: null
    },

    openLines: [],
    widgetRows: []
  },

  // --------------------------------------------------
  // HELPERS
  // --------------------------------------------------
  _now() {
    return new Date().toISOString();
  },

  _oid(x) {
    const v = x?._id?.$oid || x?.$oid || x?._id || x;
    return v ? String(v) : null;
  },

  _num(x) {
    const n = Number(x);
    return Number.isFinite(n) ? n : 0;
  },

  _trim(x) {
    return String(x ?? "").trim();
  },

  _clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  },

  _lotKey(deliveryId, lineNum) {
    return `${deliveryId || ""}-${Number(lineNum || 0)}`;
  },

  _updateBucketCount() {
    this.state.bucketCount = this.state.openLines.filter(r => this._num(r.QtyNow) > 0).length;
  },

  _captureHeaderFromWidgets() {
    const tid = this._trim(WZ_Transporter_Sel.selectedOptionValue);
    const match = Array.isArray(Transporters_FindActive.data)
      ? Transporters_FindActive.data.find(t =>
          String(t._id?.$oid || t._id) === tid
        )
      : null;

    this.state.header = {
      ...this.state.header,
      InventLocationId: this._trim(WZ_Location_Sel.selectedOptionValue),
      PlannedDateTime: WZ_PlannedDate_Dp.selectedDate || this._now(),
      Reference: this._trim(WZ_Reference_Inp.text),
      Notes: this._trim(WZ_Notes_Inp.text),
      TransportCost: Number(WZ_TransportCost_Inp.value) || null,
      TransporterId: tid,
      TransporterName: match?.Name || ""
    };
  },

  _syncLinesFromWidget() {
    const widgetLines = WZ_LinesBucket.model?.lines || [];
    for (const r of widgetLines) {
      this.setQtyNow(r.LineKey, r.QtyNow);
    }
  },

  _buildOrderIds(bucket) {
    return [...new Set(bucket.map(r => r.OrderId).filter(Boolean))];
  },

  // --------------------------------------------------
  // LIFECYCLE
  // --------------------------------------------------
  reset() {
    this.state.mode = null;
    this.state.flow = "Purch";
    this.state.deliveryId = null;
    this.state.status = null;
    this.state._overdeliveryArmed = false;
    this.state.dirty = false;
    this.state.bucketCount = 0;
    this.state.widgetResetToken = 0;
    this.state.partnerId = "";
    this.state.partnerName = "";
    this.state.header = {
      InventLocationId: "",
      PlannedDateTime: this._now(),
      ETA: null,
      Reference: "",
      Notes: "",
      TransporterId: "",
      TransporterName: "",
      TransportCost: null
    };
    this.state.openLines = [];
    this.state.widgetRows = [];
  },

  async startCreate(flow) {
    this.reset();
    this.state.mode = "CREATE";
    this.state.flow = flow === "Sales" ? "Sales" : "Purch";
    this.state.header.PlannedDateTime = this._now();

    WZ_Location_Sel.setSelectedOption("DWK-001");
    WZ_PlannedDate_Dp.setValue(this._now());
    WZ_Reference_Inp.setValue("");
    WZ_Notes_Inp.setValue("");
    WZ_TransportCost_Inp.setValue("");
    WZ_Transporter_Sel.setSelectedOption("");
    WZ_PartnerSel.setSelectedOption("");
  },

  async startEdit(feedRow) {
    this.reset();
    this.state.mode = "EDIT";
    this.state.flow = feedRow?.Type === "Sales" ? "Sales" : "Purch";
    this.state.deliveryId = feedRow?.DeliveryId || null;
    this.state.status = feedRow?.Status || null;
    this.state.partnerId = String(feedRow?.PartnerId?.$oid || feedRow?.PartnerId || "");
    this.state.partnerName = feedRow?.PartnerName || "";

    this.state.header = {
      InventLocationId: feedRow?.InventLocationId || "",
      PlannedDateTime: feedRow?.PlannedDateTime || feedRow?.DeliveryDateTime || this._now(),
      ETA: feedRow?.ETA || null,
      Reference: feedRow?.Reference || "",
      Notes: feedRow?.Notes || "",
      TransporterId: feedRow?.TransporterId || "",
      TransporterName: feedRow?.TransporterName || "",
      TransportCost: feedRow?.TransportCost ?? null
    };

    WZ_Location_Sel.setSelectedOption(feedRow?.InventLocationId || "");
    WZ_PlannedDate_Dp.setValue(feedRow?.PlannedDateTime || feedRow?.DeliveryDateTime || this._now());
    WZ_Reference_Inp.setValue(feedRow?.Reference || "");
    WZ_Notes_Inp.setValue(feedRow?.Notes || "");
    WZ_TransportCost_Inp.setValue(feedRow?.TransportCost ?? "");
    WZ_Transporter_Sel.setSelectedOption(feedRow?.TransporterId || "");

    await this.loadExistingDeliveryLines();
    this._updateBucketCount();
    this.pushLinesToWidget();
  },

  // --------------------------------------------------
  // COMPUTED LABELS
  // --------------------------------------------------
  kindLabel() {
    return this.state.flow === "Sales" ? "Zending voor" : "Levering van";
  },

  pickRelationLabel() {
    return this.state.flow === "Sales"
      ? "Kies een klant om een zending aan te maken"
      : "Kies een leverancier om een levering aan te maken";
  },

  QtyNowLabel() {
    return this.state.flow === "Sales" ? "Te verzenden" : "Te ontvangen";
  },

  title() {
    const rel = this._trim(this.state.partnerName);
    if (this.state.mode === "EDIT") {
      const status = this.state.status || "";
      return `Aanpassen van ${this.state.deliveryId} voor ${rel} (status: ${status})`;
    }
    if (this.state.mode === "CREATE") {
      if (rel) return `Nieuwe ${this.kindLabel().toLowerCase()} ${rel}`;
      return this.pickRelationLabel();
    }
    return "";
  },

  hasPartner() {
    return !!this._trim(this.state.partnerId);
  },

  // --------------------------------------------------
  // PARTNER SELECTIE
  // --------------------------------------------------
  async selectPartner(partnerId, partnerLabel) {
    const pid   = this._trim(partnerId);
    const pname = this._trim(partnerLabel);

    this.state.partnerId   = pid;
    this.state.partnerName = pname;

    if (this.state.mode === "CREATE") {
      this.state.openLines  = [];
      this.state.widgetRows = [];
      this.state.bucketCount = 0;
      await this.loadOpenLinesForPartner();
      this.pushLinesToWidget();
    }
  },

  // --------------------------------------------------
  // ROWS FOR WIDGET
  // --------------------------------------------------
  openLinesRows() {
    return Array.isArray(this.state.openLines) ? this.state.openLines : [];
  },

  pushLinesToWidget() {
    this.state.widgetRows = this.openLinesRows().map(r => ({ ...r }));
    this.state.widgetResetToken = Date.now();
  },

  bucketRows() {
    return (Array.isArray(this.state.openLines) ? this.state.openLines : [])
      .filter(r => this._num(r.QtyNow) > 0)
      .map(r => ({
        LineKey:     r.LineKey,
        OrderId:     r.OrderId,
        LineNum:     r.LineNum,
        ItemCode:    r.ItemCode,
        ItemName:    r.ItemName,
        QtyNow:      this._num(r.QtyNow),
        QtyReceived: this._num(r.QtyReceived || 0),
        QtyOpen:     this._num(r.QtyOpen),
        UOM:         r.UOM,
        OrderLineId: r.OrderLineId,
        ItemId:      r.ItemId,
        VatRate:     r.VatRate,
        SalesId:     r.SalesId,
        PurchId:     r.PurchId,
        InventLocationId: r.InventLocationId || this.state.header?.InventLocationId || "",
        _raw: r._raw
      }));
  },

  // --------------------------------------------------
  // QTY EDITING
  // --------------------------------------------------
  setQtyNow(lineKey, value) {
    const v = Math.max(0, this._num(value));
    this.state.openLines = this.state.openLines.map(r => {
      if (r.LineKey !== lineKey) return r;
      const max = this.state.mode === "EDIT" ? 999999 : this._num(r.QtyOpen);
      return { ...r, QtyNow: Math.min(v, max) };
    });
    this.state.dirty = this.state.openLines.some(r =>
      this._num(r.QtyNow) !== this._num(r.QtyReceived)
    );
    this._updateBucketCount();
  },

  clearLine(lineKey) {
    this.state.openLines = this.state.openLines.map(r => {
      if (r.LineKey !== lineKey) return r;
      return { ...r, QtyNow: 0 };
    });
    this.state.dirty = this.state.openLines.some(r =>
      this._num(r.QtyNow) !== this._num(r.QtyReceived)
    );
    this._updateBucketCount();
  },

  // --------------------------------------------------
  // LOAD OPEN LINES (CREATE)
  // --------------------------------------------------
  async loadOpenLinesForPartner() {
    if (!this.hasPartner()) {
      this.state.openLines = [];
      return;
    }

    const params = { partnerId: this.state.partnerId, limit: 500 };
    let rows = [];

    if (this.state.flow === "Sales") {
      await SOL_FindOpenForPartner_RAW.run(params);
      rows = Array.isArray(SOL_FindOpenForPartner_RAW.data)
        ? SOL_FindOpenForPartner_RAW.data : [];
    } else {
      await POL_FindOpenForPartner_RAW.run(params);
      rows = Array.isArray(POL_FindOpenForPartner_RAW.data)
        ? POL_FindOpenForPartner_RAW.data : [];
    }

    this.state.openLines = rows.map(r => {
      const orderLineId = String(
        r.OrderLineId?.$oid || r.OrderLineId ||
        r.SalesLineId?.$oid || r.SalesLineId ||
        r.PurchLineId?.$oid || r.PurchLineId || ""
      );
      const lineNum = Number(r.LineNum ?? r.PurchLineNum ?? 0);

      return {
        Type:        this.state.flow,
        PartnerId:   r.PartnerId || this.state.partnerId || "",
        PartnerName: this._trim(r.PartnerName || this.state.partnerName),
        OrderId:     r.OrderId || r.SalesId || r.PurchId || "",
        OrderLineId: orderLineId,
        LineNum:     lineNum,
        ItemId:      r.ItemId || null,
        ItemCode:    r.ItemCode || "",
        ItemName:    r.ItemName || "",
        UOM:         r.UOM || "",
        InventLocationId: r.InventLocationId || "",
        VatRate:     r.VatRate ?? null,
        QtyOrdered:  this._num(r.QtyOrdered),
        QtyReceived: this._num(r.QtyReceived),
        QtyCancelled: this._num(r.QtyCancelled),
        QtyOpen:     this._num(r.QtyOpen),
        QtyNow:      0,
        SalesId: r.SalesId || (this.state.flow === "Sales" ? (r.OrderId || "") : ""),
        PurchId: r.PurchId || (this.state.flow === "Purch" ? (r.OrderId || "") : ""),
        LineKey: r.LineKey ||
          `${r.OrderId || r.SalesId || r.PurchId || ""}-${lineNum}-${r.ItemCode || ""}`,
        _raw: r
      };
    });

    this.state.dirty = false;
    this._updateBucketCount();
  },

  // --------------------------------------------------
  // LOAD EXISTING LINES (EDIT)
  // --------------------------------------------------
  async loadExistingDeliveryLines() {
    if (!this.state.deliveryId) {
      this.state.openLines = [];
      return;
    }

    let rows = [];

    if (this.state.flow === "Sales") {
      await SDL_FindByDeliveryId_RAW.run({ deliveryId: this.state.deliveryId });
      const raw = Array.isArray(SDL_FindByDeliveryId_RAW.data)
        ? SDL_FindByDeliveryId_RAW.data : [];

      rows = raw.map(r => ({
        Type:        "Sales",
        DeliveryId:  r.DeliveryId || this.state.deliveryId,
        OrderId:     r.SalesId || "",
        OrderLineId: String(r.SalesLineId?.$oid || r.SalesLineId || ""),
        LineNum:     r.LineNum ?? null,
        ItemId:      r.ItemId || null,
        ItemCode:    r.ItemCode || "",
        ItemName:    r.ItemName || "",
        UOM:         r.UOM || "",
        LotKey:      r.LotKey || "",
        QtyOpen:     this._num(r.QtyPlanned),
        QtyNow:      this._num(r.QtyReceived),
        QtyReceived: this._num(r.QtyReceived),
        QtyPlanned:  this._num(r.QtyPlanned),
        VatRate:     r.VatRate ?? null,
        SalesId:     r.SalesId || "",
        PurchId:     null,
        InventLocationId: r.InventLocationId || "",
        _id:  r._id,
        _raw: r,
        LineKey: String(r._id?.$oid || r._id || `${r.DeliveryId}-${r.LineNum}`)
      }));

    } else {
      await PDL_FindByDeliveryId_RAW.run({ deliveryId: this.state.deliveryId });
      const raw = Array.isArray(PDL_FindByDeliveryId_RAW.data)
        ? PDL_FindByDeliveryId_RAW.data : [];

      rows = raw.map(r => ({
        Type:        "Purch",
        DeliveryId:  r.DeliveryId || this.state.deliveryId,
        OrderId:     r.PurchId || "",
        OrderLineId: String(r.PurchLineId?.$oid || r.PurchLineId || ""),
        LineNum:     r.PurchLineNum ?? null,
        ItemId:      r.ItemId || null,
        ItemCode:    r.ItemCode || "",
        ItemName:    r.ItemName || "",
        UOM:         r.UOM || "",
        LotKey:      r.LotKey || "",
        QtyOpen:     this._num(r.QtyPlanned),
        QtyNow:      this._num(r.QtyReceived),
        QtyReceived: this._num(r.QtyReceived),
        QtyPlanned:  this._num(r.QtyPlanned),
        VatRate:     r.VatRate ?? null,
        SalesId:     null,
        PurchId:     r.PurchId || "",
        InventLocationId: r.InventLocationId || "",
        _id:  r._id,
        _raw: r,
        LineKey: String(r._id?.$oid || r._id || `${r.DeliveryId}-${r.PurchLineNum}`)
      }));
    }

    this.state.openLines = rows;
    this.state.dirty = false;
    this._updateBucketCount();
  },

  // --------------------------------------------------
  // LINE DOC BUILDERS
  // --------------------------------------------------
  _buildSalesLineDoc(r, deliveryId, now, user) {
    const slId  = r.OrderLineId || this._oid(r._raw?.SalesLineId);
    const locId = this._trim(r.InventLocationId || this.state.header?.InventLocationId);
    return {
      DeliveryId:  deliveryId,
      SalesId:     r.SalesId || r.OrderId || "",
      SalesLineId: slId ? { "$oid": String(slId) } : null,
      LineNum:     Number(r.LineNum || 0),
      InventLocationId: locId,
      ItemId:   r.ItemId ? { "$oid": String(r.ItemId?.$oid || r.ItemId) } : null,
      ItemCode: r.ItemCode || "",
      ItemName: r.ItemName || "",
      UOM:      r.UOM || "",
      VatRate:  Number(r.VatRate ?? 21),
      QtyPlanned:  this._num(r.QtyNow),
      QtyReceived: this._num(r.QtyNow),
      LotKey:      this._lotKey(deliveryId, r.LineNum),
      CreatedDateTime: now,
      CreatedUser:     user
    };
  },

  _buildPurchLineDoc(r, deliveryId, now, user) {
    const plId  = r.OrderLineId || this._oid(r._raw?.PurchLineId);
    const locId = this._trim(r.InventLocationId || this.state.header?.InventLocationId);
    return {
      DeliveryId:   deliveryId,
      PurchId:      r.PurchId || r.OrderId || "",
      PurchLineId:  plId ? { "$oid": String(plId) } : null,
      PurchLineNum: Number(r.LineNum || 0),
      InventLocationId: locId,
      ItemId:   r.ItemId ? { "$oid": String(r.ItemId?.$oid || r.ItemId) } : null,
      ItemCode: r.ItemCode || "",
      ItemName: r.ItemName || "",
      UOM:      r.UOM || "",
      VatRate:  Number(r.VatRate ?? 21),
      QtyPlanned:  this._num(r.QtyNow),
      QtyReceived: this._num(r.QtyNow),
      LotKey:      this._lotKey(deliveryId, r.LineNum),
      CreatedDateTime: now,
      CreatedUser:     user
    };
  },

  _buildTransporterFields() {
    const h = this.state.header || {};
    return {
      TransporterId:   this._trim(h.TransporterId),
      TransporterName: this._trim(h.TransporterName),
      TransportCost:   h.TransportCost ?? null
    };
  },

  // --------------------------------------------------
  // ORDER STATUS SYNC
  // --------------------------------------------------
  async _syncOrderStatuses(bucket) {
    const now  = this._now();
    const user = appsmith.user.email || "unknown";
    const orderIds = [...new Set(bucket.map(r => r.OrderId).filter(Boolean))];

    for (const orderId of orderIds) {
      if (this.state.flow === "Sales") {
        await Log_SalesLines_FindBySalesId.run({ SalesId: orderId });
        const lines = Array.isArray(Log_SalesLines_FindBySalesId.data)
          ? Log_SalesLines_FindBySalesId.data : [];

        const totalOrdered   = lines.reduce((s, l) => s + this._num(l.QtyOrdered),   0);
        const totalReceived  = lines.reduce((s, l) => s + this._num(l.QtyReceived),  0);
        const totalCancelled = lines.reduce((s, l) => s + this._num(l.QtyCancelled), 0);
        const totalOpen = totalOrdered - totalReceived - totalCancelled;

        let status = "Open";
        if (totalReceived > 0 && totalOpen <= 0) status = "Delivered";
        else if (totalReceived > 0)              status = "PartiallyDelivered";

        await SalesOrder_UpdateStatus.run({
          salesId: orderId,
          update: { $set: { DeliveryStatus: status, LastEditedDateTime: now, LastEditedUser: user } }
        });

      } else {
        await Log_PurchLines_FindByPurchId.run({ PurchId: orderId });
        const lines = Array.isArray(Log_PurchLines_FindByPurchId.data)
          ? Log_PurchLines_FindByPurchId.data : [];

        const totalOrdered   = lines.reduce((s, l) => s + this._num(l.QtyOrdered),   0);
        const totalReceived  = lines.reduce((s, l) => s + this._num(l.QtyReceived),  0);
        const totalCancelled = lines.reduce((s, l) => s + this._num(l.QtyCancelled), 0);
        const totalOpen = totalOrdered - totalReceived - totalCancelled;

        let status = "Open";
        if (totalReceived > 0 && totalOpen <= 0) status = "Received";
        else if (totalReceived > 0)              status = "PartiallyReceived";

        await PurchOrder_UpdateStatus.run({
          purchId: orderId,
          update: { $set: { ReceiptStatus: status, LastEditedDateTime: now, LastEditedUser: user } }
        });
      }
    }
  },

  // --------------------------------------------------
  // CREATE: SAVE DRAFT
  // --------------------------------------------------
  async saveDraft() {
    try {
      this._captureHeaderFromWidgets();
      this._syncLinesFromWidget();

      if (!this.hasPartner()) {
        showAlert("Kies eerst een relatie.", "warning");
        return "VALIDATION_FAILED";
      }
      const bucket = this.bucketRows();
      if (!bucket.length) {
        showAlert("Er zitten nog geen lijnen in de bucket.", "warning");
        return "VALIDATION_FAILED";
      }

      const header = this.state.header || {};
      const now    = this._now();
      const user   = appsmith.user.email || "unknown";
      const deliveryId = await NumberSeries.next(
        this.state.flow === "Sales" ? "SALESDELIVERY" : "PURCHDELIVERY"
      );
      const orderIds = this._buildOrderIds(bucket);

      const headerDoc = {
        DeliveryId:   deliveryId,
        Type:         this.state.flow,
        PartnerId:    { "$oid": this.state.partnerId },
        PartnerName:  this.state.partnerName,
        OrderIds:     orderIds,
        PurchId: this.state.flow === "Purch" ? (orderIds[0] || "") : undefined,
        SalesId: this.state.flow === "Sales" ? (orderIds[0] || "") : undefined,
        InventLocationId: this._trim(header.InventLocationId),
        PlannedDateTime:  header.PlannedDateTime || now,
        ETA:              header.ETA || header.PlannedDateTime || now,
        Reference:        this._trim(header.Reference),
        Notes:            this._trim(header.Notes),
        ...this._buildTransporterFields(),
        Status:           "Draft",
        CreatedDateTime:  now,
        CreatedUser:      user,
        LastEditedDateTime: now,
        LastEditedUser:     user
      };

      if (this.state.flow === "Sales") {
        await SalesDelivery_Insert.run({ docs: [headerDoc] });
        for (const r of bucket) {
          await SalesDeliveryLine_Insert.run({ doc: this._buildSalesLineDoc(r, deliveryId, now, user) });
        }
      } else {
        await PurchDelivery_Insert.run({ docs: [headerDoc] });
        for (const r of bucket) {
          await PurchDeliveryLine_Insert.run({ doc: this._buildPurchLineDoc(r, deliveryId, now, user) });
        }
      }

      showAlert(`${this.kindLabel()} ${deliveryId} opgeslagen als Draft.`, "success");
      this.reset();
      return "DRAFT_SAVED";

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan draft.", "error");
      return "ERROR";
    }
  },

  // --------------------------------------------------
  // CREATE: POST NOW
  // --------------------------------------------------
  async postNow(force) {
    try {
      this._captureHeaderFromWidgets();
      this._syncLinesFromWidget();

      if (!this.hasPartner()) {
        showAlert("Kies eerst een relatie.", "warning");
        return "VALIDATION_FAILED";
      }
      const bucket = this.bucketRows();
      if (!bucket.length) {
        showAlert("Er zitten nog geen lijnen in de bucket.", "warning");
        return "VALIDATION_FAILED";
      }

      const locId = this._trim(this.state.header?.InventLocationId);
      if (!locId) {
        showAlert("Kies een locatie.", "warning");
        return "VALIDATION_FAILED";
      }

      if (!force) {
        const overs = bucket.filter(r => this._num(r.QtyNow) > this._num(r.QtyOpen));
        if (overs.length > 0) {
          showAlert(
            "Let op: je boekt meer dan openstaand op één of meerdere regels. Klik opnieuw op 'Boeken' om te bevestigen.",
            "warning"
          );
          this.state._overdeliveryArmed = true;
          return "CONFIRM_OVERDELIVERY";
        }
      }

      const now    = this._now();
      const user   = appsmith.user.email || "unknown";
      const deliveryId = await NumberSeries.next(
        this.state.flow === "Sales" ? "SALESDELIVERY" : "PURCHDELIVERY"
      );
      const orderIds = this._buildOrderIds(bucket);

      const headerDoc = {
        DeliveryId:  deliveryId,
        Type:        this.state.flow,
        PartnerId:   { "$oid": this.state.partnerId },
        PartnerName: this.state.partnerName,
        OrderIds:    orderIds,
        PurchId: this.state.flow === "Purch" ? (orderIds[0] || "") : undefined,
        SalesId: this.state.flow === "Sales" ? (orderIds[0] || "") : undefined,
        InventLocationId: locId,
        DeliveryDateTime: this.state.header?.PlannedDateTime || now,
        Reference:        this._trim(this.state.header?.Reference),
        Notes:            this._trim(this.state.header?.Notes),
        ...this._buildTransporterFields(),
        Status:           "Posted",
        CreatedDateTime:  now,
        CreatedUser:      user,
        LastEditedDateTime: now,
        LastEditedUser:     user,
        PostedDateTime: now,
        PostedUser:     user
      };

      if (this.state.flow === "Sales") {
        await SalesDelivery_Insert.run({ docs: [headerDoc] });
        for (const r of bucket) {
          await SalesDeliveryLine_Insert.run({ doc: this._buildSalesLineDoc(r, deliveryId, now, user) });
          const slId = r.OrderLineId || this._oid(r._raw?.SalesLineId);
          if (slId) {
            await SalesLine_Update.run({
              query: { _id: { "$oid": String(slId) } },
              update: { $inc: { QtyReceived: this._num(r.QtyNow) }, $set: { LastEditedDateTime: now, LastEditedUser: user } }
            });
          }
        }
        await LogInventPosting.postSalesDelivery(deliveryId);
      } else {
        await PurchDelivery_Insert.run({ docs: [headerDoc] });
        for (const r of bucket) {
          await PurchDeliveryLine_Insert.run({ doc: this._buildPurchLineDoc(r, deliveryId, now, user) });
          const plId = r.OrderLineId || this._oid(r._raw?.PurchLineId);
          if (plId) {
            await PurchLine_Update.run({
              query: { _id: { "$oid": String(plId) } },
              update: { $inc: { QtyReceived: this._num(r.QtyNow) }, $set: { LastEditedDateTime: now, LastEditedUser: user } }
            });
          }
        }
        await LogInventPosting.postPurchDelivery(deliveryId);
      }

      await this._syncOrderStatuses(bucket);

      showAlert(`${this.kindLabel()} ${deliveryId} geboekt.`, "success");
      this.state._overdeliveryArmed = false;
      this.reset();
      return "POSTED";

    } catch (e) {
      showAlert(e?.message || "Fout bij boeken.", "error");
      return "ERROR";
    }
  },

  // --------------------------------------------------
  // EDIT: UPDATE DRAFT
  // --------------------------------------------------
  async updateDraft() {
    try {
      this._captureHeaderFromWidgets();
      this._syncLinesFromWidget();

      if (this.state.status !== "Draft") {
        showAlert("Enkel Draft leveringen kunnen zo aangepast worden.", "warning");
        return "INVALID_STATUS";
      }
      const bucket = this.bucketRows();
      if (!bucket.length) {
        showAlert("Er zitten geen lijnen in de bucket.", "warning");
        return "VALIDATION_FAILED";
      }
			const Stan = "Muchaco";      
			const deliveryId = this.state.deliveryId;
      const now        = this._now();
      const user       = appsmith.user.email || "unknown";
      const header     = this.state.header || {};
      const orderIds   = this._buildOrderIds(bucket);

      const headerUpdate = {
        OrderIds: orderIds,
        PurchId: this.state.flow === "Purch" ? (orderIds[0] || "") : undefined,
        SalesId: this.state.flow === "Sales" ? (orderIds[0] || "") : undefined,
        InventLocationId: this._trim(header.InventLocationId),
        PlannedDateTime:  header.PlannedDateTime || now,
        ETA:              header.ETA || null,
        Reference:        this._trim(header.Reference),
        Notes:            this._trim(header.Notes),
        ...this._buildTransporterFields(),
        LastEditedDateTime: now,
        LastEditedUser:     user
      };

      if (this.state.flow === "Sales") {
        await Log_SalesDelivery_UpdateById.run({ deliveryId, update: { $set: headerUpdate } });
        await Log_SalesDeliveryLines_DeleteB.run({ deliveryId });
        for (const r of bucket) {
          await SalesDeliveryLine_Insert.run({ doc: this._buildSalesLineDoc(r, deliveryId, now, user) });
        }
      } else {
        await Log_PurchDelivery_UpdateById.run({ deliveryId, update: { $set: headerUpdate } });
        await Log_PurchDeliveryLines_DeleteB.run({ deliveryId });
        for (const r of bucket) {
          await PurchDeliveryLine_Insert.run({ doc: this._buildPurchLineDoc(r, deliveryId, now, user) });
        }
      }

      showAlert(`${this.kindLabel()} ${deliveryId} bijgewerkt.`, "success");
      this.reset();
      return "UPDATED";

    } catch (e) {
      showAlert(e?.message || "Fout bij aanpassen draft.", "error");
      return "ERROR";
    }
  },

  // --------------------------------------------------
  // EDIT: POST DRAFT
  // --------------------------------------------------
  async postDraft() {
    try {
      this._captureHeaderFromWidgets();
      this._syncLinesFromWidget();

      if (this.state.status !== "Draft") {
        showAlert("Enkel Draft leveringen kunnen geboekt worden.", "warning");
        return "INVALID_STATUS";
      }

      const deliveryId = this.state.deliveryId;
      const now        = this._now();
      const user       = appsmith.user.email || "unknown";
      const locId      = this._trim(this.state.header?.InventLocationId);
      const bucket     = this.bucketRows();
      const orderIds   = this._buildOrderIds(bucket);

      if (!locId) {
        showAlert("Kies een locatie.", "warning");
        return "VALIDATION_FAILED";
      }

      await (this.state.flow === "Sales"
        ? Log_SalesDelivery_UpdateById
        : Log_PurchDelivery_UpdateById
      ).run({
        deliveryId,
        update: {
          $set: {
            Status: "Posted",
            PostedDateTime: now,
            PostedUser: user,
            LastEditedDateTime: now,
            LastEditedUser: user,
            OrderIds: orderIds,
            PurchId: this.state.flow === "Purch" ? (orderIds[0] || "") : undefined,
            SalesId: this.state.flow === "Sales" ? (orderIds[0] || "") : undefined,
            ...this._buildTransporterFields()
          }
        }
      });

      for (const r of bucket) {
        const qty = this._num(r.QtyNow || r.QtyReceived);
        if (this.state.flow === "Sales") {
          const slId = r.OrderLineId || this._oid(r._raw?.SalesLineId);
          if (slId) {
            await SalesLine_Update.run({
              query: { _id: { "$oid": String(slId) } },
              update: { $inc: { QtyReceived: qty }, $set: { LastEditedDateTime: now, LastEditedUser: user } }
            });
          }
        } else {
          const plId = r.OrderLineId || this._oid(r._raw?.PurchLineId);
          if (plId) {
            await PurchLine_Update.run({
              query: { _id: { "$oid": String(plId) } },
              update: { $inc: { QtyReceived: qty }, $set: { LastEditedDateTime: now, LastEditedUser: user } }
            });
          }
        }
      }

      if (this.state.flow === "Sales") {
        await LogInventPosting.postSalesDelivery(deliveryId);
      } else {
        await LogInventPosting.postPurchDelivery(deliveryId);
      }

      await this._syncOrderStatuses(bucket);

      showAlert(`${this.kindLabel()} ${deliveryId} geboekt.`, "success");
      this.reset();
      return "POSTED";

    } catch (e) {
      showAlert(e?.message || "Fout bij boeken draft.", "error");
      return "ERROR";
    }
  },

  // --------------------------------------------------
  // EDIT: DELETE DRAFT
  // --------------------------------------------------
  async deleteDraft() {
    try {
      if (this.state.status !== "Draft") {
        showAlert("Enkel Draft leveringen kunnen verwijderd worden.", "warning");
        return "INVALID_STATUS";
      }

      const deliveryId = this.state.deliveryId;

      if (this.state.flow === "Sales") {
        await Log_SalesDeliveryLines_DeleteB.run({ deliveryId });
        await Log_SalesDelivery_DeleteById.run({ deliveryId });
      } else {
        await Log_PurchDeliveryLines_DeleteB.run({ deliveryId });
        await Log_PurchDelivery_DeleteById.run({ deliveryId });
      }

      showAlert(`${this.kindLabel()} ${deliveryId} verwijderd.`, "success");
      this.reset();
      return "DELETED";

    } catch (e) {
      showAlert(e?.message || "Fout bij verwijderen.", "error");
      return "ERROR";
    }
  },

  // --------------------------------------------------
  // EDIT: CORRECT POSTED
  // --------------------------------------------------
  async correctPosted() {
    try {
      this._captureHeaderFromWidgets();
      this._syncLinesFromWidget();

      if (this.state.status !== "Posted") {
        showAlert("Enkel Posted leveringen kunnen gecorrigeerd worden.", "warning");
        return "INVALID_STATUS";
      }

      const origDeliveryId = this.state.deliveryId;
      const bucket         = this.bucketRows();

      if (!bucket.length) {
        showAlert("Geen lijnen in de bucket.", "warning");
        return "VALIDATION_FAILED";
      }

      const now      = this._now();
      const user     = appsmith.user.email || "unknown";
      const locId    = this._trim(this.state.header?.InventLocationId);
      const orderIds = this._buildOrderIds(bucket);

      if (!locId) {
        showAlert("Locatie ontbreekt.", "warning");
        return "VALIDATION_FAILED";
      }

      const deltas = bucket
        .map(r => ({ ...r, QtyDelta: this._num(r.QtyNow) - this._num(r.QtyReceived || r.QtyNow) }))
        .filter(r => r.QtyDelta !== 0);

      if (!deltas.length) {
        showAlert("Geen wijzigingen gedetecteerd.", "warning");
        return "NO_CHANGES";
      }

      const corrDeliveryId = await NumberSeries.next(
        this.state.flow === "Sales" ? "SALESDELIVERY" : "PURCHDELIVERY"
      );

      const corrHeader = {
        DeliveryId:          corrDeliveryId,
        Type:                this.state.flow,
        DeliveryType:        "CORRECTION",
        CorrectsDeliveryId:  origDeliveryId,
        PartnerId:           { "$oid": this.state.partnerId },
        PartnerName:         this.state.partnerName,
        OrderIds:            orderIds,
        PurchId: this.state.flow === "Purch" ? (orderIds[0] || "") : undefined,
        SalesId: this.state.flow === "Sales" ? (orderIds[0] || "") : undefined,
        InventLocationId:    locId,
        ...this._buildTransporterFields(),
        Status:              "Posted",
        PostedDateTime:      now,
        PostedUser:          user,
        CreatedDateTime:     now,
        CreatedUser:         user,
        LastEditedDateTime:  now,
        LastEditedUser:      user
      };

      if (this.state.flow === "Sales") {
        await SalesDelivery_Insert.run({ docs: [corrHeader] });
      } else {
        await PurchDelivery_Insert.run({ docs: [corrHeader] });
      }

      for (const r of deltas) {
        const delta = r.QtyDelta;

        if (this.state.flow === "Sales") {
          await SalesDeliveryLine_Insert.run({
            doc: {
              ...this._buildSalesLineDoc(r, corrDeliveryId, now, user),
              QtyReceived: delta, QtyPlanned: delta,
              DeliveryType: "CORRECTION", CorrectsDeliveryId: origDeliveryId
            }
          });
          const slId = r.OrderLineId || this._oid(r._raw?.SalesLineId);
          if (slId) {
            await SalesLine_Update.run({
              query: { _id: { "$oid": String(slId) } },
              update: { $inc: { QtyReceived: delta }, $set: { LastEditedDateTime: now, LastEditedUser: user } }
            });
          }
        } else {
          await PurchDeliveryLine_Insert.run({
            doc: {
              ...this._buildPurchLineDoc(r, corrDeliveryId, now, user),
              QtyReceived: delta, QtyPlanned: delta,
              DeliveryType: "CORRECTION", CorrectsDeliveryId: origDeliveryId
            }
          });
          const plId = r.OrderLineId || this._oid(r._raw?.PurchLineId);
          if (plId) {
            await PurchLine_Update.run({
              query: { _id: { "$oid": String(plId) } },
              update: { $inc: { QtyReceived: delta }, $set: { LastEditedDateTime: now, LastEditedUser: user } }
            });
          }
        }
      }

      if (this.state.flow === "Sales") {
        await LogInventPosting.postSalesDelivery(corrDeliveryId);
      } else {
        await LogInventPosting.postPurchDelivery(corrDeliveryId);
      }

      await this._syncOrderStatuses(deltas);

      await (this.state.flow === "Sales"
        ? Log_SalesDelivery_UpdateById
        : Log_PurchDelivery_UpdateById
      ).run({
        deliveryId: origDeliveryId,
        update: { $set: { HasCorrection: true, LastCorrectionId: corrDeliveryId, LastEditedDateTime: now, LastEditedUser: user } }
      });

      showAlert(`Correctie ${corrDeliveryId} geboekt op ${origDeliveryId}.`, "success");
      this.reset();
      return "CORRECTED";

    } catch (e) {
      showAlert(e?.message || "Fout bij correctie.", "error");
      return "ERROR";
    }
  }
};