export default {
  async nextId(key) {
    const res = await NumberSeries_Next.run({ key });
    const v = res?.value;
    if (!v) throw new Error("NumberSeries_Next: missing res.value");

    const n = v.next; // oud nummer (new:false)
    const prefix = v.prefix || "";
    const pad = Number(v.pad || 0);
    const suffix = v.suffix || "";

    return `${prefix}${String(n).padStart(pad, "0")}${suffix}`;
  }
};