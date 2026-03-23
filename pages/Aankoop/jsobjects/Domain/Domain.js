export default {
	UOM_OPTIONS: [
    { label: "Stuks", value: "PCS" },
    { label: "Gram", value: "GR" },
    { label: "Mm", value: "MM" }
  ],
	receiptStatusLabel(s) {
    switch (String(s || "")) {
      case "Received":
        return "Volledig ontvangen";
      case "PartiallyReceived":
        return "Gedeeltelijk ontvangen";
      case "Open":
      default:
        return "Open";
    }
  },
  receiptStatusBg(s) {
    switch (String(s || "")) {
      case "Recieved":
      case "Received":
        return "rgba(76, 175, 80, 0.2)";   // groen pastel
      case "PartiallyRecieved":
      case "PartiallyReceived":
        return "rgba(255, 152, 0, 0.2)";   // oranje pastel
      case "Open":
      default:
        return "transparent";
    }
  },
	RECEIPT_STATUS: [
  { label: "Open", value: "Open" },
  { label: "Gedeeltelijk ontvangen", value: "PartiallyReceived" },
  { label: "Volledig ontvangen", value: "Received" }
],
	
	PURCH_ORDER_STAGES: [
    { label: "Aangemaakt", value: "Draft" },
    { label: "Verzonden",  value: "Sent" },
    { label: "Gereed",     value: "Completed" }
  ],

  purchOrderStageLabel(s) {
    switch (String(s || "")) {
      case "Draft":     return "Aangemaakt";
      case "Sent":      return "Verzonden";
      case "Completed": return "Gereed";
      default:          return String(s || "");
    }
  },

  // optioneel: status kleur (handig voor tags/chips)
  purchOrderStageMeta(s) {
    const v = String(s || "");
    const map = {
      Draft:     { label: "Aangemaakt", colorBg: "#E6F0FF", colorText: "#1D4ED8" },
      Sent:      { label: "Verzonden",  colorBg: "#FFF4E5", colorText: "#92400E" },
      Completed: { label: "Gereed",     colorBg: "#E8F7EE", colorText: "#065F46" }
    };
    return map[v] || { label: v || "-", colorBg: "#F3F4F6", colorText: "#374151" };
  },

  Invent_GROUP_TYPE: {
    PURCH_DELIVERY: "PurchDelivery",
    SALES_SHIPMENT: "SalesShipment",
    PROD_ORDER: "ProdOrder",
    ADJUSTMENT: "Adjustment",
    TRANSFER: "Transfer",
  },
  Invent_REF_TYPE: {
    PURCH_DELIVERY_LINE: "PurchDeliveryLine",
		SALES_DELIVERY_LINE: "SalesDeliveryLine",
    PROD_ORDER: "ProdOrder",
    PROD_ORDER_BOMLINE: "ProdOrderBomLine",
  },
  Invent_TX_TYPE: {
    PURCH_RECEIPT: "PURCH_RECEIPT",
		SALES_ISSUE: "SALES_ISSUE",
    PROD_OUTPUT: "PROD_OUTPUT",
    PROD_CONSUME: "PROD_CONSUME",
    ADJUSTMENT: "ADJUSTMENT",
    TRANSFER_OUT: "TRANSFER_OUT",
    TRANSFER_IN: "TRANSFER_IN",
  }
};
