with open('views/admin.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

reps = {
    '<span>⚡</span><span>Action Navigator</span>': '<span class="erp-icon"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span><span>Action Navigator</span>',
    '                              👁\n': '                              <span class="erp-icon" style="color:#2563EB;"><svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></span>\n',
    '                              ✏\n': '                              <span class="erp-icon" style="color:#D97706;"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></span>\n',
    '                              🖨\n': '                              <span class="erp-icon" style="color:#475569;"><svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg></span>\n',
    '<%= a.bill_number %> 📄</a>': '<%= a.bill_number %></a>',
    '🗑️ Delete</button>': '<span class="erp-icon" style="color:#DC2626;margin-right:4px;"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></span>Delete</button>',
    '🎯 Rapid Checkout & Issue Station': '<span class="erp-icon"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></span> Rapid Checkout &amp; Issue Station',
    '                              🗑️\n': '                              <span class="erp-icon" style="color:#DC2626;"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></span>\n',
    '📐 Question Count Formula &amp; Guardrails': 'Question Count Formula &amp; Guardrails',
    '📱 Device Push Preview': 'Device Push Preview',
    '            📸\n': '            <span class="erp-icon"><svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></span>\n',
    '📸 No front snap yet': 'No front snap yet',
    '📄 No back snap yet': 'No back snap yet',
    '📸 Camera Snap': 'Camera Snap',
    '👁️ Preview': 'Preview',
    '🔒 LOCKED': 'LOCKED',
    '🔓 UNLOCKED': 'UNLOCKED',
    '🔄 Retry': 'Retry',
    '🔄 UPDATE': 'UPDATE',
    "icon: '⚙️'": "icon: ''",
    "icon: '🏷️'": "icon: ''",
    '🗑️ Remove Line': 'Remove Line'
}

for k, v in reps.items():
    text = text.replace(k, v)

with open('views/admin.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print('Zero emoji goal in views/admin.ejs executed!')
