import re

with open('views/student.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

rep2 = [
    # Exam stats
    ('<div class="std-exam-stat-icon" style="color:#2563EB;">🎓</div>', '<div class="std-exam-stat-icon" style="color:#2563EB;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg></div>'),
    ('<div class="std-exam-stat-icon" style="color:#D97706;">⚡</div>', '<div class="std-exam-stat-icon" style="color:#D97706;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></div>'),
    ('<div class="std-exam-stat-icon" style="color:#7C3AED;">🎯</div>', '<div class="std-exam-stat-icon" style="color:#7C3AED;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></div>'),
    ('<div class="std-exam-stat-icon" style="color:#16A34A;">📈</div>', '<div class="std-exam-stat-icon" style="color:#16A34A;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></div>'),
    ('<span style="font-size:1.1rem;">💡</span>', '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'),
    ('<span style="color:#2563EB;">💻</span>', '<svg class="erp-icon-sm" style="color:#2563EB;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>'),
    ('>🔁 Practise Again<', '><svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>Practise Again<'),
    ('>📄 Last Result<', '><svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/></svg>Last Result<'),
    ('>📄 View Result<', '><svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/></svg>View Result<'),

    # Filters
    ('>🔓 Unlocked<', '><svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>Unlocked<'),
    ('>🔒 Locked<', '><svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>Locked<'),
    
    # Leaderboard ranks
    ("idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : ('#' + (idx + 1))))", "idx === 0 ? '#1' : (idx === 1 ? '#2' : (idx === 2 ? '#3' : ('#' + (idx + 1))))"),
    
    # Knowledge Base
    ('📖 Knowledge Base', '<svg class="erp-icon-sm" style="margin-right:6px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>Knowledge Base'),
    ('👤 Student Profile &amp; ID Settings', '<svg class="erp-icon" style="margin-right:6px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>Student Profile &amp; ID Settings'),
    ('👦 Boys Avatars', 'Boys Avatars'),
    ('👧 Girls Avatars', 'Girls Avatars'),
    
    # Security Tab
    ('<span>🔒</span> Protected by automated session token rotation', '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Protected by automated session token rotation'),
    ('💡 <strong>Tip:</strong> You can enable or disable 2FA', '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg> <strong>Tip:</strong> You can enable or disable 2FA'),
    ('🔄 Refresh History', '<svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>Refresh History'),
    ('🔒 All login attempts are immutably logged', '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> All login attempts are immutably logged'),
    ('badge.textContent = \'🛡️ 2FA Active\';', 'badge.textContent = \'2FA Active\';'),
    ('badge.textContent = \'⚠️ 2FA Disabled\';', 'badge.textContent = \'2FA Disabled\';'),
    
    # Support
    ('📋 My Support Tickets', '<svg class="erp-icon" style="margin-right:6px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>My Support Tickets'),
    ('<div style="font-size: 2.2rem; margin-bottom: 8px;">🎧</div>', '<div style="margin-bottom: 8px;"><svg class="erp-icon-xl" style="width:36px;height:36px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg></div>'),
    
    # Javascript Dynamic Templates
    ("statusPill = `<span class=\"sp-pill green\" style=\"margin-bottom:8px;\">✅ Verified Passing Grade (${q.best_score}%)</span>`;", "statusPill = `<span class=\"sp-pill green\" style=\"margin-bottom:8px;\">Verified Passing Grade (${q.best_score}%)</span>`;"),
    ("statusPill = `<span class=\"sp-pill yellow\" style=\"margin-bottom:8px;\">📝 Completed (No Points Awarded)</span>`;", "statusPill = `<span class=\"sp-pill yellow\" style=\"margin-bottom:8px;\">Completed (No Points Awarded)</span>`;"),
    ("statusPill = `<span class=\"sp-pill indigo\" style=\"margin-bottom:8px;\">🔓 Unlocked (+${q.points_reward || 50} Pts)</span>`;", "statusPill = `<span class=\"sp-pill indigo\" style=\"margin-bottom:8px;\">Unlocked (+${q.points_reward || 50} Pts)</span>`;"),
    ("statusPill = `<span class=\"sp-pill red\" style=\"margin-bottom:8px;\">⛔ Max Attempts Used</span>`;", "statusPill = `<span class=\"sp-pill red\" style=\"margin-bottom:8px;\">Max Attempts Used</span>`;"),
    ("statusPill = `<span class=\"sp-pill red\" style=\"margin-bottom:8px;\">🔒 Points Locked</span>`;", "statusPill = `<span class=\"sp-pill red\" style=\"margin-bottom:8px;\">Points Locked</span>`;"),
    ("label = `🎯 Graded (${a.score})`;", "label = `Graded (${a.score})`;"),
    ("label = '✅ Submitted';", "label = 'Submitted';"),
    ("label = '⚠️ Overdue';", "label = 'Overdue';"),
    ("document.getElementById('assignmentModalTitle').innerText = '📝 Submit: ' + title;", "document.getElementById('assignmentModalTitle').innerText = 'Submit Assignment: ' + title;"),
]

for orig, repl in rep2:
    text = text.replace(orig, repl)

with open('views/student.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print("Applied finish_student_emojis.py")
