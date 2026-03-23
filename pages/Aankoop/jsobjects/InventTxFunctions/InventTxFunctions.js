export default {
  _user() { return appsmith.user.email || "unknown"; },
  _now() { return moment().toISOString(); },

  async buildTxDoc(params) {
    const p = params || {};
    const txId = await NumberSeries.next("INVENT.TX"); // jouw key

    return {
      TxId: txId,
      TxType: p.txType,
      TxDateTime: this._now(),

      InventLocationId: p.inventLocationId,

      GroupType: p.groupType,
      GroupId: p.groupId,

      RefType: p.refType,
      RefId: p.refId,

      ItemId: p.itemId,         // {$oid:...}
      ItemCode: p.itemCode,
      Qty: Number(p.qty || 0),
      UOM: p.uom || null,
      LotKey: p.lotKey || null,

      Source: p.source || {},

      CreatedAt: this._now(),
      CreatedBy: this._user()
    };
  }
};
