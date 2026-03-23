export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  state: { mode: "idle", _id: null },

  // ----------------------------------------------------
  // MODE HELPERS
  // ----------------------------------------------------
  isEditMode() {
    return this.state.mode === "edit" && !!this.state._id;
  },

  isCreateMode() {
    return this.state.mode === "create";
  },

  // ----------------------------------------------------
  // HELPER: FORM FIELDS RESETTEN (voor "Nieuw")
  // ----------------------------------------------------
  _resetFields() {
    resetWidget("BP_Name_Inp");
    resetWidget("BP_VAT_Inp");
    resetWidget("BP_PartnerType_MS");
    resetWidget("BP_Email_Inp");
    resetWidget("BP_Phone_Inp");
    resetWidget("BP_Web_Inp");
    resetWidget("BP_Distance_Inp");
    resetWidget("BP_TransportCost_Inp");
    resetWidget("BP_Street_Inp");
    resetWidget("BP_Zip_Inp");
    resetWidget("BP_City_Inp");
  },

  // ----------------------------------------------------
  // LOAD EXISTING (EDIT MODE)
  // Wordt aangeroepen op onRowSelected van BP_Table
  // ----------------------------------------------------
  loadFromSelected() {
    const row = BP_Table.selectedRow;

    if (!row) {
      this.state = { mode: "idle", _id: null };
      return;
    }

    this.state = {
      mode: "edit",
      _id: row._id?.$oid || row._id
    };
  },

  // ----------------------------------------------------
  // INIT NEW (CREATE MODE)
  // Wordt aangeroepen door "Nieuw" knop
  // ----------------------------------------------------
  initNew() {
    this.state = { mode: "create", _id: null };
    this._resetFields();
  },

  // ----------------------------------------------------
  // BUILD INSERT OBJECT (NIEUWE PARTNER)
  // ----------------------------------------------------
  buildInsertFromForm() {
    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    const selected      = BP_PartnerType_MS.selectedOptionValues || ["Klanten"];
    const isCustomer    = selected.includes("Klanten");
    const isSupplier    = selected.includes("Leveranciers");
    const isTransporter = selected.includes("Transporteur");

    return {
      Name:        BP_Name_Inp.text,
      PartnerCode: "BP-" + moment().format("YYYYMMDD-HHmmss"),
      VAT:         BP_VAT_Inp.text,

      IsCustomer:    isCustomer,
      IsSupplier:    isSupplier,
      IsTransporter: isTransporter,
      Active:        true,

      DistanceKM:       BP_Distance_Inp.text,
      STDTransportCost: BP_TransportCost_Inp.value,

      Email:   BP_Email_Inp.text,
      Phone:   BP_Phone_Inp.text,
      Website: BP_Web_Inp.text,

      Addresses: [
        {
          Type:        "invoicing",
          Street:      BP_Street_Inp.text,
          ZipCode:     BP_Zip_Inp.text,
          City:        BP_City_Inp.text,
          Country:     "BE",
          CompanyName: BP_Name_Inp.text,
          ContactName: "",
          Phone:       BP_Phone_Inp.text,
          Email:       BP_Email_Inp.text,
          IsDefault:   true,
          GooglePlaceId:      null,
          LastEditedDateTime: now,
          LastEditedUser:     user
        }
      ],

      Contacts:         [],
      PriceAgreements:  [],

      BillingSettings: {
        PaymentTermDays: 30,
        SendEInvoice:    false,
        InvoiceEmail:    "",
        VATValid:        false
      },

      CreatedDateTime:    now,
      CreatedUser:        user,
      LastEditedDateTime: now,
      LastEditedUser:     user
    };
  },

  // ----------------------------------------------------
  // BUILD UPDATE PAYLOAD (BESTAANDE PARTNER)
  // ----------------------------------------------------
  buildUpdatePayload() {
    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    const selected = BP_PartnerType_MS.selectedOptionValues
      || (BP_Table.selectedRow ? [
            ...(BP_Table.selectedRow.IsCustomer    ? ["Klanten"]      : []),
            ...(BP_Table.selectedRow.IsSupplier    ? ["Leveranciers"] : []),
            ...(BP_Table.selectedRow.IsTransporter ? ["Transporteur"] : [])
          ] : ["Klanten"]);

    const isCustomer    = selected.includes("Klanten");
    const isSupplier    = selected.includes("Leveranciers");
    const isTransporter = selected.includes("Transporteur");

    return {
      $set: {
        Name: BP_Name_Inp.text,
        VAT:  BP_VAT_Inp.text,

        IsCustomer:    isCustomer,
        IsSupplier:    isSupplier,
        IsTransporter: isTransporter,

        Email:   BP_Email_Inp.text,
        Phone:   BP_Phone_Inp.text,
        Website: BP_Web_Inp.text,

        DistanceKM:       BP_Distance_Inp.text,
        STDTransportCost: BP_TransportCost_Inp.value,

        Addresses: [
          {
            Type:        "invoicing",
            Street:      BP_Street_Inp.text,
            ZipCode:     BP_Zip_Inp.text,
            City:        BP_City_Inp.text,
            Country:     "BE",
            CompanyName: BP_Name_Inp.text,
            ContactName: "",
            Phone:       BP_Phone_Inp.text,
            Email:       BP_Email_Inp.text,
            IsDefault:   true,
            GooglePlaceId:      null,
            LastEditedDateTime: now,
            LastEditedUser:     user
          }
        ],

        LastEditedDateTime: now,
        LastEditedUser:     user
      }
    };
  },

  // ----------------------------------------------------
  // SAVE (CREATE + EDIT)
  // ----------------------------------------------------
  async save() {
    try {
      const isCreate = this.isCreateMode();

      const payload = isCreate
        ? this.buildInsertFromForm()
        : this.buildUpdatePayload();

      const base = isCreate ? payload : (payload.$set || {});
      const name = (base.Name || "").trim();

      if (!name) {
        showAlert("Naam is verplicht.", "error");
        return;
      }

      if (isCreate) {
        const res = await BusinessPartner_Insert.run({ docs: [payload] });
        const n   = res?.insertedCount ?? res?.n ?? 0;
        if (n < 1) {
          showAlert("Business partner niet aangemaakt.", "warning");
          return;
        }
        showAlert("Business partner aangemaakt.", "success");
      }

      else if (this.isEditMode()) {
        const idKey = this.state._id;
        if (!idKey) {
          showAlert("Geen ID in edit-mode.", "error");
          return;
        }

        const query = { _id: { "$oid": idKey } };
        const res   = await BusinessPartner_Update.run({
          query,
          update: payload
        });

        const n = res?.modifiedCount ?? res?.nModified ?? 0;
        if (n < 1) {
          showAlert("Geen wijzigingen doorgevoerd.", "warning");
        } else {
          showAlert("Business partner bijgewerkt.", "success");
        }
      }

      await BusinessPartner_Find.run();

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan.", "error");
    }
  },

  // ----------------------------------------------------
  // IS DIRTY
  // ----------------------------------------------------
  isDirty() {
    if (this.isCreateMode()) {
      return !!(
        BP_Name_Inp.text ||
        BP_VAT_Inp.text  ||
        BP_Email_Inp.text ||
        BP_Phone_Inp.text ||
        BP_Web_Inp.text  ||
        BP_Distance_Inp.text ||
        BP_TransportCost_Inp.value ||
        BP_Street_Inp.text ||
        BP_Zip_Inp.text  ||
        BP_City_Inp.text ||
        (BP_PartnerType_MS.selectedOptionValues?.length > 0 &&
         !(BP_PartnerType_MS.selectedOptionValues?.length === 1 &&
           BP_PartnerType_MS.selectedOptionValues[0] === "Klanten"))
      );
    }

    if (!this.isEditMode()) return false;

    const row  = BP_Table.selectedRow || {};
    const addr = (row.Addresses && row.Addresses[0]) || {};

    // Rol vergelijken
    const rowSelected = [
      ...(row.IsCustomer    ? ["Klanten"]      : []),
      ...(row.IsSupplier    ? ["Leveranciers"] : []),
      ...(row.IsTransporter ? ["Transporteur"] : [])
    ].sort();

    const curSelected = [...(BP_PartnerType_MS.selectedOptionValues || [])].sort();

    if (JSON.stringify(curSelected) !== JSON.stringify(rowSelected)) return true;

    // Basisvelden
    if ((BP_Name_Inp.text  || "") !== (row.Name    || "")) return true;
    if ((BP_VAT_Inp.text   || "") !== (row.VAT     || "")) return true;
    if ((BP_Email_Inp.text || "") !== (row.Email   || "")) return true;
    if ((BP_Phone_Inp.text || "") !== (row.Phone   || "")) return true;
    if ((BP_Web_Inp.text   || "") !== (row.Website || "")) return true;
    if ((BP_Distance_Inp.text || "") !== (row.DistanceKM || "")) return true;

    const curCost = Number(BP_TransportCost_Inp.value || 0);
    const rowCost = Number(row.STDTransportCost || 0);
    if (curCost !== rowCost) return true;

    // Adres
    if ((BP_Street_Inp.text || "") !== (addr.Street  || "")) return true;
    if ((BP_Zip_Inp.text    || "") !== (addr.ZipCode || "")) return true;
    if ((BP_City_Inp.text   || "") !== (addr.City    || "")) return true;

    return false;
  },

  // ----------------------------------------------------
  // ADDRESSES
  // ----------------------------------------------------
  addrViewRows() {
    const row = BP_Table.selectedRow || {};
    const arr = Array.isArray(row.Addresses) ? row.Addresses : [];

    if (this.isCreateMode() && arr.length === 0) {
      return [{
        Type:        "invoicing",
        IsDefault:   true,
        Street:      "",
        ZipCode:     "",
        City:        "",
        Country:     "BE",
        CompanyName: BP_Name_Inp.text || "",
        ContactName: "",
        Phone:       "",
        Email:       "",
        GooglePlaceId: null
      }];
    }

    return arr;
  },

  _addrNormalize(rows, opts = {}) {
    const now    = moment().toISOString();
    const user   = appsmith.user.email || "unknown";
    const bpName = (BP_Name_Inp.text || BP_Table.selectedRow?.Name || "").trim();

    const clean = (Array.isArray(rows) ? rows : [])
      .map(r => ({
        Type:        (r.Type || "invoicing"),
        IsDefault:   !!r.IsDefault,
        Street:      String(r.Street  || ""),
        ZipCode:     String(r.ZipCode || ""),
        City:        String(r.City    || ""),
        Country:     String(r.Country || "BE"),
        CompanyName: String(r.CompanyName || bpName || ""),
        ContactName: String(r.ContactName || ""),
        Phone:       String(r.Phone  || ""),
        Email:       String(r.Email  || ""),
        GooglePlaceId:      r.GooglePlaceId ?? null,
        LastEditedDateTime: now,
        LastEditedUser:     user
      }))
      .filter(r => (r.Street || r.ZipCode || r.City || r.Type));

    const byType = {};
    for (let i = 0; i < clean.length; i++) {
      const t = clean[i].Type || "invoicing";
      if (!byType[t]) byType[t] = [];
      byType[t].push(i);
    }

    Object.keys(byType).forEach(t => {
      const idxs     = byType[t];
      const defaults = idxs.filter(i => clean[i].IsDefault);
      if (defaults.length <= 1) return;
      const winner = defaults[defaults.length - 1];
      idxs.forEach(i => { clean[i].IsDefault = (i === winner); });
    });

    return clean;
  },

  async _addrPersist(addresses) {
    if (!this.isEditMode()) {
      showAlert("Sla eerst de business partner op, daarna kan je adressen bewaren.", "warning");
      return false;
    }

    const idKey = this.state._id;
    if (!idKey) {
      showAlert("Geen BusinessPartner _id.", "error");
      return false;
    }

    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    const query  = { _id: { "$oid": idKey } };
    const update = {
      $set: {
        Addresses:          addresses,
        LastEditedDateTime: now,
        LastEditedUser:     user
      }
    };

    const res = await BusinessPartner_Update.run({ query, update });
    const n   = res?.modifiedCount ?? res?.nModified ?? 0;

    await BusinessPartner_Find.run();

    if (n < 1) {
      showAlert("Adres bewaard (geen wijziging gedetecteerd).", "info");
    } else {
      showAlert("Adres(sen) bijgewerkt.", "success");
    }
    return true;
  },

  async addrOnSave() {
    try {
      const rows       = BP_Address_Table.tableData || [];
      const normalized = this._addrNormalize(rows);
      await this._addrPersist(normalized);
    } catch (e) {
      console.log("ADDR_SAVE_ERR", e);
      showAlert(e?.message || "Fout bij bewaren adressen.", "error");
    }
  },

  addrPersistFromTable(isAdd = false) {
    const base    = Array.isArray(BP_Address_Table.tableData) ? BP_Address_Table.tableData : [];
    const updated = BP_Address_Table.updatedRow;
    const added   = BP_Address_Table.newRow;

    let rows = base;

    if (isAdd && added) {
      rows = [...base, added];
    }

    if (!isAdd && updated && BP_Address_Table.updatedRowIndex != null) {
      const idx = Number(BP_Address_Table.updatedRowIndex);
      if (Number.isFinite(idx) && idx >= 0 && idx < base.length) {
        rows = base.map((r, i) => (i === idx ? { ...r, ...updated } : r));
      }
    }

    const normalized = this._addrNormalize(rows);
    return this._addrPersist(normalized);
  },

  async addrDeleteAtIndex(idx) {
    try {
      if (!this.isEditMode()) {
        showAlert("Eerst partner opslaan, daarna kan je adressen verwijderen.", "warning");
        return;
      }

      const base = Array.isArray(BP_Address_Table.tableData) ? BP_Address_Table.tableData : [];
      const i    = Number(idx);

      if (!Number.isFinite(i) || i < 0 || i >= base.length) {
        showAlert("Kan adres niet bepalen om te verwijderen.", "warning");
        return;
      }

      const rows       = base.filter((_, n) => n !== i);
      const normalized = this._addrNormalize(rows);
      await this._addrPersist(normalized);
    } catch (e) {
      console.log("ADDR_DELETE_ERR", e);
      showAlert(e?.message || "Fout bij verwijderen adres.", "error");
    }
  }
};