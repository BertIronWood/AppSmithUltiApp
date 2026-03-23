export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  state: {
    newLines: [],
    lastDeliveryId: null,

    // overdelivery guard
    _overdeliveryArmed: false,

    // correction flow
    corr: {
      baseDeliveryId: null,
      basePurchId: null,
      baseDeliveryRow: null,

      locationId: null,
      receiptDateTime: null,

      lines: [],      // runtime lines for correction (with CorrectQty)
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

  _lotKey(deliveryId, purchLineNum) {
    return `${deliveryId || ""}-${Number(purchLineNum || 0)}`;
  },
	_buildLinesToPost() {
			const rows = this.state?.newLines || [];
			return (rows || [])
				.map(r => ({
					...r,
					QtyToReceive: Number(r.QtyToReceive || 0),
					QtyOpen: Number(r.QtyOpen || 0)
				}))
				.filter(r => Number(r.QtyToReceive || 0) > 0);
		},


  // ----------------------------------------------------
  // MODAL: OPEN DELIVERY MODAL
  // ----------------------------------------------------
  openModal: async () => {
    if (!PurchFunctions.isEditMode()) {
      showAlert("Selecteer eerst een aankooporder.", "warning");
      return;
    }
    await PurchDelivery_FindByPurchId.run();
    showModal(PD_Modal.name);
  },

  // ----------------------------------------------------
  // LOAD DELIVERY LINES (detail under PD table)
  // ----------------------------------------------------
  loadDeliveryLines: async () => {
    const row = PD_Table.selectedRow;
    const deliveryId = row?.DeliveryId;

    // Guard tegen dubbele calls
    if (this.state?.lastDeliveryId === deliveryId) return;

    this.state = { ...(this.state || {}), lastDeliveryId: deliveryId };

    await PurchDeliveryLine_FindByDelId.run({ deliveryId });
  },

  // ----------------------------------------------------
  // INIT NEW DELIVERY TAB (runtime lines)
  // ----------------------------------------------------
  initNewDelivery: async () => {
    if (!PurchFunctions.isEditMode()) return;

    // defaults
    PD_Location_Sel.setSelectedOption(Purch_Table.selectedRow?.DeliveryInventLocationId || "");
    PD_Date_Dp.setValue(moment().toISOString());
    PD_Ref_Inp.setValue("");
    PD_Notes_Inp.setValue("");

    const lines = PurchLine_FindByPurchId.data || [];
    const open = lines
      .map(l => {
        const qtyOpen = PurchFunctions._qtyOpen(l);   // 1x berekend
        return {
          PurchLineId: l._id?.$oid || l._id,
          PurchLineNum: l.LineNum,
          ItemId: l.ItemId,
          ItemCode: l.ItemCode,
          ItemName: l.ItemName,
          UOM: l.UOM,
          VatRate: l.VatRate,
          QtyOrdered: Number(l.QtyOrdered || 0),
          QtyReceived: Number(l.QtyReceived || 0),
          QtyCancelled: Number(l.QtyCancelled || 0),
          QtyOpen: Number(qtyOpen || 0),
          QtyToReceive: 0          // default = 0
        };
      })
      .filter(x => x.QtyOpen > 0);

    this.state = { ...(this.state || {}), newLines: open };
  },
	
	// ----------------------------------------------------
  // SAVE DRAFT DELIVERY (planning / staging)
  // ----------------------------------------------------
  async saveDraftDelivery() {
    try {
      // Context check
      if (!PurchFunctions.isEditMode()) {
        showAlert("Selecteer eerst een aankooporder.", "warning");
        return "CONTEXT_INVALID";
      }

      const purchRow = Purch_Table.selectedRow || {};
      const purchId = PurchFunctions.state.purchId || purchRow.PurchId;
      if (!purchId) {
        showAlert("PurchId ontbreekt.", "error");
        return "CONTEXT_INVALID";
      }

      const locId = (PD_Location_Sel.selectedOptionValue || "").trim();
      if (!locId) {
        showAlert("Kies een ontvangstlocatie.", "warning");
        return "VALIDATION_FAILED";
      }
			const ptRes = await PT_FndById.run({ purchId });
			const purchHdr = Array.isArray(ptRes) ? ptRes[0] : null;

			const supplierId = purchHdr?.SupplierId ?? null;
			const supplierName = (purchHdr?.SupplierName || "").trim();

      const eta =
        PD_Date_Dp.selectedDate ||
        PD_Date_Dp.value ||
        moment().toISOString();

      const reference = (PD_Ref_Inp.text || "").trim();
      const notes = (PD_Notes_Inp.text || "").trim(); // ✅ hergebruik Notes

      const linesToSave = this._buildLinesToPost();
      if (!linesToSave.length) {
        showAlert("Geen te ontvangen hoeveelheden ingevuld.", "warning");
        return "VALIDATION_FAILED";
      }

      // New DeliveryId
      const deliveryId = await NumberSeries.next("PURCHDELIVERY");
      const now = moment().toISOString();
      const user = appsmith.user.email || "unknown";

      // Header doc (Draft)
      const headerDoc = {
        DeliveryId: deliveryId,
        PurchId: purchId,

        SupplierId: supplierId || null,
        SupplierName: supplierName || "",

        InventLocationId: locId,

        // ✅ PD_Date_Dp als ETA (en ook als ReceiptDateTime voor eenvoud)
        ETA: eta,
        ReceiptDateTime: eta,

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

      await PurchDelivery_Insert.run({ docs: [headerDoc] });

      // Lines (Draft)
      // We bewaren QtyPlanned én zetten QtyReceived = QtyToReceive zodat shopfloor kan "checken/corrigeren"
      for (const r of linesToSave) {
        const lineDoc = {
          DeliveryId: deliveryId,
          PurchId: purchId,

          PurchLineId: { "$oid": String(r.PurchLineId?.$oid || r.PurchLineId) },
          PurchLineNum: Number(r.PurchLineNum || r.LineNum || 0),

          ItemId: { "$oid": String(r.ItemId?.$oid || r.ItemId) },
          ItemCode: r.ItemCode || "",
          ItemName: r.ItemName || "",
          UOM: r.UOM || "",
          VatRate: Number(r.VatRate ?? 21),

          QtyPlanned: Number(r.QtyToReceive || 0),
          QtyReceived: Number(r.QtyToReceive || 0), // ✅ shopfloor kan dit nog aanpassen

          LotKey: this._lotKey(deliveryId, Number(r.PurchLineNum || 0)),

          CreatedDateTime: now,
          CreatedUser: user
        };

        await PurchDeliveryLine_Insert.run({ doc: lineDoc });
      }

      // Refresh enkel deliveries (géén PurchLines, géén totals)
      await PurchDelivery_FindByPurchId.run();

      // Reset modal runtime
      this.state = { ...(this.state || {}), _overdeliveryArmed: false };
      await this.initNewDelivery();
			await PDL_FindPlannedByPurchId.run();
      showAlert(`Planning ${deliveryId} opgeslagen.`, "success");
      return "DRAFT_SAVED";

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan planning.", "error");
      return "ERROR";
    }
  },


  // ----------------------------------------------------
  // POST DELIVERY (Posted → updates PurchLines + Invent + totals)
  // ----------------------------------------------------
  async postDelivery(force) {
    try {
      if (!PurchFunctions.isEditMode()) {
        showAlert("Selecteer eerst een aankooporder.", "warning");
        return "CONTEXT_INVALID";
      }

      const purchRow = Purch_Table.selectedRow || {};
      const purchId = PurchFunctions.state.purchId || purchRow.PurchId;
      if (!purchId) {
        showAlert("PurchId ontbreekt.", "error");
        return "CONTEXT_INVALID";
      }

      const locId = (PD_Location_Sel.selectedOptionValue || "").trim();
      if (!locId) {
        showAlert("Kies een ontvangstlocatie.", "warning");
        return "VALIDATION_FAILED";
      }
			
			const ptRes = await PT_FndById.run({ purchId });
			const purchHdr = Array.isArray(ptRes) ? ptRes[0] : null;

			const supplierId = purchHdr?.SupplierId ?? null;
			const supplierName = (purchHdr?.SupplierName || "").trim();

      const receiptDt =
        PD_Date_Dp.selectedDate ||
        PD_Date_Dp.value ||
        moment().toISOString();

      const reference = (PD_Ref_Inp.text || "").trim();
      const notes = (PD_Notes_Inp.text || "").trim();

      const linesToPost = this._buildLinesToPost();
      if (!linesToPost.length) {
        showAlert("Geen aantallen ingevuld om te boeken.", "warning");
        return "VALIDATION_FAILED";
      }

      // Overdelivery detect + 2-click confirm
      const overs = linesToPost.filter(r => Number(r.QtyToReceive || 0) > Number(r.QtyOpen || 0));
      if (overs.length > 0 && !force) {
        showAlert(
          "Let op: je boekt meer dan openstaand op één of meerdere regels. Klik opnieuw op 'Boeken' om te bevestigen.",
          "warning"
        );
        this.state = { ...(this.state || {}), _overdeliveryArmed: true };
        return "CONFIRM_OVERDELIVERY";
      }

      const deliveryId = await NumberSeries.next("PURCHDELIVERY");
      const now = moment().toISOString();
      const user = appsmith.user.email || "unknown";

      // Header doc (Posted)
      const headerDoc = {
        DeliveryId: deliveryId,
        PurchId: purchId,

        SupplierId: supplierId || null,
        SupplierName: supplierName || "",

        InventLocationId: locId,
        ReceiptDateTime: receiptDt,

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

      await PurchDelivery_Insert.run({ docs: [headerDoc] });

      // Lines insert (1-by-1)
      for (const r of linesToPost) {
        const lineDoc = {
          DeliveryId: deliveryId,
          PurchId: purchId,

          PurchLineId: { "$oid": String(r.PurchLineId?.$oid || r.PurchLineId) },
          PurchLineNum: Number(r.PurchLineNum || r.LineNum || 0),

          ItemId: { "$oid": String(r.ItemId?.$oid || r.ItemId) },
          ItemCode: r.ItemCode || "",
          ItemName: r.ItemName || "",
          UOM: r.UOM || "",
          VatRate: Number(r.VatRate ?? 21),

          QtyReceived: Number(r.QtyToReceive || 0),

          LotKey: this._lotKey(deliveryId, Number(r.PurchLineNum || 0)),

          CreatedDateTime: now,
          CreatedUser: user
        };

        await PurchDeliveryLine_Insert.run({ doc: lineDoc });
      }

      // Update PurchLines QtyReceived ($inc)
      for (const r of linesToPost) {
        const plId = r.PurchLineId?.$oid || r.PurchLineId;
        if (!plId) continue;

        await PurchLine_Update.run({
          query: { _id: { "$oid": String(plId) } },
          update: {
            $inc: { QtyReceived: Number(r.QtyToReceive || 0) },
            $set: {
              LastEditedDateTime: now,
              LastEditedUser: user
            }
          }
        });
      }

      // Invent posting
      try {
        await InventPosting.postPurchDeliveryToInvent(deliveryId);
      } catch (e) {
        showAlert("Levering geboekt, maar Invent boeking faalde. Check voorraadbeheer.", "error");
      }

      // Refresh: lines + totals + deliveries
      await PurchLine_FindByPurchId.run();
      await PurchFunctions.recalcAndSaveTotals({ refreshHeaderList: true });
      await PurchDelivery_FindByPurchId.run();
			await PDL_FindPlannedByPurchId.run();

      // Reset confirm flag + reset modal runtime
      this.state = { ...(this.state || {}), _overdeliveryArmed: false };
      await this.initNewDelivery();

      showAlert(`Levering ${deliveryId} geboekt.`, "success");
      return "POSTED";

    } catch (e) {
      showAlert(e?.message || "Fout bij boeken levering.", "error");
      return "ERROR";
    }
  },


  // ----------------------------------------------------
  // APPLY QTY TO RECEIVE (side edit control)
  // ----------------------------------------------------
  applyQtyToReceive() {
    const idx = PD_NewLines_Table.selectedRowIndex;
    if (idx == null || idx < 0) {
      showAlert("Selecteer een regel.", "warning");
      return;
    }

    const qty = Number(PD_Edit_QtyToReceive_Inp.value || 0);

    const data = this.state.newLines || [];
    const next = data.map((r, i) => (i === idx ? { ...r, QtyToReceive: qty } : r));

		this.state = { ...(this.state || {}), newLines: next, _overdeliveryArmed: false };
    showAlert("Aantal ingesteld.", "success");
  },
	
	applyCorrQty() {
		const idx = PD_CorrLines_Table.selectedRowIndex;
		if (idx == null || idx < 0) {
			showAlert("Selecteer een regel in de correctietabel.", "warning");
			return;
		}

		const qty = Number(PD_CorrEdit_QtyToReceive.value || 0);

		const data = (this.state?.corr?.lines) || [];
		const next = data.map((r, i) => (i === idx ? { ...r, CorrectQty: qty } : r));

		this.state = {
			...(this.state || {}),
			corr: { ...(this.state?.corr || {}), lines: next }
		};

		showAlert("Correctie ingesteld.", "success");
	},


  // ----------------------------------------------------
  // INIT CORRECTION (from PD_Table triggered row)
  // ----------------------------------------------------
  async initCorrection(triggeredDeliveryRow) {
    try {
      const base = triggeredDeliveryRow || PD_Table.triggeredRow;

      const baseDeliveryId = base?.DeliveryId || null;
      const basePurchId = base?.PurchId || PurchFunctions.state?.purchId || null;

      if (!baseDeliveryId) {
        showAlert("Geen levering geselecteerd om te corrigeren.", "warning");
        return;
      }
      if (!basePurchId) {
        showAlert("PurchId onbekend, kan correctie niet starten.", "error");
        return;
      }

      const locationId = base?.InventLocationId || "";
      const receiptDateTime =
        base?.ReceiptDateTime ||
        base?.PostedDateTime ||
        base?.CreatedDateTime ||
        this._nowIso();

      this.state = {
        ...(this.state || {}),
        corr: {
          baseDeliveryId,
          basePurchId,
          baseDeliveryRow: base,
          locationId,
          receiptDateTime,
          lines: [],
          reason: ""
        }
      };

      // widgets defaulteren
      if (PD_CorrLocation_Sel?.setSelectedOption) {
        PD_CorrLocation_Sel.setSelectedOption(locationId);
      } else if (PD_CorrLocation_Sel.selectedOptionValue) {
        PD_CorrLocation_Sel.setSelectedOption(locationId);
      }

      if (PD_CorrDate_Dp?.setValue) {
        PD_CorrDate_Dp.setValue(receiptDateTime);
      }

      // originele delivery lines ophalen (jouw query gebruikt PD_Table.triggeredRow?.DeliveryId)
      await PurchDeliveryLine_Find4Corr.run();
      const raw = PurchDeliveryLine_Find4Corr.data || [];

      const lines = raw.map(l => ({
        PurchLineId: l.PurchLineId,
        PurchLineNum: Number(l.PurchLineNum ?? l.LineNum ?? 0),

        ItemId: l.ItemId,
        ItemCode: l.ItemCode || "",
        ItemName: l.ItemName || "",
        UOM: l.UOM || "",
        VatRate: Number(l.VatRate ?? 21),

        ReceivedInDelivery: Number(l.QtyReceived || 0),

        // link naar originele deliveryline
        CorrectsDeliveryLineId: l._id,

        // editable field
        CorrectQty: 0,

        // lot key: base delivery + line num
        LotKey: this._lotKey(baseDeliveryId, Number(l.PurchLineNum ?? l.LineNum ?? 0))
      }));
			
			lines.sort((a,b) => Number(a.PurchLineNum||0) - Number(b.PurchLineNum||0));

      this.state = {
        ...(this.state || {}),
        corr: { ...(this.state.corr || {}), lines }
      };

      // table data runtime zetten
      if (PD_CorrLines_Table?.setData) PD_CorrLines_Table.setData(lines);

    } catch (e) {
      showAlert(e?.message || "Fout bij init correctie.", "error");
    }
  },

  // ----------------------------------------------------
  // POST CORRECTION (append-only correction delivery)
  // ----------------------------------------------------
	async postCorrection() {
		try {
			const baseDeliveryId = this.state?.corr?.baseDeliveryId;
			const purchId = this.state?.corr?.basePurchId || PurchFunctions.state?.purchId;

			if (!baseDeliveryId || !purchId) {
				showAlert("Correctie context ontbreekt (DeliveryId/PurchId).", "error");
				return;
			}

			// Lines komen uit state (voorkeur) of tableData (fallback)
			const rows = (this.state?.corr?.lines || PD_CorrLines_Table.tableData || [])
				.map(r => ({ ...r, CorrectQty: this._num(r.CorrectQty) }))
				.filter(r => Number(r.CorrectQty || 0) !== 0);

			if (!rows.length) {
				showAlert("Geen correcties ingevuld.", "warning");
				return;
			}

			const locId =
				(PD_CorrLocation_Sel.selectedOptionValue || "").trim() ||
				(this.state?.corr?.locationId || "");

			const receiptDt =
				PD_CorrDate_Dp.selectedDate ||
				PD_CorrDate_Dp.value ||
				this._nowIso();

			const now = this._nowIso();
			const user = appsmith.user.email || "unknown";

			// 1) Nieuwe correction DeliveryId
			const deliveryId = await NumberSeries.next("PURCHDELIVERY");

			// 2) Header insert (append-only)
			const headerDoc = {
				DeliveryId: deliveryId,
				PurchId: purchId,

				InventLocationId: locId,
				ReceiptDateTime: receiptDt,

				Status: "Posted",

				DeliveryType: "CORRECTION",
				CorrectsDeliveryId: baseDeliveryId,

				CreatedDateTime: now,
				CreatedUser: user,
				LastEditedDateTime: now,
				LastEditedUser: user,

				PostedDateTime: now,
				PostedUser: user
			};

			await PurchDelivery_Insert.run({ docs: [headerDoc] });

			// 3) DeliveryLines insert (1-by-1, wegens Appsmith BSON gedoe)
			for (const r of rows) {
				const purchLineId = this._oid(r.PurchLineId);
				const itemId = this._oid(r.ItemId);
				const correctsLineId = this._oid(r.CorrectsDeliveryLineId);

				const lineDoc = {
					DeliveryId: deliveryId,
					PurchId: purchId,

					PurchLineId: purchLineId ? { "$oid": purchLineId } : null,
					PurchLineNum: Number(r.PurchLineNum || r.LineNum || 0),

					ItemId: itemId ? { "$oid": itemId } : null,
					ItemCode: r.ItemCode || "",
					ItemName: r.ItemName || "",
					UOM: r.UOM || "",
					VatRate: Number(r.VatRate ?? 21),

					// CorrectQty kan negatief/positief
					QtyReceived: Number(r.CorrectQty || 0),

					DeliveryType: "CORRECTION",
					CorrectsDeliveryId: baseDeliveryId,
					CorrectsDeliveryLineId: correctsLineId ? { "$oid": correctsLineId } : null,

					LotKey: this._lotKey(baseDeliveryId, Number(r.PurchLineNum || r.LineNum || 0)),

					CreatedDateTime: now,
					CreatedUser: user
				};

				await PurchDeliveryLine_Insert.run({ doc: lineDoc });
			}

			// 4) PurchLines.QtyReceived aanpassen (delta = CorrectQty)
			//    Groeperen per PurchLineId zodat je maar 1 update per lijn doet.
			const deltasByLineId = {};
			for (const r of rows) {
				const id = this._oid(r.PurchLineId);
				const delta = Number(r.CorrectQty || 0);
				if (!id || !delta) continue;
				deltasByLineId[id] = (deltasByLineId[id] || 0) + delta;
			}

			// (optioneel) guard: niet onder 0 laten gaan
			// We refreshen PurchLines eerst zodat data up-to-date is voor de guard
			await PurchLine_FindByPurchId.run();

			for (const [lineId, delta] of Object.entries(deltasByLineId)) {
				// Guard tegen negatief (kan je uitzetten als je het niet wil)
				const cur = (PurchLine_FindByPurchId.data || []).find(
					x => String(x._id?.$oid || x._id) === String(lineId)
				);
				const curQty = Number(cur?.QtyReceived || 0);
				const nextQty = curQty + Number(delta || 0);

				if (nextQty < 0) {
					showAlert(
						`Correctie te groot: PurchLine ${cur?.LineNum || ""} zou QtyReceived negatief maken.`,
						"error"
					);
					throw new Error("QtyReceived kan niet negatief worden.");
				}

				await PurchLine_Update.run({
					query: { _id: { "$oid": String(lineId) } },
					update: {
						$inc: { QtyReceived: Number(delta || 0) },
						$currentDate: { LastEditedDateTime: true },
						$set: { LastEditedUser: user }
					}
				});
			}
			
      // Log InventTransaction
			try {
						await InventPosting.postPurchDeliveryToInvent(deliveryId);
					} catch (e) {
						showAlert("Levering geboekt, maar Invent boeking faalde. Check voorraadbeheer", "error");
					}
			
			// 5) Refresh screens (geen selectie forceren)
			await PurchLine_FindByPurchId.run();
			await PurchFunctions.recalcAndSaveTotals({ refreshHeaderList: true });
			await PDL_FindPlannedByPurchId.run();
			await PurchDelivery_FindByPurchId.run();


			// Als je wil: selecteer de nieuw aangemaakte correction delivery in PD_Table
			// (optioneel, UX)
			const dels = PurchDelivery_FindByPurchId.data || [];
			const idx = dels.findIndex(d => (d.DeliveryId || "") === deliveryId);
			if (idx >= 0) {
				PD_Table.setSelectedRowIndex(idx);
				await PurchDeliveryLine_FindByDelId.run(); // gebruikt selectedRow DeliveryId
			} else {
				// fallback: gewoon lijnen refreshen op huidige selectie
				await PurchDeliveryLine_FindByDelId.run();
			}

			showAlert(`Correctie ${deliveryId} geboekt.`, "success");
		} catch (e) {
			showAlert(e?.message || "Fout bij boeken correctie.", "error");
		}
	},
	
	async applyPurchLineQtyReceivedDeltas(deltas) {
		// deltas = [{ purchLineId: "...", delta: -2 }, ...]
		const rows = Array.isArray(deltas) ? deltas : [];

		// Groeperen per PurchLineId
		const byId = {};
		for (const d of rows) {
			const id = String(d?.purchLineId || "").trim();
			const delta = Number(d?.delta || 0);
			if (!id || !delta) continue;
			byId[id] = (byId[id] || 0) + delta;
		}

		const entries = Object.entries(byId);

		for (const [id, delta] of entries) {
			// Guard (optioneel maar slim): niet onder 0 laten gaan
			// Je kan dit ook gewoon toelaten en later "fixen", maar meestal wil je niet negatief.
			// Hier doen we het licht: check huidige row uit PurchLine_FindByPurchId.data
			const current = (PurchLine_FindByPurchId.data || []).find(
				r => String(r._id?.$oid || r._id) === String(id)
			);
			const curQty = Number(current?.QtyReceived || 0);
			const nextQty = curQty + delta;

			if (nextQty < 0) {
				showAlert(
					`Correctie te groot: lijn ${current?.LineNum || ""} zou QtyReceived negatief maken.`,
					"error"
				);
				throw new Error("QtyReceived kan niet negatief worden.");
			}

			await PurchLine_Update.run({
				query: { _id: { "$oid": id } },
				update: {
					$inc: { QtyReceived: delta },
					$currentDate: { LastEditedDateTime: true },
					$set: { LastEditedUser: appsmith.user.email }
				}
			});
		}
	}
};
