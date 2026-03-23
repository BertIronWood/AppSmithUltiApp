export default {
  async next(key) {
    // 1) read series
    const seriesArr = await NumberSeries_FindOne.run({ query: { key } });
    const s = Array.isArray(seriesArr) ? seriesArr[0] : seriesArr;

    if (!s) throw new Error(`NumberSeries '${key}' niet gevonden.`);
    if (s.active === false) throw new Error(`NumberSeries '${key}' is niet actief.`);

    // 2) format current number
    const pad = Number(s.pad || 0);
    const prefix = String(s.prefix || "");
    const suffix = String(s.suffix || "");
    const cur = Number(s.next || 1);

    const num = pad > 0 ? String(cur).padStart(pad, "0") : String(cur);
    const value = `${prefix}${num}${suffix}`;

    // 3) increment
    const idKey = s._id?.$oid || s._id;
    if (!idKey) throw new Error("NumberSeries _id ontbreekt.");

    await NumberSeries_Update.run({
      query: { _id: { "$oid": idKey } },
      update: { $inc: { next: 1 } }
    });

    return value;
  }
};
