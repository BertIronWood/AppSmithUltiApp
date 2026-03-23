export default {
  async postPurchDeliveryToInvent(deliveryId) {
    const did = (deliveryId || "").trim();
    if (!did) {
      showAlert("DeliveryId ontbreekt.", "error");
      return;
    }

    const delRes = await PurchDelivery_FindByDeliveryId.run({ deliveryId: did });
    const delivery = Array.isArray(delRes) ? delRes[0] : (PurchDelivery_FindByDeliveryId.data || [])[0];

    if (!delivery) {
      showAlert("PurchaseDelivery niet gevonden.", "error");
      return;
    }

    if ((delivery.Status || "") !== "Posted") {
      showAlert("Delivery is niet 'Posted'.", "warning");
      return;
    }

    const inventLocationId = delivery.InventLocationId || null;
    if (!inventLocationId) {
      showAlert("InventLocationId ontbreekt op delivery.", "error");
      return;
    }

    await PurchDeliveryLine_FindByDelId.run({ deliveryId: did });
    const lines = PurchDeliveryLine_FindByDelId.data || [];

    if (!lines.length) {
      showAlert("Geen delivery lines gevonden.", "warning");
      return;
    }

    let inserted = 0, skipped = 0;

    for (const l of lines) {
      const qty = Number(l.QtyReceived || 0);
      if (!qty) continue;

      const txType = Domain.Invent_TX_TYPE.PURCH_RECEIPT;
      const refType = Domain.Invent_REF_TYPE.PURCH_DELIVERY_LINE;
			const itemId = { "$oid": String(l.ItemId?.$oid || l.ItemId) };

      // Uniek per delivery line (ook bij correctie deliveries)
      const refId = `${did}-${Number(l.PurchLineNum || 0)}`;

      await InventTx_ExistsByKey.run({ txType, refType, refId });
      const exists = (InventTx_ExistsByKey.data || []).length > 0;
      if (exists) { skipped++; continue; }

      const doc = await InventTxFunctions.buildTxDoc({
        txType,
        inventLocationId,

        groupType: Domain.Invent_GROUP_TYPE.PURCH_DELIVERY,
        groupId: did,

        refType,
        refId: `${did}-${l.PurchLineNum}`,

        itemId: itemId,
        itemCode: l.ItemCode,
        qty,
        uom: l.UOM || null,
        lotKey: l.LotKey || null,

        source: {
          PurchId: l.PurchId || delivery.PurchId || null,
          DeliveryId: did,
          PurchLineNum: l.PurchLineNum || null,
          PurchLineId: String(l.PurchLineId?.$oid || l.PurchLineId || "")
        }
      });

      await InventTx_Insert.run({ doc });
      inserted++;
    }

    showAlert(`Invent boeking klaar. Nieuw: ${inserted}, overgeslagen: ${skipped}.`, "success");
  }
};
