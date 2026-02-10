/**
 * SYNITY — Google Form → Bitrix24 Lead
 * Core handler: onFormSubmit + full Bitrix24 integration
 *
 * Flow (SOP Bước 02, AR-1):
 *   1. Parse form data (36 columns)
 *   2. Validate (SĐT required)
 *   3. Normalize phone → +84xxxxxxxxx
 *   4. Match/Create Lead by phone
 *   5. Match/Create Contact (search: phone > email)
 *   6. Match/Create Company (search: phone[via contact] > MST[via requisite] > website > title)
 *   7. VietQR lookup MST → Create Requisite + Legal Address (skip if found by MST)
 *   8. Link Contact ↔ Company ↔ Lead
 *   9. Post survey data as BBCode timeline comment on Lead
 *  10. Error handling → log to sheet
 *
 * SOP gaps (form thiếu so với SOP yêu cầu):
 *   - HONORIFIC (Lead + Contact): Nhân sự bổ sung thủ công
 */

// ─────────────────────────────────────────────────────────────────────
// Bitrix24 API helper
// ─────────────────────────────────────────────────────────────────────

function bitrixCall(method, params) {
  var webhook = PropertiesService.getScriptProperties().getProperty('BITRIX_WEBHOOK');
  if (!webhook) throw new Error('BITRIX_WEBHOOK not set in Script Properties');
  if (webhook.charAt(webhook.length - 1) !== '/') webhook += '/';

  var url = webhook + method;
  var response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(params || {}),
    muteHttpExceptions: true
  });
  var json = JSON.parse(response.getContentText());

  if (json.error) {
    throw new Error('Bitrix [' + method + ']: ' + json.error + ' — ' + (json.error_description || ''));
  }
  return json;
}

// ─────────────────────────────────────────────────────────────────────
// VietQR API
// ─────────────────────────────────────────────────────────────────────

/**
 * Tra cứu thông tin doanh nghiệp qua VietQR API.
 * @param {string} taxId — Mã số thuế
 * @returns {{ name: string, shortName: string, address: string }|null}
 */
function vietqrLookup(taxId) {
  if (!taxId) return null;
  try {
    var url = VIETQR_API_URL + encodeURIComponent(taxId.trim());
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    var json = JSON.parse(response.getContentText());
    if (json.code === '00' && json.data) {
      return {
        name: json.data.name || '',
        shortName: json.data.shortName || '',
        address: json.data.address || ''
      };
    }
    Logger.log('VietQR: MST ' + taxId + ' not found or error: ' + JSON.stringify(json));
    return null;
  } catch (e) {
    Logger.log('VietQR error for MST ' + taxId + ': ' + e.message);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────
// Duplicate detection — search priority: phone > email > MST > website
// ─────────────────────────────────────────────────────────────────────

function findLeadByPhone(phone) {
  var digits = matchPhone(phone);
  if (!digits) return null;
  var res = bitrixCall('crm.lead.list', {
    filter: { PHONE: digits, '!STATUS_ID': 'JUNK' },
    select: ['ID', 'STATUS_ID', 'CONTACT_ID', 'COMPANY_ID'],
    order: { ID: 'DESC' }
  });
  return (res.result && res.result.length > 0) ? res.result[0] : null;
}

/**
 * Tìm Contact theo thứ tự ưu tiên: Phone → Email.
 * @returns {{ ID, NAME, LAST_NAME, COMPANY_ID }|null}
 */
function findContact(data) {
  // Priority 1: Phone
  if (data.phone) {
    var digits = matchPhone(data.phone);
    if (digits) {
      var res = bitrixCall('crm.contact.list', {
        filter: { PHONE: digits },
        select: ['ID', 'NAME', 'LAST_NAME', 'COMPANY_ID']
      });
      if (res.result && res.result.length > 0) {
        Logger.log('Contact found by PHONE: ' + res.result[0].ID);
        return res.result[0];
      }
    }
  }

  // Priority 2: Email
  if (data.email) {
    var res = bitrixCall('crm.contact.list', {
      filter: { EMAIL: data.email },
      select: ['ID', 'NAME', 'LAST_NAME', 'COMPANY_ID']
    });
    if (res.result && res.result.length > 0) {
      Logger.log('Contact found by EMAIL: ' + res.result[0].ID);
      return res.result[0];
    }
  }

  return null;
}

/**
 * Tìm Company qua MST (RQ_VAT_ID trong Requisite) → trả về Company.
 * @returns {{ ID, TITLE }|null}
 */
function findCompanyByMST(taxId) {
  if (!taxId) return null;
  var res = bitrixCall('crm.requisite.list', {
    filter: { RQ_VAT_ID: taxId, ENTITY_TYPE_ID: 4 },  // 4 = Company
    select: ['ID', 'ENTITY_ID']
  });
  if (res.result && res.result.length > 0) {
    var companyId = res.result[0].ENTITY_ID;
    var companyRes = bitrixCall('crm.company.get', { id: companyId });
    if (companyRes.result) {
      Logger.log('Company found by MST (ReqID=' + res.result[0].ID + '): ' + companyId);
      return companyRes.result;
    }
  }
  return null;
}

/**
 * Tìm Company theo thứ tự ưu tiên:
 *   1. Phone (qua Contact đã link COMPANY_ID)
 *   2. Email (đã xử lý trong Contact search)
 *   3. MST (qua Requisite RQ_VAT_ID)
 *   4. Website (WEB field)
 *   5. Title (fallback)
 *
 * @param {object} data — parsed form data
 * @param {number|null} linkedCompanyId — COMPANY_ID from existing Contact
 * @returns {{ company: object|null, method: string }}
 */
function findCompany(data, linkedCompanyId) {
  // Priority 1-2: Phone/Email → via Contact's linked COMPANY_ID
  if (linkedCompanyId) {
    try {
      var res = bitrixCall('crm.company.get', { id: linkedCompanyId });
      if (res.result) {
        Logger.log('Company found via linked Contact (COMPANY_ID=' + linkedCompanyId + ')');
        return { company: res.result, method: 'phone' };
      }
    } catch (e) {
      Logger.log('Company.get failed for linked ID ' + linkedCompanyId + ': ' + e.message);
    }
  }

  // Priority 3: MST (via Requisite RQ_VAT_ID)
  if (data.taxId) {
    var mstResult = findCompanyByMST(data.taxId);
    if (mstResult) {
      return { company: mstResult, method: 'mst' };
    }
  }

  // Priority 4: Website
  if (data.companyWeb) {
    var res = bitrixCall('crm.company.list', {
      filter: { WEB: data.companyWeb },
      select: ['ID', 'TITLE']
    });
    if (res.result && res.result.length > 0) {
      Logger.log('Company found by WEBSITE: ' + res.result[0].ID);
      return { company: res.result[0], method: 'website' };
    }
  }

  // Priority 5: Title (fallback)
  if (data.companyName) {
    var res = bitrixCall('crm.company.list', {
      filter: { '=TITLE': data.companyName },
      select: ['ID', 'TITLE']
    });
    if (res.result && res.result.length > 0) {
      Logger.log('Company found by TITLE: ' + res.result[0].ID);
      return { company: res.result[0], method: 'title' };
    }
  }

  return { company: null, method: null };
}

// ─────────────────────────────────────────────────────────────────────
// CRM entity creators
// ─────────────────────────────────────────────────────────────────────

function getAssignedId() {
  var val = PropertiesService.getScriptProperties().getProperty('DEFAULT_ASSIGNED');
  return val ? parseInt(val, 10) : 1;
}

/**
 * Tạo Lead mới. PHONE dạng +84.
 * @returns {number} Lead ID
 */
function createLead(data) {
  var name = splitName(data.fullName);
  var sourceId = resolveSourceId(data.source);

  var fields = {
    TITLE: data.companyName
      ? (data.companyName + ' — ' + data.fullName)
      : ('Google Form — ' + data.fullName),
    NAME: name.NAME,
    LAST_NAME: name.LAST_NAME,
    PHONE: [{ VALUE: data.phone, VALUE_TYPE: 'WORK' }],
    COMPANY_TITLE: data.companyName || '',
    SOURCE_ID: sourceId,
    SOURCE_DESCRIPTION: data.source || '',
    STATUS_ID: LEAD_DEFAULTS.STATUS_ID,
    OPENED: LEAD_DEFAULTS.OPENED,
    CURRENCY_ID: LEAD_DEFAULTS.CURRENCY_ID,
    ASSIGNED_BY_ID: getAssignedId()
  };

  if (data.email) fields.EMAIL = [{ VALUE: data.email, VALUE_TYPE: 'WORK' }];
  if (data.post) fields.POST = data.post;

  var res = bitrixCall('crm.lead.add', { fields: fields, params: { REGISTER_SONET_EVENT: 'Y' } });
  return res.result;
}

/**
 * Cập nhật Lead có sẵn: stage → IN_PROCESS, bổ sung email/post/company.
 */
function updateLead(leadId, data) {
  var sourceId = resolveSourceId(data.source);

  var fields = {
    STATUS_ID: LEAD_DEFAULTS.STATUS_ID,
    SOURCE_DESCRIPTION: data.source || ''
  };
  if (sourceId) fields.SOURCE_ID = sourceId;
  if (data.email) fields.EMAIL = [{ VALUE: data.email, VALUE_TYPE: 'WORK' }];
  if (data.post) fields.POST = data.post;
  if (data.companyName) fields.COMPANY_TITLE = data.companyName;

  bitrixCall('crm.lead.update', { id: leadId, fields: fields });
}

/**
 * Tạo Contact mới.
 * SOP: NAME, PHONE, EMAIL, POST required.
 * HONORIFIC: không có trong form → nhân sự bổ sung thủ công.
 * @returns {number} Contact ID
 */
function createContact(data) {
  var name = splitName(data.fullName);

  var fields = {
    NAME: name.NAME,
    LAST_NAME: name.LAST_NAME,
    PHONE: [{ VALUE: data.phone, VALUE_TYPE: 'WORK' }],
    SOURCE_ID: CONTACT_DEFAULTS.SOURCE_ID,
    OPENED: CONTACT_DEFAULTS.OPENED,
    TYPE_ID: CONTACT_DEFAULTS.TYPE_ID,
    ASSIGNED_BY_ID: getAssignedId(),
    UF_CRM_CONTACT_LIFECYCLE_STAGE: CONTACT_DEFAULTS.UF_CRM_CONTACT_LIFECYCLE_STAGE
  };

  if (data.email) fields.EMAIL = [{ VALUE: data.email, VALUE_TYPE: 'WORK' }];
  if (data.post) fields.POST = data.post;

  // Facebook cá nhân → WEB field (VALUE_TYPE: FACEBOOK)
  if (data.facebook) {
    fields.WEB = [{ VALUE: data.facebook, VALUE_TYPE: 'FACEBOOK' }];
  }

  var res = bitrixCall('crm.contact.add', { fields: fields, params: { REGISTER_SONET_EVENT: 'Y' } });
  return res.result;
}

/**
 * Tạo Company mới.
 * @returns {number} Company ID
 */
function createCompany(data) {
  var fields = {
    TITLE: data.companyName,
    COMPANY_TYPE: COMPANY_DEFAULTS.COMPANY_TYPE,
    OPENED: COMPANY_DEFAULTS.OPENED,
    ASSIGNED_BY_ID: getAssignedId()
  };

  // Website/Facebook công ty → WEB field
  if (data.companyWeb) {
    fields.WEB = [{ VALUE: data.companyWeb, VALUE_TYPE: 'WORK' }];
  }

  var res = bitrixCall('crm.company.add', { fields: fields, params: { REGISTER_SONET_EVENT: 'Y' } });
  return res.result;
}

// ─────────────────────────────────────────────────────────────────────
// Requisite + Address (VietQR)
// ─────────────────────────────────────────────────────────────────────

/**
 * Tạo Requisite cho Company + Legal Address từ VietQR data.
 *
 * @param {number} companyId
 * @param {string} taxId — MST
 * @param {object} vietqrData — { name, shortName, address } from vietqrLookup
 * @returns {{ requisiteId: number, addressOk: boolean }}
 */
function createRequisiteWithAddress(companyId, taxId, vietqrData) {
  // 1. Create Requisite
  var reqFields = {
    ENTITY_TYPE_ID: REQUISITE_DEFAULTS.ENTITY_TYPE_ID,
    ENTITY_ID: companyId,
    PRESET_ID: REQUISITE_DEFAULTS.PRESET_ID,
    NAME: vietqrData.name || taxId,
    ACTIVE: REQUISITE_DEFAULTS.ACTIVE,
    ADDRESS_ONLY: REQUISITE_DEFAULTS.ADDRESS_ONLY,
    RQ_COMPANY_NAME: vietqrData.name || '',
    RQ_VAT_ID: taxId
  };

  var reqRes = bitrixCall('crm.requisite.add', { fields: reqFields });
  var requisiteId = reqRes.result;
  Logger.log('Requisite created: ' + requisiteId + ' for Company ' + companyId);

  // 2. Parse & Add Legal Address
  var addressOk = false;
  if (vietqrData.address) {
    try {
      var addr = parseVietQRAddress(vietqrData.address);
      bitrixCall('crm.address.add', {
        fields: {
          TYPE_ID: ADDRESS_LEGAL_TYPE_ID,
          ENTITY_TYPE_ID: ADDRESS_ENTITY_TYPE_ID,
          ENTITY_ID: String(requisiteId),
          ADDRESS_1: addr.ADDRESS_1,
          ADDRESS_2: addr.ADDRESS_2,
          CITY: addr.CITY,
          REGION: addr.REGION,
          PROVINCE: addr.PROVINCE,
          COUNTRY: addr.COUNTRY
        }
      });
      addressOk = true;
      Logger.log('Legal address added for Requisite ' + requisiteId);
    } catch (e) {
      Logger.log('Failed to add address for Requisite ' + requisiteId + ': ' + e.message);
    }
  }

  return { requisiteId: requisiteId, addressOk: addressOk };
}

// ─────────────────────────────────────────────────────────────────────
// Link entities
// ─────────────────────────────────────────────────────────────────────

function linkEntitiesToLead(leadId, contactId, companyId) {
  var fields = {};
  if (contactId) fields.CONTACT_ID = contactId;
  if (companyId) fields.COMPANY_ID = companyId;
  if (Object.keys(fields).length > 0) {
    bitrixCall('crm.lead.update', { id: leadId, fields: fields });
  }
}

function linkContactToCompany(contactId, companyId) {
  if (!contactId || !companyId) return;
  bitrixCall('crm.contact.update', {
    id: contactId,
    fields: { COMPANY_ID: companyId }
  });
}

// ─────────────────────────────────────────────────────────────────────
// Timeline comment (BBCode)
// ─────────────────────────────────────────────────────────────────────

/**
 * Post BBCode survey comment to Lead timeline.
 */
function addTimelineComment(leadId, bbcodeContent) {
  bitrixCall('crm.timeline.comment.add', {
    fields: {
      ENTITY_ID: leadId,
      ENTITY_TYPE: 'lead',
      COMMENT: bbcodeContent
    }
  });
}

// ─────────────────────────────────────────────────────────────────────
// Error logging
// ─────────────────────────────────────────────────────────────────────

function logError(context, error) {
  var msg = '[' + new Date().toISOString() + '] ' + context + ': ' + error.message;
  Logger.log(msg);

  try {
    var sheetId = PropertiesService.getScriptProperties().getProperty('ERROR_LOG_SHEET');
    if (!sheetId) return;

    var ss = SpreadsheetApp.openById(sheetId);
    var sheet = ss.getSheetByName('Error Log');
    if (!sheet) {
      sheet = ss.insertSheet('Error Log');
      sheet.appendRow(['Timestamp', 'Context', 'Error', 'Stack']);
    }
    sheet.appendRow([new Date(), context, error.message, error.stack || '']);
  } catch (e) {
    Logger.log('Failed to write error log: ' + e.message);
  }
}

// ─────────────────────────────────────────────────────────────────────
// Main handler
// ─────────────────────────────────────────────────────────────────────

/**
 * Handler cho installable trigger onFormSubmit.
 * Trigger gắn vào Google Sheet chứa form responses.
 *
 * @param {object} e — Event object from Sheets onFormSubmit trigger
 */
function onFormSubmit(e) {
  try {
    // ── 1. Parse form data ──
    var values = e.values || [];
    var data = parseFormData(values);

    // ── 2. Validate: SĐT bắt buộc ──
    if (!data.phone) {
      logError('validate', new Error('SĐT trống hoặc không hợp lệ. Row: ' + JSON.stringify(values.slice(0, 5))));
      return;
    }

    Logger.log('Processing: ' + data.fullName + ' / ' + data.phone + ' / ' + data.companyName);

    // ── 3. Match / Create Lead ──
    var leadId;
    var existingLead = findLeadByPhone(data.phone);
    if (existingLead) {
      leadId = parseInt(existingLead.ID, 10);
      Logger.log('Lead found: ' + leadId + ' → updating');
      updateLead(leadId, data);
    } else {
      leadId = createLead(data);
      Logger.log('Lead created: ' + leadId);
    }

    // ── 4. Match / Create Contact (phone > email) ──
    var contactId;
    var linkedCompanyId = null;
    var existingContact = findContact(data);
    if (existingContact) {
      contactId = parseInt(existingContact.ID, 10);
      linkedCompanyId = existingContact.COMPANY_ID ? parseInt(existingContact.COMPANY_ID, 10) : null;
      Logger.log('Contact found: ' + contactId + (linkedCompanyId ? ' (linked Company=' + linkedCompanyId + ')' : ''));
    } else {
      contactId = createContact(data);
      Logger.log('Contact created: ' + contactId);
    }

    // ── 5. Match / Create Company (phone > email > MST > website > title) ──
    var companyId = null;
    var companyFoundByMST = false;
    if (data.companyName || data.taxId || data.companyWeb || linkedCompanyId) {
      var companyResult = findCompany(data, linkedCompanyId);
      if (companyResult.company) {
        companyId = parseInt(companyResult.company.ID, 10);
        companyFoundByMST = (companyResult.method === 'mst');
        Logger.log('Company found (method=' + companyResult.method + '): ' + companyId);
      } else if (data.companyName) {
        companyId = createCompany(data);
        Logger.log('Company created: ' + companyId);
      }
    }

    // ── 6. VietQR → Requisite + Legal Address (skip if Company found by MST) ──
    if (companyId && data.taxId && !companyFoundByMST) {
      try {
        var vietqr = vietqrLookup(data.taxId);
        if (vietqr) {
          var reqResult = createRequisiteWithAddress(companyId, data.taxId, vietqr);
          Logger.log('Requisite: ' + reqResult.requisiteId + ', Address: ' + reqResult.addressOk);
        } else {
          Logger.log('VietQR returned null for MST ' + data.taxId + ' → Requisite skipped');
        }
      } catch (reqErr) {
        logError('requisite', reqErr);
      }
    } else if (companyFoundByMST) {
      Logger.log('Company found by MST → Requisite already exists, skipping creation');
    }

    // ── 7. Link entities ──
    linkEntitiesToLead(leadId, contactId, companyId);
    if (contactId && companyId) {
      linkContactToCompany(contactId, companyId);
    }

    // ── 8. Post survey BBCode to Lead timeline ──
    try {
      var surveyBBCode = buildSurveyBBCode(values, data.fullName, data.companyName, data.timestamp);
      addTimelineComment(leadId, surveyBBCode);
      Logger.log('Timeline comment (BBCode) posted to Lead ' + leadId);
    } catch (commentErr) {
      logError('timeline_comment', commentErr);
    }

    Logger.log('Done. Lead=' + leadId + ' Contact=' + contactId + ' Company=' + companyId);

  } catch (err) {
    logError('onFormSubmit', err);
  }
}

/**
 * Parse row values từ Sheet thành structured data object.
 */
function parseFormData(values) {
  return {
    timestamp:    cleanStr(values[COL.TIMESTAMP]),
    fullName:     cleanStr(values[COL.FULL_NAME]),
    email:        cleanStr(values[COL.EMAIL]),
    phone:        normalizePhone(values[COL.PHONE]),
    facebook:     cleanStr(values[COL.FACEBOOK]),
    post:         cleanStr(values[COL.ROLE]),        // Vai trò = Chức vụ
    source:       cleanStr(values[COL.SOURCE]),
    companyName:  cleanStr(values[COL.COMPANY_NAME]),
    taxId:        cleanStr(values[COL.TAX_ID]),
    companyWeb:   cleanStr(values[COL.COMPANY_WEB])
  };
}

// ─────────────────────────────────────────────────────────────────────
// Setup functions (chạy 1 lần từ GAS editor)
// ─────────────────────────────────────────────────────────────────────

/**
 * Set Script Properties. SỬA giá trị trước khi chạy.
 */
function setupProperties() {
  PropertiesService.getScriptProperties().setProperties({
    'BITRIX_WEBHOOK': 'https://tamgiac.bitrix24.com/rest/1/YOUR_TOKEN_HERE/',  // ← SỬA webhook token
    'DEFAULT_ASSIGNED': '1',
    'FORM_SHEET_ID': '1TlJVGqQD9peFQ94oYMNOucC0jtosHiI0P0m3uUz5L4o',  // ← Google Sheet ID
    'ERROR_LOG_SHEET': ''  // ← (Optional) Sheet ID cho error log
  });
  Logger.log('Script Properties set.');
}

/**
 * Tạo installable trigger gắn vào Google Sheet chứa form responses.
 * Chạy 1 lần từ GAS editor.
 */
function createTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'onFormSubmit') {
      Logger.log('Trigger already exists.');
      return;
    }
  }

  var sheetId = PropertiesService.getScriptProperties().getProperty('FORM_SHEET_ID');
  if (!sheetId) throw new Error('FORM_SHEET_ID not set in Script Properties');

  var ss = SpreadsheetApp.openById(sheetId);
  ScriptApp.newTrigger('onFormSubmit')
    .forSpreadsheet(ss)
    .onFormSubmit()
    .create();

  Logger.log('Trigger created for sheet: ' + sheetId);
}

/**
 * Xóa tất cả triggers.
 */
function deleteAllTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  Logger.log('Deleted ' + triggers.length + ' triggers.');
}

/**
 * Test function: simulate form submit with sample data.
 * Chạy từ GAS editor để test.
 */
function testFormSubmit() {
  // Data thật từ Google Sheet row 1 (Hồ Công Thanh)
  var sampleValues = [
    '08/02/2026 21:35:16',                                         // 0: Timestamp
    'Hồ Công Thanh',                                                // 1: Họ tên
    'gieomamxanhtoancau@gmail.com',                                 // 2: Email
    '0981986397',                                                   // 3: Phone
    'https://www.facebook.com/rungvephoF2C\nhttps://www.facebook.com/gieomamxanhtoancau/', // 4: Facebook
    'Chủ sở hữu',                                                   // 5: Vai trò
    'Được giới thiệu',                                              // 6: Source
    'Cty CP Gieo Mầm Xanh Toàn Cầu',                               // 7: Tên DN
    '3703174686',                                                   // 8: MST
    'https://www.gieomamxanh.org/',                                 // 9: Website cty
    '6 - 50',                                                       // 10: Nhân sự
    'Giáo dục - Đào tạo',                                           // 11: Ngành
    '20',                                                           // 12: Doanh thu
    'Quản lý khách hàng rời rạc, Khó theo dõi hiệu suất nhân sự, Quy trình làm việc thiếu đồng bộ, Phối hợp giữa các phòng ban chưa hiệu quả', // 13: Khó khăn
    'Tự động hóa DN và làm việc trên không gian mạng',             // 14: Vấn đề cấp bách
    'Chưa',                                                         // 15: Tools
    'Đang sữ dụng GG Driver, Zalo',                                 // 16: Hài lòng
    'Vận hành DN chưa đồng bộ, chưa tự động trong báo cáo và bán hàng', // 17: Chưa hài lòng
    'Sữ dụng không gian mạng như Bitrix, bán hàng qua web, trích quỹ trồng rừng và cấp chứng nhận cho khách hàng tự động tải về', // 18: Mong muốn
    'Đã có hiện thực, kinh nghiệm chuyển giao về công nghệ, tự động', // 19: Tiêu chí
    '-- 01. Cộng tác nội bộ (Chat, Video Call với AI tóm tắt nội dung, Task, Project Managenment, Calendar), -- 02. Hồ sơ khách hàng 360 (lead, deal, contact, payment, sau bán hàng, chat, call center, email), -- 03. Hợp nhất kênh truyền thông khách hàng (social chat, email, SMS, ZNS, call center), -- 04. Chuẩn hoá & tối ưu tỉ lệ chuyển đổi quy trình chốt sale & after sale, -- 05. Quản lý thanh toán chuyên sâu (thanh toán tự động & quản lý thanh toán nhiều lần, công nợ), -- 06. Quy trình quản lý và xuất hoá đơn VAT, -- 07. Đo lường tỉ lệ chuyển đổi chiến dịch quảng cáo & các kênh truyền thông, -- 09. Đồng bộ dữ liệu lên Facebook Dataset tối ưu độ chính xác của quảng cáo & ngân sách, -- 12. AI Agent: tự động hoá với cộng tác của AI, -- 13. Văn phòng không giấy: ban hành quyết định nội bộ, tài liệu cần ký xác nhận với khách hàng', // 20: Giải pháp SYNITY
    '(Full hệ thống) Giải pháp quản trị tổng thể doanh nghiệp',   // 21: Nhóm GP
    'Bán hàng, Marketing, CSKH, Vận hành, Nhân sự, Kế toán',       // 22: Bộ phận
    'Chưa có quy trình rõ ràng',                                    // 23: Có SOP
    'Rất sẵn sàng',                                                 // 24: Sẵn sàng
    'Mở rộng quy mô, kiểm soát chi phí, tăng năng suất',           // 25: Kỳ vọng
    'Tự động hóa, hiệu quả trong vận hành',                        // 26: Mục tiêu
    '', '', '', '',                                                  // 27-30: CRM (KH chưa điền)
    '', '', '', '',                                                  // 31-34: Tasks (KH chưa điền)
    ''                                                               // 35: Sales SOP (KH chưa điền)
  ];

  onFormSubmit({ values: sampleValues });
}
