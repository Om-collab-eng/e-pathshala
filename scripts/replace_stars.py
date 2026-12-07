with open('views/admin.ejs', 'r', encoding='utf-8') as f:
    text = f.read()

star_svg = '<span class="erp-icon" style="color:#F59E0B;margin-right:5px;"><svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span>'

text = text.replace('⭐ Student Reviews &amp; Moderation', star_svg + 'Student Reviews &amp; Moderation')
text = text.replace('<h3 class="lp-card-title">⭐ Student Book Reviews Moderation</h3>', f'<h3 class="lp-card-title">{star_svg}Student Book Reviews Moderation</h3>')
text = text.replace('<div>⭐ <%= r.rating || 5 %>/5</div>', f'<div>{star_svg}<%= r.rating || 5 %>/5</div>')
text = text.replace('<h4 style="font-weight:800;margin:0 0 8px 0;font-size:0.95rem;">⭐ Review Moderation</h4>', f'<h4 style="font-weight:800;margin:0 0 8px 0;font-size:0.95rem;">{star_svg}Review Moderation</h4>')

with open('views/admin.ejs', 'w', encoding='utf-8') as f:
    f.write(text)

print('Replaced remaining star emojis!')
