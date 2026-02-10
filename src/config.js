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

  // ── C: Survey → Lead comment (HTML) ──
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
  SALES_SOP:     35   // Quy trình bán hàng đã chuẩn hóa chưa
};

// ─── Survey sections for BBCode comment ──────────────────────────────
// Mỗi section gồm { title, fields: [{ col, label }] }
// Chỉ render field có giá trị (skip empty)

var SURVEY_SECTIONS = [
  {
    title: 'Thông tin doanh nghiệp',
    fields: [
      { col: COL.HEADCOUNT,  label: 'Số lượng nhân sự' },
      { col: COL.INDUSTRY,   label: 'Ngành nghề' },
      { col: COL.REVENUE,    label: 'Doanh thu TB/năm (tỷ)' }
    ]
  },
  {
    title: 'Thực trạng & Khó khăn',
    fields: [
      { col: COL.PAIN_POINTS,   label: 'Khó khăn lớn nhất' },
      { col: COL.URGENT_ISSUE,  label: 'Vấn đề cấp bách 3 tháng tới' },
      { col: COL.CURRENT_TOOLS, label: 'Công cụ/PM đang dùng' },
      { col: COL.TOOL_LIKES,    label: 'Hài lòng nhất' },
      { col: COL.TOOL_DISLIKES, label: 'Chưa hài lòng' }
    ]
  },
  {
    title: 'Nhu cầu & Kỳ vọng',
    fields: [
      { col: COL.IMPROVE_WISH,     label: 'Mong muốn cải thiện' },
      { col: COL.PARTNER_CRITERIA,  label: 'Tiêu chí chọn đối tác CĐS' },
      { col: COL.SYNITY_SOLUTIONS,  label: 'Giải pháp SYNITY quan tâm' },
      { col: COL.SOLUTION_GROUP,    label: 'Nhóm giải pháp' },
      { col: COL.DIGITIZE_DEPTS,    label: 'Bộ phận muốn số hóa' }
    ]
  },
  {
    title: 'Mức độ sẵn sàng',
    fields: [
      { col: COL.HAS_SOP,          label: 'Đã có quy trình chuẩn' },
      { col: COL.CHANGE_READY,     label: 'Sẵn sàng thay đổi' },
      { col: COL.EXPECTED_CHANGE,  label: 'Kỳ vọng thay đổi rõ nhất' },
      { col: COL.DEPLOY_GOAL,      label: 'Mục tiêu triển khai' }
    ]
  },
  {
    title: 'CRM & Sales',
    fields: [
      { col: COL.CRM_CURRENT,  label: 'Quản lý dữ liệu KH hiện tại' },
      { col: COL.CRM_PROBLEMS, label: 'Vấn đề lớn ở khâu nào' },
      { col: COL.SALES_TEAM,   label: 'Đội ngũ sales' },
      { col: COL.CRM_EXPECT,   label: 'Kỳ vọng CRM' },
      { col: COL.SALES_SOP,    label: 'Quy trình bán hàng đã chuẩn hóa' }
    ]
  },
  {
    title: 'Quản lý công việc',
    fields: [
      { col: COL.TASK_CURRENT,  label: 'Giao việc bằng cách nào' },
      { col: COL.TASK_PROBLEMS, label: 'Khó khăn lớn nhất QLCV' },
      { col: COL.MGMT_LEVELS,   label: 'Số cấp quản lý cần theo dõi' },
      { col: COL.TASK_EXPECT,   label: 'Kỳ vọng QLCV' }
    ]
  }
];

// ─── SOURCE_ID mapping ───────────────────────────────────────────────
// Form col 6: "Anh chị biết đến SYNITY từ đâu?" → Bitrix SOURCE_ID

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
