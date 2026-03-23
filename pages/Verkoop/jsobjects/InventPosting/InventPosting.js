export default {
  async postSalesDeliveryToInvent(deliveryId) {
    const did = (deliveryId || "").trim();
    if (!did) {
      showAlert("DeliveryId ontbreekt.", "error");
      return;
    }

    // 1) Delivery header ophalen
    const delRes = await SalesDelivery_FindByDeliveryId.run({ deliveryId: did });
    const delivery =
      Array.isArray(delRes) ? delRes[0] : (SalesDelivery_FindByDeliveryId.data || [])[0];

    if (!delivery) {
      showAlert("SalesDelivery niet gevonden.", "error");
      return;
    }

    if ((delivery.Status || "") !== "Posted") {
      showAlert("Delivery is niet 'Posted'.", "warning");
      return;
    }

    // 2) Lines ophalen
    await SalesDeliveryLine_FindByDelId.run({ deliveryId: did });
    const lines = SalesDeliveryLine_FindByDelId.data || [];

    if (!lines.length) {
      showAlert("Geen delivery lines gevonden.", "warning");
      return;
    }

    // 3) Domain enums (met fallback, zodat je niet meteen crasht als key anders heet)
    const txType  = Domain?.Invent_TX_TYPE?.SALES_ISSUE || "SALES_ISSUE";
    const refType = Domain?.Invent_REF_TYPE?.SALES_DELIVERY_LINE || "SALES_DELIVERY_LINE";
    const groupType = Domain?.Invent_GROUP_TYPE?.SALES_DELIVERY || "SALES_DELIVERY";

    let inserted = 0, skipped = 0;

    for (const l of lines) {
      const qtyDelivered = Number(l.QtyReceived || 0); // jullie model: QtyReceived = geleverd
      if (!qtyDelivered) continue;

      // ISSUE = negatief
      const qty = -Math.abs(qtyDelivered);

      // Locatie: liefst van de line (future-proof), anders van de header
      const inventLocationId =
        (l.InventLocationId || delivery.InventLocationId || "").trim() || null;

      if (!inventLocationId) {
        showAlert(`InventLocationId ontbreekt op delivery/line (${did}).`, "error");
        return;
      }

      const itemId = { "$oid": String(l.ItemId?.$oid || l.ItemId) };

      // line nummer (jullie delivery line heeft LineNum; fallback op SalesLineNum)
      const lineNum = Number(l.LineNum ?? l.SalesLineNum ?? 0);

      // Uniek per delivery line (ook bij correcties / meerdere deliveries)
      const refId = `${did}-${lineNum}`;

      // idempotency check
      await InventTx_ExistsByKey.run({ txType, refType, refId });
      const exists = (InventTx_ExistsByKey.data || []).length > 0;
      if (exists) { skipped++; continue; }

      const doc = await InventTxFunctions.buildTxDoc({
        txType,
        inventLocationId,

        groupType,
        groupId: did,

        refType,
        refId,

        itemId,
        itemCode: l.ItemCode,
        qty,
        uom: l.UOM || null,
        lotKey:  null,

        source: {
          SalesId: l.SalesId || delivery.SalesId || null,
          DeliveryId: did,
          SalesLineNum: lineNum || null,
          SalesLineId: String(l.SalesLineId?.$oid || l.SalesLineId || "")
        }
      });

      await InventTx_Insert.run({ doc });
      inserted++;
    }

    showAlert(`Invent boeking (uitlevering) klaar. Nieuw: ${inserted}, overgeslagen: ${skipped}.`, "success");
  }
};