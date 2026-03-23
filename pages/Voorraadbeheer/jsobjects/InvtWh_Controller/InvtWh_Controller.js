export default {
  getLocationValue() {
    return String(InvtWh_Location_Sel.selectedOptionValue || "ALL");
  },

  getPeriodValue() {
    return String(InvtWh_Period_Sel.selectedOptionValue || "30D");
  },

  getTypeValue() {
    return String(InvtWh_Type_Sel.selectedOptionValue || "ALL");
  },

  getPeriodStartIso() {
    const p = this.getPeriodValue();

    if (p === "ALL") return null;
    if (p === "7D")  return moment().startOf("day").subtract(7, "days").toISOString();
    if (p === "30D") return moment().startOf("day").subtract(30, "days").toISOString();
    if (p === "90D") return moment().startOf("day").subtract(90, "days").toISOString();

    return moment().startOf("day").subtract(30, "days").toISOString();
  },

  getRunParams() {
    return {
      location: this.getLocationValue(),
      startIso: this.getPeriodStartIso(),
      type: this.getTypeValue()
    };
  },

  getUomLabel(value) {
    const list = Domain.UOM_OPTIONS || [];
    const match = list.find(x => String(x.value || "") === String(value || ""));
    return match?.label || value || "";
  },

  formatDateLoose(v) {
  if (!v) return "—";

  const m = moment(v);
  if (!m.isValid()) return "—";

  return m.format("DD/MM/YYYY HH:mm");
	},

  formatWeekLabel(weekLabel) {
    if (!weekLabel) return "";
    const parts = String(weekLabel).split("-W");
    if (parts.length !== 2) return weekLabel;
    return `W${parts[1]} ${parts[0]}`;
  },

  async loadAll() {
		const p = this.getRunParams();

		await Promise.all([
			InvtWh_Q_OnHandByItem.run(p),
			InvtWh_Q_KpiSummary.run(p),
			InvtWh_Q_ConsumedPeriod.run(p),
			InvtWh_Q_TopConsumption.run(p)
		]);
	}
};