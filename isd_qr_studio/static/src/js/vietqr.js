/**
 * EMVCo / NAPAS 247 VietQR Payload Builder with CRC-16/CCITT-FALSE
 */
(function (global) {
  function tlv(id, value) {
    if (value === undefined || value === null || value === '') return '';
    const str = String(value);
    const len = String(str.length).padStart(2, '0');
    return `${id}${len}${str}`;
  }

  function crc16CcittFalse(input) {
    let crc = 0xffff;
    for (let i = 0; i < input.length; i++) {
      crc ^= input.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function removeDiacritics(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\x20-\x7E]/g, '')
      .trim();
  }

  function buildVietQRPayload({ bankBin, accountNumber, amount, purpose }) {
    const cleanBin = String(bankBin || '').trim();
    const cleanAcc = String(accountNumber || '').replace(/\s+/g, '').trim();
    if (!cleanBin || !cleanAcc) return '';

    const cleanAmount = String(amount || '').replace(/[^0-9]/g, '');
    const cleanPurpose = removeDiacritics(purpose).slice(0, 50);

    // Tag 38: Merchant Account Information (NAPAS 247)
    const guid = tlv('00', 'A000000727');
    const beneficiary = tlv('00', cleanBin) + tlv('01', cleanAcc);
    const bankInfo = tlv('01', beneficiary);
    const serviceCode = tlv('02', 'QRIBFTTA'); // Chuyển nhanh 24/7 đến tài khoản
    const merchantAccount = tlv('38', guid + bankInfo + serviceCode);

    const parts = [
      tlv('00', '01'), // Payload Format Indicator
      tlv('01', cleanAmount ? '12' : '11'), // 11 = static, 12 = dynamic amount
      merchantAccount,
      tlv('53', '704'), // VND
      cleanAmount ? tlv('54', cleanAmount) : '',
      tlv('58', 'VN'),
      cleanPurpose ? tlv('62', tlv('08', cleanPurpose)) : ''
    ].join('');

    const payloadWithCrcTag = `${parts}6304`;
    const crc = crc16CcittFalse(payloadWithCrcTag);
    return `${payloadWithCrcTag}${crc}`;
  }

  global.VietQR = {
    buildPayload: buildVietQRPayload
  };
})(window);

