/**
 * SYNITY — Google Form → Bitrix24 Lead
 * Utility functions
 */

// ─── Phone normalization ─────────────────────────────────────────────

/**
 * Chuẩn hóa SĐT về dạng +84xxxxxxxxx (Bitrix BẮT BUỘC +84).
 *
 * @param {string} raw — SĐT thô từ form
 * @returns {string|null} — SĐT dạng +84xxxxxxxxx, hoặc null nếu invalid
 */
function normalizePhone(raw) {
  if (!raw) return null;

  // Bỏ mọi ký tự không phải số hoặc dấu +
  var cleaned = String(raw).replace(/[^\d+]/g, '');

  // +84xxxxxxxxx → giữ nguyên
  if (/^\+84\d{9,10}$/.test(cleaned)) {
    return cleaned;
  }

  // 0xxxxxxxxx (10 số) → +84xxxxxxxxx
  if (/^0\d{9}$/.test(cleaned)) {
    return '+84' + cleaned.substring(1);
  }

  // 84xxxxxxxxx (11 số, bắt đầu 84) → +84xxxxxxxxx
  if (/^84\d{9}$/.test(cleaned)) {
    return '+' + cleaned;
  }

  // 9 số thuần (không có prefix) → +84xxxxxxxxx
  if (/^\d{9}$/.test(cleaned)) {
    return '+84' + cleaned;
  }

  return null;
}

/**
 * Lấy 9 chữ số cuối (không prefix) để match trong Bitrix.
 * Bitrix PHONE filter dùng substring match → tìm cả 0xxx lẫn +84xxx.
 *
 * @param {string} phone — SĐT đã chuẩn hóa (+84xxxxxxxxx)
 * @returns {string} — 9 chữ số cuối
 */
function matchPhone(phone) {
  if (!phone) return '';
  return phone.replace(/^\+?84/, '').replace(/^0/, '');
}

// ─── Name splitting ──────────────────────────────────────────────────

/**
 * Tách họ tên tiếng Việt.
 * Quy tắc VN: từ đầu tiên = Họ (LAST_NAME), phần còn lại = Tên (NAME).
 * "Nguyễn Văn An" → { LAST_NAME: "Nguyễn", NAME: "Văn An" }
 *
 * @param {string} fullName
 * @returns {{ LAST_NAME: string, NAME: string }}
 */
function splitName(fullName) {
  if (!fullName) return { LAST_NAME: '', NAME: '' };

  var trimmed = String(fullName).trim().replace(/\s+/g, ' ');
  var parts = trimmed.split(' ');

  if (parts.length === 1) {
    return { LAST_NAME: '', NAME: parts[0] };
  }

  return {
    LAST_NAME: parts[0],
    NAME: parts.slice(1).join(' ')
  };
}

// ─── String helpers ──────────────────────────────────────────────────

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

// ─── SOURCE_ID resolver ──────────────────────────────────────────────

/**
 * Map form answer "Anh chị biết đến SYNITY từ đâu?" → Bitrix SOURCE_ID.
 */
function resolveSourceId(raw) {
  if (!raw) return SOURCE_DEFAULT;
  var val = cleanStr(raw);
  // Check exact match first
  if (SOURCE_MAP[val]) return SOURCE_MAP[val];
  // Check partial match (case-insensitive)
  var lower = val.toLowerCase();
  for (var key in SOURCE_MAP) {
    if (lower.indexOf(key.toLowerCase()) !== -1) return SOURCE_MAP[key];
  }
  return SOURCE_DEFAULT;
}

// ─── VietQR address parser ───────────────────────────────────────────

/**
 * Tách địa chỉ VietQR thành các field theo VN mapping.
 * SOP: ADDRESS_1 = Số nhà + Đường
 *      REGION = Phường/Xã, Quận/Huyện
 *      PROVINCE = Tỉnh/TP
 *      CITY = bỏ trống (VN không dùng)
 *      COUNTRY = "Việt Nam"
 *
 * @param {string} raw — Địa chỉ đầy đủ từ VietQR API
 * @returns {{ ADDRESS_1, ADDRESS_2, REGION, PROVINCE, CITY, COUNTRY }}
 */
function parseVietQRAddress(raw) {
  var result = {
    ADDRESS_1: '',
    ADDRESS_2: '',
    REGION: '',
    PROVINCE: '',
    CITY: '',
    COUNTRY: 'Việt Nam'
  };

  if (!raw) return result;

  // Split by comma and trim
  var parts = raw.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
  if (parts.length === 0) return result;

  // Province patterns (last segment)
  var provincePatterns = [
    /^(TP\.?\s*|Thành phố\s*)/i,
    /^(Tỉnh\s*)/i
  ];

  // Ward/District patterns
  var wardDistrictPattern = /^(Phường|Xã|Thị trấn|Quận|Huyện|Thị xã|Thành phố)\s/i;

  var province = '';
  var regionParts = [];
  var streetParts = [];

  // Process from end to start
  for (var i = parts.length - 1; i >= 0; i--) {
    var p = parts[i];

    // Province = last segment matching TP/Tỉnh/Thành phố, or literal last segment
    if (!province && i === parts.length - 1) {
      // Normalize: "TP Hồ Chí Minh" → "Thành phố Hồ Chí Minh"
      // "TP. HCM" → "Thành phố Hồ Chí Minh"
      province = normalizeProvince(p);
      continue;
    }

    // Ward/District segments → REGION
    if (wardDistrictPattern.test(p)) {
      regionParts.unshift(p);
      continue;
    }

    // Everything else → street address
    streetParts.unshift(p);
  }

  result.PROVINCE = province;
  result.REGION = regionParts.join(', ');
  result.ADDRESS_1 = streetParts.join(', ');

  return result;
}

/**
 * Normalize tên Tỉnh/TP.
 * "TP Hồ Chí Minh" → "Thành phố Hồ Chí Minh"
 * "TP. HCM" → "Thành phố Hồ Chí Minh"
 * "TP Hà Nội" → "Thành phố Hà Nội"
 */
function normalizeProvince(raw) {
  if (!raw) return '';
  var s = raw.trim();

  // Common abbreviations
  var map = {
    'tp. hcm': 'Thành phố Hồ Chí Minh',
    'tp hcm': 'Thành phố Hồ Chí Minh',
    'tp.hcm': 'Thành phố Hồ Chí Minh',
    'hcm': 'Thành phố Hồ Chí Minh',
    'hồ chí minh': 'Thành phố Hồ Chí Minh',
    'tp. hồ chí minh': 'Thành phố Hồ Chí Minh',
    'tp hồ chí minh': 'Thành phố Hồ Chí Minh',
    'hà nội': 'Thành phố Hà Nội',
    'tp. hà nội': 'Thành phố Hà Nội',
    'tp hà nội': 'Thành phố Hà Nội',
    'đà nẵng': 'Thành phố Đà Nẵng',
    'tp. đà nẵng': 'Thành phố Đà Nẵng',
    'tp đà nẵng': 'Thành phố Đà Nẵng',
    'hải phòng': 'Thành phố Hải Phòng',
    'cần thơ': 'Thành phố Cần Thơ'
  };

  var lower = s.toLowerCase();
  if (map[lower]) return map[lower];

  // "TP xxx" → "Thành phố xxx"
  if (/^tp\.?\s+/i.test(s)) {
    return 'Thành phố ' + s.replace(/^tp\.?\s+/i, '');
  }

  // Already starts with "Thành phố" or "Tỉnh" → keep
  if (/^(Thành phố|Tỉnh)\s/i.test(s)) return s;

  // Otherwise return as-is
  return s;
}

// ─── BBCode comment builder ──────────────────────────────────────────

/**
 * Tạo BBCode formatted TABLE comment từ survey data cho Bitrix timeline.
 * Bitrix timeline comment hỗ trợ BBCode: [TABLE], [TR], [TH], [TD], [B], [COLOR], [I].
 *
 * @param {string[]} values — Row values từ Google Sheet
 * @param {string} fullName — Họ tên KH
 * @param {string} companyName — Tên doanh nghiệp
 * @param {string} timestamp — Dấu thời gian
 * @returns {string} — BBCode string
 */
function buildSurveyBBCode(values, fullName, companyName, timestamp) {
  var bb = '';

  // ── Title ──
  bb += '[B]📋 KẾT QUẢ KHẢO SÁT NHU CẦU[/B]\n';
  bb += '[I]' + (fullName || '') + ' — ' + (companyName || '') + '[/I]\n';
  bb += '[I]Ngày: ' + (timestamp || '') + '[/I]\n\n';

  // ── Table ──
  bb += '[TABLE]';

  // Header row
  bb += '[TR]';
  bb += '[TH][COLOR=#0055aa]Nội dung khảo sát[/COLOR][/TH]';
  bb += '[TH][COLOR=#0055aa]Câu trả lời [COLOR=#FFFFFF]..........................................................................[/COLOR][/COLOR][/TH]';
  bb += '[/TR]';

  for (var s = 0; s < SURVEY_SECTIONS.length; s++) {
    var section = SURVEY_SECTIONS[s];

    // Check if section has any non-empty field
    var hasContent = false;
    for (var f = 0; f < section.fields.length; f++) {
      if (cleanStr(values[section.fields[f].col] || '')) { hasContent = true; break; }
    }
    if (!hasContent) continue;

    // Section header row
    bb += '[TR][TD][B][COLOR=#0055aa]▸ ' + section.title + '[/COLOR][/B][/TD][TD][/TD][/TR]';

    for (var f = 0; f < section.fields.length; f++) {
      var field = section.fields[f];
      var val = cleanStr(values[field.col] || '');
      if (!val) continue;

      // Style cho value
      var vStart = '';
      var vEnd = '';

      // Special: "Giải pháp SYNITY quan tâm" → red bold + line breaks
      if (field.col === COL.SYNITY_SOLUTIONS) {
        val = val.replace(/, -- /g, '\n\n');
        vStart = '[B][COLOR=#ff0000]';
        vEnd = '[/COLOR][/B]';
      }

      // Data row
      bb += '[TR]';
      bb += '[TD][B][COLOR=#555555]' + field.label + '[/COLOR][/B][/TD]';
      bb += '[TD]' + vStart + val + vEnd + '[/TD]';
      bb += '[/TR]';

      // Separator row
      bb += '[TR]';
      bb += '[TD][COLOR=#cccccc]- - - - - - - - - - - - -[/COLOR][/TD]';
      bb += '[TD][COLOR=#cccccc]- - - - - - - - - - - - - - - - - - - - - - - - - - - - - -[/COLOR][/TD]';
      bb += '[/TR]';
    }
  }

  // Nguồn row
  var sourceVal = cleanStr(values[COL.SOURCE] || '');
  if (sourceVal) {
    bb += '[TR]';
    bb += '[TD][B][COLOR=#555555]Nguồn[/COLOR][/B][/TD]';
    bb += '[TD]' + sourceVal + '[/TD]';
    bb += '[/TR]';
  }

  bb += '[/TABLE]';

  return bb;
}
