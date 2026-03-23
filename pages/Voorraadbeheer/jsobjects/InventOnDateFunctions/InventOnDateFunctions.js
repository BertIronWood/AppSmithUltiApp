export default {
  // ---------- helpers ----------
  _labelRow(r) {
    const sku = r.ItemSku || "UNKNOWN";
    const lot = (r.LotKey ?? "").toString().trim();
    const name = (r.ItemName ?? "").toString().trim();
    const lotPart = lot ? ` | ${lot}` : "";
    const namePart = name ? ` — ${name}` : "";
    return `${sku}${lotPart}${namePart}`;
  },

  _buildBars(rows, { mode = "abs", limit = 80, hideZeros = true } = {}) {
    let src = (rows || []).map(r => ({
      label: this._labelRow(r),
      qty: Number(r.onHandQty || 0)
    }));

    if (hideZeros) src = src.filter(x => x.qty !== 0);

    if (mode === "abs") src.sort((a,b) => Math.abs(b.qty) - Math.abs(a.qty));
    else if (mode === "qty") src.sort((a,b) => b.qty - a.qty);
    else if (mode === "negfirst") src.sort((a,b) => a.qty - b.qty);

    if (limit && src.length > limit) src = src.slice(0, limit);

    return { labels: src.map(x => x.label), values: src.map(x => x.qty) };
  },

  // ---------- chart option ----------
  onHandBarsOption({ sortMode = "abs", limit = 80 } = {}) {
    const rows = InventOnHand_ByLoc_OnDate.data || [];
    const { labels, values } = this._buildBars(rows, { mode: sortMode, limit });

    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        valueFormatter: (v) => (v ?? 0).toLocaleString()
      },
      grid: { left: 10, right: 28, top: 10, bottom: 10, containLabel: true },
      dataZoom: [
        { type: "inside", yAxisIndex: 0 },
        { type: "slider", yAxisIndex: 0, width: 12, right: 6 }
      ],
      xAxis: { type: "value", axisLabel: { formatter: (v) => Number(v).toLocaleString() } },
      yAxis: { type: "category", data: labels, axisLabel: { width: 320, overflow: "truncate" } },
      series: [
        {
          name: "OnHand",
          type: "bar",
          data: values,
          itemStyle: {
            color: (p) => (p.value < 0 ? "#ef4444" : "#3b82f6"),
            borderRadius: [6, 6, 6, 6]
          },
          markLine: {
            silent: true,
            data: [{ xAxis: 0 }],
            lineStyle: { color: "#9ca3af", type: "dashed" }
          },
          label: {
            show: true,
            position: (p) => (p.value < 0 ? "left" : "right"),
            formatter: (p) => Number(p.value).toLocaleString()
          }
        }
      ]
    };
  },

  // ---------- refresh ----------
  async refresh() {
    const loc = Loc_Select.selectedOptionValue;
    const dt = OnDate_DP.selectedDate;
		

    if (!loc) {
      showAlert("Kies eerst een locatie.", "warning");
      return;
    }
    if (!dt) {
      showAlert("Kies een datum.", "warning");
      return;
    }

    const params = {
      InventLocationId: loc,
      // endOf day = alles <= die dag
      OnDateISO: moment(dt).toISOString()
    };

    await InventOnHand_ByLoc_OnDate.run(params);
  }
};