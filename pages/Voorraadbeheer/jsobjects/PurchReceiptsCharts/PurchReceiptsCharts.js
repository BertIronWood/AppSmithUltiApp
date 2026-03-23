export default {
  // =========================================================
  // PurchReceiptsCharts
  // Build "deliveryFacts" from PurchDeliveries + PurchDeliveryLines
  // and produce ECharts options for timeline visualizations.
  //
  // USAGE (examples):
  // 1) Facts:
  //    {{ PurchReceiptsCharts.buildDeliveryFacts(Purch_Deliveries_Find.data, Purch_DeliveryLines_Find.data).facts }}
  //
  // 2) Qty per day:
  //    {{ PurchReceiptsCharts.qtyReceivedTimeline(Purch_Deliveries_Find.data, Purch_DeliveryLines_Find.data, { bucket: "day" }).option }}
  //
  // 3) Cumulative:
  //    {{ PurchReceiptsCharts.qtyReceivedCumulative(Purch_Deliveries_Find.data, Purch_DeliveryLines_Find.data, { bucket: "day" }).option }}
  //
  // 4) Delivery count per day:
  //    {{ PurchReceiptsCharts.deliveryCountTimeline(Purch_Deliveries_Find.data, Purch_DeliveryLines_Find.data, { bucket: "day" }).option }}
  //
  // 5) Events bubble timeline:
  //    {{ PurchReceiptsCharts.deliveryEventsTimeline(Purch_Deliveries_Find.data, Purch_DeliveryLines_Find.data).option }}
  //
  // 6) Lead time:
  //    {{ PurchReceiptsCharts.leadTimeByDelivery(Purch_Deliveries_Find.data, Purch_Deliveries_Find.data).option }}
  //    (you only need deliveries for lead time)
  // =========================================================

  // -------------------------
  // Helpers
  // -------------------------
  _num(v, d = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
  },

  _dt(v) {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  },

  _isoHour(d) {
    return d.toISOString().slice(0, 13) + ":00"; // YYYY-MM-DDTHH:00
  },

  _isoDay(d) {
    return d.toISOString().slice(0, 10); // YYYY-MM-DD
  },

  _pickDeliveryDate(delivery) {
    return (
      this._dt(delivery.ReceiptDateTime) ||
      this._dt(delivery.PostedDateTime) ||
      this._dt(delivery.CreatedDateTime) ||
      this._dt(delivery.LastEditedDateTime) ||
      null
    );
  },

  _filterFacts(facts, {
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,
  } = {}) {
    const fromD = this._dt(from);
    const toD = this._dt(to);

    return (facts || []).filter(f => {
      if (locationId && f.InventLocationId !== locationId) return false;
      if (supplierName && f.SupplierName !== supplierName) return false;
      if (purchId && f.PurchId !== purchId) return false;
      if (status && f.Status !== status) return false;

      if (fromD && f.Date && f.Date < fromD) return false;
      if (toD && f.Date && f.Date > toD) return false;

      return true;
    });
  },

  _bucketKey(dateObj, bucket) {
    if (!dateObj) return "UNKNOWN";
    return bucket === "day" ? this._isoDay(dateObj) : this._isoHour(dateObj);
  },

  _groupSum(rows, keyFn, valFn) {
    const m = new Map();
    (rows || []).forEach(r => {
      const k = keyFn(r);
      const v = this._num(valFn(r), 0);
      m.set(k, (m.get(k) || 0) + v);
    });
    return m;
  },

  _sortedKeys(m) {
    return [...m.keys()].filter(k => k !== "UNKNOWN").sort();
  },

  _cumulative(values) {
    let run = 0;
    return (values || []).map(v => (run += this._num(v, 0)));
  },

  // -------------------------
  // 1) Build Delivery Facts
  // -------------------------
  buildDeliveryFacts(deliveries, lines, {
    // allow filtering at build-stage (optional)
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,
  } = {}) {
    const delivs = deliveries || [];
    const lns = lines || [];

    // index lines by DeliveryId
    const linesByDelivery = new Map();
    lns.forEach(l => {
      const did = l.DeliveryId || "UNKNOWN";
      const arr = linesByDelivery.get(did) || [];
      arr.push(l);
      linesByDelivery.set(did, arr);
    });

    // build facts per delivery
    const facts = delivs.map(d => {
      const did = d.DeliveryId || "UNKNOWN";
      const date = this._pickDeliveryDate(d);

      const arr = linesByDelivery.get(did) || [];
      const qtyTotal = arr.reduce((s, l) => s + this._num(l.QtyReceived, 0), 0);

      return {
        DeliveryId: did,
        PurchId: d.PurchId || null,
        Status: d.Status || null,
        InventLocationId: d.InventLocationId || null,
        SupplierName: d.SupplierName || null,
        SupplierId: d.SupplierId || null,
        Reference: d.Reference || null,

        ReceiptDateTime: this._dt(d.ReceiptDateTime),
        PostedDateTime: this._dt(d.PostedDateTime),
        CreatedDateTime: this._dt(d.CreatedDateTime),
        LastEditedDateTime: this._dt(d.LastEditedDateTime),

        Date: date, // chosen "event date"
        LinesCount: arr.length,
        QtyReceivedTotal: qtyTotal,

        // keep raw lines handy (optional for drill-down)
        Lines: arr,
      };
    });

    const filtered = this._filterFacts(facts, { from, to, locationId, supplierName, purchId, status });

    return {
      facts: filtered,
      meta: {
        deliveriesCount: delivs.length,
        factsCount: filtered.length,
        linesCount: lns.length,
      },
    };
  },

  // -------------------------
  // 2) Timeline: Qty received per day/hour
  // -------------------------
  qtyReceivedTimeline(deliveries, lines, {
    bucket = "day", // "day" | "hour"
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,
    seriesName = "Qty received",
  } = {}) {
    const { facts } = this.buildDeliveryFacts(deliveries, lines, { from, to, locationId, supplierName, purchId, status });

    const m = this._groupSum(
      facts,
      f => this._bucketKey(f.Date, bucket),
      f => f.QtyReceivedTotal
    );

    const labels = this._sortedKeys(m);
    const values = labels.map(k => m.get(k));

    const option = {
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: labels },
      yAxis: { type: "value" },
      series: [{ type: "bar", name: seriesName, data: values }],
    };

    return { option, meta: { labels, values, factsCount: facts.length } };
  },

  // -------------------------
  // 3) Timeline: cumulative qty received
  // -------------------------
  qtyReceivedCumulative(deliveries, lines, {
    bucket = "day",
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,
    seriesName = "Cumulative received",
  } = {}) {
    const base = this.qtyReceivedTimeline(deliveries, lines, {
      bucket, from, to, locationId, supplierName, purchId, status, seriesName
    });

    const labels = base.meta.labels;
    const cum = this._cumulative(base.meta.values);

    const option = {
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: labels },
      yAxis: { type: "value" },
      series: [{ type: "line", name: seriesName, data: cum }],
    };

    return { option, meta: { labels, values: cum, factsCount: base.meta.factsCount } };
  },
deliveryEventsOption(deliveries, lines, opts = {}) {
  return this.deliveryEventsTimeline(deliveries, lines, opts).option;
},
  // -------------------------
  // 4) Timeline: count deliveries per day/hour
  // -------------------------
  deliveryCountTimeline(deliveries, lines, {
    bucket = "day",
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,
    seriesName = "# deliveries",
  } = {}) {
    const { facts } = this.buildDeliveryFacts(deliveries, lines, { from, to, locationId, supplierName, purchId, status });

    const m = this._groupSum(
      facts,
      f => this._bucketKey(f.Date, bucket),
      _ => 1
    );

    const labels = this._sortedKeys(m);
    const values = labels.map(k => m.get(k));

    const option = {
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: labels },
      yAxis: { type: "value" },
      series: [{ type: "bar", name: seriesName, data: values }],
    };

    return { option, meta: { labels, values, factsCount: facts.length } };
  },

  // -------------------------
  // 5) Events timeline (bubble/scatter)
  // Each delivery is a point on time, bubble size = QtyReceivedTotal
  // Y axis is SupplierName (or PurchId) for a more "timeline feel"
  // -------------------------
  deliveryEventsTimeline(deliveries, lines, {
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,

    yBy = "SupplierName", // "SupplierName" | "PurchId" | "InventLocationId" | "Status"
    seriesName = "Deliveries",
    maxPoints = 5000, // protect UI
  } = {}) {
    const { facts } = this.buildDeliveryFacts(deliveries, lines, { from, to, locationId, supplierName, purchId, status });

    const safe = facts
      .filter(f => f.Date)
      .sort((a, b) => a.Date - b.Date)
      .slice(0, maxPoints);

    const yKey = (f) => (f[yBy] || "UNKNOWN");

    // build categories for y axis
    const cats = Array.from(new Set(safe.map(yKey))).sort();

    // scatter data: [time, categoryIndex, qty, deliveryId]
    const data = safe.map(f => {
      const y = yKey(f);
      return {
        name: f.DeliveryId,
        value: [f.Date.toISOString(), y, f.QtyReceivedTotal],
        meta: f,
      };
    });

    const option = {
      tooltip: {
        trigger: "item",
        formatter: (p) => {
          const v = p?.data?.value || [];
          const meta = p?.data?.meta || {};
          const date = v[0] ? String(v[0]).replace("T", " ").slice(0, 16) : "";
          const y = v[1] ?? "";
          const qty = v[2] ?? 0;
          const po = meta.PurchId ? `PO: ${meta.PurchId}<br/>` : "";
          const sup = meta.SupplierName ? `Supplier: ${meta.SupplierName}<br/>` : "";
          const loc = meta.InventLocationId ? `Loc: ${meta.InventLocationId}<br/>` : "";
          return (
            `Delivery: ${meta.DeliveryId || ""}<br/>` +
            `Date: ${date}<br/>` +
            `${yBy}: ${y}<br/>` +
            `${po}${sup}${loc}` +
            `Qty: ${qty}`
          );
        },
      },
      xAxis: { type: "time" },
      yAxis: { type: "category", data: cats, name: yBy },
      series: [
        {
          name: seriesName,
          type: "scatter",
          data,
          symbolSize: (val) => {
            const qty = this._num(val?.[2], 0);
            // quick & dirty scaling
            const s = Math.sqrt(Math.max(qty, 0));
            return Math.max(6, Math.min(60, s));
          },
        },
      ],
    };

    return { option, meta: { factsCount: facts.length, plotted: safe.length, categories: cats } };
  },

  // -------------------------
  // 6) Lead time per delivery (Created -> Posted) in minutes
  // (does not need lines)
  // -------------------------
  leadTimeByDelivery(deliveries, {
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    status = null,
    top = 30,
    seriesName = "Lead time (min)",
    sort = "desc", // "desc" | "asc"
  } = {}) {
    const delivs = deliveries || [];

    const facts = delivs.map(d => {
      const created = this._dt(d.CreatedDateTime);
      const posted = this._dt(d.PostedDateTime);
      const receipt = this._dt(d.ReceiptDateTime);
      const date = this._pickDeliveryDate(d);

      const leadMin =
        created && posted
          ? Math.round((posted - created) / 60000)
          : null;

      return {
        DeliveryId: d.DeliveryId || "UNKNOWN",
        PurchId: d.PurchId || null,
        Status: d.Status || null,
        InventLocationId: d.InventLocationId || null,
        SupplierName: d.SupplierName || null,
        Date: date,
        CreatedDateTime: created,
        PostedDateTime: posted,
        ReceiptDateTime: receipt,
        LeadTimeMin: leadMin,
      };
    });

    const filtered = this._filterFacts(facts, { from, to, locationId, supplierName, purchId, status })
      .filter(f => f.LeadTimeMin !== null);

    filtered.sort((a, b) => sort === "asc" ? a.LeadTimeMin - b.LeadTimeMin : b.LeadTimeMin - a.LeadTimeMin);
    const topRows = filtered.slice(0, top);

    const labels = topRows.map(r => r.DeliveryId);
    const values = topRows.map(r => r.LeadTimeMin);

    const option = {
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: labels, axisLabel: { rotate: 25 } },
      yAxis: { type: "value" },
      series: [{ type: "bar", name: seriesName, data: values }],
    };

    return { option, meta: { labels, values, factsCount: filtered.length } };
  },

  // -------------------------
  // 7) Exceptions: handy for a small table next to charts
  // -------------------------
  exceptions(deliveries, lines, {
    from = null,
    to = null,
    locationId = null,
    supplierName = null,
    purchId = null,
    // if provided: only return exceptions of that type
    type = null,
  } = {}) {
    const { facts } = this.buildDeliveryFacts(deliveries, lines, { from, to, locationId, supplierName, purchId });

    const issues = [];

    facts.forEach(f => {
      // not posted
      if (f.Status && f.Status !== "Posted") {
        issues.push({ type: "NOT_POSTED", DeliveryId: f.DeliveryId, PurchId: f.PurchId, SupplierName: f.SupplierName, InventLocationId: f.InventLocationId, Date: f.Date, detail: `Status=${f.Status}` });
      }

      // no lines
      if ((f.LinesCount || 0) === 0) {
        issues.push({ type: "NO_LINES", DeliveryId: f.DeliveryId, PurchId: f.PurchId, SupplierName: f.SupplierName, InventLocationId: f.InventLocationId, Date: f.Date, detail: "No delivery lines found" });
      }

      // zero qty total
      if ((f.QtyReceivedTotal || 0) === 0) {
        issues.push({ type: "ZERO_QTY", DeliveryId: f.DeliveryId, PurchId: f.PurchId, SupplierName: f.SupplierName, InventLocationId: f.InventLocationId, Date: f.Date, detail: "Total received qty = 0" });
      }

      // line-level oddities
      (f.Lines || []).forEach(l => {
        if (this._num(l.QtyReceived, 0) === 0) {
          issues.push({ type: "LINE_ZERO_QTY", DeliveryId: f.DeliveryId, PurchId: f.PurchId, ItemCode: l.ItemCode, PurchLineNum: l.PurchLineNum, LotKey: l.LotKey, detail: "Line QtyReceived = 0" });
        }
        if (!l.LotKey) {
          issues.push({ type: "LINE_NO_LOTKEY", DeliveryId: f.DeliveryId, PurchId: f.PurchId, ItemCode: l.ItemCode, PurchLineNum: l.PurchLineNum, detail: "Missing LotKey" });
        }
      });
    });

    const out = type ? issues.filter(i => i.type === type) : issues;

    // Sort by date desc when available
    out.sort((a, b) => {
      const ad = a.Date ? new Date(a.Date).getTime() : 0;
      const bd = b.Date ? new Date(b.Date).getTime() : 0;
      return bd - ad;
    });

    return { rows: out, meta: { count: out.length } };
  },
};
