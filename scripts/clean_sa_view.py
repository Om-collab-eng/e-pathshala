import re

with open('views/super_admin_dashboard.ejs', 'r', encoding='utf-8') as f:
    content = f.read()

# Pattern to find <option ...> ... </option>
def clean_option(match):
    opt_open = match.group(1) # <option ...>
    inner = match.group(2)    # content
    opt_close = match.group(3) # </option>
    # Strip any HTML tags from inner
    cleaned_inner = re.sub(r'<[^>]+>', '', inner).strip()
    return f'{opt_open}{cleaned_inner}{opt_close}'

pattern = re.compile(r'(<option\b[^>]*>)(.*?)(</option>)', re.DOTALL)
new_content = pattern.sub(clean_option, content)

# Also fix placeholders
new_content = new_content.replace(
    'placeholder="<span class="erp-icon"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span> Search roles by name, slug or description..."',
    'placeholder="Search roles by name, slug or description..."'
)
new_content = new_content.replace(
    'placeholder="<span class="erp-icon"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span> Search permissions by code, name, description..."',
    'placeholder="Search permissions by code, name, description..."'
)

# Fix .textContent = '<span...'
new_content = new_content.replace(
    "orphanOpt.textContent = `<span class=\"erp-icon\" style=\"color:#D97706;\"><svg viewBox=\"0 0 24 24\"><path d=\"M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z\"/><line x1=\"12\" y1=\"9\" x2=\"12\" y2=\"13\"/><line x1=\"12\" y1=\"17\" x2=\"12.01\" y2=\"17\"/></svg></span> All Orphaned Users (${orphanCount} users from deleted schools)`;",
    "orphanOpt.textContent = `All Orphaned Users (${orphanCount} users from deleted schools)`;"
)
new_content = new_content.replace(
    "noneOpt.textContent = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/></svg></span> Independent / No School (GLOBAL)';",
    "noneOpt.textContent = 'Independent / No School (GLOBAL)';"
)
new_content = new_content.replace(
    "twoFaElem.textContent = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/></svg></span> 2FA Active';",
    "twoFaElem.innerHTML = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/></svg></span> 2FA Active';"
)
new_content = new_content.replace(
    "previewNotice.textContent = '<span class=\"erp-icon\" style=\"color:#DC2626;\"><svg viewBox=\"0 0 24 24\"><line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/></svg></span> No valid rows found in CSV. Please correct the errors above and retry.';",
    "previewNotice.innerHTML = '<span class=\"erp-icon\" style=\"color:#DC2626;\"><svg viewBox=\"0 0 24 24\"><line x1=\"18\" y1=\"6\" x2=\"6\" y2=\"18\"/><line x1=\"6\" y1=\"6\" x2=\"18\" y2=\"18\"/></svg></span> No valid rows found in CSV. Please correct the errors above and retry.';"
)
new_content = new_content.replace(
    "document.getElementById('rbModalTitle').textContent = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/></svg></span> Create Custom Role & Permissions';",
    "document.getElementById('rbModalTitle').innerHTML = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z\"/></svg></span> Create Custom Role & Permissions';"
)
new_content = new_content.replace(
    "document.getElementById('adEditorModalTitle').textContent = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M11 5L6 9H2v6h4l5 4V5z\"/><path d=\"M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07\"/></svg></span> Create Advertisement & Ticker Item';",
    "document.getElementById('adEditorModalTitle').innerHTML = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M11 5L6 9H2v6h4l5 4V5z\"/><path d=\"M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07\"/></svg></span> Create Advertisement & Ticker Item';"
)
new_content = new_content.replace(
    "btn.textContent = '<span class=\"erp-icon\" style=\"color:#16A34A;\"><svg viewBox=\"0 0 24 24\"><polyline points=\"20 6 9 17 4 12\"/></svg></span> Confirm & Import Users';",
    "btn.innerHTML = '<span class=\"erp-icon\" style=\"color:#16A34A;\"><svg viewBox=\"0 0 24 24\"><polyline points=\"20 6 9 17 4 12\"/></svg></span> Confirm & Import Users';"
)
new_content = new_content.replace(
    "btn.textContent = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z\"/><path d=\"M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z\"/></svg></span> Send Reply & Update';",
    "btn.innerHTML = '<span class=\"erp-icon\"><svg viewBox=\"0 0 24 24\"><path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z\"/><path d=\"M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z\"/></svg></span> Send Reply & Update';"
)

with open('views/super_admin_dashboard.ejs', 'w', encoding='utf-8') as f:
    f.write(new_content)

print('views/super_admin_dashboard.ejs cleaned up successfully!')
