export default {
  // =========================
  // SELECTED ITEM CONTEXT
  // =========================

  getSelectedRow() {
    return Items_Table.selectedRow || {};
  },

  getSelectedItemId() {
    const r = this.getSelectedRow();
    return String(r?._id?.$oid || r?._id || "");
  },

  getSelectedSku() {
    const r = this.getSelectedRow();
    return String(r?.sku || r?.ItemCode || r?.Artikelnummer || "");
  },

  getSelectedName() {
    const r = this.getSelectedRow();
    return String(r?.name || r?.Name || r?.Naam || "");
  },

  getSelectedType() {
    const r = this.getSelectedRow();
    return String(r?.type || r?.Type || "");
  },

  getSelectedUom() {
    const r = this.getSelectedRow();
    return String(r?.uom || r?.UOM || "");
  },

  getSelectedItem() {
    const r = this.getSelectedRow();
    return {
      _id: this.getSelectedItemId(),
      sku: this.getSelectedSku(),
      name: this.getSelectedName(),
      type: this.getSelectedType(),
      uom: this.getSelectedUom(),
      raw: r
    };
  },

  hasSelectedItem() {
    return !!this.getSelectedItemId();
  },

  // =========================
  // FILTERS
  // =========================

  getPeriodValue() {
    return String(Invt_Period_Sel.selectedOptionValue || "30D");
  },

  getLocationValue() {
    return String(Invt_Location_Sel.selectedOptionValue || "ALL");
  },

  getPeriodStartIso() {
    const p = this.getPeriodValue();

    if (p === "ALL") return null;
    if (p === "7D")  return moment().startOf("day").subtract(7, "days").toISOString();
    if (p === "30D") return moment().startOf("day").subtract(30, "days").toISOString();
    if (p === "90D") return moment().startOf("day").subtract(90, "days").toISOString();

    return moment().startOf("day").subtract(30, "days").toISOString();
  },

  getPeriodLabel() {
    const p = this.getPeriodValue();
    if (p === "7D") return "Laatste 7 dagen";
    if (p === "30D") return "Laatste 30 dagen";
    if (p === "90D") return "Laatste 90 dagen";
    if (p === "ALL") return "Alle historiek";
    return "Laatste 30 dagen";
  },

  getLocationLabel() {
    const v = this.getLocationValue();
    if (v === "ALL") return "Alle locaties";
    return v;
  },

  getFilters() {
    return {
      period: this.getPeriodValue(),
      startIso: this.getPeriodStartIso(),
      location: this.getLocationValue(),
      periodLabel: this.getPeriodLabel(),
      locationLabel: this.getLocationLabel()
    };
  },

  // =========================
  // DATE HELPERS
  // =========================

  formatDateTime(iso) {
    if (!iso) return "";
    const m = moment(iso);
    if (!m.isValid()) return "";
    return m.format("DD/MM/YYYY HH:mm");
  },

  formatDate(iso) {
    if (!iso) return "";
    const m = moment(iso);
    if (!m.isValid()) return "";
    return m.format("DD/MM/YYYY");
  },

  daysSince(iso) {
    if (!iso) return null;
    const m = moment(iso);
    if (!m.isValid()) return null;
    return moment().startOf("day").diff(m.startOf("day"), "days");
  },
	formatWeekLabel(weekLabel) {
		if (!weekLabel) return "";
		const parts = String(weekLabel).split("-W");
		if (parts.length !== 2) return weekLabel;
		return `W${parts[1]} ${parts[0]}`;
	},
	
	formatDateLoose(v) {
		if (!v) return "";
		const m = moment(v, [moment.ISO_8601, "YYYY-MM-DD"], true);
		if (!m.isValid()) return "";
		return m.format("DD/MM/YYYY");
	},

  // =========================
  // ITEM-SPECIFIC DISPLAY HELPERS
  // =========================

  getTitle() {
    const x = this.getSelectedItem();
    if (!x._id) return "Voorraad & Verbruik";
    return "Voorraad & Verbruik";
  },

  getSubtitle() {
    const x = this.getSelectedItem();
    const f = this.getFilters();

    if (!x._id) return "Geen artikel geselecteerd";

    const left = [x.sku, x.name].filter(Boolean).join(" — ");
    const right = [x.type, x.uom, f.locationLabel, f.periodLabel].filter(Boolean).join(" • ");

    return [left, right].filter(Boolean).join("   |   ");
  },
	
	getSelectedUomLabel() {
		const value = this.getSelectedUom();
		const list = Domain.UOM_OPTIONS || [];
		const match = list.find(x => String(x.value || "") === String(value || ""));
		return match?.label || value || "";
	},

	getSecondaryUomLabel() {
		const type = this.getSelectedType();
		if (type === "HOUT") return "Kubieke meter";
		return "";
	},

	isWoodItem() {
		return this.getSelectedType() === "HOUT";
	},

	getSelectedVolumePerUnit() {
			const r = this.getSelectedRow();
			const v = r?.attributes?.volume;
			return Number.isFinite(Number(v)) ? Number(v) : 0;
		},
		formatQtyWithPrimaryUom(qty) {
		const n = Number(qty || 0);
		return `${n.toLocaleString("nl-BE", { maximumFractionDigits: 2 })} ${this.getSelectedUomLabel()}`;
	},

	formatQtyAsM3(qty) {
		const vol = this.getSelectedVolumePerUnit();
		const n = Number(qty || 0) * vol;
		return `${n.toLocaleString("nl-BE", { maximumFractionDigits: 3 })} m³`;
	},

	getQtySubtitle(qty) {
		if (!this.isWoodItem()) return "";
		const vol = this.getSelectedVolumePerUnit();
		if (!vol) return "";
		return this.formatQtyAsM3(qty);
	},

  getItemAttributeLines() {
		const r = this.getSelectedRow();
		const a = r?.attributes || {};
		const lines = [];

		if (r?.type === "HOUT") {
			if (a.dikte != null) lines.push(`Dikte: ${a.dikte} mm`);
			if (a.breedte != null) lines.push(`Breedte: ${a.breedte} mm`);
			if (a.lengte != null) lines.push(`Lengte: ${a.lengte} mm`);
			if (a.volume != null) lines.push(`Volume: ${Number(a.volume).toLocaleString("nl-BE", { maximumFractionDigits: 6 })} m³`);
			if (a.houtsoort) lines.push(`Houtsoort: ${a.houtsoort}`);
			if (a.htStatus) lines.push(`HT: ${a.htStatus}`);
			if (a.droogheid) lines.push(`Droogheid: ${a.droogheid}`);
		} else {
			if (a.volume != null) lines.push(`Volume: ${Number(a.volume).toLocaleString("nl-BE", { maximumFractionDigits: 6 })} m³`);
			if (a.qtyPerStapel != null) lines.push(`Qty/stapel: ${a.qtyPerStapel}`);
			if (a.genest != null) lines.push(`Genest: ${a.genest ? "Ja" : "Nee"}`);
		}

		return lines;
	},

    // =========================
		// LOAD HELPERS
		// =========================

		getRunParams() {
			return {
				itemId: this.getSelectedItemId(),
				location: this.getLocationValue(),
				startIso: this.getPeriodStartIso()
			};
		},

		async loadOverview() {
			if (!this.hasSelectedItem()) return;

			const p = this.getRunParams();

			await Promise.all([
				Invt_Q_StockSummary.run(p),
				Invt_Q_StockTrendDaily.run(p),
				Invt_Q_ConsumptionSummary.run(p)
			]);
		},

		async loadHistory() {
			if (!this.hasSelectedItem()) return;

			const p = this.getRunParams();
			await Invt_Q_History.run(p);
		},

		async loadConsumption() {
			if (!this.hasSelectedItem()) return;

			const p = this.getRunParams();

			await Promise.all([
				Invt_Q_ConsumptionDaily.run(p),
				Invt_Q_ConsumptionWeekly.run(p)
			]);
		},

		async loadPhase1() {
			if (!this.hasSelectedItem()) return;

			await this.loadOverview();
			await this.loadHistory();
			await this.loadConsumption();
		}
};