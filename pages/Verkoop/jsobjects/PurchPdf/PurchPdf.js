export default {
  money(n) {
    const x = Number(n || 0);
    return "€ " + x.toLocaleString("nl-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  // Zorgt dat we altijd met een object werken
  normalizePurch(purch) {
    // Soms geven mensen per ongeluk enkel PurchId string door
    if (typeof purch === "string") return { PurchId: purch };

    // Soms komt er null/undefined binnen
    if (!purch || typeof purch !== "object") return null;

    return purch;
  },

  buildDoc(purchInput, linesInput) {
    const purch = this.normalizePurch(purchInput);
    if (!purch) {
      showAlert("Geen aankooporder gevonden (purch is undefined). Geef Purch_Table.selectedRow mee.", "error");
      throw new Error("PurchPdf.buildDoc: purch is undefined/null");
    }

    const lines = Array.isArray(linesInput) ? linesInput : [];

    // jsPDF UMD build
    const doc = new jspdf.jsPDF("p", "mm", "a4");

    // Header
    doc.setFontSize(18);
    doc.text("Orderbevestiging (Aankooporder)", 15, 18);

    doc.setFontSize(10);
    doc.text(`Aankooporder: ${purch.PurchId || ""}`, 15, 26);
    doc.text(`Stage: ${purch.OrderStage || ""}`, 90, 26);
    doc.text(`Receipt: ${purch.ReceiptStatus || ""}`, 140, 26);

    // Blokken
    doc.setFontSize(11);
    doc.text("Leverancier", 15, 40);
    doc.setFontSize(10);
    doc.text(purch.SupplierName || "", 15, 46);

    doc.setFontSize(11);
    doc.text("Leveradres", 110, 40);
    doc.setFontSize(10);
    doc.text(purch.DeliveryAddress?.Street || "", 110, 46);
    doc.text(`${purch.DeliveryAddress?.ZipCode || ""} ${purch.DeliveryAddress?.City || ""}`, 110, 52);
    doc.text(`Leverlocatie: ${purch.DeliveryInventLocationId || ""}`, 110, 58);
    doc.text(`Gevraagd: ${purch.RequestedDeliveryDateText || ""}`, 110, 64);

    // Lijnen tabel
    const body = lines
      .slice()
      .sort((a, b) => Number(a.LineNum || 0) - Number(b.LineNum || 0))
      .map(l => ([
        l.LineNum ?? "",
        l.ItemCode ?? "",
        l.ItemName ?? "",
        l.QtyOrdered ?? 0,
        l.QtyReceived ?? 0,
        l.UOM ?? "",
        this.money(l.PurchPrice),
        `${l.VatRate ?? 0}%`,
        this.money(l.LineAmountExcl),
      ]));

    doc.autoTable({
      startY: 75,
      head: [["Lijn","Artikel","Omschrijving","Qty","Ontv.","EH","Prijs","BTW","Bedrag excl."]],
      body,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [240,240,240], textColor: 0 },
      columnStyles: {
        3: { halign: "right" },
        4: { halign: "right" },
        6: { halign: "right" },
        8: { halign: "right" },
      }
    });

    // Totalen
    const y = (doc.lastAutoTable?.finalY || 75) + 10;
    doc.setFontSize(12);
    doc.text("Totalen", 15, y);

    doc.setFontSize(10);
    doc.text("Totaal excl. BTW", 110, y + 8);
    doc.text(this.money(purch.Totals?.AmountExcl), 190, y + 8, { align: "right" });

    doc.text("BTW", 110, y + 14);
    doc.text(this.money(purch.Totals?.VAT), 190, y + 14, { align: "right" });

    doc.setFontSize(11);
    doc.text("Totaal incl. BTW", 110, y + 22);
    doc.text(this.money(purch.Totals?.AmountIncl), 190, y + 22, { align: "right" });

    // Footer
    doc.setFontSize(8);
    doc.text("Automatisch gegenereerd vanuit UltiApp.", 15, 290);

    return doc;
  },

  preview(purch, lines) {
    const doc = this.buildDoc(purch, lines);
    const blob = doc.output("blob");
    const blobUrl = globalThis.URL.createObjectURL(blob);
    navigateTo(blobUrl, {}, "NEW_WINDOW");
  },

  download(purch, lines) {
    const doc = this.buildDoc(purch, lines);
    doc.save(`Orderbevestiging_${(purch?.PurchId || "AO")}.pdf`);
  }
};
