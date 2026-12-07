import re

with open('views/student.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

# Replace exact strings
reps = {
    'font-size:1.3rem;">🎫</div>': 'display:flex;align-items:center;justify-content:center;"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><line x1="15" y1="8" x2="17" y2="8"/><line x1="15" y1="12" x2="17" y2="12"/><line x1="7" y1="16" x2="17" y2="16"/></svg></div>',
    'font-size:1.1rem;">🎓</div>': 'display:flex;align-items:center;justify-content:center;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>',
    'font-size:1.1rem;">🏁</div>': 'display:flex;align-items:center;justify-content:center;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg></div>',
    'font-size:1.1rem;">🔥</div>': 'display:flex;align-items:center;justify-content:center;"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg></div>',
    '🎯 Graded (': 'Graded (',
    '🔥 <%= ld.reading_streak || 7 %>': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg> <%= ld.reading_streak || 7 %>',
    '<span class="sp-timeline-icon">📢</span>': '<span class="sp-timeline-icon"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg></span>',
    '<div class="sp-ai-header-mascot">🤖</div>': '<div class="sp-ai-header-mascot"><svg class="erp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="3"/></svg></div>',
    '<div class="sp-ai-avatar">🤖</div>': '<div class="sp-ai-avatar"><svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="3"/></svg></div>',
    '<button type="button" class="sp-filter-btn" id="spFilterBoys" onclick="filterStudentAvatarGrid(\'boy\')">👦 Boys</button>': '<button type="button" class="sp-filter-btn" id="spFilterBoys" onclick="filterStudentAvatarGrid(\'boy\')">Boys</button>',
    '<button type="button" class="sp-filter-btn" id="spFilterGirls" onclick="filterStudentAvatarGrid(\'girl\')">👧 Girls</button>': '<button type="button" class="sp-filter-btn" id="spFilterGirls" onclick="filterStudentAvatarGrid(\'girl\')">Girls</button>',
    '📦': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>',
    '🛡️': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    '🔐': '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    "const icon = d.device_type === 'Mobile' ? '📱' : (d.device_type === 'Tablet' ? '📟' : '💻');": "const icon = d.device_type || 'Desktop';",
    "document.getElementById('quizModalTitle').innerText = '🎯 '": "document.getElementById('quizModalTitle').innerText = ''",
    '<span style="background:rgba(255,255,255,0.15);color:white;margin-bottom:12px;">🏆': '<span style="background:rgba(255,255,255,0.15);color:white;margin-bottom:12px;"><svg class="erp-icon-sm" style="margin-right:4px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34"/><path d="M18 4H6v7a6 6 0 0 0 12 0V4z"/></svg>',
}

for k, v in reps.items():
    text = text.replace(k, v)

with open('views/student.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print("Applied finish_remaining_student.py")
