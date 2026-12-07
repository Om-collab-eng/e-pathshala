import re

with open('views/admin.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

# Helper for inline SVG replacement
def svg_span(svg_inner, extra_style=""):
    style_attr = f' style="{extra_style}"' if extra_style else ''
    return f'<span class="erp-icon"{style_attr}><svg viewBox="0 0 24 24">{svg_inner}</svg></span>'

check_svg = '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>'
book_svg = '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>'
book_open_svg = '<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>'
eye_svg = '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
edit_svg = '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>'
trash_svg = '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
printer_svg = '<svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>'
package_svg = '<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>'
zap_svg = '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>'
camera_svg = '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>'
phone_svg = '<svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>'
alert_svg = '<svg viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
lock_svg = '<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
file_svg = '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'
target_svg = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>'
calendar_svg = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>'
megaphone_svg = '<svg viewBox="0 0 24 24"><path d="m3 11 18-5v12L3 13v-2z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>'
rocket_svg = '<svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>'
save_svg = '<svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>'

specific_reps = [
    # Table rows and action icons
    ("<span><%= t.return_date ? '✅' : '📖' %></span>", f"<span><%= t.return_date ? '{svg_span(check_svg)}' : '{svg_span(book_svg)}' %></span>"),
    ("<span style=\"font-size:1.3rem;\"><%= t.return_date ? '✅' : '📖' %></span>", f"<span><%= t.return_date ? '{svg_span(check_svg)}' : '{svg_span(book_svg)}' %></span>"),
    ("<span style=\"font-size:1.1rem;\">📖</span>", svg_span(book_svg)),
    (">👁<", f">{svg_span(eye_svg, 'color:#2563EB;')}<"),
    (">✏<", f">{svg_span(edit_svg, 'color:#D97706;')}<"),
    (">🖨<", f">{svg_span(printer_svg, 'color:#475569;')}<"),
    ("📦 Physical Copies", f"{svg_span(package_svg)} Physical Copies"),
    ("<span>📦</span> Physical Copies", f"{svg_span(package_svg)} Physical Copies"),
    ("<div class=\"lp-stat-icon-wrap blue\">📦</div>", f"<div class=\"lp-stat-icon-wrap blue\">{svg_span(package_svg)}</div>"),
    ("<div class=\"lp-stat-icon-wrap indigo\">🔄</div>", f"<div class=\"lp-stat-icon-wrap indigo\"><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67\"/></svg></div>"),
    ("<div class=\"lp-stat-icon-wrap indigo\">🎓</div>", f"<div class=\"lp-stat-icon-wrap indigo\"><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M22 10v6M2 10l10-5 10 5-10 5z\"/><path d=\"M6 12v5c0 2 2 3 6 3s6-1 6-3v-5\"/></svg></div>"),
    ("<div class=\"lp-stat-icon-wrap warning\">👥</div>", f"<div class=\"lp-stat-icon-wrap warning\"><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M23 21v-2a4 4 0 0 0-3-3.87\"/><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/></svg></div>"),
    ("<span>📞 <%= item.student_phone %></span>", f"<span>{svg_span(phone_svg)} <%= item.student_phone %></span>"),
    ("<span>📞 ${escapeHtml(s.phone)}</span>", f"<span>{svg_span(phone_svg)} ${{escapeHtml(s.phone)}}</span>"),
    ("<span>📞 ${escapeHtml(g.phone)}</span>", f"<span>{svg_span(phone_svg)} ${{escapeHtml(g.phone)}}</span>"),
    ("<span>🎯</span> Student Quiz Management", f"{svg_span(target_svg)} Student Quiz Management"),
    (">🗑️<", f">{svg_span(trash_svg, 'color:#DC2626;')}<"),
    ("<span class=\"lp-ticket-date\">📅 <%= renderDate(t.created_at) %></span>", f"<span class=\"lp-ticket-date\">{svg_span(calendar_svg)} <%= renderDate(t.created_at) %></span>"),
    ("<span style=\"font-size:1.3rem;\">⚡</span>", svg_span(zap_svg)),
    ("📢 Library Timings Extended", "Library Timings Extended"),
    ("<span>🚀</span> Publish &amp; Deliver", f"{svg_span(rocket_svg)} Publish &amp; Deliver"),
    ("<div id=\"smartHudIcon\" style=\"font-size:1.4rem;flex-shrink:0;\">📸</div>", f"<div id=\"smartHudIcon\" style=\"flex-shrink:0;\">{svg_span(camera_svg)}</div>"),
    ("<div style=\"font-size:2.2rem;margin-bottom:8px;\">📷</div>", f"<div style=\"margin-bottom:8px;\">{svg_span(camera_svg, 'width:36px;height:36px;')}</div>"),
    ("<span style=\"font-size:1.4rem;\">🖨️</span>", svg_span(printer_svg)),
    ("<span style=\"font-size:1.2rem;\">📦</span>", svg_span(package_svg)),
    ("<span id=\"bcdBookCoverEmpty\" style=\"font-size:1.2rem;\">📖</span>", f"<span id=\"bcdBookCoverEmpty\">{svg_span(book_svg)}</span>"),
    ("<span style=\"font-size:1.2rem;\">⚙️</span>", f"<span>{svg_span(package_svg)}</span>"),
    ("<span style=\"font-size:1.3rem;\">🛡️</span>", f"<span>{svg_span(lock_svg)}</span>"),
    ("<span style=\"font-size:1.6rem;line-height:1;\">🛡️</span>", f"<span>{svg_span(lock_svg)}</span>"),
    ("<span>📥</span> Member CSV Import", f"{svg_span(package_svg)} Member CSV Import"),
    ("<span>📄</span> Download CSV Template", f"{svg_span(file_svg)} Download CSV Template"),
    ("<span>📄</span> Download Error Report CSV", f"{svg_span(file_svg)} Download Error Report CSV"),
    ("<span>🔍</span> Validate & Preview →", f"{svg_span(eye_svg)} Validate & Preview →"),
    ("<span>📥</span> <span>Return Book</span>", f"{svg_span(book_svg)} <span>Return Book</span>"),
    ("<span>✏️</span> Edit Member Information", f"{svg_span(edit_svg)} Edit Member Information"),
    ("<span>✏️</span> Edit Profile", f"{svg_span(edit_svg)} Edit Profile"),
    ("<span style=\"font-size:1.8rem;\">🎓</span>", svg_span(target_svg)),
    ("📖 Currently Borrowed Books", f"{svg_span(book_svg)} Currently Borrowed Books"),
    ("📜 Reading & Loan History", f"{svg_span(file_svg)} Reading & Loan History"),
    ("🔒 All limits, overdue fines, and quota barriers", f"{svg_span(lock_svg)} All limits, overdue fines, and quota barriers"),
    ("💾 Save Rules", f"{svg_span(save_svg)} Save Rules"),
    ("📚 Physical loans + Digital e-books", f"{svg_span(book_svg)} Physical loans + Digital e-books"),
    ("🎯 Assessments & Scores", f"{svg_span(target_svg)} Assessments & Scores"),
    ("🎓 Ongoing Enrollments", f"{svg_span(target_svg)} Ongoing Enrollments"),
    ("👥 Engaged Learners", f"{svg_span(package_svg)} Engaged Learners"),
    ("<span>✏️</span>", svg_span(edit_svg)),
    ("✏️", ""),
    ("📸 Camera Snapshots", "Camera Snapshots"),
    ("📖 ' + b.title", "' + b.title"),
    ("✍️ ' + b.author", "' + b.author"),
    ("🔢 ISBN: ' + b.isbn", "ISBN: ' + b.isbn"),
    ("🏢 ' + b.publisher", "' + b.publisher"),
    ("⚠️ Quota Reached", "Quota Reached"),
    ("⚠️ Max Quota Reached", "Max Quota Reached"),
    ("⚠️ Outstanding Fines", "Outstanding Fines"),
    ("⚠️ 0 Stock", "0 Stock"),
    ("⚠️ Out of Stock", "Out of Stock"),
    ("⚠️ Missing Details", "Missing Details"),
    ("✅ Check-in Successful!", "Check-in Successful!"),
    ("❌", ""),
    ("⚠️", ""),
    ("✅", ""),
    ("🎉", ""),
    ("📋", ""),
    ("🚀", ""),
    ("💡", ""),
    ("🌙", ""),
    ("☀️", ""),
    ("🔔", ""),
    ("📢", ""),
    ("🏛️", ""),
]

for old, new in specific_reps:
    text = text.replace(old, new)

with open('views/admin.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print('Finish admin emoji replacement executed!')
