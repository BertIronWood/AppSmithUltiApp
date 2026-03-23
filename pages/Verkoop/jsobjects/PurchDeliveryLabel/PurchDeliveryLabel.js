export default {
  // Helper: image URL -> dataURL (base64)
  async imgUrlToDataUrl(url) {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error(`QR fetch failed: ${res.status}`);
    const blob = await res.blob();

    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result); // data:image/png;base64,...
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  },

  // Bouw 1 label op basis van PurchDeliveryLine (PDL)
  async buildDocFromPDL(pdl) {
    if (!pdl) {
      showAlert("Selecteer eerst een PurchDeliveryLine (PDL).", "warning");
      throw new Error("PurchDeliveryLabel: pdl is undefined");
    }

    const sku = pdl.ItemCode || "";
    const itemName = pdl.ItemName || "";
    const lotNumber = pdl.LotKey || ""; // lot = LotKey

    if (!lotNumber) {
      showAlert("LotKey ontbreekt op de PurchDeliveryLine.", "error");
      throw new Error("PurchDeliveryLabel: LotKey ontbreekt");
    }

    const doc = new jspdf.jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: [95, 55], // pas aan indien nodig
    });

    const pad = 4;
    const qrSize = 28;

    // Boven: SKU + ItemName
    doc.setFontSize(16);
    doc.text(String(sku), pad, 11);

    doc.setFontSize(10);
    const wrappedName = doc.splitTextToSize(String(itemName), 60);
    doc.text(wrappedName, pad, 18);

    // QR-code URL (kies een provider die meestal CORS ok is)
    // Tip: api.qrserver.com werkt vaak beter dan google charts qua image fetch
    const qrUrl =
      "https://api.qrserver.com/v1/create-qr-code/?size=300x300&format=png&data=" +
      encodeURIComponent(String(lotNumber));

    // Fetch -> base64
    let qrDataUrl;
    try {
      qrDataUrl = await this.imgUrlToDataUrl(qrUrl);
    } catch (e) {
      // Fallback provider
      const fallback =
        "https://chart.googleapis.com/chart?chs=300x300&cht=qr&chl=" +
        encodeURIComponent(String(lotNumber));
      qrDataUrl = await this.imgUrlToDataUrl(fallback);
    }

    // QR links onder
    doc.addImage(qrDataUrl, "PNG", pad, 25, qrSize, qrSize);

    // Lotnummer leesbaar naast QR
    doc.setFontSize(16);
    doc.text(String(lotNumber), pad + qrSize + 6, 37);

    // Optioneel: extra info
    doc.setFontSize(9);
    doc.text(`Qty: ${pdl.QtyReceived ?? ""} ${pdl.UOM ?? ""}`, pad + qrSize + 6, 44);
    doc.text(`Delivery: ${pdl.DeliveryId ?? ""}`, pad + qrSize + 6, 50);

    // Footer
    doc.setFontSize(12);
    doc.text("ULTI", 95 - pad, 52, { align: "right" });

    return doc;
  },

  async previewFromPDL(pdl) {
    const doc = await this.buildDocFromPDL(pdl);
    const blob = doc.output("blob");
    const blobUrl = globalThis.URL.createObjectURL(blob);
    navigateTo(blobUrl, {}, "NEW_WINDOW");
  },

  async downloadFromPDL(pdl) {
    const doc = await this.buildDocFromPDL(pdl);
    const lot = (pdl?.LotKey || "LOT").toString().replace(/[^\w-]/g, "_");
    doc.save(`Label_${lot}.pdf`);
  }
};
