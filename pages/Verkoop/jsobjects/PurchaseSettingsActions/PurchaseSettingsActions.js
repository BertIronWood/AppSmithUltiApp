export default {
  async saveSeriesRow() {
    const row = PO_NS_Table.updatedRow || PO_NS_Table.triggeredRow;
    if (!row) {
      showAlert("Geen rij om op te slaan.", "error");
      return;
    }

    await NS_UpdateSeries.run({
      key: row.key,
      prefix: row.prefix,
      pad: row.pad,
      suffix: row.suffix,
      next: row.next
    });

    showAlert("Nummerreeks opgeslagen.", "success");
    await NS_List_Simple.run();
  }
};
