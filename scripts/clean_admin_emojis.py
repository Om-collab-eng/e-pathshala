import re

with open('views/admin.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

# 1. Sidebar & Nav item replacements
sidebar_replacements = [
    ('<span class="lp-nav-icon">📊</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>'),
    ('<span class="lp-nav-icon">⚡</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span>'),
    ('<span class="lp-nav-icon">🔄</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg></span>'),
    ('<span class="lp-nav-icon">📖</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg></span>'),
    ('<span class="lp-nav-icon">👥</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>'),
    ('<span class="lp-nav-icon">🎓</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 2 3 6 3s6-1 6-3v-5"/></svg></span>'),
    ('<span class="lp-nav-icon">📚</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span>'),
    ('<span class="lp-nav-icon">🌐</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg></span>'),
    ('<span class="lp-nav-icon">🎥</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg></span>'),
    ('<span class="lp-nav-icon">📈</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg></span>'),
    ('<span class="lp-nav-icon">⚙️</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></span>'),
    ('<span class="lp-nav-icon">🎧</span>', '<span class="lp-nav-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg></span>'),
    ('<span class="lp-search-icon">🔍</span>', '<span class="lp-search-icon erp-icon"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>'),
]

for old, new in sidebar_replacements:
    text = text.replace(old, new)

# 2. Tab Bar button replacements
tab_replacements = [
    ('>📤 Issue Book<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg></span>Issue Book<'),
    ('>📥 Return Book<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg></span>Return Book<'),
    ('>⚡ Rapid Desk<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span>Rapid Desk<'),
    ('>⚠️ Overdue &amp; Fines', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></span>Overdue &amp; Fines'),
    ('>📋 All Active Issues', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg></span>All Active Issues'),
    ('>📚 Physical Inventory<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span>Physical Inventory<'),
    ('>🏷️ Barcode Batches<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg></span>Barcode Batches<'),
    ('>🛒 Acquisitions &amp; Vendors<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg></span>Acquisitions &amp; Vendors<'),
    ('>⚙️ Lending &amp; Policy Rules<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></span>Lending &amp; Policy Rules<'),
    ('>🎯 AI Quiz Verification Rules<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></span>AI Quiz Verification Rules<'),
    ('>👤 Profile &amp; ID Avatar<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>Profile &amp; ID Avatar<'),
    ('>🔒 Audit Trail', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>Audit Trail'),
    ('>🎧 Support Tickets', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg></span>Support Tickets'),
    ('>✉️ Submit Ticket<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg></span>Submit Ticket<'),
    ('>📜 Policies &amp; Rules<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span>Policies &amp; Rules<'),
    ('>🏷️ Barcode &amp; Hardware Setup<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg></span>Barcode &amp; Hardware Setup<'),
    ('>⌨️ Keyboard Shortcuts<', '><span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2" ry="2"/><line x1="6" y1="8" x2="6.01" y2="8"/><line x1="10" y1="8" x2="10.01" y2="8"/><line x1="14" y1="8" x2="14.01" y2="8"/><line x1="18" y1="8" x2="18.01" y2="8"/><line x1="8" y1="16" x2="16" y2="16"/></svg></span>Keyboard Shortcuts<'),
]

for old, new in tab_replacements:
    text = text.replace(old, new)

# 3. Action Buttons & Common UI Replacements
btn_replacements = [
    ('💾 Save Profile &amp; Avatar', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg></span>Save Profile &amp; Avatar'),
    ('💾 Save Lending Rules', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg></span>Save Lending Rules'),
    ('💾 Save Quiz Configuration', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg></span>Save Quiz Configuration'),
    ('🚀 Submit Platform Ticket', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></span>Submit Platform Ticket'),
    ('📷 Upload Photo', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></span>Upload Photo'),
    ('📸 Take Photo', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></span>Take Photo'),
    ('🔄 Refresh History', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg></span>Refresh History'),
    ('🔄 Sync Devices', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg></span>Sync Devices'),
    ('🔄 Refresh Active Devices', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg></span>Refresh Active Devices'),
    ('🖨️ Print Batch Labels', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg></span>Print Batch Labels'),
    ('🖨️ Print Label', '<span class="erp-icon" style="margin-right:4px;"><svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg></span>Print Label'),
    ('🖨️ Print Sheet', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg></span>Print Sheet'),
    ('🏷️ Avery Sheet Printing Standards', '<span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg></span>Avery Sheet Printing Standards'),
    ('🔍 Handheld Scanners &amp; Thermal Slip Printers', '<span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>Handheld Scanners &amp; Thermal Slip Printers'),
    ('<span>⬇️</span> Export Administrative Data (JSON)', '<span class="erp-icon" style="margin-right:5px;"><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span>Export Administrative Data (JSON)'),
    ('👦 Boys (18)', 'Boys (18)'),
    ('👧 Girls (18)', 'Girls (18)'),
    ('🎨 Choose Tone / Background:', '<span class="erp-icon" style="margin-right:4px;"><svg viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.563-2.512 5.563-5.563C22 6.5 17.5 2 12 2z"/></svg></span>Choose Tone / Background:'),
    ('🛡️ LIBRIKA STAFF PASS', '<span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>LIBRIKA STAFF PASS'),
    ('👤 Staff Profile &amp; Avatar Customizer', '<span class="erp-icon" style="margin-right:6px;"><svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>Staff Profile &amp; Avatar Customizer'),
    ('<span style="font-size:1.4rem;">🛡️</span>', '<span class="erp-icon-lg" style="color:#60A5FA;"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>'),
    ('📦\n                  </div>\n                  <div>\n                    <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Administrative Data Portability</h3>', '<span class="erp-icon-lg" style="color:#4361EE;"><svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg></span>\n                  </div>\n                  <div>\n                    <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Administrative Data Portability</h3>'),
    ('🛡️\n                    </div>\n                    <div>\n                      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Active Staff Sessions</h3>', '<span class="erp-icon-lg" style="color:#059669;"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>\n                    </div>\n                    <div>\n                      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Active Staff Sessions</h3>'),
    ('🛡️\n                    </div>\n                    <div>\n                      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Two-Factor Authentication (2FA)</h3>', '<span class="erp-icon-lg" style="color:#4361EE;"><svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>\n                    </div>\n                    <div>\n                      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Two-Factor Authentication (2FA)</h3>'),
    ('🔐\n                    </div>\n                    <div>\n                      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Real Staff Login History</h3>', '<span class="erp-icon-lg" style="color:#16A34A;"><svg viewBox="0 0 24 24"><path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg></span>\n                    </div>\n                    <div>\n                      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0F172A; margin: 0;">Real Staff Login History</h3>'),
    ('<span style="font-size: 1.2rem;">💻</span>', '<span class="erp-icon" style="color:#475569;"><svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg></span>'),
    ('<span>🔒</span> Session tokens isolated', '<span class="erp-icon" style="color:#94A3B8;margin-right:4px;"><svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>Session tokens isolated'),
    ('🛡️ <strong>Security Policy:</strong>', '<span class="erp-icon" style="color:#4361EE;margin-right:4px;"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span><strong>Security Policy:</strong>'),
    ('🔒 Immutable login attempts', '<span class="erp-icon" style="color:#94A3B8;margin-right:4px;"><svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>Immutable login attempts'),
]

for old, new in btn_replacements:
    text = text.replace(old, new)

# 4. Mobile Bottom Dock replacements
dock_replacements = [
    ('<div class="lp-dock-icon">📊</div>', '<div class="lp-dock-icon erp-icon"><svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></div>'),
    ('<div class="lp-dock-icon">🔄</div>', '<div class="lp-dock-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg></div>'),
    ('<div class="lp-dock-icon">⚡</div>', '<div class="lp-dock-icon erp-icon"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></div>'),
    ('<div class="lp-dock-icon">📚</div>', '<div class="lp-dock-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>'),
    ('<div class="lp-dock-icon">👥</div>', '<div class="lp-dock-icon erp-icon"><svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div>'),
]

for old, new in dock_replacements:
    text = text.replace(old, new)

with open('views/admin.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print('Base admin emoji cleanup complete!')
