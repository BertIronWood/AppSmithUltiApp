export default {
  state: {
    _id: null,
  },

  // -----------------------------
  // Helpers
  // -----------------------------
  _extractId(row) {
    if (!row) return null;
    return row._id?.$oid || row._id || null;
  },

  _findItemBySku(sku) {
    const key = (sku || "").trim();
    if (!key) return null;

    const all = Items_Find.data || [];
    return all.find(i => (i.sku || "").trim() === key) || null;
  },

  // -----------------------------
  // UPDATE PAYLOAD
  // -----------------------------
  buildUpdatePayload(row) {
    const r   = row || {};
    const now = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    // id van deze BOM-regel
    this.state._id = this._extractId(r);

    // qty
    const qty = Number(r.qty || 0);
		const lotRequired =  (r.lotRequired || Boolean(false));
    // gekozen SKU uit de Select-kolom
    const sku = (r.componentSku || "").trim();

    // bijpassend item zoeken
    const compDoc = this._findItemBySku(sku);

    const compId = compDoc?._id?.$oid || compDoc?._id || null;

    const componentItemId = compId ? { $oid: compId } : null;
    const componentSku    = compDoc?.sku  ?? (sku || null);
    const componentName   = compDoc?.name ?? r.componentName ?? null;
    const uom             = compDoc?.uom  ?? r.uom ?? null;
		

    return {
      $set: {
        componentItemId,
        componentSku,
        componentName,
        qty,
        uom,
				lotRequired,
        lastEditedUser: user
      },
      $currentDate: {
        lastEditedDateTime: true
      }
    };
  },

  // -----------------------------
  // SAVE INLINE EDIT
  // -----------------------------
     async saveRow(row) {
    // 0. Row die we binnenkrijgen
    const r = row || {};

		const sku = (r.componentSku || "").trim();
		if (!sku) {
			showAlert("Kies een componentartikel (SKU).", "error");
			return;
		}

    // 1. Basiswaarden
    const rawId = r._id;
    const id    = rawId?.$oid || rawId || null;
    const qty   = Number(r.qty || 0);
    const note  = (r.note || "").trim();
		const lotRequired = (r.lotRequired || Boolean(false));

    // 2. Hoofdartikel bepalen
    const parentId =
      ItemDetail.state._id ||
      Items_Table.selectedRow?._id?.$oid ||
      Items_Table.selectedRow?._id ||
      null;

    if (!parentId) {
      showAlert("Hoofdartikel niet bekend, kan stuklijst niet opslaan.", "error");
      return;
    }

    // Kringverwijzing vermijden
    const parentSku = (Items_Table.selectedRow?.sku || "").trim();
    if (sku === parentSku) {
      showAlert("Een artikel kan niet in zijn eigen stuklijst staan.", "error");
      return;
    }

    const isNew = !id;

    if (isNew) {
      // --------------------
      // INSERT NIEUWE REGEL
      // --------------------
      const existing = Bom_FindByItem.data || [];
      const maxLine = existing.reduce(
        (max, row) => Math.max(max, Number(row.lineNo || 0)),
        0
      );
      const nextLineNo = maxLine + 10;   // 10, 20, 30, ...

      const res = await Bom_InsertLine.run({
        parentId: parentId,
        componentSku: sku,
        qty: qty,
				lotRequired: lotRequired,
        note: note,
        lineNo: nextLineNo
      });

      const n = res?.insertedCount ?? res?.n ?? 0;
      if (n < 1) {
        showAlert("Stuklijstregel niet aangemaakt.", "warning");
      } else {
        showAlert("Stuklijstregel aangemaakt.", "success");
      }
    } else {
      // --------------------
      // UPDATE BESTAANDE REGEL
      // --------------------
      const res = await Bom_UpdateLine.run({
        id: id,
        componentSku: sku,
        qty: qty,
				lotRequired: lotRequired,
        note: note
      });

      const n = res?.modifiedCount ?? res?.nModified ?? 0;
      if (n < 1) {
        showAlert("Geen stuklijstwijzigingen opgeslagen.", "warning");
      } else {
        showAlert("Stuklijstregel bijgewerkt.", "success");
      }
    }

    await Bom_FindByItem.run();
  },

  // -----------------------------
  // DELETE INLINE
  // -----------------------------
  async deleteRow(row) {
    this.state._id = this._extractId(row);

    const res = await Bom_DeleteLine.run();
    const n = res?.deletedCount ?? res?.n ?? 0;

    if (n < 1) {
      showAlert("Stuklijstregel niet verwijderd.", "warning");
    } else {
      showAlert("Stuklijstregel verwijderd.", "success");
    }

    await Bom_FindByItem.run();
  }
};
