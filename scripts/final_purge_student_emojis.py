import re

with open('views/student.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

rep3 = [
    ('<div style="width:40px;height:40px;border-radius:10px;background:#EDE9FE;color:#7C3AED;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:1.3rem;">🎫</div>',
     '<div style="width:40px;height:40px;border-radius:10px;background:#EDE9FE;color:#7C3AED;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><line x1="15" y1="8" x2="17" y2="8"/><line x1="15" y1="12" x2="17" y2="12"/><line x1="7" y1="16" x2="17" y2="16"/></svg></div>'),
    ('<div style="width:34px;height:34px;border-radius:8px;background:#EFF6FF;color:#2563EB;display:flex;align-items:center;justify-content:center;flex-shrink:0;">🎓</div>',
     '<div style="width:34px;height:34px;border-radius:8px;background:#EFF6FF;color:#2563EB;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>'),
    ('<div style="width:34px;height:34px;border-radius:8px;background:#F0FDF4;color:#16A34A;display:flex;align-items:center;justify-content:center;flex-shrink:0;">🏁</div>',
     '<div style="width:34px;height:34px;border-radius:8px;background:#F0FDF4;color:#16A34A;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg></div>'),
    ('<div style="width:34px;height:34px;border-radius:8px;background:#FEF3C7;color:#D97706;display:flex;align-items:center;justify-content:center;flex-shrink:0;">🔥</div>',
     '<div style="width:34px;height:34px;border-radius:8px;background:#FEF3C7;color:#D97706;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg></div>'),
    ('<div style="font-size:2.5rem;margin-bottom:12px;">📚</div>',
     '<div style="margin-bottom:12px;"><svg class="erp-icon-xl" style="width:40px;height:40px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>'),
    ('<span style="font-size:2.5rem;display:block;margin-bottom:8px;">📝</span>',
     '<div style="margin-bottom:8px;"><svg class="erp-icon-xl" style="width:40px;height:40px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></div>'),
    ('<span style="font-size:3rem;display:block;margin-bottom:8px;">🎓</span>',
     '<div style="margin-bottom:8px;"><svg class="erp-icon-xl" style="width:48px;height:48px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg></div>'),
    ('<div style="font-size:2rem;"><%= ach.icon || \'🏅\' %></div>',
     '<div style="font-size:1.5rem;color:#D97706;display:inline-flex;align-items:center;justify-content:center;"><svg class="erp-icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></div>'),
    ('<span style="font-size:0.78rem;color:#64748B;">🕒 3 months ago</span>',
     '<span style="font-size:0.78rem;color:#64748B;display:inline-flex;align-items:center;gap:4px;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> 3 months ago</span>'),
    ('<span style="font-size:0.78rem;color:#64748B;">🕒 5 months ago</span>',
     '<span style="font-size:0.78rem;color:#64748B;display:inline-flex;align-items:center;gap:4px;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> 5 months ago</span>'),
    ('<span style="font-size:0.78rem;color:#64748B;">🕒 Verified Circular</span>',
     '<span style="font-size:0.78rem;color:#64748B;display:inline-flex;align-items:center;gap:4px;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg> Verified Circular</span>'),
    ('<strong style="display: block; color: #0F172A; margin-bottom: 4px;">🕒 Campus Physical Library Desk</strong>',
     '<strong style="display: flex; align-items: center; gap: 6px; color: #0F172A; margin-bottom: 4px;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Campus Physical Library Desk</strong>'),
    ('<h3 id="quizModalTitle" style="margin:0;font-size:1.15rem;font-weight:800;">🎯 Subject Quiz Assessment</h3>',
     '<h3 id="quizModalTitle" style="margin:0;font-size:1.15rem;font-weight:800;display:inline-flex;align-items:center;gap:6px;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>Subject Quiz Assessment</h3>'),
    ('<span style="font-size:1.4rem;">📚</span>',
     '<svg class="erp-icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>'),
    ('<span style="font-size:1.4rem;">🏆</span>',
     '<svg class="erp-icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34"/><path d="M18 4H6v7a6 6 0 0 0 12 0V4z"/></svg>'),
    ('<span style="font-size:1.4rem;">🔥</span>',
     '<svg class="erp-icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>'),
    ('<span style="font-size:2.5rem;display:block;margin-bottom:8px;">${isOffline ? \'📚\' : \'📱\'}</span>',
     '<div style="margin-bottom:8px;"><svg class="erp-icon-xl" style="width:40px;height:40px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>'),
    ('⏱️ ${q.time_limit || 20} Mins · 🏆 Pass: <b>${q.passing_percentage || 80}%</b> · 🔄 ${q.attempts_allowed || 3} Max Attempts',
     '${q.time_limit || 20} Mins · Pass: <b>${q.passing_percentage || 80}%</b> · ${q.attempts_allowed || 3} Max Attempts'),
    ('<span style="font-size: 2.5rem; display: block; margin-bottom: 8px;">📝</span>',
     '<div style="margin-bottom:8px;"><svg class="erp-icon-xl" style="width:40px;height:40px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></div>'),
    ('<div style="font-size:2.4rem;margin-bottom:12px;">📚</div>',
     '<div style="margin-bottom:12px;"><svg class="erp-icon-xl" style="width:40px;height:40px;color:#94A3B8;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>'),
    ('<div style="width:28px;height:28px;border-radius:8px;background:#4361EE;color:white;display:flex;align-items:center;justify-content:center;flex-shrink:0;">🤖</div>',
     '<div style="width:28px;height:28px;border-radius:8px;background:#4361EE;color:white;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="3"/></svg></div>'),
    ("let icon = '💡';", "let icon = '';"),
    ("icon = '💡';", "icon = '';"),
    ("icon = '📢';", "icon = '';"),
    ("icon = '🎥';", "icon = '';"),
]

for orig, repl in rep3:
    text = text.replace(orig, repl)

with open('views/student.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print("Applied final_purge_student_emojis.py")
