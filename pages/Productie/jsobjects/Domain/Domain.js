export default {
	Invent_GROUP_TYPE: {
			PURCH_DELIVERY: "PurchDelivery",
			SALES_SHIPMENT: "SalesShipment",
			PROD_ORDER: "ProdOrder",
			ADJUSTMENT: "Adjustment",
			TRANSFER: "Transfer",
		},
	Invent_REF_TYPE: {
		PURCH_DELIVERY_LINE: "PurchDeliveryLine",
		PROD_ORDER: "ProdOrder",
		PROD_ORDER_BOMLINE: "ProdOrderBomLine",
	},
	Invent_TX_TYPE: {
		PURCH_RECEIPT: "PURCH_RECEIPT",
		PROD_OUTPUT: "PROD_OUTPUT",
		PROD_CONSUME: "PROD_CONSUME",
		ADJUSTMENT: "ADJUSTMENT",
		TRANSFER_OUT: "TRANSFER_OUT",
		TRANSFER_IN: "TRANSFER_IN",
	},
	
	WO_STATUS: [
		{ label: "Open", value: "Open" },
		{ label: "Vrijgegeven", value: "Released" },
		{ label: "Afgewerkt", value: "Done" },
		{ label: "Afgesloten", value: "Closed" },
		{ label: "Geannuleerd", value: "Cancelled" }
	],
	SO_STATUS: [
		{ label: "Open", value: "Open" },
		{ label: "Vrijgegeven", value: "Released" },
		{ label: "Afgewerkt", value: "Done" },
		{ label: "Geannuleerd", value: "Cancelled" }
	],
	PO_STATUS: [
		{ label: "Gestart", value: "Started" },
		{ label: "Afgewerkt", value: "Completed" },
		{ label: "Geannuleerd", value: "Cancelled" }
	]	
};
