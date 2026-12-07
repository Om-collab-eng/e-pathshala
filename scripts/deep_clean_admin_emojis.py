import re

with open('views/admin.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

# SVG dictionary with standard viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
svgs = {
    'home': '<svg viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    'moon': '<svg viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
    'sun': '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    'book': '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    'book-open': '<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
    'search': '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    'calendar': '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    'zap': '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    'megaphone': '<svg viewBox="0 0 24 24"><path d="m3 11 18-5v12L3 13v-2z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
    'bell': '<svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    'institution': '<svg viewBox="0 0 24 24"><line x1="3" y1="21" x2="21" y2="21"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="12 3 2 10 22 10"/><line x1="6" y1="10" x2="6" y2="21"/><line x1="10" y1="10" x2="10" y2="21"/><line x1="14" y1="10" x2="14" y2="21"/><line x1="18" y1="10" x2="18" y2="21"/></svg>',
    'lightbulb': '<svg viewBox="0 0 24 24"><line x1="9" y1="18" x2="15" y2="18"/><line x1="10" y1="22" x2="14" y2="22"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>',
    'users': '<svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    'user': '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    'repeat': '<svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>',
    'upload': '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>',
    'download': '<svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
    'alert-triangle': '<svg viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    'dollar': '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>',
    'file-text': '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    'camera': '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    'receipt': '<svg viewBox="0 0 24 24"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1z"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="12" y2="15"/></svg>',
    'plus': '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    'tag': '<svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
    'archive': '<svg viewBox="0 0 24 24"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>',
    'clipboard': '<svg viewBox="0 0 24 24"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>',
    'printer': '<svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
    'scissors': '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>',
    'folders': '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    'graduate': '<svg viewBox="0 0 24 24"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 2 2 3 6 3s6-1 6-3v-5"/></svg>',
    'briefcase': '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
    'badge-id': '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><line x1="15" y1="8" x2="17" y2="8"/><line x1="15" y1="12" x2="17" y2="12"/><path d="M7 16a3 3 0 0 1 4 0"/></svg>',
    'check': '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    'package': '<svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
    'edit': '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    'building': '<svg viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><line x1="9" y1="22" x2="9" y2="2"/><line x1="15" y1="22" x2="15" y2="2"/><line x1="4" y1="12" x2="20" y2="12"/></svg>',
    'laptop': '<svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    'globe': '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    'video': '<svg viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>',
    'trending-up': '<svg viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>',
    'settings': '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    'bar-chart': '<svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
    'headset': '<svg viewBox="0 0 24 24"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>',
    'clock': '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    'alert-circle': '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    'award': '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>',
    'cart': '<svg viewBox="0 0 24 24"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
}

def erp_icon(name, extra_class=''):
    cls = f"erp-icon {extra_class}".strip()
    return f'<span class="{cls}">{svgs[name]}</span>'

# Batch replacements
replacements = [
    # Topbar & Brand
    ('🏠 <span>Home</span>', f'{erp_icon("home", "erp-icon-sm")} <span>Home</span>'),
    ('<span id="lpThemeIcon">🌙</span>', f'<span id="lpThemeIcon">{erp_icon("moon", "erp-icon-sm")}</span>'),
    ('<div class="lp-brand-icon">📚</div>', f'<div class="lp-brand-icon">{erp_icon("book")}</div>'),
    ('<span>📅</span><span>2026-27</span>', f'{erp_icon("calendar", "erp-icon-sm")}<span>2026-27</span>'),
    ('<span>⚡</span><span class="lp-action-text"> Action Hub</span>', f'{erp_icon("zap", "erp-icon-sm")}<span class="lp-action-text"> Action Hub</span>'),
    ('📢 Announcement', f'{erp_icon("megaphone", "erp-icon-sm")} Announcement'),
    ('<span class="lp-hero-pill" style="margin-bottom:0;">🏛️ Institutional Library Management</span>', f'<span class="lp-hero-pill" style="margin-bottom:0;">{erp_icon("institution", "erp-icon-sm")} Institutional Library Management</span>'),
    ('<span>💡</span> Thought of the Moment', f'{erp_icon("lightbulb", "erp-icon-sm")} Thought of the Moment'),
    ('📚 Daily Literary Inspiration', f'{erp_icon("book", "erp-icon-sm")} Daily Literary Inspiration'),
    
    # Stat cards
    ('<div class="lp-stat-icon-wrap blue">📚</div>', f'<div class="lp-stat-icon-wrap blue">{erp_icon("book")}</div>'),
    ('👥 <%= stats.total_students %> Students', f'{erp_icon("users", "erp-icon-sm")} <%= stats.total_students %> Students'),
    ('<div class="lp-stat-icon-wrap indigo">👥</div>', f'<div class="lp-stat-icon-wrap indigo">{erp_icon("users")}</div>'),
    ('🔄 <%= stats.total_returned %> Total Returned', f'{erp_icon("repeat", "erp-icon-sm")} <%= stats.total_returned %> Total Returned'),
    ('<div class="lp-stat-icon-wrap blue">🔄</div>', f'<div class="lp-stat-icon-wrap blue">{erp_icon("repeat")}</div>'),
    ('⚡ Waiting Queue', f'{erp_icon("zap", "erp-icon-sm")} Waiting Queue'),
    ('<div class="lp-stat-icon-wrap warning">📖</div>', f'<div class="lp-stat-icon-wrap warning">{erp_icon("book-open")}</div>'),
    
    # Action Hub Category Badges
    ('<div class="erp-category-badge" style="background:#EFF6FF;color:#2563EB;">📤</div>', f'<div class="erp-category-badge" style="background:#EFF6FF;color:#2563EB;">{erp_icon("upload")}</div>'),
    ('<div class="erp-category-badge" style="background:#F0FDF4;color:#16A34A;">📚</div>', f'<div class="erp-category-badge" style="background:#F0FDF4;color:#16A34A;">{erp_icon("book")}</div>'),
    ('<div class="erp-category-badge" style="background:#FAF5FF;color:#7C3AED;">👥</div>', f'<div class="erp-category-badge" style="background:#FAF5FF;color:#7C3AED;">{erp_icon("users")}</div>'),
    ('<div class="erp-category-badge" style="background:#FFFBEB;color:#D97706;">📦</div>', f'<div class="erp-category-badge" style="background:#FFFBEB;color:#D97706;">{erp_icon("package")}</div>'),
    ('<div class="erp-category-badge" style="background:#F0F9FF;color:#0284C7;">💻</div>', f'<div class="erp-category-badge" style="background:#F0F9FF;color:#0284C7;">{erp_icon("laptop")}</div>'),
    ('<div class="erp-category-badge" style="background:#F1F5F9;color:#475569;">⚙️</div>', f'<div class="erp-category-badge" style="background:#F1F5F9;color:#475569;">{erp_icon("settings")}</div>'),

    # Action Hub Tiles
    ('<div class="erp-tile-icon-wrap" style="color:#2563EB;">📤</div>', f'<div class="erp-tile-icon-wrap" style="color:#2563EB;">{erp_icon("upload")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#16A34A;">📥</div>', f'<div class="erp-tile-icon-wrap" style="color:#16A34A;">{erp_icon("download")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0284C7;">🔄</div>', f'<div class="erp-tile-icon-wrap" style="color:#0284C7;">{erp_icon("repeat")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#DC2626;">⚠️</div>', f'<div class="erp-tile-icon-wrap" style="color:#DC2626;">{erp_icon("alert-triangle")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#D97706;">💰</div>', f'<div class="erp-tile-icon-wrap" style="color:#D97706;">{erp_icon("dollar")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#8B5CF6;">📑</div>', f'<div class="erp-tile-icon-wrap" style="color:#8B5CF6;">{erp_icon("file-text")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#059669;">📷</div>', f'<div class="erp-tile-icon-wrap" style="color:#059669;">{erp_icon("camera")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#475569;">🧾</div>', f'<div class="erp-tile-icon-wrap" style="color:#475569;">{erp_icon("receipt")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#16A34A;">➕</div>', f'<div class="erp-tile-icon-wrap" style="color:#16A34A;">{erp_icon("plus")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0284C7;">📖</div>', f'<div class="erp-tile-icon-wrap" style="color:#0284C7;">{erp_icon("book-open")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#7C3AED;">🏷️</div>', f'<div class="erp-tile-icon-wrap" style="color:#7C3AED;">{erp_icon("tag")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#D97706;">🗄️</div>', f'<div class="erp-tile-icon-wrap" style="color:#D97706;">{erp_icon("archive")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#2563EB;">📋</div>', f'<div class="erp-tile-icon-wrap" style="color:#2563EB;">{erp_icon("clipboard")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#475569;">🖨️</div>', f'<div class="erp-tile-icon-wrap" style="color:#475569;">{erp_icon("printer")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#DC2626;">✂️</div>', f'<div class="erp-tile-icon-wrap" style="color:#DC2626;">{erp_icon("scissors")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0D9488;">🗂️</div>', f'<div class="erp-tile-icon-wrap" style="color:#0D9488;">{erp_icon("folders")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#7C3AED;">👤</div>', f'<div class="erp-tile-icon-wrap" style="color:#7C3AED;">{erp_icon("user")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#2563EB;">🎓</div>', f'<div class="erp-tile-icon-wrap" style="color:#2563EB;">{erp_icon("graduate")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0284C7;">👔</div>', f'<div class="erp-tile-icon-wrap" style="color:#0284C7;">{erp_icon("briefcase")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#059669;">🪪</div>', f'<div class="erp-tile-icon-wrap" style="color:#059669;">{erp_icon("badge-id")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#D97706;">📥</div>', f'<div class="erp-tile-icon-wrap" style="color:#D97706;">{erp_icon("download")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#475569;">📤</div>', f'<div class="erp-tile-icon-wrap" style="color:#475569;">{erp_icon("upload")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#4F46E5;">📊</div>', f'<div class="erp-tile-icon-wrap" style="color:#4F46E5;">{erp_icon("bar-chart")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#16A34A;">✅</div>', f'<div class="erp-tile-icon-wrap" style="color:#16A34A;">{erp_icon("check")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#D97706;">📝</div>', f'<div class="erp-tile-icon-wrap" style="color:#D97706;">{erp_icon("edit")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#2563EB;">🏢</div>', f'<div class="erp-tile-icon-wrap" style="color:#2563EB;">{erp_icon("building")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#16A34A;">🧾</div>', f'<div class="erp-tile-icon-wrap" style="color:#16A34A;">{erp_icon("receipt")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#7C3AED;">📒</div>', f'<div class="erp-tile-icon-wrap" style="color:#7C3AED;">{erp_icon("book")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0284C7;">💵</div>', f'<div class="erp-tile-icon-wrap" style="color:#0284C7;">{erp_icon("dollar")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#475569;">📦</div>', f'<div class="erp-tile-icon-wrap" style="color:#475569;">{erp_icon("package")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0284C7;">🌐</div>', f'<div class="erp-tile-icon-wrap" style="color:#0284C7;">{erp_icon("globe")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#2563EB;">🖥️</div>', f'<div class="erp-tile-icon-wrap" style="color:#2563EB;">{erp_icon("laptop")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#DC2626;">🎥</div>', f'<div class="erp-tile-icon-wrap" style="color:#DC2626;">{erp_icon("video")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#7C3AED;">📈</div>', f'<div class="erp-tile-icon-wrap" style="color:#7C3AED;">{erp_icon("trending-up")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#0284C7;">🏫</div>', f'<div class="erp-tile-icon-wrap" style="color:#0284C7;">{erp_icon("building")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#7C3AED;">📢</div>', f'<div class="erp-tile-icon-wrap" style="color:#7C3AED;">{erp_icon("megaphone")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#16A34A;">📊</div>', f'<div class="erp-tile-icon-wrap" style="color:#16A34A;">{erp_icon("bar-chart")}</div>'),
    ('<div class="erp-tile-icon-wrap" style="color:#EA580C;">🎧</div>', f'<div class="erp-tile-icon-wrap" style="color:#EA580C;">{erp_icon("headset")}</div>'),

    # Headings and Cards
    ('<h3 class="lp-card-title">🕒 Recent Circulation Activity</h3>', f'<h3 class="lp-card-title">{erp_icon("clock")} Recent Circulation Activity</h3>'),
    ('<h3 class="lp-card-title">🚨 Needs Attention</h3>', f'<h3 class="lp-card-title">{erp_icon("alert-circle")} Needs Attention</h3>'),
    ('<span style="font-size:2rem;">🎉</span>', f'{erp_icon("award", "erp-icon-xl")}'),
    ('📚 Books Catalog', f'{erp_icon("book", "erp-icon-sm")} Books Catalog'),
    ('📦 Inventory & Copies', f'{erp_icon("package", "erp-icon-sm")} Inventory & Copies'),
    ('🛒 Acquisitions & Vendors', f'{erp_icon("cart", "erp-icon-sm")} Acquisitions & Vendors'),
    ('<option value="all">🏷️ All Barcodes</option>', '<option value="all">All Barcodes</option>'),
    ('<option value="assigned">✅ Assigned to a Copy</option>', '<option value="assigned">Assigned to a Copy</option>'),
    ('<option value="unassigned">⏳ Free / Unassigned</option>', '<option value="unassigned">Free / Unassigned</option>'),
]

for old, new in replacements:
    text = text.replace(old, new)

with open('views/admin.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print('Deep clean admin emoji script finished successfully!')
