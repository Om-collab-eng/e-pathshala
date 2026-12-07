import re

with open('views/student.ejs', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Add .erp-icon CSS if not already present
erp_css = """
    /* Enterprise Non-AI ERP Vector Icon System */
    .erp-icon {
      width: 18px;
      height: 18px;
      display: inline-block;
      vertical-align: middle;
      flex-shrink: 0;
      stroke: currentColor;
    }
    .erp-icon-sm { width: 14px; height: 14px; display: inline-block; vertical-align: middle; flex-shrink: 0; }
    .erp-icon-lg { width: 22px; height: 22px; display: inline-block; vertical-align: middle; flex-shrink: 0; }
    .erp-icon-xl { width: 28px; height: 28px; display: inline-block; vertical-align: middle; flex-shrink: 0; }
    .std-live-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #EF4444;
      display: inline-block;
      margin-right: 5px;
      vertical-align: middle;
    }
"""

if '.erp-icon {' not in content:
    content = content.replace('/* ── Student Dashboard Responsive Layouts ── */', erp_css + '\n    /* ── Student Dashboard Responsive Layouts ── */')

# 2. Reusable SVG definitions
ICONS = {
    'dashboard': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
    'profile': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    'library': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    'refresh': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
    'elibrary': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
    'exams': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    'studio': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>',
    'saved': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    'badges': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34"/><path d="M18 4H6v7a6 6 0 0 0 12 0V4z"/></svg>',
    'notice': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    'support': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
    'search': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    'menu': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    'ai': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="3"/></svg>',
    'streak': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>',
    'pass': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><line x1="15" y1="8" x2="17" y2="8"/><line x1="15" y1="12" x2="17" y2="12"/><line x1="7" y1="16" x2="17" y2="16"/></svg>',
    'bell': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    'clock': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    'calendar': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    'fees': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>',
    'bolt': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    'doc': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    'quiz': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>',
    'mail': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
    'users': '<svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>',
    'check': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>',
    'warn': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
}

# 3. Direct string replacements for high-frequency patterns
replacements = [
    # Brand and sidebar
    ('<div class="sp-brand-icon">📚</div>', f'<div class="sp-brand-icon">{ICONS["library"]}</div>'),
    ('<span>🔍</span>\n        <input type="text" id="studentMenuSearch"', f'<span>{ICONS["search"]}</span>\n        <input type="text" id="studentMenuSearch"'),
    ('<span class="sp-nav-icon">📊</span>', f'<span class="sp-nav-icon">{ICONS["dashboard"]}</span>'),
    ('<span class="sp-nav-icon">👤</span>', f'<span class="sp-nav-icon">{ICONS["profile"]}</span>'),
    ('<span class="sp-nav-icon">📚</span>', f'<span class="sp-nav-icon">{ICONS["library"]}</span>'),
    ('<span class="sp-nav-icon">🔄</span>', f'<span class="sp-nav-icon">{ICONS["refresh"]}</span>'),
    ('<span class="sp-nav-icon">📖</span>', f'<span class="sp-nav-icon">{ICONS["elibrary"]}</span>'),
    ('<span class="sp-nav-icon">💻</span>', f'<span class="sp-nav-icon">{ICONS["exams"]}</span>'),
    ('<span class="sp-nav-icon">🎥</span>', f'<span class="sp-nav-icon">{ICONS["studio"]}</span>'),
    ('<span class="sp-nav-badge" style="background:#FEE2E2;color:#B91C1C;animation:pulse 1.5s infinite;">🔴 Live</span>', '<span class="sp-nav-badge" style="background:#FEE2E2;color:#B91C1C;"><span class="std-live-dot"></span> Live</span>'),
    ('<span class="sp-nav-icon">🔖</span>', f'<span class="sp-nav-icon">{ICONS["saved"]}</span>'),
    ('<span class="sp-nav-icon">🏆</span>', f'<span class="sp-nav-icon">{ICONS["badges"]}</span>'),
    ('<span class="sp-nav-icon">📢</span>', f'<span class="sp-nav-icon">{ICONS["notice"]}</span>'),
    ('<span class="sp-nav-icon">🎧</span>', f'<span class="sp-nav-icon">{ICONS["support"]}</span>'),
    
    # Topbar
    ('<button class="sp-mobile-toggle" onclick="toggleStudentSidebar()">☰</button>', f'<button class="sp-mobile-toggle" onclick="toggleStudentSidebar()">{ICONS["menu"]}</button>'),
    ('<span class="sp-search-icon">🔍</span>', f'<span class="sp-search-icon">{ICONS["search"]}</span>'),
    ('<button class="sp-top-btn sp-ai-top-btn" onclick="switchStudentModule(\'ai\')" title="AI Study Assistant" aria-label="AI Study Assistant">\n            🤖\n          </button>', f'<button class="sp-top-btn sp-ai-top-btn" onclick="switchStudentModule(\'ai\')" title="AI Study Assistant" aria-label="AI Study Assistant">\n            {ICONS["ai"]}\n          </button>'),
    ('🔥 <strong><%= stats.readingStreak %></strong><span class="sp-streak-label"> Day Streak</span>', f'{ICONS["streak"]} <strong><%= stats.readingStreak %></strong><span class="sp-streak-label"> Day Streak</span>'),
    ('<button class="sp-top-btn" onclick="openDigitalPassModal()" title="View Digital Library Pass">\n            🪪\n          </button>', f'<button class="sp-top-btn" onclick="openDigitalPassModal()" title="View Digital Library Pass">\n            {ICONS["pass"]}\n          </button>'),
    ('🔔\n            <span class="sp-notif-count"', f'{ICONS["bell"]}\n            <span class="sp-notif-count"'),

    # Profile & Notices
    ('<span class="std-profile-meta-label">🪪 Admission No.</span>', f'<span class="std-profile-meta-label">{ICONS["pass"]} Admission No.</span>'),
    ('<span class="std-profile-meta-label">🎂 Date of Birth</span>', f'<span class="std-profile-meta-label">{ICONS["calendar"]} Date of Birth</span>'),
    ('<span>📢</span>\n                  <span>Notice Board</span>', f'<span>{ICONS["notice"]}</span>\n                  <span>Notice Board</span>'),
    ('🕒 Published on', f'{ICONS["clock"]} Published on'),
    ('🕒 Published recently', f'{ICONS["clock"]} Published recently'),

    # KPI & Quick Actions
    ('<div class="std-kpi-icon-wrap">🧾</div>', f'<div class="std-kpi-icon-wrap">{ICONS["fees"]}</div>'),
    ('<div class="std-kpi-icon-wrap">📅</div>', f'<div class="std-kpi-icon-wrap">{ICONS["calendar"]}</div>'),
    ('<span>⚡</span>\n                  <span>Quick Actions</span>', f'<span>{ICONS["bolt"]}</span>\n                  <span>Quick Actions</span>'),
    ('<span style="font-size:1.3rem;">💵</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Pay Dues</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["fees"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Pay Fees</span>'),
    ('<span style="font-size:1.3rem;">📅</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Attendance</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["calendar"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Attendance</span>'),
    ('<span style="font-size:1.3rem;">🎓</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Exam Report</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["badges"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Exam Report</span>'),
    ('<span style="font-size:1.3rem;">📁</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Documents</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["doc"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Documents</span>'),
    ('<span style="font-size:1.3rem;">📚</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Borrow Book</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["library"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Borrow Book</span>'),
    ('<span style="font-size:1.3rem;">📝</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Quizzes</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["quiz"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Quizzes</span>'),
    ('<span style="font-size:1.3rem;">✉️</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Support Desk</span>', f'<span style="display:inline-flex;align-items:center;justify-content:center;height:24px;">{ICONS["mail"]}</span>\n                    <span style="font-size:0.75rem;font-weight:700;">Support Desk</span>'),
    ('<span>📅</span>\n                    <span>Student Activity Calendar</span>', f'<span>{ICONS["calendar"]}</span>\n                    <span>Student Activity Calendar</span>'),
    
    # Bottom Dock
    ('<span class="sp-dock-icon">🏠</span>', f'<span class="sp-dock-icon">{ICONS["dashboard"]}</span>'),
    ('<span class="sp-dock-icon">📚</span>', f'<span class="sp-dock-icon">{ICONS["library"]}</span>'),
    ('<span class="sp-dock-icon">🔄</span>', f'<span class="sp-dock-icon">{ICONS["refresh"]}</span>'),
    ('<span class="sp-dock-icon">📖</span>', f'<span class="sp-dock-icon">{ICONS["elibrary"]}</span>'),
    ('<span class="sp-dock-icon">☰</span>', f'<span class="sp-dock-icon">{ICONS["menu"]}</span>')
]

for orig, repl in replacements:
    content = content.replace(orig, repl)

# 4. Add Ward Selector in student.ejs sidebar under PORTAL NAVIGATION
ward_code = """
        <% if (typeof isParentPortal !== 'undefined' && isParentPortal) { %>
        <li style="margin: 4px 0 8px 0;">
          <div style="background:#EEF2FF;border:1.5px solid #C7D2FE;border-radius:10px;padding:8px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              """ + ICONS["users"] + """
              <div style="font-size:0.76rem;font-weight:800;color:#3730A3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                Viewing: <%= student.name %>
              </div>
            </div>
            <% if (typeof linkedChildren !== 'undefined' && linkedChildren.length > 1) { %>
              <select onchange="window.location.href='?child_id=' + this.value" style="font-size:0.72rem;background:#FFFFFF;border:1px solid #A5B4FC;border-radius:6px;padding:3px 6px;font-weight:700;color:#4338CA;cursor:pointer;">
                <% linkedChildren.forEach(c => { %>
                  <option value="<%= c.id %>" <%= String(c.id) === String(student.id) ? 'selected' : '' %>><%= c.name %> (<%= c.class || 'Student' %>)</option>
                <% }) %>
              </select>
            <% } %>
          </div>
        </li>
        <% } %>
"""

if 'Viewing: <%= student.name %>' not in content:
    content = content.replace('<div class="sp-nav-section-title">PORTAL NAVIGATION</div>', '<div class="sp-nav-section-title">PORTAL NAVIGATION</div>' + ward_code)

# 5. Add Ward Pill in Topbar
ward_topbar = """
          <% if (typeof isParentPortal !== 'undefined' && isParentPortal) { %>
            <div style="background:#EEF2FF;border:1px solid #C7D2FE;border-radius:20px;padding:4px 12px;font-size:0.75rem;font-weight:800;color:#4338CA;display:inline-flex;align-items:center;gap:6px;margin-right:8px;">
              """ + ICONS["users"] + """
              <span>Viewing: <strong><%= student.name %></strong> (<%= student.class || 'Student' %>)</span>
            </div>
          <% } %>
"""

if 'Viewing: <strong><%= student.name %>' not in content:
    content = content.replace('<div class="sp-topbar-right">', '<div class="sp-topbar-right">' + ward_topbar)

with open('views/student.ejs', 'w', encoding='utf-8') as f:
    f.write(content)

print("Cleaned emojis and injected ward selector in views/student.ejs successfully.")
