export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  state: {
    newLines: [],
    lastDeliveryId: null,
    _overdeliveryArmed: false,

    corr: {
      baseDeliveryId: null,
      baseSalesId: null,
      baseDeliveryRow: null,
      locationId: null,
      deliveryDateTime: null,
      lines: [],
      reason: ""
    }
  },

  // ----------------------------------------------------
  // HELPERS
  // ----------------------------------------------------
  _oid(x) {
    const v = x?._id?.$oid || x?.$oid || x?._id || x;
    return v ? String(v) : null;
  },

  _nowIso() {
    return moment().toISOString();
  },

  _num(x) {
    const n = Number(x);
    return isFinite(n) ? n : 0;
  },

  _lotKey(deliveryId, lineNum) {
    return `${deliveryId || ""}-${Number(lineNum || 0)}`;
  },

  _buildLinesToPost() {
    const rows = this.state?.newLines || [];
    return (rows || [])
      .map(r => ({
        ...r,
        QtyToReceive: this._num(r.QtyToReceive || 0),
        QtyOpen: this._num(r.QtyOpen || 0),
        InventLocationId: String(r.InventLocationId || "").trim()
      }))
      .filter(r => this._num(r.QtyToReceive || 0) > 0);
  },

  _groupByLocation(lines) {
    const groups = {};
    for (const r of lines) {
      const loc = String(r.InventLocationId || "").trim();
      if (!loc) continue;
      groups[loc] = groups[loc] || [];
      groups[loc].push(r);
    }
    return groups;
  },

  // ----------------------------------------------------
  // MODAL OPEN
  // ----------------------------------------------------
  openModal: async () => {
    if (!SalesFunctions.isEditMode()) {
      showAlert("Selecteer eerst een verkooporder.", "warning");
      return;
    }
    await SalesDelivery_FindBySalesId.run();
    showModal(SD_Modal.name);
  },

  // ----------------------------------------------------
  // LOAD DELIVERY LINES (detail under SD_Table)
  // ----------------------------------------------------
  loadDeliveryLines: async () => {
    const row = SD_Table.selectedRow;
    const deliveryId = row?.DeliveryId;

    if (this.state?.lastDeliveryId === deliveryId) return;
    this.state = { ...(this.state || {}), lastDeliveryId: deliveryId };

    await SalesDeliveryLine_FindByDelId.run({ deliveryId });
  },

  // ----------------------------------------------------
  // INIT NEW DELIVERY TAB (runtime lines)
  //  - neemt alle open SalesLines (ongeacht locatie)
  //  - locatie komt per lijn uit SalesLine.InventLocationId
  // ----------------------------------------------------
  initNewDelivery: async () => {
    if (!SalesFunctions.isEditMode()) return;

    SD_Date_Dp.setValue(this._nowIso());
    SD_Ref_Inp.setValue("");
    SD_Notes_Inp.setValue("");

    const lines = SalesLine_FindBySalesId.data || [];
    const open = (lines || [])
      .map(l => {
        const qtyOpen = SalesFunctions._qtyOpen(l);
        return {
          SalesLineId: l._id?.$oid || l._id,
          LineNum: l.LineNum,

          // ✅ issue locatie op lijnniveau
          InventLocationId: String(l.InventLocationId || "").trim(),

          ItemId: l.ItemId,
          ItemCode: l.ItemCode,
          ItemName: l.ItemName,
          UOM: l.UOM,
          VatRate: l.VatRate,

          QtyOrdered: this._num(l.QtyOrdered || 0),
          QtyReceived: this._num(l.QtyReceived || 0),
          QtyCancelled: this._num(l.QtyCancelled || 0),
          QtyOpen: this._num(qtyOpen || 0),

          QtyToReceive: 0
        };
      })
      .filter(x => this._num(x.QtyOpen) > 0);

    this.state = { ...(this.state || {}), newLines: open, _overdeliveryArmed: false };
  },

  // ----------------------------------------------------
  // APPLY QTY TO RECEIVE (side edit control)
  // ----------------------------------------------------
  applyQtyToReceive() {
    const idx = SD_NewLines_Table.selectedRowIndex;
    if (idx == null || idx < 0) {
      showAlert("Selecteer een regel.", "warning");
      return;
    }

    const qty = this._num(SD_Edit_QtyToReceive_Inp.value || 0);

    const data = this.state.newLines || [];
    const next = data.map((r, i) => (i === idx ? { ...r, QtyToReceive: qty } : r));

    this.state = { ...(this.state || {}), newLines: next, _overdeliveryArmed: false };
    showAlert("Aantal ingesteld.", "success");
  },

  // ----------------------------------------------------
  // SAVE DRAFT (planning)
  //  - split per locatie => 1 Draft delivery per locatie
  //  - lines krijgen QtyPlanned
  // ----------------------------------------------------
  async saveDraftDelivery() {
    try {
      if (!SalesFunctions.isEditMode()) {
        showAlert("Selecteer eerst een verkooporder.", "warning");
        return "CONTEXT_INVALID";
      }

      const salesRow = Sales_Table.selectedRow || {};
      const salesId = SalesFunctions.state.salesId || salesRow.SalesId;
      if (!salesId) {
        showAlert("SalesId ontbreekt.", "error");
        return "CONTEXT_INVALID";
      }
			const stRes = await ST_FndById.run({ salesId });
			const salesHdr = Array.isArray(stRes) ? stRes[0] : null;

			const customerId = salesHdr?.CustomerId ?? null;
			const customerName = (salesHdr?.CustomerName || "").trim();

      const eta =
        SD_Date_Dp.selectedDate ||
        SD_Date_Dp.value ||
        this._nowIso();

      const reference = (SD_Ref_Inp.text || "").trim();
      const notes = (SD_Notes_Inp.text || "").trim();

      const linesToSave = this._buildLinesToPost();
      if (!linesToSave.length) {
        showAlert("Geen aantallen ingevuld om op te slaan.", "warning");
        return "VALIDATION_FAILED";
      }

      const missingLoc = linesToSave.filter(r => !(r.InventLocationId || "").trim());
      if (missingLoc.length) {
        showAlert("Eén of meerdere regels hebben geen voorraadlocatie. Vul dit eerst aan op de SalesLine.", "error");
        return "VALIDATION_FAILED";
      }

      const groups = this._groupByLocation(linesToSave);
      const locs = Object.keys(groups);

      if (!locs.length) {
        showAlert("Geen geldige locaties gevonden in de geplande regels.", "error");
        return "VALIDATION_FAILED";
      }

      const now = this._nowIso();
      const user = appsmith.user.email || "unknown";

      // Maak 1 Draft delivery per locatie
      const created = [];
      for (const locId of locs) {
        const deliveryId = await NumberSeries.next("SALESDELIVERY");

        const headerDoc = {
          DeliveryId: deliveryId,
          SalesId: salesId,

          CustomerId: customerId || null,
          CustomerName: customerName || "",

          InventLocationId: locId,

          ETA: eta,
          DeliveryDateTime: eta,

          Reference: reference,
          Notes: notes,

          Status: "Draft",

          PlannedDateTime: now,
          PlannedByUser: user,

          CreatedDateTime: now,
          CreatedUser: user,
          LastEditedDateTime: now,
          LastEditedUser: user
        };

        await SalesDelivery_Insert.run({ docs: [headerDoc] });

        for (const r of groups[locId]) {
          const lineDoc = {
            DeliveryId: deliveryId,
            SalesId: salesId,

            SalesLineId: { "$oid": String(r.SalesLineId?.$oid || r.SalesLineId) },
            LineNum: Number(r.LineNum || 0),

            // loc ook op lijn bewaren (handig)
            InventLocationId: locId,

            ItemId: { "$oid": String(r.ItemId?.$oid || r.ItemId) },
            ItemCode: r.ItemCode || "",
            ItemName: r.ItemName || "",
            UOM: r.UOM || "",
            VatRate: Number(r.VatRate ?? 21),

            QtyPlanned: this._num(r.QtyToReceive || 0),
						QtyReceived: 0,

            LotKey: this._lotKey(deliveryId, Number(r.LineNum || 0)),

            CreatedDateTime: now,
            CreatedUser: user
          };

          await SalesDeliveryLine_Insert.run({ doc: lineDoc });
        }

        created.push(deliveryId);
      }

      await SalesDelivery_FindBySalesId.run();
      await SDL_FindPlannedBySalesId.run();

      this.state = { ...(this.state || {}), _overdeliveryArmed: false };
      await this.initNewDelivery();

      showAlert(
        created.length === 1
          ? `Planning ${created[0]} opgeslagen.`
          : `Planningen opgeslagen per locatie: ${created.join(", ")}`,
        "success"
      );

      return "DRAFT_SAVED";

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan planning.", "error");
      return "ERROR";
    }
  },

  // ----------------------------------------------------
  // POST DELIVERY (Posted)
  //  - split per locatie => 1 Posted delivery per locatie
  //  - SalesLines.QtyReceived += geleverd
  //  - Invent posting: OUT (negatief) per deliveryId
  // ----------------------------------------------------
  async postDelivery(force) {
    try {
      if (!SalesFunctions.isEditMode()) {
        showAlert("Selecteer eerst een verkooporder.", "warning");
        return "CONTEXT_INVALID";
      }

      const salesRow = Sales_Table.selectedRow || {};
      const salesId = SalesFunctions.state.salesId || salesRow.SalesId;
      if (!salesId) {
        showAlert("SalesId ontbreekt.", "error");
        return "CONTEXT_INVALID";
      }
			
			const stRes = await ST_FndById.run({ salesId });
			const salesHdr = Array.isArray(stRes) ? stRes[0] : null;

			const customerId = salesHdr?.CustomerId ?? null;
			const customerName = (salesHdr?.CustomerName || "").trim();

      const linesToPost = this._buildLinesToPost();
      if (!linesToPost.length) {
        showAlert("Geen aantallen ingevuld om te boeken.", "warning");
        return "VALIDATION_FAILED";
      }

      const missingLoc = linesToPost.filter(r => !(r.InventLocationId || "").trim());
      if (missingLoc.length) {
        showAlert("Eén of meerdere regels hebben geen uitgifte-locatie.", "error");
        return "VALIDATION_FAILED";
      }

      // Overdelivery detect: QtyToReceive > QtyOpen
      const overs = linesToPost.filter(r => this._num(r.QtyToReceive) > this._num(r.QtyOpen));
      if (overs.length > 0 && !force) {
        showAlert(
          "Let op: je boekt meer dan openstaand op één of meerdere regels. Klik opnieuw op 'Boeken' om te bevestigen.",
          "warning"
        );
        this.state = { ...(this.state || {}), _overdeliveryArmed: true };
        return "CONFIRM_OVERDELIVERY";
      }

      const deliveryDt =
        SD_Date_Dp.selectedDate ||
        SD_Date_Dp.value ||
        this._nowIso();

      const reference = (SD_Ref_Inp.text || "").trim();
      const notes = (SD_Notes_Inp.text || "").trim();

      const groups = this._groupByLocation(linesToPost);
      const locs = Object.keys(groups);

      const now = this._nowIso();
      const user = appsmith.user.email || "unknown";

      const created = [];

      // 1 Posted delivery per locatie
      for (const locId of locs) {
        const deliveryId = await NumberSeries.next("SALESDELIVERY");

        const headerDoc = {
          DeliveryId: deliveryId,
          SalesId: salesId,

          CustomerId: customerId || null,
          CustomerName: customerName || "",

          InventLocationId: locId,

          DeliveryDateTime: deliveryDt,
          Reference: reference,
          Notes: notes,

          Status: "Posted",

          CreatedDateTime: now,
          CreatedUser: user,
          LastEditedDateTime: now,
          LastEditedUser: user,

          PostedDateTime: now,
          PostedUser: user
        };

        await SalesDelivery_Insert.run({ docs: [headerDoc] });

        // delivery lines + update SalesLines
        for (const r of groups[locId]) {
          const qty = this._num(r.QtyToReceive || 0);

          const lineDoc = {
            DeliveryId: deliveryId,
            SalesId: salesId,

            SalesLineId: { "$oid": String(r.SalesLineId?.$oid || r.SalesLineId) },
            LineNum: Number(r.LineNum || 0),

            InventLocationId: locId,

            ItemId: { "$oid": String(r.ItemId?.$oid || r.ItemId) },
            ItemCode: r.ItemCode || "",
            ItemName: r.ItemName || "",
            UOM: r.UOM || "",
            VatRate: Number(r.VatRate ?? 21),

            // delivered qty (we blijven QtyReceived gebruiken zoals jullie model)
            QtyReceived: qty,

            LotKey: this._lotKey(deliveryId, Number(r.LineNum || 0)),

            CreatedDateTime: now,
            CreatedUser: user
          };

          await SalesDeliveryLine_Insert.run({ doc: lineDoc });

          const slId = r.SalesLineId?.$oid || r.SalesLineId;
          if (slId) {
            await SalesLine_Update.run({
              query: { _id: { "$oid": String(slId) } },
              update: {
                $inc: { QtyReceived: qty },
                $set: { LastEditedDateTime: now, LastEditedUser: user }
              }
            });
          }
        }

        // Invent booking OUT per delivery (jouw helper)
        await InventPosting.postSalesDeliveryToInvent(deliveryId);

        created.push(deliveryId);
      }

      await SalesLine_FindBySalesId.run();
      await SalesFunctions.recalcAndSaveTotals({ refreshHeaderList: true });
      await SalesDelivery_FindBySalesId.run();
      await SDL_FindPlannedBySalesId.run();

      this.state = { ...(this.state || {}), _overdeliveryArmed: false };
      await this.initNewDelivery();

      showAlert(
        created.length === 1
          ? `Levering ${created[0]} geboekt.`
          : `Leveringen geboekt per locatie: ${created.join(", ")}`,
        "success"
      );

      return "POSTED";

    } catch (e) {
      showAlert(e?.message || "Fout bij boeken levering.", "error");
      return "ERROR";
    }
  },

  // ----------------------------------------------------
  // CORRECTION FLOW
  // (laat jouw bestaande correctiecode gerust staan;
  //  die werkt beter als Delivery header InventLocationId ingevuld is,
  //  en dat is net waarom we per locatie splitten)
  // ----------------------------------------------------
  // -> Laat jouw huidige initCorrection/postCorrection staan of plak die hieronder.
};