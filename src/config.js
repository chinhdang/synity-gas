/**
 * SYNITY — Google Form → Bitrix24 Lead
 * Field mapping & default values
 *
 * Google Sheet: https://docs.google.com/spreadsheets/d/1TlJVGqQD9peFQ94oYMNOucC0jtosHiI0P0m3uUz5L4o/
 * CẬP NHẬT FORM_COLUMNS khi Google Form thay đổi cấu trúc.
 */

// ─── Google Form column indices (0-based) ───────────────────────────
// Nhóm A: Thông tin người liên hệ → Contact
// Nhóm B: Thông tin doanh nghiệp → Company + Requisite
// Nhóm C: Khảo sát → Lead timeline comment (HTML)

var COL = {
  // ── A: Contact info ──
  TIMESTAMP:     0,   // Dấu thời gian
  FULL_NAME:     1,   // Họ tên
  EMAIL:         2,   // Email
  PHONE:         3,   // Phone
  FACEBOOK:      4,   // Facebook cá nhân
  ROLE:          5,   // Vai trò (= POST/Chức vụ)

  // ── B: Company info ──
  SOURCE:        6,   // Anh chị biết đến SYNITY từ đâu?
  COMPANY_NAME:  7,   // Tên doanh nghiệp
  TAX_ID:        8,   // Mã số thuế doanh nghiệp
  COMPANY_WEB:   9,   // Website (hoặc Facebook) công ty

  // ── C: Survey → Lead comment (BBCode) ──
  HEADCOUNT:     10,  // Số lượng nhân sự
  INDUSTRY:      11,  // Ngành nghề
  REVENUE:       12,  // Doanh thu trung bình năm (tỷ/năm)
  PAIN_POINTS:   13,  // Khó khăn lớn nhất trong vận hành
  URGENT_ISSUE:  14,  // Vấn đề cấp bách nhất 3 tháng tới
  CURRENT_TOOLS: 15,  // Công cụ/phần mềm đang dùng
  TOOL_LIKES:    16,  // Hài lòng nhất với công cụ hiện tại
  TOOL_DISLIKES: 17,  // Chưa hài lòng / hạn chế
  IMPROVE_WISH:  18,  // Mong muốn cải thiện rõ rệt nhất
  PARTNER_CRITERIA: 19, // Tiêu chí chọn đơn vị đồng hành
  SYNITY_SOLUTIONS: 20, // Giải pháp SYNITY quan tâm
  SOLUTION_GROUP: 21, // Nhóm giải pháp quan tâm
  DIGITIZE_DEPTS: 22, // Bộ phận muốn số hóa
  HAS_SOP:       23,  // Đã có quy trình vận hành chuẩn chưa
  CHANGE_READY:  24,  // Mức độ sẵn sàng thay đổi
  EXPECTED_CHANGE: 25, // Kỳ vọng thay đổi rõ nhất
  DEPLOY_GOAL:   26,  // Mục tiêu lớn nhất khi triển khai
  CRM_CURRENT:   27,  // Quản lý dữ liệu KH bằng cách nào
  CRM_PROBLEMS:  28,  // Vấn đề lớn ở khâu nào
  SALES_TEAM:    29,  // Đội ngũ sales bao nhiêu người
  CRM_EXPECT:    30,  // Kỳ vọng lớn nhất khi triển khai CRM
  TASK_CURRENT:  31,  // Giao việc bằng cách nào
  TASK_PROBLEMS: 32,  // Khó khăn lớn nhất quản lý công việc
  MGMT_LEVELS:   33,  // Bao nhiêu cấp quản lý cần theo dõi
  TASK_EXPECT:   34,  // Kỳ vọng lớn nhất khi áp dụng QLCV
  SALES_SOP:     35,  // Quy trình bán hàng đã chuẩn hóa chưa

  // ── D: Thêm sau (Google Sheet tự thêm cột cuối) ──
  HONORIFIC:     36   // Danh xưng (Anh/Chị) — cột AK trong Sheet
};

// ─── Survey fields for BBCode comment (flat table, full question text) ──
// Format bắt chước y hệt pinned comment trên Deal 1938.
// Mỗi field: { col, label } — label = nguyên câu hỏi từ Google Form header.
// Chỉ render field có giá trị (skip empty).

var SURVEY_FIELDS = [
  { col: COL.TAX_ID,           label: 'Mã số thuế doanh nghiệp' },
  { col: COL.COMPANY_WEB,      label: 'Website (hoặc Facebook) công ty' },
  { col: COL.HEADCOUNT,        label: 'Số lượng nhân sự' },
  { col: COL.INDUSTRY,         label: 'Ngành nghề' },
  { col: COL.REVENUE,          label: 'Doanh thu trung bình năm (tỷ/năm)' },
  { col: COL.PAIN_POINTS,      label: 'Những khó khăn lớn nhất anh chị đang gặp phải trong quá trình vận hành doanh nghiệp là gì?' },
  { col: COL.URGENT_ISSUE,     label: 'Nếu chỉ chọn một vấn đề cấp bách nhất cần giải quyết trong 3 tháng tới, đó là gì?' },
  { col: COL.CURRENT_TOOLS,    label: 'Doanh nghiệp đang sử dụng những công cụ/phần mềm nào? (CRM, giao việc, kế toán, CSKH, Marketing…)' },
  { col: COL.TOOL_LIKES,       label: 'Điều anh chị hài lòng nhất với các công cụ hiện tại?' },
  { col: COL.TOOL_DISLIKES,    label: 'Điều anh chị chưa hài lòng hoặc cảm thấy còn hạn chế?' },
  { col: COL.IMPROVE_WISH,     label: 'Anh chị mong muốn hệ thống mới giúp cải thiện điều gì rõ rệt nhất?' },
  { col: COL.PARTNER_CRITERIA, label: 'Những tiêu chí quan trọng nhất của anh chị khi lựa chọn đơn vị đồng hành chuyển đổi số doanh nghiệp?' },
  { col: COL.SYNITY_SOLUTIONS, label: 'Anh chị quan tâm đến các giải pháp nào của SYNITY?' },
  { col: COL.SOLUTION_GROUP,   label: 'Hiện tại anh chị quan tâm đến nhóm giải pháp nào?' },
  { col: COL.DIGITIZE_DEPTS,   label: 'Anh chị mong muốn số hóa những bộ phận nào?' },
  { col: COL.HAS_SOP,          label: 'Hiện doanh nghiệp đã có quy trình vận hành chuẩn hay chưa?' },
  { col: COL.CHANGE_READY,     label: 'Mức độ sẵn sàng thay đổi của đội ngũ nhân sự' },
  { col: COL.EXPECTED_CHANGE,  label: 'Nếu hệ thống vận hành trơn tru, anh chị kỳ vọng doanh nghiệp sẽ thay đổi rõ nhất ở điểm nào?' },
  { col: COL.DEPLOY_GOAL,      label: 'Mục tiêu lớn nhất khi triển khai hệ thống tổng thể là gì?' },
  { col: COL.CRM_CURRENT,      label: 'Hiện tại dữ liệu khách hàng đang được quản lý bằng cách nào?' },
  { col: COL.CRM_PROBLEMS,     label: 'Doanh nghiệp đang gặp vấn đề lớn ở những khâu nào?' },
  { col: COL.SALES_TEAM,       label: 'Đội ngũ sales hiện có bao nhiêu người?' },
  { col: COL.CRM_EXPECT,       label: 'Kỳ vọng lớn nhất khi triển khai CRM là gì?' },
  { col: COL.TASK_CURRENT,     label: 'Hiện tại doanh nghiệp đang giao việc bằng cách nào?' },
  { col: COL.TASK_PROBLEMS,    label: 'Khó khăn lớn nhất trong quản lý công việc hiện nay là gì?' },
  { col: COL.MGMT_LEVELS,      label: 'Doanh nghiệp có bao nhiêu cấp quản lý cần theo dõi tiến độ công việc?' },
  { col: COL.TASK_EXPECT,      label: 'Kỳ vọng lớn nhất khi áp dụng hệ thống quản lý công việc là gì?' },
  { col: COL.SALES_SOP,        label: 'Quy trình bán hàng hiện tại của doanh nghiệp đã được chuẩn hóa chưa?' }
];

// ─── HONORIFIC mapping ──────────────────────────────────────────────
// Form col 2: "Danh xưng" → Bitrix HONORIFIC (STATUS_ID)

var HONORIFIC_MAP = {
  'Anh': 'HNR_VN_ANH',
  'Chị': 'HNR_VN_CHI'
};

// ─── SOURCE_ID mapping ───────────────────────────────────────────────
// Form col 7: "Anh chị biết đến SYNITY từ đâu?" → Bitrix SOURCE_ID

var SOURCE_MAP = {
  'Được giới thiệu':  'RECOMMENDATION',
  'Facebook':          '3',    // Facebook (Bitrix default ID)
  'Website':           'WEB',
  'Google':            'WEB',
  'Quảng cáo':        'ADVERTISING',
  'Sự kiện':          'TRADE_SHOW'
};
var SOURCE_DEFAULT = 'OTHER';

// ─── Bitrix24 defaults ──────────────────────────────────────────────

var LEAD_DEFAULTS = {
  STATUS_ID: 'IN_PROCESS',    // Stage: Submitted Form (SOP Bước 02)
  OPENED: 'Y',
  CURRENCY_ID: 'VND'
};

var CONTACT_DEFAULTS = {
  SOURCE_ID: 'WEB',
  OPENED: 'Y',
  TYPE_ID: 'CLIENT',
  UF_CRM_CONTACT_LIFECYCLE_STAGE: '48'  // SQL — Sales Qualified Lead
};

var COMPANY_DEFAULTS = {
  COMPANY_TYPE: 'CUSTOMER',
  OPENED: 'Y'
};

// ─── Requisite settings ─────────────────────────────────────────────

var REQUISITE_DEFAULTS = {
  PRESET_ID: 4,          // "SYNITY - Doanh nghiệp VN"
  ENTITY_TYPE_ID: 4,     // Company
  ACTIVE: 'Y',
  ADDRESS_ONLY: 'N'
};

var ADDRESS_LEGAL_TYPE_ID = 6;  // Legal address (GPKD)
var ADDRESS_ENTITY_TYPE_ID = 8; // Requisite (parent of Address)

// ─── VietQR API ─────────────────────────────────────────────────────

var VIETQR_API_URL = 'https://api.vietqr.io/v2/business/';

// ─── Channel notification ───────────────────────────────────────────
// Gửi tin nhắn vào Bitrix Channel khi KH submit form.
// DIALOG_ID: "chatXXX" — ID của Channel/Group Chat nhận thông báo.

var NOTIFY_CHANNEL_ID = 'chat2732';
var BITRIX_PORTAL_URL = 'https://tamgiac.bitrix24.com';
