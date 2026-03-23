export default {
  // ----------------------------------------------------
  // STATE
  // ----------------------------------------------------
  // mode : "idle"   → niets geselecteerd
  //        "edit"   → bestaande locatie in bewerkmodus
  //        "create" → nieuwe locatie aan het aanmaken
  // _id  : Mongo _id (string, $oid)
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
    resetWidget("IL_Id_Inp");
    resetWidget("IL_Name_Inp");
    resetWidget("IL_Company_Inp");
    resetWidget("IL_Street_Inp");
    resetWidget("IL_Zip_Inp");
    resetWidget("IL_City_Inp");
    resetWidget("IL_Country_Inp");

    resetWidget("IL_IsActive_Switch");
    resetWidget("IL_IsPurchaseDelivery_Switch");
    resetWidget("IL_IsSalesShipment_Switch");

    // Defaults (optioneel, voor de zekerheid)
    IL_IsActive_Switch.setValue(true);
    IL_IsPurchaseDelivery_Switch.setValue(true);
    IL_IsSalesShipment_Switch.setValue(false);
  },

  // ----------------------------------------------------
  // LOAD EXISTING (EDIT MODE)
  // Wordt aangeroepen op onRowSelected van Invent_Loc_Table
  // ----------------------------------------------------
  loadFromSelected() {
    const row = Invent_Loc_Table.selectedRow;

    if (!row) {
      this.state = { mode: "idle", _id: null };
      return;
    }

    // state zetten
    this.state = {
      mode: "edit",
      _id: row._id?.$oid || row._id
    };

    // form vullen (expliciet, zoals je eerder deed)
    IL_Id_Inp.setValue(row.InventLocationId || "");
    IL_Name_Inp.setValue(row.Name || "");
    IL_Company_Inp.setValue(row.Address?.CompanyName || "");
    IL_Street_Inp.setValue(row.Address?.Street || "");
    IL_Zip_Inp.setValue(row.Address?.ZipCode || "");
    IL_City_Inp.setValue(row.Address?.City || "");
    IL_Country_Inp.setValue(row.Address?.Country || "");

    IL_IsActive_Switch.setValue(!!row.IsActive);
    IL_IsPurchaseDelivery_Switch.setValue(!!row.IsPurchaseDeliveryLocation);
    IL_IsSalesShipment_Switch.setValue(!!row.IsSalesShipmentLocation);
  },

  // ----------------------------------------------------
  // INIT NEW (CREATE MODE)
  // Wordt aangeroepen door "Nieuw" knop
  // ----------------------------------------------------
  initNew() {
    this.state = { mode: "create", _id: null };
    this._resetFields();
    // optioneel: selectie in table leegmaken
    // resetWidget("Invent_Loc_Table");
  },

  // ----------------------------------------------------
  // BUILD INSERT OBJECT (NIEUWE LOCATIE)
  // ----------------------------------------------------
  buildInsertFromForm() {
    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    const id = (IL_Id_Inp.text || "").trim();

    return {
      InventLocationId: id,
      Name: (IL_Name_Inp.text || "").trim(),

      IsActive: IL_IsActive_Switch.isSwitchedOn,
      IsPurchaseDeliveryLocation: IL_IsPurchaseDelivery_Switch.isSwitchedOn,
      IsSalesShipmentLocation: IL_IsSalesShipment_Switch.isSwitchedOn,

      Address: {
        CompanyName: (IL_Company_Inp.text || "").trim(),
        Street: (IL_Street_Inp.text || "").trim(),
        ZipCode: (IL_Zip_Inp.text || "").trim(),
        City: (IL_City_Inp.text || "").trim(),
        Country: (IL_Country_Inp.text || "").trim()
      },

      CreatedDateTime: now,
      CreatedUser:     user,
      LastEditedDateTime: now,
      LastEditedUser:     user
    };
  },

  // ----------------------------------------------------
  // BUILD UPDATE PAYLOAD (BESTAANDE LOCATIE)
  // ----------------------------------------------------
  buildUpdatePayload() {
    const now  = moment().toISOString();
    const user = appsmith.user.email || "unknown";

    return {
      $set: {
        InventLocationId: (IL_Id_Inp.text || "").trim(),
        Name: (IL_Name_Inp.text || "").trim(),

        IsActive: IL_IsActive_Switch.isSwitchedOn,
        IsPurchaseDeliveryLocation: IL_IsPurchaseDelivery_Switch.isSwitchedOn,
        IsSalesShipmentLocation: IL_IsSalesShipment_Switch.isSwitchedOn,

        Address: {
          CompanyName: (IL_Company_Inp.text || "").trim(),
          Street: (IL_Street_Inp.text || "").trim(),
          ZipCode: (IL_Zip_Inp.text || "").trim(),
          City: (IL_City_Inp.text || "").trim(),
          Country: (IL_Country_Inp.text || "").trim()
        },

        LastEditedDateTime: now,
        LastEditedUser:     user
      }
    };
  },

  // ----------------------------------------------------
  // SAVE (CREATE + EDIT) – analoog aan BusinessPartners
  // ----------------------------------------------------
  async save() {
    try {
      const isCreate = this.isCreateMode();

      const payload = isCreate
        ? this.buildInsertFromForm()
        : this.buildUpdatePayload();

      // minimale validatie
      const base = isCreate ? payload : (payload.$set || {});
      const code = (base.InventLocationId || "").trim();
      const name = (base.Name || "").trim();

      if (!code) {
        showAlert("InventLocationId (code) is verplicht.", "error");
        return;
      }
      if (!name) {
        showAlert("Naam is verplicht.", "error");
        return;
      }

      // 1) CREATE
      if (isCreate) {
        const res = await Invent_Locations_Insert.run({ docs: [payload] });
        const n   = res?.insertedCount ?? res?.n ?? 0;

        if (n < 1) {
          showAlert("Locatie niet aangemaakt.", "warning");
          return;
        }
        showAlert("Locatie aangemaakt.", "success");
      }

      // 2) UPDATE
      else if (this.isEditMode()) {
        const idKey = this.state._id;
        if (!idKey) {
          showAlert("Geen ID in edit-mode.", "error");
          return;
        }

        const query = { _id: { "$oid": idKey } };
        const res   = await Invent_Locations_Update.run({
          query,
          update: payload
        });

        const n = res?.modifiedCount ?? res?.nModified ?? 0;
        if (n < 1) {
          showAlert("Geen wijzigingen doorgevoerd.", "warning");
        } else {
          showAlert("Locatie bijgewerkt.", "success");
        }
      }

      // 3) Lijst herladen
      await Invent_Locations_FindAll.run();

      // optioneel: opnieuw de juiste rij selecteren op basis van code

    } catch (e) {
      showAlert(e?.message || "Fout bij opslaan van locatie.", "error");
    }
  },

  // ----------------------------------------------------
  // DELETE
  // ----------------------------------------------------
  async delete() {
    try {
      if (!this.isEditMode()) {
        showAlert("Geen locatie geselecteerd om te verwijderen.", "warning");
        return;
      }

      const idKey = this.state._id;
      if (!idKey) {
        showAlert("Geen ID in state.", "error");
        return;
      }

      const query = { _id: { "$oid": idKey } };
      const res   = await Invent_Locations_Delete.run({ query });

      const n = res?.deletedCount ?? res?.n ?? 0;
      if (n < 1) {
        showAlert("Locatie niet verwijderd.", "warning");
      } else {
        showAlert("Locatie verwijderd.", "success");
      }

      this.state = { mode: "idle", _id: null };
      this._resetFields();

      await Invent_Locations_FindAll.run();
    } catch (e) {
      showAlert(e?.message || "Fout bij verwijderen van locatie.", "error");
    }
  },

  // ----------------------------------------------------
  // isDirty – analoog aan BusinessPartners.isDirty
  // ----------------------------------------------------
  isDirty() {
    // CREATE MODE → dirty zodra er iets ingevuld/gewijzigd is
    if (this.isCreateMode()) {
      return !!(
        IL_Id_Inp.text ||
        IL_Name_Inp.text ||
        IL_Company_Inp.text ||
        IL_Street_Inp.text ||
        IL_Zip_Inp.text ||
        IL_City_Inp.text ||
        IL_Country_Inp.text ||
        // switches anders dan default
        IL_IsActive_Switch.isSwitchedOn !== true ||
        IL_IsPurchaseDelivery_Switch.isSwitchedOn !== true ||
        IL_IsSalesShipment_Switch.isSwitchedOn !== false
      );
    }

    // GEEN edit-mode → nooit dirty
    if (!this.isEditMode()) return false;

    const row  = Invent_Loc_Table.selectedRow || {};
    const addr = row.Address || {};

    // Vergelijk alle relevante velden met de row uit de tabel
    if ((IL_Id_Inp.text || "") !== (row.InventLocationId || "")) return true;
    if ((IL_Name_Inp.text || "") !== (row.Name || "")) return true;
    if ((IL_Company_Inp.text || "") !== (addr.CompanyName || "")) return true;
    if ((IL_Street_Inp.text || "") !== (addr.Street || "")) return true;
    if ((IL_Zip_Inp.text || "") !== (addr.ZipCode || "")) return true;
    if ((IL_City_Inp.text || "") !== (addr.City || "")) return true;
    if ((IL_Country_Inp.text || "") !== (addr.Country || "")) return true;

    if (IL_IsActive_Switch.isSwitchedOn !== row.IsActive) return true;
    if (IL_IsPurchaseDelivery_Switch.isSwitchedOn !== row.IsPurchaseDeliveryLocation) return true;
    if (IL_IsSalesShipment_Switch.isSwitchedOn !== row.IsSalesShipmentLocation) return true;

    // Niets afwijkt
    return false;
  }
};
