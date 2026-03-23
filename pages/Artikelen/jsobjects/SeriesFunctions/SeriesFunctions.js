export default {
  pad(num, size) {
    const s = String(num ?? "");
    const n = Math.max(0, (size || 0) - s.length);
    return "0".repeat(n) + s;
  },

  // Pak gewoon de reeks op basis van forType in de DB
  getSeriesFor(itemType) {
    const list = NS_List_Simple.data || [];
    const found = list.find(x => x.forType === itemType);
    return found || null;
  },

  // PREVIEW (géén increment)
  previewNext(itemType) {
    const s = this.getSeriesFor(itemType);
    if (!s) return "";
    return `${s.prefix || ""}${this.pad(s.next, s.pad)}${s.suffix || ""}`;
  },

  // Reserveer bij SAVE: inc + opnieuw lezen
  async reserveNext(itemType) {
    const s = this.getSeriesFor(itemType);
    if (!s) {
      showAlert(`Geen nummerreeks voor type ${itemType}`, "error");
      throw new Error("Missing series");
    }

    const key = s.key;

    await NS_IncNext.run({ key });

    const arr = await NS_GetByKey.run({ key });
    const doc = Array.isArray(arr) && arr.length ? arr[0] : null;
    if (!doc) {
      showAlert("Nummerreeks niet gevonden na increment.", "error");
      throw new Error("Series not found after inc");
    }

    const reserved = (doc.next ?? 1) - 1;
    const sku = `${doc.prefix || ""}${this.pad(reserved, doc.pad)}${doc.suffix || ""}`;
    return { sku, reserved, doc };
  }
};
