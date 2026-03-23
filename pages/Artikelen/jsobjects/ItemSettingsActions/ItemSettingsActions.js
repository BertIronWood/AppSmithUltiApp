export default {
  async saveSeriesRow() {
    // In Table V2 heb je updatedRow/triggeredRow
    const row = Item_NS_Table.updatedRow || Item_NS_Table.triggeredRow;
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
    await NS_List_Simple.run(); // refresh table + preview
  }
};
