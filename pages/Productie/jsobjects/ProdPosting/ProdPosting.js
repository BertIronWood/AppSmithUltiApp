export default {
  _user() { return appsmith.user.email || "unknown"; },
  _now() { return moment().toISOString(); },

  _oid(v) { return v?.$oid ? { "$oid": String(v.$oid) } : (v ? { "$oid": String(v) } : null); },

  async _insertTx(doc) {
    // idempotency
    await InventTx_ExistsByKey.run({ txType: doc.TxType, refType: doc.RefType, refId: doc.RefId });
    if ((InventTx_ExistsByKey.data || []).length) return false;

    await InventTx_Insert.run({ doc });
    return true;
  },

  async postProdOrderToInvent(prodOrderId, qtyGood) {
    const id = (prodOrderId || "").trim();
    const qty = Number(qtyGood || 0);
    if (!id) { showAlert("ProdOrderId ontbreekt.", "error"); return; }
    if ((qty <= 0)) { showAlert("Geef een geldig aantal (>0).", "warning"); return; }

    const res = await ProdPO_FindById.run({ prodOrderId: id });
    const po = Array.isArray(res) ? res[0] : (ProdPO_FindById.data || [])[0];
    if (!po) { showAlert("Productieorder niet gevonden.", "error"); return; }

    if (String(po.Status) === "Completed") {
      showAlert("Productieorder is al completed.", "warning");
      return;
    }

    const loc = po.InventLocationId || "DWK-001";
    const now = this._now();

    // 1) OUTPUT tx
    const outDoc = {
      TxId: await NumberSeries.next("INVENT.TX"),
      TxType: Domain.Invent_TX_TYPE.PROD_OUTPUT,
      TxDateTime: now,
      InventLocationId: loc,

      GroupType: Domain.Invent_GROUP_TYPE.PROD_ORDER,
      GroupId: po.ProdOrderId,

      RefType: Domain.Invent_REF_TYPE.PROD_ORDER,
      RefId: po.ProdOrderId,

      ItemId: this._oid(po.PalletItemId),
      ItemCode: po.PalletSku || "",
      Qty: qty,
      UOM: "PCS",
      LotKey: null,

      Source: { ProdOrderId: po.ProdOrderId, WorkOrderId: po.WorkOrderId || null },
      CreatedAt: now,
      CreatedBy: this._user()
    };

    await this._insertTx(outDoc);

    // 2) CONSUME tx per BOM line
    const lines = po.ProdBomLines || [];
    for (const l of lines) {
      const qtyPer = Number(l.qtyPer || 0);
      if (!qtyPer) continue;

      const consumeQty = -(qtyPer * qty);

      const consumeDoc = {
        TxId: await NumberSeries.next("INVENT.TX"),
        TxType: Domain.Invent_TX_TYPE.PROD_CONSUME,
        TxDateTime: now,
        InventLocationId: loc,

        GroupType: Domain.Invent_GROUP_TYPE.PROD_ORDER,
        GroupId: po.ProdOrderId,

        RefType: Domain.Invent_REF_TYPE.PROD_ORDER_BOMLINE,
        RefId: `${po.ProdOrderId}-${Number(l.lineNo || 0)}`,

        ItemId: this._oid(l.componentItemId),
        ItemCode: l.componentSku || "",
        Qty: consumeQty,
        UOM: l.uom || "PCS",
        LotKey: l.lotRequired ? (l.lotKey || null) : null,

        Source: {
          ProdOrderId: po.ProdOrderId,
          WorkOrderId: po.WorkOrderId || null,
          lineNo: Number(l.lineNo || 0)
        },
        CreatedAt: now,
        CreatedBy: this._user()
      };

      await this._insertTx(consumeDoc);
    }

    // 3) Mark PO completed
    await ProdPO_SetCompleted.run({ prodOrderId: po.ProdOrderId, qtyGood: qty });

    showAlert("Gereedmelding geboekt + inventory transacties gemaakt.", "success");
  }
};
