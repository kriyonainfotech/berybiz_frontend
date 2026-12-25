const ewayDate = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

const gstPattern = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const pinPattern = /^[1-9]\d{5}$/;
const vehiclePattern = /^(?:[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/;
const hsnPattern = /^\d{4}(?:\d{2}){0,2}$/;

const round2 = (paise) => Number((paise / 100).toFixed(2));
const cleanText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
export const normalizeVehicleNo = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
const gstState = (gstin, fallback) => {
  const code = Number(String(gstin ?? '').trim().slice(0, 2));
  return Number.isInteger(code) && code >= 1 && code <= 38 ? code : fallback;
};

export function extractPincode(address) {
  const match = String(address ?? '').match(/\b([1-9]\d{5})\b/);
  return match ? match[1] : '';
}

export function extractPlace(address) {
  const cleaned = cleanText(address).replace(/\b[1-9]\d{5}\b/g, '').replace(/[,\-\s]+$/g, '');
  if (!cleaned) return '';
  const parts = cleaned.split(',').map((part) => part.trim()).filter(Boolean);
  return (parts.at(-1) || cleaned).slice(0, 50);
}

export function validateEwayBill(bill, company, options = {}) {
  const errors = [];
  const fromGstin = cleanText(company?.gst).toUpperCase();
  const toGstin = cleanText(bill?.party?.gst).toUpperCase();
  const fromPin = String(options.fromPincode ?? extractPincode(company?.address)).replace(/\D/g, '');
  const toPin = String(options.toPincode ?? extractPincode(bill?.party?.address)).replace(/\D/g, '');
  const vehicleNo = normalizeVehicleNo(options.vehicleNo ?? bill?.ewayVehicleNo ?? bill?.vehicleNo ?? bill?.driver?.vehicle ?? '');
  const distanceRaw = options.distanceKm === '' || options.distanceKm === undefined || options.distanceKm === null
    ? 0 : Number(options.distanceKm);

  if (!bill || bill.billType === 'No GST') {
    errors.push('E-Way Bill is only available for GST bills.');
  }
  if (fromGstin && !gstPattern.test(fromGstin)) {
    errors.push('Seller GSTIN in Settings is invalid.');
  }
  if (toGstin && !gstPattern.test(toGstin)) {
    errors.push('Customer GSTIN is invalid.');
  }
  if (!pinPattern.test(fromPin)) {
    errors.push('Enter a valid 6-digit From pincode.');
  }
  if (!pinPattern.test(toPin)) {
    errors.push('Enter a valid 6-digit To pincode.');
  }
  if (!vehicleNo) {
    errors.push('Enter a vehicle number (e.g. GJ05AB1234).');
  } else if (!vehiclePattern.test(vehicleNo)) {
    errors.push('Enter a valid Indian vehicle number (e.g. GJ05AB1234).');
  }
  if (!Number.isInteger(distanceRaw) || distanceRaw < 0 || distanceRaw > 4000) {
    errors.push('Enter distance between 0 and 4000 km.');
  }
  if (!bill?.lines?.length) {
    errors.push('Bill has no items.');
  } else {
    for (const line of bill.lines) {
      const hsn = String(line.hsn ?? '').replace(/\D/g, '');
      if (!hsnPattern.test(hsn)) {
        errors.push(`Invalid HSN code on "${line.name}" (use 4, 6, or 8 digits).`);
        break;
      }
      if (!(Number(line.quantity) > 0)) {
        errors.push(`Invalid quantity on "${line.name}".`);
        break;
      }
    }
  }
  return errors;
}

export function buildEwayBillJson(bill, company, options = {}) {
  const fromGstin = cleanText(company?.gst).toUpperCase() || 'URP';
  const toGstin = cleanText(bill.party?.gst).toUpperCase() || 'URP';
  const fromState = gstState(fromGstin, 24);
  const toState = gstState(toGstin, fromState);
  const interState = fromState !== toState;
  const fromPin = Number(String(options.fromPincode ?? extractPincode(company?.address)).replace(/\D/g, '')) || 0;
  const toPin = Number(String(options.toPincode ?? extractPincode(bill.party?.address)).replace(/\D/g, '')) || 0;
  const fromPlace = cleanText(options.fromPlace || bill.ewayFromPlace || extractPlace(company?.address)).slice(0, 50);
  const toPlace = cleanText(options.toPlace || bill.ewayToPlace || extractPlace(bill.party?.address)).slice(0, 50);
  const distance = Number.isInteger(Number(options.distanceKm)) && Number(options.distanceKm) >= 0
    ? Math.min(4000, Number(options.distanceKm))
    : 0;
  const vehicleNo = normalizeVehicleNo(options.vehicleNo ?? bill.ewayVehicleNo ?? bill.vehicleNo ?? bill.driver?.vehicle ?? '');
  const totalTaxable = round2(Number(bill.taxable ?? 0));
  const totalGstPaise = Number(bill.gst ?? 0);
  const cgstPaise = interState ? 0 : Math.floor(totalGstPaise / 2);
  const sgstPaise = interState ? 0 : totalGstPaise - cgstPaise;
  const igstPaise = interState ? totalGstPaise : 0;
  const cgstValue = round2(cgstPaise);
  const sgstValue = round2(sgstPaise);
  const igstValue = round2(igstPaise);
  const totInvValue = Number((totalTaxable + cgstValue + sgstValue + igstValue).toFixed(2));

  return {
    version: '1.0.0421',
    billLists: [{
      userGstin: fromGstin,
      supplyType: 'O',
      subSupplyType: '1',
      docType: 'INV',
      docNo: cleanText(bill.number).slice(0, 16),
      docDate: ewayDate.format(new Date(bill.date)),
      fromGstin,
      fromTrdName: cleanText(company?.name || 'Bery Biz').slice(0, 100),
      fromAddr1: cleanText(company?.address).slice(0, 120),
      fromAddr2: '',
      fromPlace,
      fromPincode: fromPin,
      actFromStateCode: fromState,
      fromStateCode: fromState,
      toGstin,
      toTrdName: cleanText(bill.party?.name).slice(0, 100),
      toAddr1: cleanText(bill.party?.address).slice(0, 120),
      toAddr2: '',
      toPlace,
      toPincode: toPin,
      actToStateCode: toState,
      toStateCode: toState,
      transactionType: 1,
      otherValue: 0,
      totalValue: totalTaxable,
      cgstValue,
      sgstValue,
      igstValue,
      cessValue: 0,
      cessNonAdvolValue: 0,
      totInvValue,
      transMode: '1',
      transDistance: String(distance),
      transporterName: cleanText(bill.driver?.name).slice(0, 100),
      transporterId: '',
      transDocNo: '',
      transDocDate: '',
      vehicleNo,
      vehicleType: 'R',
      itemList: (bill.lines ?? []).map((line, index) => {
        const ratePct = Number(((line.gstRate ?? 0) / 100).toFixed(2));
        const halfPct = Number((ratePct / 2).toFixed(2));
        const desc = [line.name, line.machine, line.bottleMl ? `${line.bottleMl} ml` : ''].filter(Boolean).join(' · ');
        return {
          itemNo: index + 1,
          productName: cleanText(line.name).slice(0, 100),
          productDesc: cleanText(desc).slice(0, 100),
          hsnCode: Number(String(line.hsn ?? '').replace(/\D/g, '')) || 0,
          quantity: Number(line.quantity ?? 0),
          qtyUnit: line.unit === 'Box' ? 'BOX' : 'BTL',
          taxableAmount: round2(line.taxable ?? 0),
          sgstRate: interState ? 0 : halfPct,
          cgstRate: interState ? 0 : halfPct,
          igstRate: interState ? ratePct : 0,
          cessRate: 0,
        };
      }),
    }],
  };
}

export function downloadEwayBillJson(bill, company, options = {}) {
  const errors = validateEwayBill(bill, company, options);
  if (errors.length) return errors;
  const data = buildEwayBillJson(bill, company, options);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'eway-' + String(bill.number || 'invoice').replace(/[^\w-]+/g, '_') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return [];
}
