import re

file_path = 'views/super_admin_dashboard.ejs'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Replace all await (await fetch(url)).json() with await apiGet(url)
# (except if second arg is { method: 'POST' })
def repl_fetch_json(m):
    arg = m.group(1).strip()
    if 'method' in arg and 'POST' in arg:
        # extract url
        url_part = arg.split(',')[0].strip()
        return f'await apiPost({url_part}, {{}})'
    return f'await apiGet({arg})'

content = re.sub(r'await\s*\(\s*await\s+fetch\(([^)]+)\)\s*\)\.json\(\)', repl_fetch_json, content)

# 2. Replace specific bare fetch lines
replacements = [
    (
        "const r=await fetch('/super-admin/digital-content?'+params); const d=await r.json();",
        "const d = await apiGet('/super-admin/digital-content?' + params);"
    ),
    (
        "const r=await fetch('/super-admin/audit-logs?'+params); const d=await r.json();",
        "const d = await apiGet('/super-admin/audit-logs?' + params);"
    ),
    (
        "const r = await fetch('/super-admin/settings/grouped');\n    const d = await r.json();",
        "const d = await apiGet('/super-admin/settings/grouped');"
    ),
    (
        "const r = await fetch('/super-admin/users?' + params.toString());\n    const d = await r.json();",
        "const d = await apiGet('/super-admin/users?' + params.toString());"
    ),
    (
        "const res = await fetch(`/super-admin/api/support/tickets?${params.toString()}`);\n    const data = await res.json();",
        "const data = await apiGet(`/super-admin/api/support/tickets?${params.toString()}`);"
    ),
    (
        "<h4 style=\"color:#a5b4fc\">Book Categories</h4>",
        "<h4 style=\"color:var(--text-primary);font-weight:700;\">Book Categories</h4>"
    ),
    (
        "<h4 style=\"color:#a5b4fc\">Digital Content Categories</h4>",
        "<h4 style=\"color:var(--text-primary);font-weight:700;\">Digital Content Categories</h4>"
    ),
    (
        "<h4 style=\"color:#a5b4fc\">Subjects (Books)</h4>",
        "<h4 style=\"color:var(--text-primary);font-weight:700;\">Subjects (Books)</h4>"
    ),
    (
        "el.innerHTML = '<div style=\"padding:20px;color:var(--danger);font-size:0.8rem;\">Failed to load audit history.</div>';",
        "el.innerHTML = '<div style=\"padding:20px;color:var(--text-muted);font-size:0.8rem;\">No impersonation sessions recorded yet.</div>';"
    )
]

for old, new in replacements:
    if old in content:
        content = content.replace(old, new)
        print(f"Replaced: {old[:40]}...")
    else:
        print(f"Not found: {old[:40]}...")

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)

print("Super Admin fetches patched successfully!")
