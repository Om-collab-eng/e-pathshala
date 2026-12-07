import re

with open('views/admin.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

def svg_span(svg_inner, extra_style=""):
    style_attr = f' style="{extra_style}"' if extra_style else ''
    return f'<span class="erp-icon"{style_attr}><svg viewBox="0 0 24 24">{svg_inner}</svg></span>'

eye_svg = '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
edit_svg = '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>'
printer_svg = '<svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>'
trash_svg = '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
book_svg = '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>'
target_svg = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>'
camera_svg = '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>'
file_svg = '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>'
repeat_svg = '<svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>'
lock_svg = '<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'

reps = [
    # Lines
    ("<button class=\"btn-secondary\" onclick=\"scrollToCommandCenter()\" style=\"display:inline-flex;align-items:center;gap:6px;\">⚡ Action Command Center</button>", f"<button class=\"btn-secondary\" onclick=\"scrollToCommandCenter()\" style=\"display:inline-flex;align-items:center;gap:6px;\">{svg_span('<polygon points=\"13 2 3 14 12 14 11 22 21 10 12 10 13 2\"/>')} Action Command Center</button>"),
    ("title=\"View Details\">👁</a>", f"title=\"View Details\">{svg_span(eye_svg, 'color:#2563EB;')}</a>"),
    ("title=\"Edit Book\">✏</a>", f"title=\"Edit Book\">{svg_span(edit_svg, 'color:#D97706;')}</a>"),
    ("title=\"Print Barcode\">🖨</a>", f"title=\"Print Barcode\">{svg_span(printer_svg, 'color:#475569;')}</a>"),
    ("📄</span> View Invoice</a>", "View Invoice</a>"),
    ("<button onclick=\"deleteAcquisition", "<button title=\"Delete\" onclick=\"deleteAcquisition"),
    (">🗑️</button>", f">{svg_span(trash_svg, 'color:#DC2626;')}</button>"),
    (">🗑</button>", f">{svg_span(trash_svg, 'color:#DC2626;')}</button>"),
    ("<h3 class=\"lp-card-title\" style=\"margin-bottom:16px;white-space:normal;word-break:break-word;overflow-wrap:anywhere;\">🎯 Circulation Action Console</h3>", f"<h3 class=\"lp-card-title\" style=\"margin-bottom:16px;white-space:normal;word-break:break-word;overflow-wrap:anywhere;\">{svg_span(target_svg)} Circulation Action Console</h3>"),
    ("📚 Book Length &amp;", f"{svg_span(book_svg)} Book Length &amp;"),
    ("📐 Question Count Formulas", "Question Count Formulas"),
    ("🏆 Passing Score, Points &amp;", "Passing Score, Points &amp;"),
    ("${isSuccess ? '🔑' : ''}", f"{svg_span(lock_svg)}"),
    ("<div style=\"font-size:0.75rem;font-weight:800;color:#64748B;text-transform:uppercase;margin-bottom:8px;\">📱 Recipient Scope</div>", "<div style=\"font-size:0.75rem;font-weight:800;color:#64748B;text-transform:uppercase;margin-bottom:8px;\">Recipient Scope</div>"),
    ("<div class=\"cr-drawer-avatar\">📸</div>", f"<div class=\"cr-drawer-avatar\">{svg_span(camera_svg)}</div>"),
    ("🔄 <span id=\"cameraFlipLabel\">Flip Cam</span>", f"{svg_span(repeat_svg)} <span id=\"cameraFlipLabel\">Flip Cam</span>"),
    ("<span id=\"txtFrontPlaceholder\" style=\"font-size:0.74rem;color:#64748B;text-align:center;padding:8px;\">📸<br>Front not set</span>", "<span id=\"txtFrontPlaceholder\" style=\"font-size:0.74rem;color:#64748B;text-align:center;padding:8px;\">Front not set</span>"),
    ("<span id=\"txtBackPlaceholder\" style=\"font-size:0.74rem;color:#64748B;text-align:center;padding:8px;\">📄<br>Back not set</span>", "<span id=\"txtBackPlaceholder\" style=\"font-size:0.74rem;color:#64748B;text-align:center;padding:8px;\">Back not set</span>"),
    ("<span style=\"font-size:0.95rem;\">📟</span>", ""),
    ("<span style=\"font-size:1.1rem;\">📷</span>", svg_span(camera_svg)),
    ("onclick=\"useSnapCover()\" style=\"font-size:0.75rem;padding:4px 8px;\">📸 Snap Cover</button>", "onclick=\"useSnapCover()\" style=\"font-size:0.75rem;padding:4px 8px;\">Snap Cover</button>"),
    ("<span style=\"font-size:1.6rem;line-height:1;\">📚</span>", svg_span(book_svg)),
    ("<span style=\"font-size:1rem;\">🤖</span>", ""),
    ("<span style=\"font-size: 1.5rem;\">📄</span>", svg_span(file_svg)),
    ("<span class=\"lp-dock-icon\">📊</span>", f"<span class=\"lp-dock-icon erp-icon\"><svg viewBox=\"0 0 24 24\"><line x1=\"18\" y1=\"20\" x2=\"18\" y2=\"10\"/><line x1=\"12\" y1=\"20\" x2=\"12\" y2=\"4\"/><line x1=\"6\" y1=\"20\" x2=\"6\" y2=\"14\"/></svg></span>"),
    ("<span class=\"lp-dock-icon\">📚</span>", f"<span class=\"lp-dock-icon erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"/><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z\"/></svg></span>"),
    ("<span class=\"lp-dock-icon\">🔄</span>", f"<span class=\"lp-dock-icon erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67\"/></svg></span>"),
    ("<span class=\"lp-dock-icon\">👥</span>", f"<span class=\"lp-dock-icon erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M23 21v-2a4 4 0 0 0-3-3.87\"/><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/></svg></span>"),
    ("<span class=\"lp-dock-icon\">☰</span>", f"<span class=\"lp-dock-icon erp-icon\"><svg viewBox=\"0 0 24 24\"><line x1=\"3\" y1=\"12\" x2=\"21\" y2=\"12\"/><line x1=\"3\" y1=\"6\" x2=\"21\" y2=\"6\"/><line x1=\"3\" y1=\"18\" x2=\"21\" y2=\"18\"/></svg></span>"),
    ("📖 Book:", "Book:"),
    ("📖 <b>", "<b>"),
    ("<div style=\"font-size:1.8rem;\">🎓</div>", svg_span(target_svg)),
    ("➔", "&rarr;"),
    ("btn.innerHTML = alwaysFlippedModel ? '🪞 Mirror: ON' : 'Mirror: OFF';", "btn.innerHTML = alwaysFlippedModel ? 'Mirror: ON' : 'Mirror: OFF';"),
    ("🧹 Debug console cleared.", "Debug console cleared."),
    ("currentFacingMode === 'user' ? '📱 Mobile Front' : '📱 Mobile Back'", "currentFacingMode === 'user' ? 'Mobile Front' : 'Mobile Back'"),
    ("currentFacingMode === 'user' ? '💻 Front Webcam' : '💻 External Cam'", "currentFacingMode === 'user' ? 'Front Webcam' : 'External Cam'"),
    ("btn.textContent = '📸 Camera Scan';", "btn.textContent = 'Camera Scan';"),
    ("btnSnapF.textContent = '🔄 Re-snap';", "btnSnapF.textContent = 'Re-snap';"),
    ("showCameraHudNotification('📸', 'Front Cover Captured!'", "showCameraHudNotification('', 'Front Cover Captured!'"),
    ("btnSnapB.textContent = '🔄 Re-snap';", "btnSnapB.textContent = 'Re-snap';"),
    ("showCameraHudNotification('📄', 'Back Cover Captured!'", "showCameraHudNotification('', 'Back Cover Captured!'"),
    ("🧠 AI reading title, author, edition & ISBN from covers...", "AI reading title, author, edition & ISBN from covers..."),
    ("btn.textContent = '💾 Saving Book & Preparing Barcode...';", "btn.textContent = 'Saving Book & Preparing Barcode...';"),
    ("`<span style=\"font-size:1.2rem;\">📖</span>`", f"`{svg_span(book_svg)}`"),
    ("icon: '⚙'", "icon: ''"),
    ("icon: '🏷'", "icon: ''"),
]

for old, new in reps:
    text = text.replace(old, new)

with open('views/admin.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print('Cleaned last 55 admin emojis successfully!')
