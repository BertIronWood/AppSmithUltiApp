export default {

  // --------------------------------------------------
  // PURCH → voorraad IN (positief)
  // --------------------------------------------------
  async postPurchDelivery(deliveryId) {
    const did = (deliveryId || "").trim();
    if (!did) {
      showAlert("DeliveryId ontbreekt.", "error");
      return;
    }

    // 1) Header ophalen
    await Log_PurchDelivery_FindById.run({ deliveryId: did });
    const delivery = (Log_PurchDelivery_FindById.data || [])[0];
    if (!delivery) {
      showAlert(`PurchDelivery ${did} niet gevonden.`, "error");
      return;
    }
    if (delivery.Status !== "Posted") {
      showAlert(`Delivery ${did} is niet Posted.`, "warning");
      return;
    }

    const inventLocationId = (delivery.InventLocationId || "").trim();
    if (!inventLocationId) {
      showAlert(`InventLocationId ontbreekt op delivery ${did}.`, "error");
      return;
    }

    // 2) Lines ophalen
    await Log_PurchDeliveryLine_FindById.run({ deliveryId: did });
    const lines = Log_PurchDeliveryLine_FindById.data || [];
    if (!lines.length) {
      showAlert(`Geen lines gevonden voor ${did}.`, "warning");
      return;
    }

    const txType    = Domain.Invent_TX_TYPE.PURCH_RECEIPT;
    const refType   = Domain.Invent_REF_TYPE.PURCH_DELIVERY_LINE;
    const groupType = Domain.Invent_GROUP_TYPE.PURCH_DELIVERY;

    let inserted = 0, skipped = 0;

    for (const l of lines) {
      const qty = Number(l.QtyReceived || 0);
      if (!qty) continue;

      const lineNum = Number(l.PurchLineNum || l.LineNum || 0);
      const refId   = `${did}-${lineNum}`;

      // Idempotency check
      await InventTx_ExistsByKey.run({ txType, refType, refId });
      if ((InventTx_ExistsByKey.data || []).length > 0) {
        skipped++;
        continue;
      }

      const doc = await InventTxFunctions.buildTxDoc({
        txType,
        inventLocationId,
        groupType,
        groupId: did,
        refType,
        refId,
        itemId: { "$oid": String(l.ItemId?.$oid || l.ItemId) },
        itemCode: l.ItemCode,
        qty,                    // positief = IN
        uom: l.UOM || null,
        lotKey: l.LotKey || null,
        source: {
          PurchId: l.PurchId || delivery.PurchId || null,
          DeliveryId: did,
          PurchLineNum: lineNum,
          PurchLineId: String(l.PurchLineId?.$oid || l.PurchLineId || ""),
          PartnerId: String(delivery.PartnerId?.$oid || delivery.PartnerId || ""),
          PartnerName: delivery.PartnerName || ""
        }
      });

      await InventTx_Insert.run({ doc });
      inserted++;
    }

    showAlert(
      `Invent (IN) klaar voor ${did}. Nieuw: ${inserted}, overgeslagen: ${skipped}.`,
      "success"
    );
  },

  // --------------------------------------------------
  // SALES → voorraad UIT (negatief)
  // --------------------------------------------------
  async postSalesDelivery(deliveryId) {
    const did = (deliveryId || "").trim();
    if (!did) {
      showAlert("DeliveryId ontbreekt.", "error");
      return;
    }

    // 1) Header ophalen
    await Log_SalesDelivery_FindById.run({ deliveryId: did });
    const delivery = (Log_SalesDelivery_FindById.data || [])[0];
    if (!delivery) {
      showAlert(`SalesDelivery ${did} niet gevonden.`, "error");
      return;
    }
    if (delivery.Status !== "Posted") {
      showAlert(`Delivery ${did} is niet Posted.`, "warning");
      return;
    }

    const inventLocationId = (delivery.InventLocationId || "").trim();
    if (!inventLocationId) {
      showAlert(`InventLocationId ontbreekt op delivery ${did}.`, "error");
      return;
    }

    // 2) Lines ophalen
    await Log_SalesDeliveryLine_FindById.run({ deliveryId: did });
    const lines = Log_SalesDeliveryLine_FindById.data || [];
    if (!lines.length) {
      showAlert(`Geen lines gevonden voor ${did}.`, "warning");
      return;
    }

    const txType    = Domain.Invent_TX_TYPE.SALES_ISSUE;
    const refType   = Domain.Invent_REF_TYPE.SALES_DELIVERY_LINE;
    const groupType = Domain.Invent_GROUP_TYPE.SALES_DELIVERY;

    let inserted = 0, skipped = 0;

    for (const l of lines) {
      const qtyDelivered = Number(l.QtyReceived || 0);
      if (!qtyDelivered) continue;

      const qty     = -Math.abs(qtyDelivered);   // negatief = UIT
      const lineNum = Number(l.LineNum || 0);
      const refId   = `${did}-${lineNum}`;

      // Idempotency check
      await InventTx_ExistsByKey.run({ txType, refType, refId });
      if ((InventTx_ExistsByKey.data || []).length > 0) {
        skipped++;
        continue;
      }

      const doc = await InventTxFunctions.buildTxDoc({
        txType,
        inventLocationId,
        groupType,
        groupId: did,
        refType,
        refId,
        itemId: { "$oid": String(l.ItemId?.$oid || l.ItemId) },
        itemCode: l.ItemCode,
        qty,                    // negatief = UIT
        uom: l.UOM || null,
        lotKey: l.LotKey || null,
        source: {
          SalesId: l.SalesId || delivery.SalesId || null,
          DeliveryId: did,
          SalesLineNum: lineNum,
          SalesLineId: String(l.SalesLineId?.$oid || l.SalesLineId || ""),
          PartnerId: String(delivery.PartnerId?.$oid || delivery.PartnerId || ""),
          PartnerName: delivery.PartnerName || ""
        }
      });

      await InventTx_Insert.run({ doc });
      inserted++;
    }

    showAlert(
      `Invent (UIT) klaar voor ${did}. Nieuw: ${inserted}, overgeslagen: ${skipped}.`,
      "success"
    );
  }
};