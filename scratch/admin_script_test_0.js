
    // ═══════════════════════════════════════════════════════════════
    // DYNAMIC INSPIRATIONAL QUOTE ENGINE (LIBRARIAN HERO)
    // ═══════════════════════════════════════════════════════════════
    window.LIBRARY_QUOTES = {};
    window.CATALOG_BOOKS_DATA = {};
    let currentQuoteIndex = "";
    let lastAwayTimestamp = Date.now();
    let isCyclingQuote = false;

    function cycleHeroQuote(isManual = false) {
      if (isCyclingQuote || !window.LIBRARY_QUOTES || window.LIBRARY_QUOTES.length === 0) return;
      isCyclingQuote = true;

      const spinIcon = document.getElementById('lpQuoteSpinIcon');
      if (spinIcon && isManual) {
        spinIcon.style.transform = 'rotate(360deg)';
      }

      const container = document.getElementById('lpQuoteContainer');
      if (container) {
        container.style.opacity = '0';
        container.style.transform = 'translateY(5px)';
      }

      let nextIndex;
      if (window.LIBRARY_QUOTES.length > 1) {
        do {
          nextIndex = Math.floor(Math.random() * window.LIBRARY_QUOTES.length);
        } while (nextIndex === currentQuoteIndex);
      } else {
        nextIndex = 0;
      }
      currentQuoteIndex = nextIndex;
      const q = window.LIBRARY_QUOTES[nextIndex];

      setTimeout(() => {
        const textEl = document.getElementById('lpQuoteText');
        const authorEl = document.getElementById('lpQuoteAuthor');
        if (textEl && q) textEl.textContent = `"${q.quote}"`;
        if (authorEl && q) authorEl.textContent = `— ${q.author}`;

        try {
          sessionStorage.setItem('last_library_quote_idx', currentQuoteIndex);
        } catch(e) {}

        if (container) {
          container.style.opacity = '1';
          container.style.transform = 'translateY(0)';
        }

        setTimeout(() => {
          if (spinIcon) spinIcon.style.transform = 'none';
          isCyclingQuote = false;
        }, 300);
      }, 200);
    }

    // Auto-cycle quote when user "comes back" (focus or tab visible)
    function onUserReturnToApp() {
      const now = Date.now();
      if (now - lastAwayTimestamp > 4000) {
        cycleHeroQuote(false);
      }
      lastAwayTimestamp = now;
    }

    window.addEventListener('focus', onUserReturnToApp);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        onUserReturnToApp();
      } else {
        lastAwayTimestamp = Date.now();
      }
    });

    // On page load/refresh: ensure a fresh quote is presented
    document.addEventListener('DOMContentLoaded', () => {
      try {
        const lastIdx = sessionStorage.getItem('last_library_quote_idx');
        if (lastIdx !== null && parseInt(lastIdx) === currentQuoteIndex && window.LIBRARY_QUOTES.length > 1) {
          cycleHeroQuote(false);
        } else {
          sessionStorage.setItem('last_library_quote_idx', currentQuoteIndex);
        }
      } catch(e) {}
    });

    function navigateToModule(moduleName, subTab = null) {
      const target = document.getElementById(`module-${moduleName}`);
      if (!target) {
        if (typeof showLpToast === 'function') {
          showLpToast(`Access Denied: You do not have permission to access the '${moduleName}' module.`, 'error');
        } else {
          alert(`Access Denied: You do not have permission to access the '${moduleName}' module.`);
        }
        return;
      }

      document.querySelectorAll('.lp-module-view').forEach(m => m.style.display = 'none');
      document.querySelectorAll('.lp-nav-item').forEach(btn => btn.classList.remove('active'));

      target.style.display = 'block';

      // Update sidebar active button
      document.querySelectorAll('.lp-nav-item').forEach(btn => {
        const dMod = btn.getAttribute('data-module');
        const cleanText = btn.textContent.toLowerCase().replace(/[^a-z0-9]/g, '');
        const cleanMod = moduleName.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (dMod === moduleName || (cleanMod && cleanText.includes(cleanMod))) {
          btn.classList.add('active');
        }
      });

      // Update mobile bottom dock active button
      document.querySelectorAll('.lp-dock-item').forEach(d => d.classList.remove('active'));
      const dockBtn = document.getElementById('lpdock-' + moduleName);
      if (dockBtn) dockBtn.classList.add('active');

      // Auto-close sidebar on mobile
      const sb = document.getElementById('lpSidebar');
      if (sb && window.innerWidth <= 1024) sb.classList.remove('open');
      const backdrop = document.getElementById('lpSidebarBackdrop');
      if (backdrop) backdrop.classList.remove('active');

      // If returning to dashboard, cycle quote to welcome the user back
      if (moduleName === 'dashboard') {
        cycleHeroQuote(false);
      } else if (moduleName === 'ads') {
        loadAdminAds();
      }

      if (subTab) {
        if (moduleName === 'circulation') {
          switchCirculationTab(subTab, document.getElementById(`circ-tab-btn-${subTab}`));
        }
      }

      window.history.replaceState({}, '', `/admin?classic=1&module=${moduleName}`);
    }

    // ─────────────────────────────────────────────────────────────
    // ADVERTISEMENTS & CAMPAIGN CMS CLIENT CONTROLLER
    // ─────────────────────────────────────────────────────────────
    let _adminAdsCache = [];

    async function loadAdminAds() {
      const tbody = document.getElementById('adminAdsTableBody');
      if (!tbody) return;
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:36px;color:#94A3B8;"><span class="sa-spinner"></span> Loading advertisements...</td></tr>';

      try {
        const res = await fetch('/admin/api/ads').then(r => r.json());
        if (!res.success) {
          tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:36px;color:#EF4444;">${res.error || 'Failed to load advertisements.'}</td></tr>`;
          return;
        }

        _adminAdsCache = res.advertisements || [];
        const stats = res.stats || {};
        const setStat = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val ?? 0; };
        setStat('adminAdStatTotal', stats.total);
        setStat('adminAdStatActive', stats.active);
        setStat('adminAdStatScheduled', stats.scheduled);
        setStat('adminAdStatPaused', (stats.paused || 0) + (stats.expired || 0));

        renderAdminAdsTable(_adminAdsCache);
      } catch (err) {
        console.error('loadAdminAds error:', err);
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:36px;color:#EF4444;">Network error while loading advertisements.</td></tr>';
      }
    }

    function filterAdminAds() {
      const q = (document.getElementById('adminAdSearchInput')?.value || '').toLowerCase().trim();
      const format = (document.getElementById('adminAdFormatFilter')?.value || '').toUpperCase();
      const status = (document.getElementById('adminAdStatusFilter')?.value || '').toUpperCase();

      const filtered = _adminAdsCache.filter(ad => {
        const matchQ = !q || (ad.title && ad.title.toLowerCase().includes(q)) || (ad.content_text && ad.content_text.toLowerCase().includes(q)) || (ad.category && ad.category.toLowerCase().includes(q));
        const matchF = !format || (ad.type || 'BANNER').toUpperCase() === format;
        const adStat = (ad.computed_status || ad.status || 'ACTIVE').toUpperCase();
        const matchS = !status || adStat === status;
        return matchQ && matchF && matchS;
      });

      renderAdminAdsTable(filtered);
    }

    function renderAdminAdsTable(ads) {
      const tbody = document.getElementById('adminAdsTableBody');
      if (!tbody) return;

      if (!ads || ads.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="9" style="text-align:center;padding:48px 20px;color:#94A3B8;">
              <div style="font-size:1.8rem;margin-bottom:8px;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M11 5L6 9H2v6h4l5 4V5z'/><path d='M19.07 4.93a10 10 0 0 1 0 14.14'/><path d='M15.54 8.46a5 5 0 0 1 0 7.07'/></svg></div>
              <div style="font-weight:700;font-size:1rem;color:#0F172A;">No Advertisements Found</div>
              <div style="font-size:0.8rem;margin-top:4px;margin-bottom:16px;">Create a new announcement or banner campaign to engage readers!</div>
              <button class="btn-primary" onclick="openCreateAdModalAdmin()" style="background:#8B5CF6;border-color:#8B5CF6;color:#fff;padding:8px 16px;border-radius:8px;font-size:0.85rem;font-weight:700;cursor:pointer;">
                + Create Campaign
              </button>
            </td>
          </tr>`;
        return;
      }

      tbody.innerHTML = ads.map(ad => {
        const status = (ad.computed_status || ad.status || 'ACTIVE').toUpperCase();
        let badgeStyle = 'background:#F1F5F9;color:#475569;';
        if (status === 'ACTIVE') badgeStyle = 'background:#DCFCE7;color:#15803D;';
        else if (status === 'SCHEDULED') badgeStyle = 'background:#FEF3C7;color:#B45309;';
        else if (status === 'EXPIRED') badgeStyle = 'background:#FEE2E2;color:#B91C1C;';
        else if (status === 'PAUSED' || status === 'DRAFT') badgeStyle = 'background:#F3F4F6;color:#4B5563;';

        const type = (ad.type || 'BANNER').toUpperCase();
        const mediaSrc = ad.thumbnail_url || ad.media_url || ad.image_url;
        let thumbHtml = `
          <div style="width:48px;height:34px;border-radius:6px;background:${ad.bg_gradient || '#8B5CF6'};display:flex;align-items:center;justify-content:center;color:#fff;font-size:1rem;">
 
          </div>`;
        if (mediaSrc) {
          thumbHtml = `
            <div style="width:48px;height:34px;border-radius:6px;overflow:hidden;background:#0f172a;border:1px solid #E2E8F0;display:flex;align-items:center;justify-content:center;">
              <img src="${mediaSrc}" alt="thumb" style="width:100%;height:100%;object-fit:cover;" onerror="this.onerror=null;this.parentElement.innerHTML='<svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';">
            </div>`;
        }

        const isCurrentlyPaused = status === 'PAUSED' || ad.is_active === 0;
        const cleanDate = d => d ? String(d).slice(0, 16).replace('T', ' ') : '—';
        const scheduleStr = (ad.start_time || ad.end_time)
          ? `<div style="font-size:0.75rem;line-height:1.3"><span>${cleanDate(ad.start_time)}</span><br><span style="opacity:0.75">${cleanDate(ad.end_time)}</span></div>`
          : `<span style="color:#64748B;font-size:0.75rem">Always Active</span>`;

        return `
          <tr style="border-bottom:1px solid #E2E8F0;">
            <td style="padding:12px 16px;">${thumbHtml}</td>
            <td style="padding:12px 16px;">
              <div style="font-weight:700;color:#0F172A;font-size:0.88rem;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(ad.title || ad.content_text || 'Announcement')}
              </div>
              <div style="font-size:0.74rem;color:#64748B;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">
                ${escapeHtml(ad.content_text || ad.subtitle || '')}
              </div>
              ${ad.category ? `<span style="font-size:0.68rem;background:#EDE9FE;color:#7C3AED;padding:1px 6px;border-radius:4px;font-weight:700;margin-top:4px;display:inline-block;">${escapeHtml(ad.category)}</span>` : ''}
              ${ad.last_edited_by_name ? `
                <div style="font-size:0.72rem;color:#7C3AED;margin-top:4px;display:flex;align-items:center;gap:4px;">
                  <span class="erp-icon"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
                  <span>Edited by: <strong>${escapeHtml(ad.last_edited_by_name)}</strong> (<span class="badge" style="background:#EDE9FE;color:#7C3AED;font-size:0.65rem;padding:0 5px;border-radius:4px;">${escapeHtml(ad.last_edited_by_role || 'ad_manager')}</span>)</span>
                </div>
              ` : ''}
            </td>
            <td style="padding:12px 16px;"><span class="badge" style="background:#EEF2FF;color:#4338CA;font-size:0.75rem;padding:2px 8px;border-radius:6px;font-weight:700;">${type}</span></td>
            <td style="padding:12px 16px;font-size:0.8rem;color:#334155;">${ad.school_code ? `<code>${ad.school_code}</code>` : 'All Schools'}</td>
            <td style="padding:12px 16px;">${scheduleStr}</td>
            <td style="padding:12px 16px;font-weight:700;color:#64748B;">#${ad.display_order ?? 0}</td>
            <td style="padding:12px 16px;"><span class="badge" style="${badgeStyle}font-size:0.75rem;padding:2px 8px;border-radius:6px;font-weight:700;">${status}</span></td>
            <td style="padding:12px 16px;">
              <div style="font-size:0.75rem;color:#475569;">
                <div><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> ${ad.impressions || 0} · <svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="6"/><line x1="12" y1="6" x2="12" y2="10"/></svg> ${ad.clicks || 0}</div>
                <div style="font-weight:700;color:#0284C7;">${ad.ctr || 0}% CTR</div>
              </div>
            </td>
            <td style="padding:12px 16px;text-align:right;">
              <div style="display:inline-flex;gap:4px;">
 <button type="button" class="btn-icon-action" onclick="openEditAdModalAdmin(${ad.id})" title="Edit Campaign" style="padding:4px 8px;font-size:0.85rem;border-radius:6px;border:1px solid #CBD5E1;background:#fff;cursor:pointer;"></button>
 <button type="button" class="btn-icon-action" onclick="toggleAdminAd(${ad.id})" title="${isCurrentlyPaused ? 'Resume' : 'Pause'}" style="padding:4px 8px;font-size:0.85rem;border-radius:6px;border:1px solid #CBD5E1;background:#fff;cursor:pointer;">${isCurrentlyPaused ? '▶' : ''}</button>
 <button type="button" class="btn-icon-action" onclick="deleteAdminAd(${ad.id})" title="Delete Campaign" style="padding:4px 8px;font-size:0.85rem;border-radius:6px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;cursor:pointer;"></button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    function openCreateAdModalAdmin() {
      document.getElementById('adminAdId').value = '';
      document.getElementById('adminAdTitle').value = '';
      document.getElementById('adminAdType').value = 'BANNER';
      document.getElementById('adminAdCategory').value = '';
      document.getElementById('adminAdContentText').value = '';
      document.getElementById('adminAdTargetUrl').value = '';
      document.getElementById('adminAdMediaUrl').value = '';
      document.getElementById('adminAdDisplayOrder').value = '0';
      document.getElementById('adminAdStatus').value = 'ACTIVE';
      document.getElementById('adminAdTargetType').value = 'ALL_SCHOOLS';
      document.getElementById('adminAdModalTitle').textContent = 'Create Ad Campaign';
      openModal('adminAdModal');
    }

    function openEditAdModalAdmin(id) {
      const ad = _adminAdsCache.find(a => String(a.id) === String(id));
      if (!ad) return;

      document.getElementById('adminAdId').value = ad.id;
      document.getElementById('adminAdTitle').value = ad.title || '';
      document.getElementById('adminAdType').value = (ad.type || 'BANNER').toUpperCase();
      document.getElementById('adminAdCategory').value = ad.category || '';
      document.getElementById('adminAdContentText').value = ad.content_text || '';
      document.getElementById('adminAdTargetUrl').value = ad.target_url || '';
      document.getElementById('adminAdMediaUrl').value = ad.media_url || ad.image_url || '';
      document.getElementById('adminAdDisplayOrder').value = ad.display_order ?? 0;
      document.getElementById('adminAdStatus').value = (ad.status || 'ACTIVE').toUpperCase();
      document.getElementById('adminAdTargetType').value = ad.target_type || 'ALL_SCHOOLS';
      document.getElementById('adminAdModalTitle').textContent = `Edit Campaign #${ad.id}`;
      openModal('adminAdModal');
    }

    async function saveAdminAd() {
      const id = document.getElementById('adminAdId').value;
      const title = document.getElementById('adminAdTitle').value.trim();
      const type = document.getElementById('adminAdType').value;
      const category = document.getElementById('adminAdCategory').value.trim();
      const content_text = document.getElementById('adminAdContentText').value.trim();
      const target_url = document.getElementById('adminAdTargetUrl').value.trim();
      const image_url = document.getElementById('adminAdMediaUrl').value.trim();
      const display_order = document.getElementById('adminAdDisplayOrder').value;
      const status = document.getElementById('adminAdStatus').value;
      const target_type = document.getElementById('adminAdTargetType').value;

      if (!title) {
        alert('Please enter a campaign title.');
        return;
      }

      const body = {
        title, type, category, content_text, target_url, image_url,
        display_order: parseInt(display_order, 10) || 0,
        status, target_type
      };

      const url = id ? `/admin/api/ads/edit/${id}` : '/admin/api/ads/create';
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(r => r.json());

        if (res.success) {
          closeModal('adminAdModal');
          if (typeof showLpToast === 'function') {
            showLpToast(id ? 'Campaign updated successfully!' : 'Campaign created successfully!', 'success');
          }
          await loadAdminAds();
        } else {
          alert('Error saving campaign: ' + (res.error || 'Server rejected request'));
        }
      } catch (err) {
        console.error('saveAdminAd error:', err);
        alert('Network error saving campaign.');
      }
    }

    async function toggleAdminAd(id) {
      try {
        const res = await fetch(`/admin/api/ads/toggle/${id}`, { method: 'POST' }).then(r => r.json());
        if (res.success) {
          if (typeof showLpToast === 'function') showLpToast(`Campaign status updated to ${res.newStatus}`, 'info');
          await loadAdminAds();
        } else {
          alert('Error toggling campaign: ' + (res.error || 'Access denied'));
        }
      } catch (err) {
        console.error('toggleAdminAd error:', err);
      }
    }

    async function deleteAdminAd(id) {
      if (!confirm('Are you sure you want to permanently delete this campaign?')) return;
      try {
        const res = await fetch(`/admin/api/ads/delete/${id}`, { method: 'POST' }).then(r => r.json());
        if (res.success) {
          if (typeof showLpToast === 'function') showLpToast('Campaign deleted successfully', 'success');
          await loadAdminAds();
        } else {
          alert('Error deleting campaign: ' + (res.error || 'Access denied'));
        }
      } catch (err) {
        console.error('deleteAdminAd error:', err);
      }
    }

    document.addEventListener('DOMContentLoaded', () => {
      if ("" === 'ads') {
        loadAdminAds();
      }
    });

    function switchCatalogTab(tabName, btn) {
      document.querySelectorAll('#module-catalog .lp-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#module-catalog .lp-tab-pane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const pane = document.getElementById(`catalog-tab-${tabName}`);
      if (pane) pane.classList.add('active');
    }

    function switchMemberTab(role, btn) {
      document.querySelectorAll('#module-members .lp-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const rows = document.querySelectorAll('#membersTable tbody tr');
      rows.forEach(r => {
        if (role === 'students') r.style.display = r.getAttribute('data-role') === 'student' ? '' : 'none';
        else if (role === 'teachers') r.style.display = r.getAttribute('data-role') === 'teacher' ? '' : 'none';
        else if (role === 'staff') r.style.display = (r.getAttribute('data-role') === 'staff' || r.getAttribute('data-role') === 'librarian' || r.getAttribute('data-role') === 'admin') ? '' : 'none';
      });
    }

    function switchCirculationTab(tabName, btn) {
      document.querySelectorAll('#module-circulation .lp-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#module-circulation .lp-tab-pane').forEach(p => p.classList.remove('active'));
      if (btn) btn.classList.add('active');
      const pane = document.getElementById(`circ-pane-${tabName}`);
      if (pane) pane.classList.add('active');
    }

    function switchRequestTab(tabName, btn) {
      document.querySelectorAll('#module-requests .lp-tab-btn').forEach(b => b.classList.remove('active'));
      if (btn) btn.classList.add('active');
    }

    function switchSettingsTab(tabName, btn) {
      document.querySelectorAll('#module-settings .lp-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#module-settings .lp-tab-pane').forEach(p => p.classList.remove('active'));
      if (btn) btn.classList.add('active');
      const pane = document.getElementById(`settings-pane-${tabName}`);
      if (pane) pane.classList.add('active');
      if (tabName === 'quiz') {
        loadAdminQuizSettings();
        loadAdminQuizzesList();
      }
    }

    async function loadAdminQuizSettings() {
      try {
        const res = await fetch('/admin/api/quiz-settings');
        const data = await res.json();
        if (data.status === 'success' && data.settings) {
          const s = data.settings;
          if (document.getElementById('cfg_quiz_short_max_pages')) document.getElementById('cfg_quiz_short_max_pages').value = s.short_max_pages || 150;
          if (document.getElementById('cfg_quiz_medium_max_pages')) document.getElementById('cfg_quiz_medium_max_pages').value = s.medium_max_pages || 300;
          if (document.getElementById('cfg_quiz_short_unlock_days')) document.getElementById('cfg_quiz_short_unlock_days').value = s.short_unlock_days || 7;
          if (document.getElementById('cfg_quiz_medium_unlock_days')) document.getElementById('cfg_quiz_medium_unlock_days').value = s.medium_unlock_days || 10;
          if (document.getElementById('cfg_quiz_long_unlock_days')) document.getElementById('cfg_quiz_long_unlock_days').value = s.long_unlock_days || 14;
          if (document.getElementById('cfg_quiz_pages_per_question')) document.getElementById('cfg_quiz_pages_per_question').value = s.pages_per_question || 10;
          if (document.getElementById('cfg_quiz_min_questions')) document.getElementById('cfg_quiz_min_questions').value = s.min_questions || 5;
          if (document.getElementById('cfg_quiz_max_questions')) document.getElementById('cfg_quiz_max_questions').value = s.max_questions || 50;
          if (document.getElementById('cfg_quiz_passing_percentage')) document.getElementById('cfg_quiz_passing_percentage').value = s.passing_percentage || 80;
          if (document.getElementById('cfg_quiz_points_deadline_days')) document.getElementById('cfg_quiz_points_deadline_days').value = s.points_deadline_days || 10;
          if (document.getElementById('cfg_quiz_points_awarded')) document.getElementById('cfg_quiz_points_awarded').value = s.points_awarded || 50;
        }
      } catch (e) {
        console.warn('Failed to load quiz settings:', e);
      }
    }

    async function saveQuizVerificationSettings(e) {
      if (e) e.preventDefault();
      const payload = {
        quiz_short_max_pages: parseInt(document.getElementById('cfg_quiz_short_max_pages').value, 10),
        quiz_medium_max_pages: parseInt(document.getElementById('cfg_quiz_medium_max_pages').value, 10),
        quiz_short_unlock_days: parseInt(document.getElementById('cfg_quiz_short_unlock_days').value, 10),
        quiz_medium_unlock_days: parseInt(document.getElementById('cfg_quiz_medium_unlock_days').value, 10),
        quiz_long_unlock_days: parseInt(document.getElementById('cfg_quiz_long_unlock_days').value, 10),
        quiz_pages_per_question: parseInt(document.getElementById('cfg_quiz_pages_per_question').value, 10),
        quiz_min_questions: parseInt(document.getElementById('cfg_quiz_min_questions').value, 10),
        quiz_max_questions: parseInt(document.getElementById('cfg_quiz_max_questions').value, 10),
        quiz_passing_percentage: parseInt(document.getElementById('cfg_quiz_passing_percentage').value, 10),
        quiz_points_deadline_days: parseInt(document.getElementById('cfg_quiz_points_deadline_days').value, 10),
        quiz_points_awarded: parseInt(document.getElementById('cfg_quiz_points_awarded').value, 10)
      };

      try {
        const res = await fetch('/admin/api/quiz-settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.status === 'success') {
 alert(' AI Quiz & Reading Verification rules saved successfully!');
        } else {
 alert(' ' + (data.message || 'Failed to save settings'));
        }
      } catch (err) {
        alert('Network error saving settings: ' + err.message);
      }
    }

    async function loadAdminQuizzesList() {
      const container = document.getElementById('adminQuizzesOverrideContainer');
      if (!container) return;
      container.innerHTML = '<div style="text-align:center;padding:24px;color:#94a3b8;font-size:0.85rem;"><span class="lp-spinner" style="margin-right:6px;"></span> Fetching student quizzes and reading loans...</div>';

      try {
        const res = await fetch('/admin/api/quizzes/list');
        const data = await res.json();
        if (!data.quizzes || data.quizzes.length === 0) {
          container.innerHTML = '<div style="text-align:center;padding:36px;color:#94a3b8;font-size:0.88rem;grid-column:1/-1;">No active or issued student quizzes found. Quizzes appear automatically when books are issued to students!</div>';
          return;
        }

        container.innerHTML = data.quizzes.map(q => {
          const isUnlocked = q.quiz_status === 'UNLOCKED' || q.librarian_override === 1;
          const isPassed = q.quiz_status === 'PASSED' || q.student_passed > 0;
          const studentShortName = (q.student_name || 'Student').split(' ')[0];

          let statusBadge = '<span class="sp-pill orange" style="font-size:0.7rem;padding:2px 8px;font-weight:700;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> LOCKED</span>';
          if (isPassed) {
            statusBadge = '<span class="sp-pill green" style="font-size:0.7rem;padding:2px 8px;font-weight:700;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg> PASSED</span>';
          } else if (isUnlocked) {
            statusBadge = '<span class="sp-pill blue" style="font-size:0.7rem;padding:2px 8px;font-weight:700;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg> UNLOCKED</span>';
          }

          return `
            <div style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;box-shadow:0 1px 2px rgba(0,0,0,0.03);">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <div style="min-width:0;flex:1;">
                  <strong style="font-size:0.9rem;color:#1E293B;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${q.student_name || 'Student'}</strong>
                  <span style="font-size:0.72rem;color:#64748B;">${q.student_class || 'Class 10'}${q.student_phone ? ' · ' + q.student_phone : ''}</span>
                </div>
                ${statusBadge}
              </div>

              <div style="font-size:0.82rem;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-top:2px;">
                <svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg> <b>${q.book_title || q.quiz_title || 'Issued Book'}</b> <span style="font-size:0.72rem;color:#64748B;">(${q.book_pages || 0}p)</span>
              </div>

              <div style="display:flex;gap:6px;margin-top:4px;padding-top:6px;border-top:1px solid #F1F5F9;align-items:center;">
                ${isUnlocked ? `
                  <button class="btn-secondary" style="padding:4px 10px;font-size:0.72rem;color:#DC2626;border-color:#FCA5A5;background:#FEF2F2;flex:1;justify-content:center;" onclick="performQuizOverride(${q.reading_id || q.quiz_id}, 'LOCK', 0, '${q.student_name || 'student'}')">
 Lock Quiz
                  </button>
                ` : `
                  <div style="font-size:0.73rem;color:#64748B;flex:1;display:flex;align-items:center;gap:4px;">
                    <span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Auto-unlock on schedule</span>
                  </div>
                `}
                <button class="btn-secondary" style="padding:4px 8px;font-size:0.72rem;" title="Extend points deadline" onclick="performQuizOverride(${q.reading_id || q.quiz_id}, 'EXTEND_DEADLINE', 7, '${q.student_name || 'student'}')">
                  +7d Deadline
                </button>
              </div>
            </div>
          `;
        }).join('');
      } catch (err) {
        container.innerHTML = '<div style="color:#dc2626;padding:16px;font-size:0.82rem;">Failed to load quizzes list: ' + err.message + '</div>';
      }
    }

    async function performQuizOverride(targetId, action, extendDays = 7, studentName = '') {
      const studentLabel = studentName ? ` for ${studentName}` : '';
      if (!confirm(`Are you sure you want to perform '${action}'${studentLabel}?`)) return;
      try {
        const res = await fetch(`/admin/api/quizzes/${targetId}/override`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, reading_id: targetId, extend_days: extendDays })
        });
        const data = await res.json();
        if (data.status === 'success') {
 alert(' ' + data.message);
          loadAdminQuizzesList();
        } else {
 alert(' ' + (data.message || 'Action failed'));
        }
      } catch (e) {
        alert('Network error: ' + e.message);
      }
    }

    // ═══════════════════════════════════════════════════════════════
    // STUDENT PROGRESS CONTROLS (READ-ONLY LIBRARIAN VIEW)
    // ═══════════════════════════════════════════════════════════════
    let currentSpCategory = 'ALL';
    let currentSpView = 'table';

    function setStudentProgressCategory(cat, btn) {
      currentSpCategory = cat;
      document.querySelectorAll('#spCategoryTabs .lp-tab-btn').forEach(b => b.classList.remove('active'));
      if (btn) btn.classList.add('active');

      const tableView = document.getElementById('spTableView');
      const groupedView = document.getElementById('spGroupedView');
      const quizzesView = document.getElementById('spQuizzesView');
      const viewSwitcher = document.getElementById('spViewSwitcher');

      if (cat === 'QUIZ') {
        // Show Quiz Management view directly under Quizzes tab
        if (tableView) tableView.style.display = 'none';
        if (groupedView) groupedView.style.display = 'none';
        if (quizzesView) quizzesView.style.display = 'block';
        if (viewSwitcher) viewSwitcher.style.display = 'none';
        loadAdminQuizzesList();
      } else {
        if (quizzesView) quizzesView.style.display = 'none';
        if (viewSwitcher) viewSwitcher.style.display = 'flex';
        if (currentSpView === 'grouped') {
          if (tableView) tableView.style.display = 'none';
          if (groupedView) groupedView.style.display = 'block';
          renderGroupedStudentView();
        } else {
          if (tableView) tableView.style.display = 'block';
          if (groupedView) groupedView.style.display = 'none';
          filterStudentProgress();
        }
      }
    }

    function setStudentProgressFilter(type, value) {
      if (type === 'category') {
        const btnMap = { 'ALL': 'spTabAll', 'BOOK': 'spTabBooks', 'QUIZ': 'spTabQuizzes', 'COURSE': 'spTabCourses' };
        const btn = document.getElementById(btnMap[value]);
        setStudentProgressCategory(value, btn);
      }
    }

    function switchStudentProgressView(view) {
      currentSpView = view;
      const tableView = document.getElementById('spTableView');
      const groupedView = document.getElementById('spGroupedView');
      const quizzesView = document.getElementById('spQuizzesView');
      const tableBtn = document.getElementById('spViewTableBtn');
      const groupedBtn = document.getElementById('spViewGroupedBtn');

      if (quizzesView) quizzesView.style.display = 'none';

      if (view === 'grouped') {
        if (tableView) tableView.style.display = 'none';
        if (groupedView) groupedView.style.display = 'block';
        if (tableBtn) { tableBtn.className = 'btn-secondary'; tableBtn.style.background = 'transparent'; tableBtn.style.border = 'none'; }
        if (groupedBtn) { groupedBtn.className = 'btn-primary'; groupedBtn.style.background = ''; groupedBtn.style.border = ''; }
        renderGroupedStudentView();
      } else {
        if (tableView) tableView.style.display = 'block';
        if (groupedView) groupedView.style.display = 'none';
        if (tableBtn) { tableBtn.className = 'btn-primary'; tableBtn.style.background = ''; tableBtn.style.border = ''; }
        if (groupedBtn) { groupedBtn.className = 'btn-secondary'; groupedBtn.style.background = 'transparent'; groupedBtn.style.border = 'none'; }
        filterStudentProgress();
      }
    }

    function resetStudentProgressFilters() {
      const search = document.getElementById('spSearchInput');
      if (search) search.value = '';
      const status = document.getElementById('spStatusFilter');
      if (status) status.value = 'ALL';
      setStudentProgressCategory('ALL', document.getElementById('spTabAll'));
    }

    function filterStudentProgress() {
      const q = (document.getElementById('spSearchInput')?.value || '').toLowerCase().trim();
      const statusFilter = document.getElementById('spStatusFilter')?.value || 'ALL';
      const rows = document.querySelectorAll('#spTableBody .sp-row');
      let visibleCount = 0;

      rows.forEach(row => {
        const student = row.getAttribute('data-student') || '';
        const phone = row.getAttribute('data-phone') || '';
        const sClass = row.getAttribute('data-class') || '';
        const item = row.getAttribute('data-item') || '';
        const category = row.getAttribute('data-category') || '';
        const status = (row.getAttribute('data-status') || '').toUpperCase();

        const matchQuery = !q || student.includes(q) || phone.includes(q) || sClass.includes(q) || item.includes(q);
        const matchCategory = (currentSpCategory === 'ALL') || (category === currentSpCategory);

        let matchStatus = true;
        if (statusFilter === 'OVERDUE') {
          matchStatus = (status === 'OVERDUE');
        } else if (statusFilter === 'ACTIVE') {
          matchStatus = (status === 'ISSUED' || status === 'READING');
        } else if (statusFilter === 'RETURNED') {
          matchStatus = (status === 'RETURNED' || status === 'COMPLETED');
        } else if (statusFilter === 'PASSED') {
          matchStatus = (status === 'PASSED' || status === 'COMPLETED');
        } else if (statusFilter === 'ENROLLED') {
          matchStatus = (status === 'ENROLLED');
        }

        if (matchQuery && matchCategory && matchStatus) {
          row.style.display = '';
          visibleCount++;
        } else {
          row.style.display = 'none';
        }
      });

      const countEl = document.getElementById('spVisibleCount');
      if (countEl) countEl.textContent = visibleCount;

      let emptyRow = document.getElementById('spNoMatchRow');
      if (visibleCount === 0 && rows.length > 0) {
        if (!emptyRow) {
          emptyRow = document.createElement('tr');
          emptyRow.id = 'spNoMatchRow';
          emptyRow.innerHTML = `<td colspan="6" style="text-align:center;padding:32px 20px;color:#94A3B8;">No records match the current search or filters.</td>`;
          document.getElementById('spTableBody')?.appendChild(emptyRow);
        } else {
          emptyRow.style.display = '';
        }
      } else if (emptyRow) {
        emptyRow.style.display = 'none';
      }

      if (currentSpView === 'grouped') {
        renderGroupedStudentView();
      }
    }

    function renderGroupedStudentView() {
      const container = document.getElementById('spGroupedContainer');
      if (!container) return;

      const rows = Array.from(document.querySelectorAll('#spTableBody .sp-row')).filter(r => r.style.display !== 'none');
      if (rows.length === 0) {
        container.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:#94A3B8;">No student records found matching the criteria.</div>`;
        return;
      }

      const groups = {};
      rows.forEach(r => {
        const name = r.getAttribute('data-raw-student') || 'Unknown Student';
        if (!groups[name]) {
          groups[name] = {
            name,
            class: r.getAttribute('data-raw-class') || '',
            phone: r.getAttribute('data-raw-phone') || '',
            items: []
          };
        }
        groups[name].items.push({
          item: r.getAttribute('data-raw-item') || '',
          type: r.getAttribute('data-raw-type') || '',
          category: r.getAttribute('data-category') || '',
          status: r.getAttribute('data-status') || '',
          progress: r.getAttribute('data-raw-progress') || '',
          assigned: r.getAttribute('data-raw-assigned') || '',
          due: r.getAttribute('data-raw-due') || ''
        });
      });

      container.innerHTML = Object.values(groups).map(g => {
        return `
          <div class="card" style="padding:18px;border:1px solid var(--border-color);border-radius:12px;display:flex;flex-direction:column;justify-content:space-between;background:var(--bg-surface);">
            <div>
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px;border-bottom:1px solid var(--border-color);padding-bottom:10px;">
                <div>
                  <h4 style="margin:0;font-size:1rem;font-weight:800;color:#1E293B;">${escapeHtml(g.name)}</h4>
                  <div style="font-size:0.75rem;color:#64748B;display:flex;gap:8px;margin-top:2px;">
                    <span style="background:#F1F5F9;padding:1px 6px;border-radius:4px;font-weight:600;">${escapeHtml(g.class)}</span>
                    ${g.phone ? `<span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> ${escapeHtml(g.phone)}</span>` : ''}
                  </div>
                </div>
                <span style="background:#EEF2FF;color:#4F46E5;font-size:0.75rem;font-weight:800;padding:2px 8px;border-radius:12px;border:1px solid #C7D2FE;">
                  ${g.items.length} ${g.items.length === 1 ? 'Activity' : 'Activities'}
                </span>
              </div>
              <div style="display:flex;flex-direction:column;gap:10px;">
                ${g.items.map(it => {
                  const isLate = it.status === 'OVERDUE';
 let icon = '';
 if (it.category === 'QUIZ') icon = '';
 else if (it.category === 'COURSE') icon = '';
 else if (it.type === 'Digital E-Book') icon = '';
                  return `
                    <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px;">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                        <span style="font-size:0.85rem;font-weight:700;color:#1E293B;display:flex;align-items:center;gap:6px;">
                          <span>${icon}</span>
                          <span>${escapeHtml(it.item)}</span>
                        </span>
                        <span style="font-size:0.72rem;font-weight:800;padding:2px 6px;border-radius:4px;${isLate ? 'background:#FEE2E2;color:#991B1B;' : (it.status === 'PASSED' || it.status === 'COMPLETED' ? 'background:#ECFDF5;color:#047857;' : 'background:#EFF6FF;color:#1D4ED8;')}">
                          ${escapeHtml(it.status)}
                        </span>
                      </div>
                      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;font-size:0.75rem;color:#64748B;">
                        <span>Progress: <strong style="color:#1E293B;">${escapeHtml(it.progress || '—')}</strong></span>
                        <span>${it.due ? (isLate ? `<span style="color:#DC2626;font-weight:700;">Due: ${escapeHtml(it.due)} (Late)</span>` : `Due: ${escapeHtml(it.due)}`) : `Assigned: ${escapeHtml(it.assigned)}`}</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    function exportStudentProgressCSV() {
      const rows = Array.from(document.querySelectorAll('#spTableBody .sp-row')).filter(r => r.style.display !== 'none');
      if (rows.length === 0) {
        alert('No records available to export.');
        return;
      }
      let csv = 'Student Name,Class,Phone,Item Title,Item Type,Category,Status,Progress,Assigned Date,Due Date\n';
      rows.forEach(r => {
        const student = (r.getAttribute('data-raw-student') || '').replace(/"/g, '""');
        const sClass = (r.getAttribute('data-raw-class') || '').replace(/"/g, '""');
        const phone = (r.getAttribute('data-raw-phone') || '').replace(/"/g, '""');
        const item = (r.getAttribute('data-raw-item') || '').replace(/"/g, '""');
        const type = (r.getAttribute('data-raw-type') || '').replace(/"/g, '""');
        const cat = (r.getAttribute('data-category') || '').replace(/"/g, '""');
        const status = (r.getAttribute('data-status') || '').replace(/"/g, '""');
        const progress = (r.getAttribute('data-raw-progress') || '').replace(/"/g, '""');
        const assigned = (r.getAttribute('data-raw-assigned') || '').replace(/"/g, '""');
        const due = (r.getAttribute('data-raw-due') || '').replace(/"/g, '""');
        csv += `"${student}","${sClass}","${phone}","${item}","${type}","${cat}","${status}","${progress}","${assigned}","${due}"\n`;
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.setAttribute('download', `student_learning_progress_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    async function refreshStudentProgressData(silent = false) {
      try {
        const res = await fetch('/admin/api/student-progress');
        const data = await res.json();
        if (data.success) {
          updateStudentProgressDOM(data);
          if (!silent && typeof showToast === 'function') {
 showToast('Student learning progress updated from database!', 'success', ' Data Refreshed');
          }
        } else if (!silent) {
          alert('Could not refresh progress data: ' + (data.error || 'Server error'));
        }
      } catch (err) {
        if (!silent) {
          window.location.reload();
        }
      }
    }

    function updateStudentProgressDOM(data) {
      if (!data || !data.counts) return;

      // Update Top KPI Counters
      const bEl = document.getElementById('spMetricBooks');
      const qEl = document.getElementById('spMetricQuizzes');
      const cEl = document.getElementById('spMetricCourses');
      const sEl = document.getElementById('spMetricStudents');
      if (bEl) bEl.innerText = data.counts.books || 0;
      if (qEl) qEl.innerText = data.counts.quizzes || 0;
      if (cEl) cEl.innerText = data.counts.courses || 0;
      if (sEl) sEl.innerText = data.counts.students || 0;

      // Update Tab Badges
      const caAll = document.getElementById('spCountAll');
      const caB = document.getElementById('spCountBooks');
      const caQ = document.getElementById('spCountQuizzes');
      const caC = document.getElementById('spCountCourses');
      if (caAll) caAll.innerText = data.items ? data.items.length : 0;
      if (caB) caB.innerText = data.counts.books || 0;
      if (caQ) caQ.innerText = data.counts.quizzes || 0;
      if (caC) caC.innerText = data.counts.courses || 0;

      // Update Table Rows
      const tbody = document.getElementById('spTableBody');
      if (!tbody) return;

      if (!data.items || data.items.length === 0) {
        tbody.innerHTML = `
          <tr class="sp-empty-row">
            <td colspan="6" style="text-align:center;padding:48px 20px;color:#94A3B8;">
              <div style="font-size:2.5rem;margin-bottom:8px;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M22 10v6M2 10l10-5 10 5-10 5z'/><path d='M6 12v5c0 2 2 3 6 3s6-1 6-3v-5'/></svg></div>
              <div style="font-weight:700;font-size:1rem;color:#475569;">No ongoing activities found</div>
              <div style="font-size:0.85rem;margin-top:4px;">Students with active book loans, quizzes, or courses will appear here.</div>
            </td>
          </tr>
        `;
        const vCount = document.getElementById('spVisibleCount');
        if (vCount) vCount.innerText = '0';
        return;
      }

      tbody.innerHTML = data.items.map(item => {
        const isOverdue = (item.status === 'OVERDUE' || (item.due_date && new Date(item.due_date) < new Date() && item.category === 'BOOK'));
        let badgeStyle = '';
        if (isOverdue) {
          badgeStyle = 'background:#FEE2E2;color:#991B1B;border:1px solid #FCA5A5;';
        } else if (item.status === 'RETURNED' || item.status === 'PASSED' || item.status === 'COMPLETED') {
          badgeStyle = 'background:#ECFDF5;color:#047857;border:1px solid #A7F3D0;';
        } else if (item.status === 'ENROLLED') {
          badgeStyle = 'background:#F5F3FF;color:#6D28D9;border:1px solid #DDD6FE;';
        } else {
          badgeStyle = 'background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE;';
        }

 let icon = '';
 if (item.category === 'QUIZ') icon = '';
 else if (item.category === 'COURSE') icon = '';
 else if (item.item_type === 'Digital E-Book') icon = '';

        return `
          <tr class="sp-row"
              data-category="${item.category}"
              data-status="${item.status}"
              data-student="${(item.student_name || '').toLowerCase()}"
              data-phone="${(item.student_phone || '').toLowerCase()}"
              data-class="${(item.student_class || '').toLowerCase()}"
              data-item="${(item.item_name || '').toLowerCase()}"
              data-raw-student="${escapeHtml(item.student_name)}"
              data-raw-class="${escapeHtml(item.student_class)}"
              data-raw-phone="${escapeHtml(item.student_phone || '')}"
              data-raw-item="${escapeHtml(item.item_name)}"
              data-raw-type="${escapeHtml(item.item_type)}"
              data-raw-progress="${escapeHtml(item.progress || 'In Progress')}"
              data-raw-assigned="${escapeHtml(item.assigned_date || 'N/A')}"
              data-raw-due="${escapeHtml(item.due_date || '-')}">
            <td>
              <div style="font-weight:700;color:#1E293B;">${escapeHtml(item.student_name)}</div>
              <div style="font-size:0.75rem;color:#64748B;">
                <span>${escapeHtml(item.student_class)}</span>
                ${item.student_phone ? `<span> &bull; ${escapeHtml(item.student_phone)}</span>` : ''}
              </div>
            </td>
            <td>
              <div style="font-weight:600;color:#334155;display:flex;align-items:center;gap:6px;">
                <span>${icon}</span>
                <span>${escapeHtml(item.item_name)}</span>
              </div>
            </td>
            <td>
              <span class="lp-tag" style="background:#F1F5F9;color:#475569;font-size:0.75rem;">
                ${escapeHtml(item.item_type)}
              </span>
            </td>
            <td>
              <span style="display:inline-block;padding:2px 8px;border-radius:12px;font-size:0.75rem;font-weight:700;${badgeStyle}">
                ${escapeHtml(item.status)}
              </span>
            </td>
            <td>
              <span style="font-size:0.8rem;font-weight:600;color:#334155;">
                ${escapeHtml(item.progress || 'In Progress')}
              </span>
            </td>
            <td>
              <div style="font-size:0.78rem;color:#64748B;">
                <div>Assigned: ${escapeHtml(item.assigned_date || 'N/A')}</div>
                ${item.due_date ? `<div style="font-weight:700;color:${isOverdue ? '#DC2626' : '#475569'};">Due: ${escapeHtml(item.due_date)}</div>` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('');

      filterStudentProgress();
    }

    // Auto-refresh progress data every 10 seconds silently
    setInterval(() => {
      if (document.getElementById('spTableBody')) {
        refreshStudentProgressData(true);
      }
    }, 10000);

    function escapeHtml(str) {
      if (!str) return '';
      return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function toggleSidebar() {
      const sb = document.getElementById('lpSidebar');
      const backdrop = document.getElementById('lpSidebarBackdrop');
      if (sb) {
        const isOpen = sb.classList.toggle('open');
        if (backdrop) backdrop.classList.toggle('active', isOpen);
      }
    }

    function toggleAiCopilot() {
      const drawer = document.getElementById('lpAiDrawer');
      if (drawer) drawer.classList.toggle('open');
    }

    function openModal(id) {
      const m = document.getElementById(id);
      if (m) {
        m.style.display = 'flex';
        m.classList.add('active');
        document.body.classList.add('modal-open');
        if (id === 'addBookModal' && typeof initAddBookWorkflow === 'function') {
          initAddBookWorkflow();
        }
      }
    }

    function closeModal(id) {
      const m = document.getElementById(id);
      if (m) {
        m.style.display = 'none';
        m.classList.remove('active');
        const anyActive = document.querySelector('.lp-drawer-overlay.active, .lp-drawer-overlay[style*="display: flex"]');
        if (!anyActive) {
          document.body.classList.remove('modal-open');
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // Circulation State & Reusable Components
    // ─────────────────────────────────────────────────────────────────
    let activeCheckoutMember = null;
    let activeCheckoutBook = null;
    let activeReturnMember = null;
    let memberSearchDebounceTimer = null;
    let bookSearchDebounceTimer = null;
    let returnMemberSearchDebounceTimer = null;
    let activeCirculationRules = {};

    // Close search dropdowns when clicking outside
    document.addEventListener('click', function(e) {
      if (!e.target.closest('#circMemberInput') && !e.target.closest('#circMemberDropdown')) {
        const dd = document.getElementById('circMemberDropdown');
        if (dd) dd.style.display = 'none';
      }
      if (!e.target.closest('#circBookInput') && !e.target.closest('#circBookDropdown')) {
        const dd = document.getElementById('circBookDropdown');
        if (dd) dd.style.display = 'none';
      }
      if (!e.target.closest('#circReturnMemberInput') && !e.target.closest('#circReturnMemberDropdown')) {
        const dd = document.getElementById('circReturnMemberDropdown');
        if (dd) dd.style.display = 'none';
      }
    });

    // ─────────────────────────────────────────────────────────────────
    // 1. REUSABLE STUDENT SEARCH (ISSUE DESK)
    // ─────────────────────────────────────────────────────────────────
    function handleMemberSearchInput(val) {
      clearTimeout(memberSearchDebounceTimer);
      memberSearchDebounceTimer = setTimeout(() => {
        searchMembersForIssue(val);
      }, 250);
    }

    async function searchMembersForIssue(queryOverride) {
      const q = (queryOverride !== undefined ? queryOverride : (document.getElementById('circMemberInput')?.value || '')).trim();
      const dd = document.getElementById('circMemberDropdown');
      if (!dd) return;

      try {
        const res = await fetch('/admin/api/circulation/search-students', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q })
        });
        const data = await res.json();

        if (data.status === 'success' && data.students && data.students.length > 0) {
          dd.style.display = 'block';
          dd.innerHTML = data.students.map(s => {
            const avatarChar = (s.name && s.name[0]) ? s.name[0].toUpperCase() : 'S';
            const quotaBadge = s.can_borrow 
              ? `<span class="lp-search-badge eligible">✓ ${s.active_count}/${s.borrowing_limit} Books</span>`
              : `<span class="lp-search-badge quota-reached"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Quota Reached (${s.active_count}/${s.borrowing_limit})</span>`;
            const fineBadge = s.total_fines > 0 
              ? `<span class="lp-search-badge fine-warning">Fine: ₹${s.total_fines}</span>` 
              : '';

            return `
              <div class="lp-search-item" onclick="selectMemberForIssue(${JSON.stringify(s).replace(/"/g, '&quot;')})">
                <div class="lp-search-item-avatar">${avatarChar}</div>
                <div class="lp-search-item-info">
                  <div class="lp-search-item-title">${escapeHtml(s.name)}</div>
                  <div class="lp-search-item-sub">
                    <span class="lp-search-badge role">${escapeHtml(s.role || 'student')}</span>
                    ${s.admission_no ? `<span>Adm: <strong>${escapeHtml(s.admission_no)}</strong></span>` : ''}
                    ${s.student_id ? `<span>ID: ${escapeHtml(s.student_id)}</span>` : ''}
                    ${s.class ? `<span>Class: <strong>${escapeHtml(s.class)}${s.section ? ' (' + escapeHtml(s.section) + ')' : ''}</strong></span>` : ''}
                    ${s.phone ? `<span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> ${escapeHtml(s.phone)}</span>` : ''}
                  </div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                  ${quotaBadge}
                  ${fineBadge}
                </div>
              </div>
            `;
          }).join('');
        } else if (data.status === 'error') {
          dd.style.display = 'block';
          dd.innerHTML = `
            <div style="padding:14px;text-align:center;color:#DC2626;font-size:0.85rem;background:#FEF2F2;">
 Search error: ${escapeHtml(data.message || 'Server error')}
            </div>
          `;
        } else {
          dd.style.display = 'block';
          dd.innerHTML = `
            <div style="padding:16px;text-align:center;color:#64748B;font-size:0.85rem;">
              No students or members found matching "<strong>${escapeHtml(q)}</strong>".
            </div>
          `;
        }
      } catch (e) {
        console.error('Member search error:', e);
        dd.style.display = 'block';
        dd.innerHTML = `
          <div style="padding:14px;text-align:center;color:#DC2626;font-size:0.85rem;background:#FEF2F2;">
 Network error searching students. Please try again.
          </div>
        `;
      }
    }

    function selectMemberForIssue(student) {
      activeCheckoutMember = student;
      const dd = document.getElementById('circMemberDropdown');
      if (dd) dd.style.display = 'none';

      const input = document.getElementById('circMemberInput');
      if (input) input.value = student.name;

      const prev = document.getElementById('circMemberPreview');
      if (prev) {
        prev.style.display = 'flex';
        prev.className = `lp-selected-card ${student.can_borrow ? 'ready' : 'warning-quota'}`;
        const avatarChar = (student.name && student.name[0]) ? student.name[0].toUpperCase() : 'S';

        prev.innerHTML = `
          <div class="lp-selected-card-avatar">${avatarChar}</div>
          <div class="lp-selected-card-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-weight:800;font-size:1.05rem;color:#111827;">${escapeHtml(student.name)}</span>
              <span class="lp-search-badge role">${escapeHtml(student.role || 'student')}</span>
              ${student.can_borrow 
                ? `<span class="lp-search-badge eligible">✓ Quota: ${student.active_count} of ${student.borrowing_limit} Books (${student.borrowing_limit - student.active_count} Available)</span>` 
                : `<span class="lp-search-badge quota-reached"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Max Quota Reached (${student.active_count}/${student.borrowing_limit} books)</span>`}
            </div>
            <div style="font-size:0.82rem;color:#64748B;margin-top:4px;display:flex;flex-wrap:wrap;gap:12px;">
              <span>Adm No: <strong>${escapeHtml(student.admission_no || 'N/A')}</strong></span>
              <span>Student ID: <strong>${escapeHtml(student.student_id || 'N/A')}</strong></span>
              <span>Class: <strong>${escapeHtml(student.class || 'N/A')}${student.section ? ' (' + escapeHtml(student.section) + ')' : ''}</strong></span>
              ${student.phone ? `<span>Phone: <strong>${escapeHtml(student.phone)}</strong></span>` : ''}
              ${student.total_fines > 0 ? `<span style="color:#DC3545;font-weight:700;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Outstanding Fines: ₹${student.total_fines}</span>` : ''}
            </div>
            ${!student.can_borrow ? `<div style="font-size:0.8rem;color:#DC3545;font-weight:800;margin-top:4px;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Borrowing limit reached! Student cannot borrow another book until previously issued books are returned.</div>` : ''}
          </div>
          <button type="button" class="lp-change-btn" onclick="clearSelectedMemberForIssue()">✕ Change</button>
        `;
      }

      checkIssueReadiness();
    }

    function clearSelectedMemberForIssue() {
      activeCheckoutMember = null;
      const input = document.getElementById('circMemberInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      const prev = document.getElementById('circMemberPreview');
      if (prev) {
        prev.style.display = 'none';
        prev.innerHTML = '';
      }
      checkIssueReadiness();
    }

    // ─────────────────────────────────────────────────────────────────
    // 2. REUSABLE BOOK SEARCH (ISSUE DESK)
    // ─────────────────────────────────────────────────────────────────
    function handleBookSearchInput(val) {
      clearTimeout(bookSearchDebounceTimer);
      bookSearchDebounceTimer = setTimeout(() => {
        searchBooksForIssue(val);
      }, 250);
    }

    async function searchBooksForIssue(queryOverride) {
      const q = (queryOverride !== undefined ? queryOverride : (document.getElementById('circBookInput')?.value || '')).trim();
      const dd = document.getElementById('circBookDropdown');
      if (!dd) return;

      try {
        const res = await fetch('/admin/api/circulation/search-books', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q })
        });
        const data = await res.json();

        if (data.status === 'success' && data.books && data.books.length > 0) {
          dd.style.display = 'block';
          dd.innerHTML = data.books.map(b => {
            const coverImg = b.cover_url || '/placeholder-book.png';
            const stockBadge = b.is_available 
              ? `<span class="lp-search-badge eligible">✓ ${b.available_copies} of ${b.total_copies} Available</span>`
              : `<span class="lp-search-badge quota-reached"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> 0 Stock (Issued)</span>`;

            return `
              <div class="lp-search-item" onclick="selectBookForIssue(${JSON.stringify(b).replace(/"/g, '&quot;')})">
                <img src="${escapeHtml(coverImg)}" class="lp-search-item-thumb" onerror="this.src='/placeholder-book.png'">
                <div class="lp-search-item-info">
                  <div class="lp-search-item-title">${escapeHtml(b.title)}</div>
                  <div class="lp-search-item-sub">
                    <span>By <strong>${escapeHtml(b.author)}</strong></span>
                    ${b.barcode_id ? `<span>Barcode: <strong>${escapeHtml(b.barcode_id)}</strong></span>` : ''}
                    ${b.isbn ? `<span>ISBN: ${escapeHtml(b.isbn)}</span>` : ''}
                    <span>Category: <strong>${escapeHtml(b.category)}</strong></span>
                    <span>Shelf: <strong>${escapeHtml(b.shelf_location)}</strong></span>
                  </div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                  ${stockBadge}
                  ${b.price ? `<span style="font-size:0.75rem;font-weight:700;color:#0B5ED7;">₹${escapeHtml(b.price)}</span>` : ''}
                </div>
              </div>
            `;
          }).join('');
        } else if (data.status === 'error') {
          dd.style.display = 'block';
          dd.innerHTML = `
            <div style="padding:14px;text-align:center;color:#DC2626;font-size:0.85rem;background:#FEF2F2;">
 Book search error: ${escapeHtml(data.message || 'Server error')}
            </div>
          `;
        } else {
          dd.style.display = 'block';
          dd.innerHTML = `
            <div style="padding:16px;text-align:center;color:#64748B;font-size:0.85rem;">
              No books found matching "<strong>${escapeHtml(q)}</strong>".
            </div>
          `;
        }
      } catch (e) {
        console.error('Book search error:', e);
        dd.style.display = 'block';
        dd.innerHTML = `
          <div style="padding:14px;text-align:center;color:#DC2626;font-size:0.85rem;background:#FEF2F2;">
 Network error searching books. Please try again.
          </div>
        `;
      }
    }

    function selectBookForIssue(book) {
      activeCheckoutBook = book;
      const dd = document.getElementById('circBookDropdown');
      if (dd) dd.style.display = 'none';

      // Automatically select the first AVAILABLE physical copy barcode by default
      if (book.copies && book.copies.length > 0) {
        const firstAvail = book.copies.find(c => (c.availability_status === 'AVAILABLE' || c.status === 'AVAILABLE'));
        book.copy_barcode = firstAvail ? firstAvail.barcode : book.copies[0].barcode;
      } else {
        book.copy_barcode = book.barcode_id || '';
      }

      const input = document.getElementById('circBookInput');
      if (input) input.value = book.title;

      const prev = document.getElementById('circBookPreview');
      if (prev) {
        prev.style.display = 'flex';
        prev.className = `lp-selected-card ${book.is_available ? 'ready' : 'warning-quota'}`;
        const coverImg = book.cover_url || '/placeholder-book.png';

        // Physical copies selection dropdown if multiple copies exist
        let copySelectorHtml = '';
        if (book.copies && book.copies.length > 0) {
          copySelectorHtml = `
            <div style="margin-top:6px;display:flex;align-items:center;gap:8px;">
              <label style="font-size:0.75rem;font-weight:700;color:#334155;">Copy Barcode:</label>
              <select id="circSelectedCopyBarcode" class="lp-search-input" style="padding:4px 8px;font-size:0.8rem;font-weight:700;width:auto;" onchange="updateSelectedCopyBarcode(this.value)">
                ${book.copies.map(c => {
                  const isAvail = (c.availability_status === 'AVAILABLE' || c.status === 'AVAILABLE');
                  const selectedAttr = (c.barcode === book.copy_barcode) ? 'selected' : '';
                  return `<option value="${escapeHtml(c.barcode)}" ${selectedAttr} ${!isAvail ? 'disabled' : ''}>
                    Copy #${c.copy_number}: ${escapeHtml(c.barcode)} (${isAvail ? 'Available' : 'Issued'})
                  </option>`;
                }).join('')}
              </select>
            </div>
          `;
        }

        prev.innerHTML = `
          <img src="${escapeHtml(coverImg)}" class="lp-selected-card-thumb" onerror="this.src='/placeholder-book.png'">
          <div class="lp-selected-card-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-weight:800;font-size:1.05rem;color:#111827;">${escapeHtml(book.title)}</span>
              ${book.is_available 
                ? `<span class="lp-search-badge eligible">✓ In Stock (${book.available_copies} of ${book.total_copies} Copies)</span>` 
                : `<span class="lp-search-badge quota-reached"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Out of Stock (0 Copies Available)</span>`}
            </div>
            <div style="font-size:0.82rem;color:#64748B;margin-top:4px;display:flex;flex-wrap:wrap;gap:12px;">
              <span>Author: <strong>${escapeHtml(book.author)}</strong></span>
              <span>Shelf: <strong>${escapeHtml(book.shelf_location)}</strong></span>
              ${book.isbn ? `<span>ISBN: <strong>${escapeHtml(book.isbn)}</strong></span>` : ''}
              ${book.category ? `<span>Category: <strong>${escapeHtml(book.category)}</strong></span>` : ''}
            </div>
            ${copySelectorHtml}
            ${!book.is_available ? `<div style="font-size:0.8rem;color:#DC3545;font-weight:800;margin-top:4px;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Book is out of stock and cannot be issued right now.</div>` : ''}
          </div>
          <button type="button" class="lp-change-btn" onclick="clearSelectedBookForIssue()">✕ Change</button>
        `;
      }

      checkIssueReadiness();
    }

    function updateSelectedCopyBarcode(barcodeVal) {
      if (activeCheckoutBook) {
        activeCheckoutBook.copy_barcode = barcodeVal;
      }
    }

    function clearSelectedBookForIssue() {
      activeCheckoutBook = null;
      const input = document.getElementById('circBookInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      const prev = document.getElementById('circBookPreview');
      if (prev) {
        prev.style.display = 'none';
        prev.innerHTML = '';
      }
      checkIssueReadiness();
    }

    // ─────────────────────────────────────────────────────────────────
    // 3. ISSUE DESK READINESS CHECK & SUBMIT
    // ─────────────────────────────────────────────────────────────────
    function checkIssueReadiness() {
      const btn = document.getElementById('circConfirmIssueBtn');
      const hint = document.getElementById('circIssueReadinessHint');
      if (!btn) return;

      if (!activeCheckoutMember && !activeCheckoutBook) {
        btn.disabled = true;
        btn.innerText = 'CONFIRM ISSUE';
        if (hint) {
          hint.innerText = 'Select Student & Book to Issue';
          hint.style.color = '#64748B';
        }
        return;
      }

      if (!activeCheckoutMember) {
        btn.disabled = true;
        btn.innerText = 'SELECT STUDENT FIRST';
        if (hint) {
          hint.innerText = 'Please search and select a borrower student';
          hint.style.color = '#0B5ED7';
        }
        return;
      }

      if (!activeCheckoutBook) {
        btn.disabled = true;
        btn.innerText = 'SELECT BOOK FIRST';
        if (hint) {
          hint.innerText = 'Please search and select a book to issue';
          hint.style.color = '#0B5ED7';
        }
        return;
      }

      // Check member quota
      if (!activeCheckoutMember.can_borrow) {
        btn.disabled = true;
        btn.innerText = `QUOTA REACHED (MAX ${activeCheckoutMember.borrowing_limit} BOOKS)`;
        if (hint) {
 hint.innerText = ` ${activeCheckoutMember.name} has reached maximum quota of ${activeCheckoutMember.borrowing_limit} books`;
          hint.style.color = '#DC3545';
        }
        return;
      }

      // Check book stock
      if (!activeCheckoutBook.is_available) {
        btn.disabled = true;
        btn.innerText = 'BOOK OUT OF STOCK';
        if (hint) {
 hint.innerText = ` '${activeCheckoutBook.title}' has 0 available copies in stock`;
          hint.style.color = '#DC3545';
        }
        return;
      }

      // All good!
      btn.disabled = false;
      btn.innerText = `CONFIRM ISSUE TO ${activeCheckoutMember.name.toUpperCase()}`;
      if (hint) {
 hint.innerText = `✓ Ready! ${activeCheckoutMember.borrowing_limit - activeCheckoutMember.active_count} loan spot(s) remaining for this member.`;
        hint.style.color = '#059669';
      }
    }

    async function submitCirculationIssue() {
      if (!activeCheckoutMember) {
 alert(' Please select a student or borrower first.');
        return;
      }
      if (!activeCheckoutBook) {
 alert(' Please select a book to issue.');
        return;
      }
      if (!activeCheckoutMember.can_borrow) {
 alert(` Cannot issue book: Member ${activeCheckoutMember.name} has reached maximum quota (${activeCheckoutMember.borrowing_limit} books).`);
        return;
      }
      if (!activeCheckoutBook.is_available) {
 alert(` Cannot issue book: '${activeCheckoutBook.title}' has 0 copies available in stock.`);
        return;
      }

      const days = document.getElementById('circLoanDays')?.value || 14;
      // Get selected copy barcode from select dropdown or cached book copy
      const copyDropdown = document.getElementById('circSelectedCopyBarcode');
      const targetBarcode = (copyDropdown && copyDropdown.value) ? copyDropdown.value : (activeCheckoutBook.copy_barcode || activeCheckoutBook.barcode_id);

      try {
        const res = await fetch('/admin/api/circulation/issue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            member_id: activeCheckoutMember.id,
            student_id: activeCheckoutMember.student_id,
            admission_no: activeCheckoutMember.admission_no,
            phone: activeCheckoutMember.phone,
            book_id: activeCheckoutBook.id,
            barcode: targetBarcode,
            due_days: days
          })
        });
        const data = await res.json();
        if (data.status === 'success') {
          // 1. Show immediate success popup to librarian
          if (typeof showToast === 'function') {
 showToast(`Book '${data.book_title}' successfully issued to ${data.member_name}! Due: ${data.due_date}`, 'success', ' Book Issued');
          } else {
 alert(` ${data.message}`);
          }

          // 2. Clear selections & reset Issue Station smoothly without hard reload
          clearSelectedBookForIssue();
          clearSelectedMemberForIssue();

          // 3. Play chime sound once
          if (typeof playNotificationChime === 'function') {
            playNotificationChime();
          }
        } else {
          if (typeof showToast === 'function') {
 showToast(data.message, 'error', ' Issue Failed');
          } else {
 alert(` ${data.message}`);
          }
        }
      } catch (e) {
        if (typeof showToast === 'function') {
 showToast('Circulation issue error: ' + e.message, 'error', ' Network Error');
        } else {
          alert('Circulation issue error: ' + e.message);
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // 4. CIRCULATION RULES REAL EDITING
    // ─────────────────────────────────────────────────────────────────
    function toggleCirculationRulesEdit(show) {
      const viewBox = document.getElementById('circRulesViewBox');
      const editBox = document.getElementById('circRulesEditBox');
      const editBtn = document.getElementById('circEditRulesBtn');
      if (!viewBox || !editBox) return;

      const shouldShow = (show !== undefined) ? show : (editBox.style.display === 'none');
      if (shouldShow) {
        viewBox.style.display = 'none';
        editBox.style.display = 'block';
        if (editBtn) editBtn.style.display = 'none';
      } else {
        viewBox.style.display = 'block';
        editBox.style.display = 'none';
        if (editBtn) editBtn.style.display = 'inline-flex';
      }
    }

    async function saveCirculationRules() {
      const stuLimit = parseInt(document.getElementById('cfgStudentMaxBooks').value, 10);
      const stuDays = parseInt(document.getElementById('cfgStudentDays').value, 10);
      const teaLimit = parseInt(document.getElementById('cfgTeacherMaxBooks').value, 10);
      const teaDays = parseInt(document.getElementById('cfgTeacherDays').value, 10);
      const staLimit = parseInt(document.getElementById('cfgStaffMaxBooks').value, 10);
      const fineRate = parseInt(document.getElementById('cfgFineRate').value, 10);
      const graceDays = parseInt(document.getElementById('cfgGraceDays').value, 10);
      const lostFee = parseInt(document.getElementById('cfgLostFee').value, 10);

      if (isNaN(stuLimit) || stuLimit < 1) return alert('Student limit must be at least 1 book.');
      if (isNaN(stuDays) || stuDays < 1) return alert('Student loan duration must be at least 1 day.');
      if (isNaN(teaLimit) || teaLimit < 1) return alert('Teacher limit must be at least 1 book.');
      if (isNaN(teaDays) || teaDays < 1) return alert('Teacher loan duration must be at least 1 day.');
      if (isNaN(fineRate) || fineRate < 0) return alert('Fine rate cannot be negative.');
      if (isNaN(graceDays) || graceDays < 0) return alert('Grace period cannot be negative.');

      const saveBtn = document.getElementById('circSaveRulesBtn');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerText = 'Saving...';
      }

      try {
        const res = await fetch('/admin/api/circulation/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_max_books: stuLimit,
            loan_duration_days: stuDays,
            teacher_max_books: teaLimit,
            teacher_loan_days: teaDays,
            staff_max_books: staLimit,
            fine_per_day: fineRate,
            grace_period_days: graceDays,
            lost_book_charge: lostFee
          })
        });
        const data = await res.json();

        if (data.status === 'success') {
          activeCirculationRules = data.settings;

          // Update View Displays live
          document.getElementById('dispStudentLimit').innerText = `${stuLimit} books`;
          document.getElementById('dispStudentDays').innerText = stuDays;
          document.getElementById('dispTeacherLimit').innerText = `${teaLimit} books`;
          document.getElementById('dispTeacherDays').innerText = teaDays;
          if (document.getElementById('dispStaffLimit')) document.getElementById('dispStaffLimit').innerText = `${staLimit} books`;
          document.getElementById('dispFineRate').innerText = `₹${fineRate}/day`;
          document.getElementById('dispGraceDays').innerText = graceDays;
          if (document.getElementById('dispLostFee')) document.getElementById('dispLostFee').innerText = `₹${lostFee}`;

          // Close edit mode
          toggleCirculationRulesEdit(false);

          // Update loan duration select default
          const loanSelect = document.getElementById('circLoanDays');
          if (loanSelect) {
            loanSelect.value = String(stuDays);
          }

 alert(' ' + data.message);
        } else {
 alert(' ' + data.message);
        }
      } catch (e) {
        alert('Failed to save settings: ' + e.message);
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
 saveBtn.innerText = ' Save Rules';
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // 5. RETURN BOOKS — REUSABLE STUDENT SEARCH & BORROWER RETURNS
    // ─────────────────────────────────────────────────────────────────
    function handleReturnMemberSearchInput(val) {
      clearTimeout(returnMemberSearchDebounceTimer);
      returnMemberSearchDebounceTimer = setTimeout(() => {
        searchMembersForReturn(val);
      }, 250);
    }

    async function searchMembersForReturn(queryOverride) {
      const q = (queryOverride !== undefined ? queryOverride : (document.getElementById('circReturnMemberInput')?.value || '')).trim();
      const dd = document.getElementById('circReturnMemberDropdown');
      if (!dd) return;

      try {
        const res = await fetch('/admin/api/circulation/search-students', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q })
        });
        const data = await res.json();

        if (data.status === 'success' && data.students && data.students.length > 0) {
          dd.style.display = 'block';
          dd.innerHTML = data.students.map(s => {
            const avatarChar = (s.name && s.name[0]) ? s.name[0].toUpperCase() : 'S';
            const borrowedBadge = s.active_count > 0 
              ? `<span class="lp-search-badge" style="background:#EFF6FF;color:#0B5ED7;font-weight:800;">${s.active_count} Borrowed Books</span>`
              : `<span class="lp-search-badge" style="background:#F1F5F9;color:#64748B;">0 Books Borrowed</span>`;
            const fineBadge = s.total_fines > 0 
              ? `<span class="lp-search-badge fine-warning">Fine: ₹${s.total_fines}</span>` 
              : '';

            return `
              <div class="lp-search-item" onclick="selectMemberForReturn(${JSON.stringify(s).replace(/"/g, '&quot;')})">
                <div class="lp-search-item-avatar">${avatarChar}</div>
                <div class="lp-search-item-info">
                  <div class="lp-search-item-title">${escapeHtml(s.name)}</div>
                  <div class="lp-search-item-sub">
                    <span class="lp-search-badge role">${escapeHtml(s.role || 'student')}</span>
                    ${s.admission_no ? `<span>Adm: <strong>${escapeHtml(s.admission_no)}</strong></span>` : ''}
                    ${s.class ? `<span>Class: <strong>${escapeHtml(s.class)}${s.section ? ' (' + escapeHtml(s.section) + ')' : ''}</strong></span>` : ''}
                    ${s.phone ? `<span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg> ${escapeHtml(s.phone)}</span>` : ''}
                  </div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                  ${borrowedBadge}
                  ${fineBadge}
                </div>
              </div>
            `;
          }).join('');
        } else if (data.status === 'error') {
          dd.style.display = 'block';
          dd.innerHTML = `
            <div style="padding:14px;text-align:center;color:#DC2626;font-size:0.85rem;background:#FEF2F2;">
 Search error: ${escapeHtml(data.message || 'Server error')}
            </div>
          `;
        } else {
          dd.style.display = 'block';
          dd.innerHTML = `
            <div style="padding:16px;text-align:center;color:#64748B;font-size:0.85rem;">
              No students found matching "<strong>${escapeHtml(q)}</strong>".
            </div>
          `;
        }
      } catch (e) {
        console.error('Return member search error:', e);
        dd.style.display = 'block';
        dd.innerHTML = `
          <div style="padding:14px;text-align:center;color:#DC2626;font-size:0.85rem;background:#FEF2F2;">
 Network error searching students. Please try again.
          </div>
        `;
      }
    }

    function selectMemberForReturn(student) {
      activeReturnMember = student;
      const dd = document.getElementById('circReturnMemberDropdown');
      if (dd) dd.style.display = 'none';

      const input = document.getElementById('circReturnMemberInput');
      if (input) input.value = student.name;

      const card = document.getElementById('circReturnMemberCard');
      if (card) {
        card.style.display = 'flex';
        card.className = 'lp-selected-card ready';
        const avatarChar = (student.name && student.name[0]) ? student.name[0].toUpperCase() : 'S';

        card.innerHTML = `
          <div class="lp-selected-card-avatar">${avatarChar}</div>
          <div class="lp-selected-card-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-weight:800;font-size:1.05rem;color:#111827;">${escapeHtml(student.name)}</span>
              <span class="lp-search-badge role">${escapeHtml(student.role || 'student')}</span>
              <span class="lp-search-badge eligible" id="retBadgeBorrowedCount">${student.active_count} Active Loans</span>
            </div>
            <div style="font-size:0.82rem;color:#64748B;margin-top:4px;display:flex;flex-wrap:wrap;gap:12px;">
              <span>Adm No: <strong>${escapeHtml(student.admission_no || 'N/A')}</strong></span>
              <span>Class: <strong>${escapeHtml(student.class || 'N/A')}${student.section ? ' (' + escapeHtml(student.section) + ')' : ''}</strong></span>
              ${student.phone ? `<span>Phone: <strong>${escapeHtml(student.phone)}</strong></span>` : ''}
              ${student.total_fines > 0 ? `<span style="color:#DC3545;font-weight:700;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Outstanding Fines: ₹${student.total_fines}</span>` : ''}
            </div>
          </div>
          <button type="button" class="lp-change-btn" onclick="clearSelectedMemberForReturn()">✕ Switch Student</button>
        `;
      }

      document.getElementById('circReturnStudentBooksSection').style.display = 'block';
      loadStudentIssuedBooks(student.id);
    }

    function clearSelectedMemberForReturn() {
      activeReturnMember = null;
      const input = document.getElementById('circReturnMemberInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      const card = document.getElementById('circReturnMemberCard');
      if (card) {
        card.style.display = 'none';
        card.innerHTML = '';
      }
      document.getElementById('circReturnStudentBooksSection').style.display = 'none';
      document.getElementById('circReturnIssuedList').innerHTML = '';
    }

    function refreshReturnStudentLoans() {
      if (activeReturnMember) {
        loadStudentIssuedBooks(activeReturnMember.id);
      }
    }

    async function loadStudentIssuedBooks(userId) {
      const list = document.getElementById('circReturnIssuedList');
      if (!list) return;

      list.innerHTML = `
        <div style="padding:24px;text-align:center;color:#64748B;">
          <span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Loading issued books...</span>
        </div>
      `;

      try {
        const res = await fetch('/admin/api/circulation/student-active-loans', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: userId })
        });
        const data = await res.json();

        if (data.status === 'success') {
          const header = document.getElementById('circReturnBooksHeader');
          if (header) {
            header.innerHTML = `Currently Borrowed Books (${data.total_count} Books) ${data.total_fines > 0 ? '<span style="color:#DC3545;font-weight:800;font-size:0.85rem;margin-left:8px;">• Total Late Fines: ₹' + data.total_fines + '</span>' : ''}`;
          }

          const badgeCount = document.getElementById('retBadgeBorrowedCount');
          if (badgeCount) badgeCount.innerText = `${data.total_count} Active Loans`;

          if (data.loans.length === 0) {
            list.innerHTML = `
              <div style="background:#ECFDF5;border:1.5px solid #86EFAC;border-radius:12px;padding:24px;text-align:center;color:#065F46;">
                <div style="font-size:1.5rem;margin-bottom:6px;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><polygon points='12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2'/></svg></div>
                <div style="font-weight:800;font-size:1.05rem;">All Clear! No Books Currently Issued</div>
                <div style="font-size:0.85rem;color:#047857;margin-top:4px;">This student has returned all borrowed books and has zero active loans.</div>
              </div>
            `;
          } else {
            list.innerHTML = data.loans.map(l => {
              const coverImg = l.cover_url || '/placeholder-book.png';
              const isOverdue = l.is_overdue;
              const statusPill = isOverdue
                ? `<span class="lp-status-pill overdue" style="font-size:0.75rem;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> ${l.days_overdue} days late (Fine: ₹${l.fine})</span>`
                : `<span class="lp-status-pill available" style="font-size:0.75rem;">✓ On Time</span>`;

              return `
                <div class="lp-return-book-card">
                  <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:0;">
                    <img src="${escapeHtml(coverImg)}" style="width:44px;height:62px;object-fit:cover;border-radius:6px;border:1px solid #CBD5E1;background:#F8FAFC;" onerror="this.src='/placeholder-book.png'">
                    <div style="flex:1;min-width:0;">
                      <div style="font-weight:800;color:#111827;font-size:0.95rem;line-height:1.3;">${escapeHtml(l.book_title)}</div>
                      <div style="font-size:0.8rem;color:#64748B;margin-top:2px;">By ${escapeHtml(l.book_author || 'Unknown')}</div>
                      <div style="font-size:0.78rem;color:#334155;margin-top:4px;display:flex;flex-wrap:wrap;gap:10px;">
                        <span>Barcode: <strong style="color:#0B5ED7;">${escapeHtml(l.barcode || 'N/A')}</strong></span>
                        <span>Shelf: <strong>${escapeHtml(l.shelf_location || 'A-1')}</strong></span>
                      </div>
                    </div>
                  </div>

                  <div style="display:flex;flex-direction:column;align-items:center;gap:4px;min-width:140px;">
                    <div style="font-size:0.78rem;color:#64748B;">Issued: <strong>${escapeHtml(l.issue_date || 'N/A')}</strong></div>
                    <div style="font-size:0.78rem;color:#334155;">Due: <strong>${escapeHtml(l.due_date || 'N/A')}</strong></div>
                    ${statusPill}
                  </div>

                  <div style="flex-shrink:0;">
                    <button type="button" class="btn-success" style="padding:10px 16px;font-weight:800;font-size:0.88rem;display:inline-flex;align-items:center;gap:6px;" onclick="returnStudentBookPrompt(${l.transaction_id}, '${escapeHtml(l.book_title)}', ${l.fine || 0})">
                      <span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span> <span>Return Book</span>
                    </button>
                  </div>
                </div>
              `;
            }).join('');
          }
        } else {
          list.innerHTML = `<div style="color:#DC3545;padding:16px;">Error loading loans: ${escapeHtml(data.message)}</div>`;
        }
      } catch (e) {
        list.innerHTML = `<div style="color:#DC3545;padding:16px;">Failed to load loans: ${escapeHtml(e.message)}</div>`;
      }
    }

    async function returnStudentBookPrompt(txId, bookTitle, fineAmount) {
      let msg = `Confirm return for '${bookTitle}'?`;
      if (fineAmount > 0) {
 msg = ` OVERDUE FINE CALCULATED: ₹${fineAmount}\n\nBook '${bookTitle}' is overdue. Confirm book check-in and apply fine?`;
      }

      if (!confirm(msg)) return;

      try {
        const res = await fetch('/admin/api/circulation/return', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transaction_id: txId })
        });
        const data = await res.json();

        if (data.status === 'success') {
 let alertMsg = ` ${data.message}`;
          if (data.fine > 0) alertMsg += `\nOverdue Fine Recorded: ₹${data.fine}`;
 if (data.reservation_alert) alertMsg += `\n ${data.reservation_alert}`;
          alert(alertMsg);

          // Refresh the student's loans immediately without page reload
          if (activeReturnMember) {
            loadStudentIssuedBooks(activeReturnMember.id);
          }
        } else {
 alert(` ${data.message}`);
        }
      } catch (e) {
        alert('Return error: ' + e.message);
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // 6. DIRECT BARCODE RETURN (SCANNER STATION)
    // ─────────────────────────────────────────────────────────────────
    async function submitCirculationReturn() {
      const barcode = document.getElementById('circReturnBarcode').value.trim();
      if (!barcode) return;
      try {
        const res = await fetch('/admin/api/circulation/return', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ barcode })
        });
        const data = await res.json();
        const resDiv = document.getElementById('circReturnResult');
        resDiv.style.display = 'block';
        if (data.status === 'success') {
          resDiv.innerHTML = `
            <div style="color:#146C43;font-weight:800;font-size:1.05rem;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='#16A34A' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M22 11.08V12a10 10 0 1 1-5.93-9.14'/><polyline points='22 4 12 14.01 9 11.01'/></svg> Check-in Successful!</div>
            <div style="font-size:0.9rem;color:#111827;margin-top:4px;">${data.message}</div>
            ${data.fine > 0 ? `<div style="color:#DC3545;font-weight:700;margin-top:4px;">Overdue Fine Calculated: ₹${data.fine} (${data.days_overdue} days late)</div>` : '<div style="color:#198754;font-size:0.8rem;margin-top:2px;">Returned on time with ₹0 fine.</div>'}
            ${data.reservation_alert ? `<div style="color:#0B5ED7;font-weight:700;margin-top:4px;">${data.reservation_alert}</div>` : ''}
          `;
          document.getElementById('circReturnBarcode').value = '';

          // If a student is currently selected in Return Books, refresh their list
          if (activeReturnMember) {
            loadStudentIssuedBooks(activeReturnMember.id);
          }
        } else {
          resDiv.innerHTML = `<span style="color:#DC3545;font-weight:700;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg> ${data.message}</span>`;
        }
      } catch (e) {
        alert('Return error: ' + e.message);
      }
    }

    async function rapidReturnPrompt(txId, btnElement) {
      if (!confirm('Confirm return for this issued book?')) return;
      try {
        const res = await fetch('/admin/api/circulation/return', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transaction_id: txId })
        });
        const data = await res.json();
        if (data.status === 'success') {
          if (typeof showToast === 'function') {
 showToast(data.message, 'success', ' Book Returned');
          } else {
            alert(data.message);
          }
          if (btnElement && btnElement.closest('tr')) {
            const tr = btnElement.closest('tr');
            tr.style.opacity = '0.4';
            tr.style.pointerEvents = 'none';
            setTimeout(() => tr.remove(), 600);
          }
          if (typeof playNotificationChime === 'function') {
            playNotificationChime();
          }
        } else {
          if (typeof showToast === 'function') {
 showToast(data.message, 'error', ' Return Failed');
          } else {
            alert(data.message);
          }
        }
      } catch (e) {
        if (typeof showToast === 'function') {
 showToast(e.message, 'error', ' Network Error');
        } else {
          alert(e.message);
        }
      }
    }

    async function renewLoan(txId) {
      try {
        const res = await fetch('/admin/api/circulation/renew', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transaction_id: txId, extend_days: 14 })
        });
        const data = await res.json();
        alert(data.message);
        window.location.reload();
      } catch (e) {
        alert(e.message);
      }
    }

    // Helper to safely escape strings in HTML templates
    function escapeHtml(str) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // ─────────────────────────────────────────────────────────────────
    // Member Drawer & Digital Pass
    // ─────────────────────────────────────────────────────────────────
    async function openMemberDrawer(userId) {
      const drawer = document.getElementById('lpMemberDrawer');
      const overlay = document.getElementById('lpDrawerOverlay');
      const body = document.getElementById('lpMemberDrawerBody');
      body.innerHTML = '<p style="color:#94A3B8;text-align:center;padding:40px;">Loading profile dossier...</p>';
      
      overlay.classList.add('active');
      drawer.classList.add('open');

      try {
        const res = await fetch(`/admin/api/member/${userId}`);
        const data = await res.json();
        const m = data.member;

        const isSuspended = m.is_banned == 1 || m.status === 'suspended';

        // Cache loaded member for editing
        window.currentDossierMember = m;
        window.currentDossierData = data;

        renderMemberDossierView(false);
      } catch (e) {
        console.error('Member drawer load error:', e);
        body.innerHTML = `
          <div style="padding:24px;text-align:center;color:#DC2626;background:#FEF2F2;border-radius:12px;border:1px solid #FECACA;">
            <div style="font-size:1.5rem;margin-bottom:6px;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='#D97706' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z'/><line x1='12' y1='9' x2='12' y2='13'/><line x1='12' y1='17' x2='12.01' y2='17'/></svg></div>
            <div style="font-weight:800;font-size:0.95rem;">Failed to load member profile</div>
            <div style="font-size:0.8rem;color:#991B1B;margin-top:4px;">${escapeHtml(e.message || 'Server error')}</div>
            <button class="btn-secondary" style="margin-top:12px;padding:6px 12px;font-size:0.8rem;" onclick="openMemberDrawer('${userId}')"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg> Retry</button>
          </div>
        `;
      }
    }

    function renderMemberDossierView(isEditMode = false) {
      const m = window.currentDossierMember;
      const data = window.currentDossierData;
      const body = document.getElementById('lpMemberDrawerBody');
      if (!m || !body) return;

      const isSuspended = m.is_banned == 1 || m.status === 'suspended';

      if (isEditMode) {
        body.innerHTML = `
          <div style="background:#F8FAFC;border:1.5px solid #CBD5E1;border-radius:14px;padding:18px;margin-bottom:18px;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
              <h4 style="margin:0;font-size:1rem;font-weight:800;color:#0F172A;display:flex;align-items:center;gap:6px;">
                <span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></span> Edit Member Information
              </h4>
              <button type="button" class="btn-secondary" style="padding:4px 10px;font-size:0.78rem;" onclick="renderMemberDossierView(false)">
 ✕ Cancel
              </button>
            </div>

            <form id="editMemberForm" onsubmit="saveMemberProfile(event, '${m.id}')" style="display:flex;flex-direction:column;gap:12px;">
              <div>
                <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Full Name *</label>
                <input type="text" id="editMemName" class="lp-scanner-input" value="${escapeHtml(m.name || '')}" required style="width:100%;font-size:0.88rem;padding:8px 12px;">
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div>
                  <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Role</label>
                  <select id="editMemRole" class="lp-scanner-input" style="width:100%;font-size:0.88rem;padding:8px 12px;">
                    <option value="student" ${m.role === 'student' ? 'selected' : ''}>Student</option>
                    <option value="teacher" ${m.role === 'teacher' ? 'selected' : ''}>Teacher</option>
                    <option value="staff" ${m.role === 'staff' ? 'selected' : ''}>Staff</option>
                    <option value="librarian" ${m.role === 'librarian' ? 'selected' : ''}>Librarian</option>
                    <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>Admin</option>
                  </select>
                </div>
                <div>
                  <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Admission No / Roll</label>
                  <input type="text" id="editMemAdmission" class="lp-scanner-input" value="${escapeHtml(m.admission_no || '')}" style="width:100%;font-size:0.88rem;padding:8px 12px;">
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div>
                  <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Class / Grade</label>
                  <input type="text" id="editMemClass" class="lp-scanner-input" value="${escapeHtml(m.class || '')}" placeholder="e.g. 10" style="width:100%;font-size:0.88rem;padding:8px 12px;">
                </div>
                <div>
                  <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Section</label>
                  <input type="text" id="editMemSection" class="lp-scanner-input" value="${escapeHtml(m.section || '')}" placeholder="e.g. A" style="width:100%;font-size:0.88rem;padding:8px 12px;">
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div>
                  <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Phone Number</label>
                  <input type="text" id="editMemPhone" class="lp-scanner-input" value="${escapeHtml(m.phone || '')}" style="width:100%;font-size:0.88rem;padding:8px 12px;">
                </div>
                <div>
                  <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Student / Member ID</label>
                  <input type="text" id="editMemStudentId" class="lp-scanner-input" value="${escapeHtml(m.student_id || '')}" style="width:100%;font-size:0.88rem;padding:8px 12px;">
                </div>
              </div>

              <div>
                <label style="display:block;font-size:0.75rem;font-weight:700;color:#475569;margin-bottom:4px;">Email Address</label>
                <input type="email" id="editMemEmail" class="lp-scanner-input" value="${escapeHtml(m.email || '')}" style="width:100%;font-size:0.88rem;padding:8px 12px;">
              </div>

              <div style="display:flex;gap:10px;margin-top:8px;">
                <button type="submit" class="btn-primary" style="flex:1;padding:10px;font-weight:800;">
 Save Changes
                </button>
                <button type="button" class="btn-secondary" style="padding:10px 16px;" onclick="renderMemberDossierView(false)">
                  Cancel
                </button>
              </div>
            </form>
          </div>
        `;
        return;
      }

      body.innerHTML = `
        <!-- Digital Library Pass Card -->
        <div class="lp-digital-pass">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <div>
              <span style="font-size:0.75rem;letter-spacing:0.08em;opacity:0.8;">LIBRIKA DIGITAL PASS</span>
              <h2 style="font-size:1.35rem;font-weight:800;margin:4px 0 0 0;">${escapeHtml(m.name)}</h2>
              <div style="font-size:0.8rem;opacity:0.9;">${escapeHtml(String(m.role || 'STUDENT').toUpperCase())} &bull; ${escapeHtml(m.class ? 'Class ' + m.class + (m.section ? ' (' + m.section + ')' : '') : 'General')}</div>
            </div>
            <div style="font-size:1.8rem;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M22 10v6M2 10l10-5 10 5-10 5z'/><path d='M6 12v5c0 2 2 3 6 3s6-1 6-3v-5'/></svg></div>
          </div>
          <div class="lp-pass-barcode">
            <div style="font-family:monospace;font-weight:800;color:#0B5ED7;font-size:1.1rem;letter-spacing:2px;">${escapeHtml(m.admission_no || m.student_id || `MEM-${m.id}`)}</div>
          </div>
        </div>

        <!-- Action Bar: Edit Profile & Suspension Control -->
        <div style="display:flex;align-items:center;justify-content:space-between;background:#F8FAFC;padding:12px 14px;border-radius:10px;margin-bottom:16px;border:1px solid #E2E8F0;flex-wrap:wrap;gap:8px;">
          <div>
            <div style="font-size:0.72rem;color:#64748B;font-weight:700;letter-spacing:0.04em;">ACCOUNT STATUS</div>
            <div style="font-weight:800;font-size:0.9rem;color:${isSuspended ? '#DC2626' : '#16A34A'};display:flex;align-items:center;gap:6px;margin-top:2px;">
              <span>${isSuspended ? '● Suspended / Restricted' : '● Active & Authorized'}</span>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="btn-primary" style="padding:6px 14px;font-size:0.78rem;font-weight:800;display:inline-flex;align-items:center;gap:5px;" onclick="renderMemberDossierView(true)">
              <span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></span> Edit Profile
            </button>
            <button class="btn-${isSuspended ? 'success' : 'danger'}" style="padding:6px 12px;font-size:0.78rem;font-weight:700;" onclick="toggleMemberStatus('${m.id}', ${!isSuspended})">
              ${isSuspended ? 'Unsuspend' : 'Suspend'}
            </button>
          </div>
        </div>

        <!-- Member Key Details Grid -->
        <div style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;padding:14px;margin-bottom:16px;">
          <div style="font-size:0.75rem;font-weight:800;color:#64748B;letter-spacing:0.04em;margin-bottom:10px;">MEMBER CONTACT & ACADEMIC INFO</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:0.83rem;">
            <div>
              <div style="color:#64748B;font-size:0.72rem;">Admission No:</div>
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(m.admission_no || 'N/A')}</div>
            </div>
            <div>
              <div style="color:#64748B;font-size:0.72rem;">Student ID:</div>
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(m.student_id || 'N/A')}</div>
            </div>
            <div>
              <div style="color:#64748B;font-size:0.72rem;">Class & Section:</div>
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(m.class ? m.class + (m.section ? ' (' + m.section + ')' : '') : 'N/A')}</div>
            </div>
            <div>
              <div style="color:#64748B;font-size:0.72rem;">Phone:</div>
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(m.phone || 'N/A')}</div>
            </div>
            <div style="grid-column:span 2;">
              <div style="color:#64748B;font-size:0.72rem;">Email:</div>
              <div style="font-weight:700;color:#0F172A;">${escapeHtml(m.email || 'N/A')}</div>
            </div>
          </div>
        </div>

        <!-- Overview Stats -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;">
          <div style="background:#F8FAFC;padding:12px;border-radius:12px;border:1px solid #E2E8F0;">
            <span style="font-size:0.75rem;color:#64748B;">Active Books</span>
            <div style="font-size:1.25rem;font-weight:800;color:#0B5ED7;">${data.activeLoans.length} of ${data.borrowingLimit || 3} Limit</div>
          </div>
          <div style="background:#F8FAFC;padding:12px;border-radius:12px;border:1px solid #E2E8F0;">
            <span style="font-size:0.75rem;color:#64748B;">Pending Fines</span>
            <div style="font-size:1.25rem;font-weight:800;color:#DC3545;">₹${data.totalFines}</div>
          </div>
        </div>

        <!-- Currently Borrowed -->
        <h4 style="font-weight:800;margin:0 0 10px 0;font-size:0.95rem;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z'/><path d='M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'/></svg> Currently Borrowed Books (${data.activeLoans.length})</h4>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:20px;">
          ${data.activeLoans.length === 0 ? '<p style="color:#94A3B8;font-size:0.85rem;padding:10px;background:#F8FAFC;border-radius:8px;">No active borrowed books.</p>' : data.activeLoans.map(l => `
            <div style="padding:10px;border-radius:10px;background:#F8FAFC;border:1px solid #E2E8F0;display:flex;justify-content:space-between;align-items:center;">
              <div>
                <div style="font-weight:700;font-size:0.85rem;">${escapeHtml(l.book_title)}</div>
                <div style="font-size:0.72rem;color:#64748B;">Due: ${escapeHtml(new Date(l.due_date).toLocaleDateString())} &bull; Barcode: ${escapeHtml(l.book_barcode || 'N/A')}</div>
              </div>
              ${l.is_overdue ? `<span class="lp-status-pill overdue">${l.days_overdue}d late (₹${l.fine})</span>` : '<span class="lp-status-pill available">Active</span>'}
            </div>
          `).join('')}
        </div>

        <!-- History -->
        <h4 style="font-weight:800;margin:0 0 10px 0;font-size:0.95rem;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/><line x1='16' y1='13' x2='8' y2='13'/><line x1='16' y1='17' x2='8' y2='17'/></svg> Reading & Loan History (${data.historyLoans.length})</h4>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${data.historyLoans.length === 0 ? '<p style="color:#94A3B8;font-size:0.85rem;">No past return history recorded.</p>' : data.historyLoans.slice(0, 5).map(h => `
            <div style="font-size:0.8rem;color:#64748B;padding:6px 0;border-bottom:1px solid #F1F5F9;">
              ✓ Returned <strong>${escapeHtml(h.book_title)}</strong> on ${escapeHtml(new Date(h.return_date).toLocaleDateString())}
            </div>
          `).join('')}
        </div>
      `;
    }

    async function saveMemberProfile(e, userId) {
      e.preventDefault();
      const payload = {
        name: document.getElementById('editMemName')?.value || '',
        role: document.getElementById('editMemRole')?.value || 'student',
        admission_no: document.getElementById('editMemAdmission')?.value || '',
        class: document.getElementById('editMemClass')?.value || '',
        section: document.getElementById('editMemSection')?.value || '',
        phone: document.getElementById('editMemPhone')?.value || '',
        student_id: document.getElementById('editMemStudentId')?.value || '',
        email: document.getElementById('editMemEmail')?.value || ''
      };

      try {
        const res = await fetch(`/admin/api/member/${userId}/update`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
          alert('Member profile updated successfully!');
          // Re-fetch and re-render drawer
          await openMemberDrawer(userId);
          // Also optionally reload or update table row if visible
        } else {
          alert(d.error || 'Failed to update member profile');
        }
      } catch (err) {
        alert('Error saving member profile: ' + err.message);
      }
    }

    async function toggleMemberStatus(userId, shouldSuspend) {
      const action = shouldSuspend ? 'suspend' : 'unsuspend';
      if (!confirm(`Are you sure you want to ${action} this account?`)) return;
      try {
        const res = await fetch(`/admin/api/member/${userId}/toggle-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ suspend: shouldSuspend })
        });
        const d = await res.json();
        if (d.success) {
          alert(`Account has been ${shouldSuspend ? 'suspended' : 'activated'} successfully.`);
          openMemberDrawer(userId);
          const badge = document.getElementById(`member-status-${userId}`);
          if (badge) {
            badge.className = `lp-status-pill ${shouldSuspend ? 'overdue' : 'available'}`;
            badge.textContent = shouldSuspend ? 'Suspended' : 'Active';
          }
        } else {
          alert(d.error || 'Failed to update member status');
        }
      } catch (e) {
        alert('Network error while updating status');
      }
    }

    function closeMemberDrawer() {
      const drawer = document.getElementById('lpMemberDrawer');
      const overlay = document.getElementById('lpDrawerOverlay');
      if (drawer) drawer.classList.remove('open');
      if (overlay) overlay.classList.remove('active');
    }

    // ─────────────────────────────────────────────────────────────────
    let currentImportFile = null;
    let currentImportBatchId = null;
    let currentImportPreviewData = null;
    let currentPreviewFilter = 'all';

    function downloadMemberCsvTemplate() {
      window.location.href = '/admin/api/members/template';
    }

    function openExportMembersModal() {
      openModal('exportMembersModal');
    }

    function submitExportMembers(e) {
      e.preventDefault();
      const role = document.getElementById('exportRole').value;
      const status = document.getElementById('exportStatus').value;
      const className = document.getElementById('exportClass').value.trim();
      const section = document.getElementById('exportSection').value.trim();
      const search = document.getElementById('exportSearch').value.trim();

      const params = new URLSearchParams();
      if (role) params.set('role', role);
      if (status) params.set('status', status);
      if (className) params.set('class', className);
      if (section) params.set('section', section);
      if (search) params.set('search', search);

      closeModal('exportMembersModal');
      window.location.href = '/admin/api/members/export?' + params.toString();
    }

    function openImportMembersModal() {
      currentImportFile = null;
      currentImportBatchId = null;
      currentImportPreviewData = null;
      currentPreviewFilter = 'all';

      // Reset file input and display
      const fileInput = document.getElementById('csvFileInput');
      if (fileInput) fileInput.value = '';
      const infoBox = document.getElementById('selectedFileInfo');
      if (infoBox) infoBox.style.display = 'none';

      showImportStep(1);
      openModal('importMembersModal');
    }

    function handleCsvFileDrop(e) {
      e.preventDefault();
      const dropzone = document.getElementById('csvDropzone');
      if (dropzone) {
        dropzone.style.borderColor = '#93C5FD';
        dropzone.style.background = '#F8FAFC';
      }
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        processPickedCsvFile(e.dataTransfer.files[0]);
      }
    }

    function handleCsvFilePicked(e) {
      if (e.target && e.target.files && e.target.files.length > 0) {
        processPickedCsvFile(e.target.files[0]);
      }
    }

    function processPickedCsvFile(file) {
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.csv')) {
        alert('Please select a valid CSV (.csv) file.');
        return;
      }
      currentImportFile = file;

      const infoBox = document.getElementById('selectedFileInfo');
      const nameDisp = document.getElementById('fileNameDisplay');
      const sizeDisp = document.getElementById('fileSizeDisplay');

      if (nameDisp) nameDisp.textContent = file.name;
      if (sizeDisp) {
        const kb = (file.size / 1024).toFixed(1);
        sizeDisp.textContent = `${kb} KB • Ready for preview`;
      }
      if (infoBox) infoBox.style.display = 'block';
    }

    function showImportStep(step) {
      const s1 = document.getElementById('importStep1');
      const s2 = document.getElementById('importStep2');
      const s3 = document.getElementById('importStep3');

      const pill1 = document.getElementById('importStepPill1');
      const pill2 = document.getElementById('importStepPill2');
      const pill3 = document.getElementById('importStepPill3');

      const btnBack = document.getElementById('btnBackToUpload');
      const btnValidate = document.getElementById('btnProcessCsv');
      const btnCommit = document.getElementById('btnConfirmCommit');

      if (s1) s1.style.display = (step === 1) ? 'block' : 'none';
      if (s2) s2.style.display = (step === 2) ? 'block' : 'none';
      if (s3) s3.style.display = (step === 3) ? 'block' : 'none';

      // Update pills
      [pill1, pill2, pill3].forEach((p, idx) => {
        if (!p) return;
        if (idx + 1 === step) {
          p.style.color = '#2563EB';
          p.style.fontWeight = '700';
          p.style.borderBottomColor = '#2563EB';
        } else if (idx + 1 < step) {
          p.style.color = '#16A34A';
          p.style.fontWeight = '600';
          p.style.borderBottomColor = '#16A34A';
        } else {
          p.style.color = '#94A3B8';
          p.style.fontWeight = '600';
          p.style.borderBottomColor = 'transparent';
        }
      });

      // Update footer buttons
      if (btnBack) btnBack.style.display = (step === 2) ? 'inline-flex' : 'none';
      if (btnValidate) btnValidate.style.display = (step === 1) ? 'inline-flex' : 'none';
      if (btnCommit) btnCommit.style.display = (step === 2) ? 'inline-flex' : 'none';
    }

    async function submitParseCsvPreview() {
      if (!currentImportFile) {
        alert('Please choose or drop a CSV file to continue.');
        return;
      }

      const spinner = document.getElementById('importAnalyzingSpinner');
      const btnValidate = document.getElementById('btnProcessCsv');

      if (spinner) spinner.style.display = 'block';
      if (btnValidate) btnValidate.disabled = true;

      try {
        const formData = new FormData();
        formData.append('file', currentImportFile);

        const res = await fetch('/admin/api/members/import/preview', {
          method: 'POST',
          body: formData
        });

        const data = await res.json();

        if (spinner) spinner.style.display = 'none';
        if (btnValidate) btnValidate.disabled = false;

        if (!data.success) {
          alert('CSV Validation Failed: ' + (data.message || 'Unknown error'));
          return;
        }

        currentImportPreviewData = data;
        currentImportBatchId = data.batchId;

        // Populate Summary Stats
        const stats = data.summary || {};
        document.getElementById('statTotalRows').textContent = stats.totalRows || 0;
        document.getElementById('statToCreate').textContent = stats.toCreate || 0;
        document.getElementById('statToUpdate').textContent = stats.toUpdate || 0;
        document.getElementById('statUnchanged').textContent = stats.unchanged || 0;
        document.getElementById('statErrors').textContent = stats.errors || 0;

        document.getElementById('tabCountAll').textContent = stats.totalRows || 0;
        document.getElementById('tabCountCreate').textContent = stats.toCreate || 0;
        document.getElementById('tabCountUpdate').textContent = stats.toUpdate || 0;
        document.getElementById('tabCountUnchanged').textContent = stats.unchanged || 0;
        document.getElementById('tabCountErrors').textContent = stats.errors || 0;

        // Errors banner
        const errBanner = document.getElementById('importErrorsBanner');
        const errCount = document.getElementById('importErrorsCount');
        if (errBanner && errCount) {
          if (stats.errors > 0) {
            errBanner.style.display = 'block';
            errCount.textContent = stats.errors;
          } else {
            errBanner.style.display = 'none';
          }
        }

        // Render Rows
        filterPreviewRows('all');
        showImportStep(2);

      } catch (err) {
        if (spinner) spinner.style.display = 'none';
        if (btnValidate) btnValidate.disabled = false;
        alert('Network or processing error during CSV validation: ' + err.message);
      }
    }

    function filterPreviewRows(filter, btnElement) {
      currentPreviewFilter = filter;
      if (btnElement) {
        document.querySelectorAll('#importStep2 .lp-tab-btn').forEach(b => b.classList.remove('active'));
        btnElement.classList.add('active');
      }

      if (!currentImportPreviewData || !currentImportPreviewData.rows) return;

      const rows = currentImportPreviewData.rows.filter(r => {
        if (filter === 'all') return true;
        if (filter === 'create') return r.action === 'create';
        if (filter === 'update') return r.action === 'update';
        if (filter === 'unchanged') return r.action === 'unchanged';
        if (filter === 'error') return r.action === 'error';
        return true;
      });

      renderPreviewRowsTable(rows);
    }

    function renderPreviewRowsTable(rows) {
      const tbody = document.getElementById('importPreviewTableBody');
      if (!tbody) return;

      if (!rows || rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:24px;color:#94A3B8;">No records in this category.</td></tr>`;
        return;
      }

      tbody.innerHTML = rows.map(r => {
        let badgeHtml = '';
        if (r.action === 'create') {
          badgeHtml = '<span style="background:#DCFCE7;color:#15803D;font-weight:800;font-size:0.72rem;padding:3px 8px;border-radius:12px;display:inline-block;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z"/></svg> NEW</span>';
        } else if (r.action === 'update') {
          badgeHtml = '<span style="background:#FEF3C7;color:#B45309;font-weight:800;font-size:0.72rem;padding:3px 8px;border-radius:12px;display:inline-block;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg> UPDATE</span>';
        } else if (r.action === 'unchanged') {
          badgeHtml = '<span style="background:#F1F5F9;color:#64748B;font-weight:700;font-size:0.72rem;padding:3px 8px;border-radius:12px;display:inline-block;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg> UNCHANGED</span>';
        } else if (r.action === 'error') {
          badgeHtml = '<span style="background:#FEE2E2;color:#B91C1C;font-weight:800;font-size:0.72rem;padding:3px 8px;border-radius:12px;display:inline-block;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg> ERROR</span>';
        }

        // Details column
        let detailsHtml = '';
        if (r.action === 'error') {
          detailsHtml = `<span style="color:#DC2626;font-weight:600;">${(r.errors || []).join('; ') || 'Invalid record'}</span>`;
        } else if (r.action === 'update') {
          const diffs = r.diffs || [];
          if (diffs.length > 0) {
            detailsHtml = diffs.map(d => 
              `<span style="background:#EFF6FF;border:1px solid #BFDBFE;color:#1E40AF;padding:2px 6px;border-radius:4px;font-size:0.72rem;margin-right:4px;display:inline-block;">` +
              `<strong>${d.field}:</strong> ${d.oldValue || '(blank)'} ➔ ${d.newValue}</span>`
            ).join(' ');
          } else {
            detailsHtml = '<span style="color:#64748B;font-style:italic;">No changes detected</span>';
          }
        } else if (r.action === 'create') {
          detailsHtml = `<span style="color:#16A34A;">Ready to create new user profile</span>`;
        } else if (r.action === 'unchanged') {
          detailsHtml = `<span style="color:#64748B;font-style:italic;">Existing profile identical to CSV</span>`;
        }

        // Warnings badge if any
        if (r.warnings && r.warnings.length > 0) {
 detailsHtml += ` <span style="background:#FEF9C3;color:#854D0E;padding:2px 6px;border-radius:4px;font-size:0.7rem;display:inline-block;" title="${r.warnings.join('; ')}"> ${r.warnings.length} warning(s)</span>`;
        }

        const idInfo = r.raw ? (r.raw['Admission Number'] || r.raw['Employee ID'] || r.raw['Username'] || r.raw['Mobile'] || '-') : '-';

        return `
          <tr style="border-bottom:1px solid #F1F5F9;">
            <td style="padding:8px 12px;font-weight:700;color:#64748B;">#${r.rowNumber}</td>
            <td style="padding:8px 12px;">${badgeHtml}</td>
            <td style="padding:8px 12px;font-weight:700;color:#0F172A;">${(r.parsed && r.parsed.name) || (r.raw && r.raw['Full Name']) || '-'}</td>
            <td style="padding:8px 12px;text-transform:capitalize;color:#475569;">${(r.parsed && r.parsed.role) || (r.raw && r.raw['Role']) || '-'}</td>
            <td style="padding:8px 12px;color:#334155;font-family:monospace;font-size:0.75rem;">${idInfo}</td>
            <td style="padding:8px 12px;max-width:320px;">${detailsHtml}</td>
          </tr>
        `;
      }).join('');
    }

    async function submitCommitImport() {
      if (!currentImportBatchId) {
        alert('No staged import batch found. Please re-upload your CSV.');
        return;
      }

      const chkSkip = document.getElementById('chkSkipErrors');
      const chkUpdate = document.getElementById('chkUpdateExisting');
      const btnCommit = document.getElementById('btnConfirmCommit');

      if (!confirm('Are you ready to commit this import? Valid changes will be applied to the database.')) {
        return;
      }

      if (btnCommit) {
        btnCommit.disabled = true;
        btnCommit.textContent = 'Applying Changes...';
      }

      try {
        const res = await fetch('/admin/api/members/import/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            batchId: currentImportBatchId,
            options: {
              skipErrors: chkSkip ? chkSkip.checked : true,
              updateExisting: chkUpdate ? chkUpdate.checked : true
            }
          })
        });

        const data = await res.json();
        if (btnCommit) {
          btnCommit.disabled = false;
          btnCommit.innerHTML = '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:4px;"><polyline points="20 6 9 17 4 12"/></svg> Confirm &amp; Apply Import';
        }

        if (!data.success) {
          alert('Import Commit Failed: ' + (data.message || 'Unknown error'));
          return;
        }

        // Render Step 3 Report
        const resStats = data.results || {};
        document.getElementById('reportCreated').textContent = resStats.created || 0;
        document.getElementById('reportUpdated').textContent = resStats.updated || 0;
        document.getElementById('reportUnchanged').textContent = resStats.unchanged || 0;
        document.getElementById('reportErrors').textContent = resStats.errors || 0;
        document.getElementById('reportBatchId').textContent = currentImportBatchId;

        const btnErrPost = document.getElementById('btnDownloadErrorsPost');
        if (btnErrPost) {
          btnErrPost.style.display = (resStats.errors > 0) ? 'inline-flex' : 'none';
        }

        // Hide back and commit buttons in footer on completion
        const btnBack = document.getElementById('btnBackToUpload');
        if (btnBack) btnBack.style.display = 'none';
        if (btnCommit) btnCommit.style.display = 'none';

        showImportStep(3);

      } catch (err) {
        if (btnCommit) {
          btnCommit.disabled = false;
          btnCommit.innerHTML = '<svg class="erp-icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:4px;"><polyline points="20 6 9 17 4 12"/></svg> Confirm &amp; Apply Import';
        }
        alert('Network or server error committing import: ' + err.message);
      }
    }

    function downloadCurrentImportErrorReport() {
      if (!currentImportBatchId) {
        alert('No active batch ID for error reporting.');
        return;
      }
      window.location.href = `/admin/api/members/import/${currentImportBatchId}/error-report`;
    }

    // ─────────────────────────────────────────────────────────────────
    
    // AI Copilot Interactive Chat
    // ─────────────────────────────────────────────────────────────────
    function sendAiPrompt(promptText) {
      document.getElementById('lpAiInput').value = promptText;
      sendAiMessage();
    }

    async function sendAiMessage() {
      const input = document.getElementById('lpAiInput');
      const msg = input.value.trim();
      if (!msg) return;

      const body = document.getElementById('lpAiChatBody');
      const userBubble = document.createElement('div');
      userBubble.className = 'lp-ai-msg user';
      userBubble.textContent = msg;
      body.appendChild(userBubble);
      input.value = '';

      const botBubble = document.createElement('div');
      botBubble.className = 'lp-ai-msg bot';
      botBubble.innerHTML = '<em>Thinking...</em>';
      body.appendChild(botBubble);
      body.scrollTop = body.scrollHeight;

      try {
        const res = await fetch('/admin/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: msg })
        });
        const data = await res.json();
        const replyText = data.reply || data.response || (data.status === 'error' ? (data.message || 'Error occurred.') : 'I am here to help you manage your library.');
        botBubble.innerHTML = replyText.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        body.scrollTop = body.scrollHeight;
      } catch (e) {
        botBubble.textContent = 'Sorry, could not process request right now. Please try again.';
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // Studio & Jitsi Live Meeting Actions
    // ─────────────────────────────────────────────────────────────────
    function switchStudioTab(tabId, btn) {
      document.querySelectorAll('.studio-tab-pane').forEach(el => el.style.display = 'none');
      document.querySelectorAll('.lp-tabs-bar .lp-tab-btn').forEach(b => {
        if (b.id && b.id.startsWith('btn-tab-studio-')) b.classList.remove('active');
      });
      const targetPane = document.getElementById('studio-tab-' + tabId);
      if (targetPane) targetPane.style.display = 'block';
      if (btn) btn.classList.add('active');
    }

    function copyStudioLink(mCode, mId, mUid) {
      const roomSlug = mUid ? `meet/${mUid}` : (mId && String(mId).startsWith('mtg_') ? `meet/${mId}` : `studio/meeting/${encodeURIComponent(mId || mCode)}`);
      const url = `${window.location.origin}/${roomSlug}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
 alert(` Meeting invite link copied to clipboard!\n\nLink: ${url}\nMeeting Code: ${mCode}`);
        }).catch(() => {
          prompt('Copy this meeting link:', url);
        });
      } else {
        prompt('Copy this meeting link:', url);
      }
    }

    async function endStudioMeeting(id) {
      if (!confirm('Are you sure you want to end this live meeting for all participants?')) return;
      try {
        const res = await fetch(`/api/studio/sessions/${id}/end`, { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          alert('Live meeting ended successfully.');
          window.location.href = '/admin?module=studio';
        } else {
          alert('Failed to end meeting: ' + (data.message || 'Error'));
        }
      } catch (err) {
        alert('Error ending meeting: ' + err.message);
      }
    }

    async function deleteStudioMeeting(id) {
      if (!confirm('Are you sure you want to cancel and delete this scheduled meeting?')) return;
      try {
        const res = await fetch(`/api/studio/sessions/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
          alert('Meeting deleted.');
          window.location.href = '/admin?module=studio';
        } else {
          alert('Failed to delete: ' + (data.message || 'Error'));
        }
      } catch (err) {
        alert('Error: ' + err.message);
      }
    }

    async function submitScheduleStudioMeeting(e) {
      e.preventDefault();
      const title = document.getElementById('studioMeetingTitle').value.trim();
      const className = document.getElementById('studioMeetingClass').value.trim();
      const scheduledStart = document.getElementById('studioMeetingStart').value;
      const durationMinutes = parseInt(document.getElementById('studioMeetingDuration').value, 10) || 60;
      const description = document.getElementById('studioMeetingDesc').value.trim();

      if (!title || !scheduledStart) {
        alert('Please provide meeting title and start date/time');
        return;
      }

      try {
        const res = await fetch('/api/meetings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            className,
            scheduledStart,
            durationMinutes,
            description,
            meetingType: 'CLASS',
            sessionType: 'CLASS'
          })
        });
        const data = await res.json();
        if (data.success) {
          const m = data.meeting;
 alert(` Meeting scheduled successfully!\n\nMeeting Code: ${m.meetingCode}\nShare Link: ${m.shareUrl || '/meet/' + m.uid}`);
          closeModal('scheduleStudioModal');
          window.location.href = '/admin?module=studio';
        } else {
          alert('Failed to schedule meeting: ' + (data.message || 'Unknown error'));
        }
      } catch (err) {
        alert('Network error: ' + err.message);
      }
    }


    // ─────────────────────────────────────────────────────────────────
    // Reservations & Moderation Actions
    // ─────────────────────────────────────────────────────────────────
    async function approveReservation(resId) {
      const res = await fetch(`/admin/api/reservation/${resId}/approve`, { method: 'POST' });
      const data = await res.json();
      if (data.status === 'success') { alert('Reservation approved and copy allocated!'); window.location.reload(); }
      else alert(data.message);
    }

    async function rejectReservation(resId) {
      const res = await fetch(`/admin/api/reservation/${resId}/reject`, { method: 'POST' });
      const data = await res.json();
      if (data.status === 'success') { alert('Reservation rejected.'); window.location.reload(); }
      else alert(data.message);
    }

    async function approveReview(id) {
      await fetch(`/admin/api/review/${id}/approve`, { method: 'POST' });
      alert('Review approved for public display!');
      window.location.reload();
    }

    async function rejectReview(id) {
      await fetch(`/admin/api/review/${id}/reject`, { method: 'POST' });
      alert('Review rejected.');
      window.location.reload();
    }

    // ─────────────────────────────────────────────────────────────────
    // E-Library Tab Navigation
    // ─────────────────────────────────────────────────────────────────
    function switchElibraryTab(tabId, btn) {
      document.querySelectorAll('.elib-tab-pane').forEach(el => el.style.display = 'none');
      document.querySelectorAll('.lp-tab-btn[id^="btn-tab-elib-"]').forEach(b => b.classList.remove('active'));
      const targetPane = document.getElementById('elib-tab-' + tabId);
      if (targetPane) targetPane.style.display = 'block';
      if (btn) btn.classList.add('active');
    }

    // ─────────────────────────────────────────────────────────────────
    // Edit Book Modal Handlers
    // ─────────────────────────────────────────────────────────────────
    function openEditBookModal(id, title, author, isbn, totalCopies, shelfLocation) {
      openEditBookModalFull(id);
    }

    async function openEditBookModalFull(bookId) {
      if (!bookId) return;
      let book = (window.CATALOG_BOOKS_DATA || []).find(b => String(b.id) === String(bookId));
      if (!book || !book.summary) {
        try {
          const res = await fetch(`/admin/api/books/${encodeURIComponent(bookId)}`);
          const data = await res.json();
          if (data.success && data.book) book = data.book;
        } catch (e) {}
      }

      document.getElementById('ebId').value = book ? book.id : bookId;
      document.getElementById('ebTitle').value = book ? (book.title || '') : '';
      document.getElementById('ebAuthor').value = book ? (book.author || '') : '';
      document.getElementById('ebIsbn').value = book ? (book.isbn || '') : '';
      document.getElementById('ebPublisher').value = book ? (book.publisher || '') : '';
      document.getElementById('ebEdition').value = book ? (book.edition || '') : '';
      document.getElementById('ebYear').value = book ? (book.publication_year || '') : '';
      document.getElementById('ebLanguage').value = book ? (book.language || 'English') : 'English';
      document.getElementById('ebCategory').value = book ? (book.category || book.genre || book.subject || '') : '';
      document.getElementById('ebCopies').value = book ? (book.total_copies || 1) : 1;
      document.getElementById('ebLocation').value = book ? (book.shelf_location || '') : '';
      document.getElementById('ebSummary').value = book ? (book.summary || book.synopsis || '') : '';
      document.getElementById('ebDescription').value = book ? (book.description || '') : '';

      openModal('editBookModal');
    }

    async function submitEditBookForm(e) {
      e.preventDefault();
      const id = document.getElementById('ebId').value;
      const btn = document.getElementById('btnSaveBookDetails');
 if (btn) { btn.disabled = true; btn.textContent = ' Saving...'; }

      const payload = {
        title: document.getElementById('ebTitle').value.trim(),
        author: document.getElementById('ebAuthor').value.trim(),
        isbn: document.getElementById('ebIsbn').value.trim(),
        publisher: document.getElementById('ebPublisher')?.value.trim() || '',
        edition: document.getElementById('ebEdition')?.value.trim() || '',
        publication_year: document.getElementById('ebYear')?.value.trim() || '',
        language: document.getElementById('ebLanguage')?.value.trim() || 'English',
        category: document.getElementById('ebCategory')?.value.trim() || '',
        genre: document.getElementById('ebCategory')?.value.trim() || '',
        total_copies: parseInt(document.getElementById('ebCopies').value, 10) || 1,
        shelf_location: document.getElementById('ebLocation').value.trim(),
        summary: document.getElementById('ebSummary')?.value.trim() || '',
        synopsis: document.getElementById('ebSummary')?.value.trim() || '',
        description: document.getElementById('ebDescription')?.value.trim() || ''
      };

      try {
        const res = await fetch(`/admin/api/books/${id}/edit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
          alert('Book catalog details & metadata updated successfully!');
          closeModal('editBookModal');
          window.location.reload();
        } else {
          alert(data.error || 'Failed to update book.');
        }
      } catch (err) {
        alert('Network error while updating book.');
      } finally {
 if (btn) { btn.disabled = false; btn.textContent = ' Save Book Information'; }
      }
    }

    async function deleteBookAdmin(bookId, bookTitle) {
      if (!confirm(`Are you sure you want to permanently delete "${bookTitle}" and all its physical copies from the library catalog? This action cannot be undone.`)) {
        return;
      }
      try {
        const res = await fetch(`/admin/api/books/${encodeURIComponent(bookId)}/delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          }
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (typeof showToast === 'function') {
            showToast(data.message || 'Book removed successfully', 'success');
          } else {
            alert(data.message || 'Book removed successfully');
          }
          const row = document.getElementById(`book-group-row-${bookId}`);
          if (row) row.remove();
          const treeRow = document.getElementById(`copies-group-${bookId}`);
          if (treeRow) treeRow.remove();
        } else {
          const err = data.error || data.message || 'Failed to remove book';
          if (typeof showToast === 'function') {
            showToast(err, 'error');
          } else {
            alert(err);
          }
        }
      } catch (err) {
        alert('Network error while deleting book: ' + err.message);
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // ─────────────────────────────────────────────────────────────────
    // SMART CAMERA BOOK SCANNER & BARCODE STICKER WORKFLOW
    // Front cam on Desktop, Back cam on Mobile, AI Extraction,
    // Google Books Store Metadata & Printable Code128 Barcode Labels
    // ─────────────────────────────────────────────────────────────────

    let smartCameraStream = null;
    let currentFacingMode = isMobileDevice() ? 'environment' : 'user';
    let alwaysFlippedModel = false; // Default normal orientation (NOT inverted/mirrored) so book text reads properly left-to-right
    let frontSnapBase64 = null;
    let backSnapBase64 = null;
    let frontSnapMeta = { width: 0, height: 0, sizeKb: 0, format: 'JPEG' };
    let lastSmartScanResult = null;
    let currentSavedBook = null;

    function toggleFlippedModel() {
      alwaysFlippedModel = !alwaysFlippedModel;
      const video = document.getElementById('smartBookVideo');
      if (video) {
        video.style.transform = alwaysFlippedModel ? 'scaleX(-1)' : 'none';
      }
      const btn = document.getElementById('btnFlippedModelToggle');
      if (btn) {
 btn.innerHTML = alwaysFlippedModel ? ' Mirror: ON' : ' Mirror: OFF';
        btn.style.background = alwaysFlippedModel ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.15)';
        btn.style.color = alwaysFlippedModel ? '#38BDF8' : '#94A3B8';
      }
      logDebugStep('01', `Camera Mirror ${alwaysFlippedModel ? 'ACTIVE' : 'OFF'} (Google Lens AI auto-reads both normal & mirrored)`, 'Orientation toggle');
    }

    function isMobileDevice() {
      return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
             (window.innerWidth <= 768 && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
    }

    function getDebugTimestamp() {
      const d = new Date();
      return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
    }

    function logDebugStep(stepNum, stepTitle, details = '', isError = false) {
      const consoleEl = document.getElementById('smartScanDebugConsole');
      const badgeEl = document.getElementById('debugStepBadge');
      if (!consoleEl) return;

      const time = getDebugTimestamp();
      const stepStr = `[${String(stepNum).padStart(2, '0')}]`;
 const prefix = isError ? '' : (stepNum === '15' ? '' : '▶');
      const logLine = `${stepStr} [${time}] ${prefix} ${stepTitle}${details ? ': ' + details : ''}\n`;

      if (consoleEl.textContent.includes('Standby') || consoleEl.textContent.includes('ready. Awaiting')) {
        consoleEl.textContent = '';
      }

      consoleEl.textContent += logLine;
      consoleEl.scrollTop = consoleEl.scrollHeight;

      if (badgeEl) {
        if (isError) {
          badgeEl.textContent = `Step [${stepNum}] Error`;
          badgeEl.style.background = '#991B1B';
          badgeEl.style.color = '#FFF';
        } else if (stepNum === '15') {
          badgeEl.textContent = 'Completed';
          badgeEl.style.background = '#065F46';
          badgeEl.style.color = '#FFF';
        } else {
          badgeEl.textContent = `Step [${stepNum}] Running`;
          badgeEl.style.background = '#1E40AF';
          badgeEl.style.color = '#FFF';
        }
      }
    }

    function copyDebugLog() {
      const consoleEl = document.getElementById('smartScanDebugConsole');
      const btn = document.getElementById('btnCopyDebugLog');
      if (!consoleEl) return;
      const text = consoleEl.textContent || '';
      navigator.clipboard.writeText(text).then(() => {
        if (btn) {
          const orig = btn.innerHTML;
 btn.innerHTML = '✓ Copied!';
          setTimeout(() => { btn.innerHTML = orig; }, 2200);
        }
      }).catch(() => {
        alert('Log copied:\n\n' + text.slice(0, 600));
      });
    }

    function clearDebugLog() {
      const consoleEl = document.getElementById('smartScanDebugConsole');
      const badgeEl = document.getElementById('debugStepBadge');
      if (consoleEl) {
 consoleEl.textContent = `[--] [${getDebugTimestamp()}] Debug console cleared. Ready for next scan.\n`;
      }
      if (badgeEl) {
        badgeEl.textContent = 'Standby';
        badgeEl.style.background = '#334155';
        badgeEl.style.color = '#94A3B8';
      }
    }

    async function initAddBookWorkflow() {
      resetSmartScannerState();
      await fetchNextBookId();
      await startSmartCamera();
    }

    function closeAddBookModal() {
      stopSmartCamera();
      closeModal('addBookModal');
    }

    function resetSmartScannerState() {
      frontSnapBase64 = null;
      backSnapBase64 = null;
      frontSnapMeta = { width: 0, height: 0, sizeKb: 0, format: 'JPEG' };
      lastSmartScanResult = null;

      const imgF = document.getElementById('imgFrontPreview');
      const phF = document.getElementById('txtFrontPlaceholder');
      const bdgF = document.getElementById('badgeFrontStatus');
      const btnSnapF = document.getElementById('btnSnapFront');
      if (imgF) { imgF.src = ''; imgF.style.display = 'none'; }
      if (phF) phF.style.display = 'block';
      if (bdgF) {
        bdgF.textContent = 'Required';
        bdgF.style.background = '#DBEAFE';
        bdgF.style.color = '#1D4ED8';
      }
 if (btnSnapF) { btnSnapF.disabled = false; btnSnapF.textContent = ' Snap'; }

      const imgB = document.getElementById('imgBackPreview');
      const phB = document.getElementById('txtBackPlaceholder');
      const bdgB = document.getElementById('badgeBackStatus');
      const btnSnapB = document.getElementById('btnSnapBack');
      const slotB = document.getElementById('slotBackCover');

      if (imgB) { imgB.src = ''; imgB.style.display = 'none'; }
      if (phB) phB.style.display = 'block';
      if (bdgB) {
        bdgB.textContent = 'Optional';
        bdgB.style.background = '#E2E8F0';
        bdgB.style.color = '#475569';
      }
      if (btnSnapB) btnSnapB.disabled = true;
      if (slotB) {
        slotB.style.borderColor = '#CBD5E1';
        slotB.style.background = '#F8FAFC';
      }

      const btnRun = document.getElementById('btnRunSmartScan');
      if (btnRun) {
        btnRun.disabled = true;
        btnRun.style.opacity = '0.5';
        btnRun.style.cursor = 'not-allowed';
      }

      const btnDirectBack = document.getElementById('btnDirectSnapBack');
      if (btnDirectBack) {
        btnDirectBack.disabled = true;
        btnDirectBack.style.background = 'rgba(255,255,255,0.15)';
        btnDirectBack.style.color = '#FFF';
        btnDirectBack.style.boxShadow = 'none';
      }

      const guide = document.getElementById('cameraGuidelineText');
      if (guide) guide.textContent = 'Align book cover inside 2:3 frame';

      const scanSec = document.getElementById('smartScannerSection');
      const procBanner = document.getElementById('smartScanProcessing');
      const verifSec = document.getElementById('smartBookVerificationSection');
      if (scanSec) scanSec.style.display = 'block';
      if (procBanner) procBanner.style.display = 'none';
      if (verifSec) verifSec.style.display = 'none';

      clearDebugLog();
    }

    async function startSmartCamera() {
      stopSmartCamera();
      const video = document.getElementById('smartBookVideo');
      const fallback = document.getElementById('cameraFallbackNotice');
      const badge = document.getElementById('cameraDeviceBadge');
      const flipLbl = document.getElementById('cameraFlipLabel');

      const isMobile = isMobileDevice();
      if (badge) {
        badge.textContent = isMobile
 ? (currentFacingMode === 'user' ? ' Mobile Front' : ' Mobile Back')
 : (currentFacingMode === 'user' ? ' Front Webcam' : ' External Cam');
      }
      if (flipLbl) {
        flipLbl.textContent = (currentFacingMode === 'user') ? 'Flip' : 'Flip';
      }

      // Always apply flipped model to preview so preview matches flipped capture
      if (video) {
        video.style.transform = alwaysFlippedModel ? 'scaleX(-1)' : 'none';
      }

      try {
        const constraints = {
          video: {
            facingMode: currentFacingMode === 'user' ? 'user' : { ideal: 'environment' },
            width: { ideal: 1920, min: 1280 },
            height: { ideal: 1080, min: 720 }
          },
          audio: false
        };
        smartCameraStream = await navigator.mediaDevices.getUserMedia(constraints);
        if (video) {
          video.srcObject = smartCameraStream;
          await video.play().catch(() => {});
          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;
          logDebugStep('01', 'Camera initialized', `Resolution: ${vw}x${vh}, Flipped model: ${alwaysFlippedModel ? 'ACTIVE (Characters read properly)' : 'INACTIVE'}, Aspect-ratio: 2:3 portrait`);
        }
        if (fallback) fallback.style.display = 'none';
      } catch (err) {
        console.warn('Camera stream error:', err);
        logDebugStep('01', 'Camera initialization failed', err.message, true);
        if (fallback) fallback.style.display = 'flex';
      }
    }

    function stopSmartCamera() {
      if (smartCameraStream) {
        try {
          smartCameraStream.getTracks().forEach(t => t.stop());
        } catch(e) {}
        smartCameraStream = null;
      }
    }

    function flipSmartCamera() {
      currentFacingMode = (currentFacingMode === 'user') ? 'environment' : 'user';
      alwaysFlippedModel = (currentFacingMode === 'user');
      const btn = document.getElementById('btnFlippedModelToggle');
      if (btn) {
 btn.innerHTML = alwaysFlippedModel ? ' Mirror: ON' : ' Mirror: OFF';
        btn.style.background = alwaysFlippedModel ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.15)';
        btn.style.color = alwaysFlippedModel ? '#38BDF8' : '#94A3B8';
      }
      startSmartCamera();
    }

    function toggleManualEntryMode() {
      const verifSec = document.getElementById('smartBookVerificationSection');
      const scanSec = document.getElementById('smartScannerSection');
      const btn = document.getElementById('btnToggleManual');

      if (verifSec.style.display === 'none' || !verifSec.style.display) {
        stopSmartCamera();
        scanSec.style.display = 'none';
        verifSec.style.display = 'block';
 if (btn) btn.textContent = ' Camera Scan';
        fetchNextBookId();
      } else {
        scanSec.style.display = 'block';
        verifSec.style.display = 'none';
 if (btn) btn.textContent = ' Manual Entry';
        startSmartCamera();
      }
    }

    /**
     * Captures high-res video frame with precise 2:3 portrait center-crop
     * and always uses the flipped model so characters and text are read properly for OCR
     */
    function captureVideoFrame() {
      const video = document.getElementById('smartBookVideo');
      const canvas = document.getElementById('smartBookCanvas') || document.createElement('canvas');
      if (!video || !video.videoWidth || !video.videoHeight) return null;

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const targetAspect = 2 / 3; // Standard 2:3 portrait book aspect ratio

      let cropW, cropH, cropX, cropY;
      const currentAspect = vw / vh;

      if (currentAspect > targetAspect) {
        // Video is wider than 2:3 (e.g. 16:9 webcam). Crop sides to center 2:3
        cropH = vh;
        cropW = Math.round(vh * targetAspect);
        cropX = Math.round((vw - cropW) / 2);
        cropY = 0;
      } else {
        // Video is taller than 2:3 (e.g. 9:16 mobile). Crop top & bottom
        cropW = vw;
        cropH = Math.round(vw / targetAspect);
        cropX = 0;
        cropY = Math.round((vh - cropH) / 2);
      }

      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext('2d');

      // Always use flipped model to capture the book so characters read properly left-to-right
      if (alwaysFlippedModel) {
        ctx.translate(cropW, 0);
        ctx.scale(-1, 1);
      }

      ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

      // High-quality JPEG for maximum OCR and barcode legibility
      const base64 = canvas.toDataURL('image/jpeg', 0.92);
      const sizeBytes = Math.round((base64.length * 3) / 4);
      const sizeKb = Math.round((sizeBytes / 1024) * 10) / 10;

      return {
        base64,
        width: cropW,
        height: cropH,
        sizeKb,
        format: 'JPEG'
      };
    }

    function showCameraHudNotification(icon, title, subtitle, durationMs = 4500) {
      const hud = document.getElementById('smartCameraHudOverlay');
      const ic = document.getElementById('smartHudIcon');
      const t = document.getElementById('smartHudTitle');
      const s = document.getElementById('smartHudSub');
      if (!hud) return;
      if (ic) ic.textContent = icon;
      if (t) t.textContent = title;
      if (s) s.textContent = subtitle;
      hud.style.display = 'block';

      // Flash camera viewfinder border with bright green success pulse
      const cam = document.getElementById('smartCameraContainer');
      if (cam) {
        cam.style.borderColor = '#22C55E';
        cam.style.boxShadow = '0 0 24px rgba(34, 197, 94, 0.7)';
        setTimeout(() => {
          cam.style.borderColor = '#334155';
          cam.style.boxShadow = '0 6px 20px rgba(0,0,0,0.4)';
        }, 1200);
      }

      if (window._hudTimeout) clearTimeout(window._hudTimeout);
      window._hudTimeout = setTimeout(() => {
        if (hud) hud.style.display = 'none';
      }, durationMs);
    }

    function openManualEntryWithCovers() {
      const verifSec = document.getElementById('smartBookVerificationSection');
      if (!verifSec) return;
      verifSec.style.display = 'block';

      if (frontSnapBase64) {
        setCommonCover(frontSnapBase64);
        const scF = document.getElementById('showcaseFrontImg');
        const scFE = document.getElementById('showcaseFrontEmpty');
        if (scF) { scF.src = frontSnapBase64; scF.style.display = 'block'; }
        if (scFE) scFE.style.display = 'none';
      }
      if (backSnapBase64 && document.getElementById('cbfBackCoverUrl')) {
        document.getElementById('cbfBackCoverUrl').value = backSnapBase64;
        const scB = document.getElementById('showcaseBackImg');
        const scBE = document.getElementById('showcaseBackEmpty');
        if (scB) { scB.src = backSnapBase64; scB.style.display = 'block'; }
        if (scBE) scBE.style.display = 'none';
      }

      const idDisp = document.getElementById('cbfBookIdDisplay');
      const idInput = document.getElementById('cbfBookId');
      if (idInput && (!idInput.value || idInput.value === 'Loading...')) {
        fetch('/admin/api/books/next-id').then(r => r.json()).then(d => {
          if (d.nextBookId) {
            if (idDisp) idDisp.textContent = d.nextBookId;
            if (idInput) idInput.value = d.nextBookId;
          }
        }).catch(() => {});
      }

      verifSec.scrollIntoView({ behavior: 'smooth' });
    }

    function snapFrontCover() {
      const frame = captureVideoFrame();
      if (!frame) {
        alert('Camera not ready. Make sure camera access is allowed, or click "Upload Photos".');
        logDebugStep('02', 'Front image capture failed', 'Video stream not ready or frames empty', true);
        return;
      }
      setFrontCoverSnapshot(frame.base64, frame);
    }

    function setFrontCoverSnapshot(base64, meta = null) {
      frontSnapBase64 = base64;
      const img = document.getElementById('imgFrontPreview');
      const ph = document.getElementById('txtFrontPlaceholder');
      const badge = document.getElementById('badgeFrontStatus');
      const btnSnapF = document.getElementById('btnSnapFront');
      const btnSnapB = document.getElementById('btnSnapBack');
      const slotB = document.getElementById('slotBackCover');
      const btnRun = document.getElementById('btnRunSmartScan');
      const btnDirectFront = document.getElementById('btnDirectSnapFront');
      const btnDirectBack = document.getElementById('btnDirectSnapBack');
      const guide = document.getElementById('cameraGuidelineText');

      if (img) { img.src = base64; img.style.display = 'block'; }
      if (ph) ph.style.display = 'none';
      if (badge) {
 badge.textContent = '✓ Ready';
        badge.style.background = '#DCFCE7';
        badge.style.color = '#15803D';
      }
 if (btnSnapF) btnSnapF.textContent = ' Re-snap';

      // Update button directly under camera to show success & allow retake
      if (btnDirectFront) {
        btnDirectFront.innerHTML = '✓ Front Captured <span style="font-size:0.75rem;opacity:0.85;">(Retake)</span>';
        btnDirectFront.style.background = '#16A34A';
      }

      // Enable Slot 2 (Back Cover) in preview box and direct capture button below camera
      if (btnSnapB) btnSnapB.disabled = false;
      if (btnDirectBack) {
        btnDirectBack.disabled = false;
 btnDirectBack.innerHTML = ' Capture Back Cover';
        btnDirectBack.style.background = '#2563EB';
        btnDirectBack.style.color = '#FFF';
        btnDirectBack.style.boxShadow = '0 0 16px rgba(37,99,235,0.7)';
        btnDirectBack.style.border = '2px solid #60A5FA';
      }
      if (slotB) {
        slotB.style.borderColor = '#3B82F6';
        slotB.style.background = '#EFF6FF';
      }

      // Show In-Window HUD banner
 showCameraHudNotification('', 'Front Cover Captured!', 'Front image locked (2:3 portrait). Tap "Capture Back" or tap "Run Analyzer"!');

      // Show Action Hub directly below viewfinder
      const hub = document.getElementById('smartPostCaptureActionHub');
      if (hub) {
        hub.style.display = 'block';
        const hubBadge = document.getElementById('actionHubStatusBadge');
        const hubCount = document.getElementById('actionHubCoversCount');
 if (hubBadge) hubBadge.innerHTML = ' Front Cover Locked';
        if (hubCount) hubCount.textContent = '1 / 2 Covers Ready';
      }

      // Update Showcase gallery
      const scF = document.getElementById('showcaseFrontImg');
      const scFE = document.getElementById('showcaseFrontEmpty');
      if (scF) { scF.src = base64; scF.style.display = 'block'; }
      if (scFE) scFE.style.display = 'none';

      // Enable Primary "Run Book Analyzer" button
      if (btnRun) {
        btnRun.disabled = false;
        btnRun.style.opacity = '1';
        btnRun.style.cursor = 'pointer';
      }

      if (guide) guide.textContent = 'Front ready! Tap "Run Book Analyzer" or tap "Capture Back" for blurb/ISBN';

      // Log sequential steps [02], [03], [04]
      logDebugStep('02', 'Front image captured', `Flipped model applied: ${alwaysFlippedModel ? 'ON (Characters flipped for proper OCR legibility)' : 'OFF'}`);
      if (meta && meta.width) {
        frontSnapMeta = meta;
        logDebugStep('03', 'Image dimensions', `${meta.width}x${meta.height} (Aspect ratio: 2:3)`);
        logDebugStep('04', 'Image format/size', `${meta.format || 'JPEG'} / ${meta.sizeKb} KB`);
      } else {
        const testImg = new Image();
        testImg.onload = () => {
          const sizeKb = Math.round(((base64.length * 3) / 4 / 1024) * 10) / 10;
          frontSnapMeta = { width: testImg.naturalWidth, height: testImg.naturalHeight, sizeKb, format: 'JPEG' };
          logDebugStep('03', 'Image dimensions', `${testImg.naturalWidth}x${testImg.naturalHeight} (Aspect ratio: 2:3)`);
          logDebugStep('04', 'Image format/size', `JPEG / ${sizeKb} KB`);
        };
        testImg.src = base64;
      }
    }

    function snapBackCover() {
      const frame = captureVideoFrame();
      if (!frame) {
        alert('Camera not ready.');
        return;
      }
      setBackCoverSnapshot(frame.base64, frame);
    }

    function setBackCoverSnapshot(base64, meta = null) {
      backSnapBase64 = base64;
      const img = document.getElementById('imgBackPreview');
      const ph = document.getElementById('txtBackPlaceholder');
      const badge = document.getElementById('badgeBackStatus');
      const btnSnapB = document.getElementById('btnSnapBack');
      const btnDirectBack = document.getElementById('btnDirectSnapBack');
      const guide = document.getElementById('cameraGuidelineText');

      if (img) { img.src = base64; img.style.display = 'block'; }
      if (ph) ph.style.display = 'none';
      if (badge) {
 badge.textContent = '✓ Ready';
        badge.style.background = '#DCFCE7';
        badge.style.color = '#15803D';
      }
 if (btnSnapB) btnSnapB.textContent = ' Re-snap';

      // Update button directly under camera
      if (btnDirectBack) {
        btnDirectBack.innerHTML = '✓ Back Captured <span style="font-size:0.75rem;opacity:0.85;">(Retake)</span>';
        btnDirectBack.style.background = '#16A34A';
        btnDirectBack.style.borderColor = '#22C55E';
        btnDirectBack.style.boxShadow = '0 4px 14px rgba(22,163,74,0.4)';
      }

      // Show In-Window HUD banner
 showCameraHudNotification('', 'Back Cover Captured!', 'Both Front & Back covers ready! Tap "Run Analyzer" or "Fill Details" below!');

      // Update Action Hub directly below viewfinder
      const hub = document.getElementById('smartPostCaptureActionHub');
      if (hub) {
        hub.style.display = 'block';
        const hubBadge = document.getElementById('actionHubStatusBadge');
        const hubCount = document.getElementById('actionHubCoversCount');
 if (hubBadge) hubBadge.innerHTML = ' Both Front &amp; Back Covers Locked!';
        if (hubCount) hubCount.textContent = '2 / 2 Covers Ready';
      }

      // Update Showcase gallery
      const scB = document.getElementById('showcaseBackImg');
      const scBE = document.getElementById('showcaseBackEmpty');
      if (scB) { scB.src = base64; scB.style.display = 'block'; }
      if (scBE) scBE.style.display = 'none';

      if (guide) guide.textContent = 'Both covers captured! Tap "Run Book Analyzer & Catalog" below';

      const sizeKb = meta ? meta.sizeKb : Math.round(((base64.length * 3) / 4 / 1024) * 10) / 10;
      logDebugStep('02', 'Back image captured', `Back cover blurb & barcode attached (${sizeKb} KB)`);
    }

    function handleSingleSlotUpload(e, slot) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (evt) => {
        const base64 = evt.target.result;
        const testImg = new Image();
        testImg.onload = () => {
          const meta = {
            width: testImg.naturalWidth,
            height: testImg.naturalHeight,
            sizeKb: Math.round((file.size / 1024) * 10) / 10,
            format: (file.type ? file.type.replace('image/', '') : 'jpeg').toUpperCase()
          };
          if (slot === 'front') {
            setFrontCoverSnapshot(base64, meta);
          } else {
            setBackCoverSnapshot(base64, meta);
          }
        };
        testImg.src = base64;
      };
      reader.readAsDataURL(file);
    }

    function handleSmartPhotosUpload(e) {
      const files = e.target.files;
      if (!files || files.length === 0) return;

      const reader1 = new FileReader();
      reader1.onload = (evt1) => {
        const base64_1 = evt1.target.result;
        const img1 = new Image();
        img1.onload = () => {
          const meta1 = {
            width: img1.naturalWidth,
            height: img1.naturalHeight,
            sizeKb: Math.round((files[0].size / 1024) * 10) / 10,
            format: (files[0].type ? files[0].type.replace('image/', '') : 'jpeg').toUpperCase()
          };
          setFrontCoverSnapshot(base64_1, meta1);

          if (files.length > 1) {
            const reader2 = new FileReader();
            reader2.onload = (evt2) => {
              const base64_2 = evt2.target.result;
              const img2 = new Image();
              img2.onload = () => {
                const meta2 = {
                  width: img2.naturalWidth,
                  height: img2.naturalHeight,
                  sizeKb: Math.round((files[1].size / 1024) * 10) / 10,
                  format: (files[1].type ? files[1].type.replace('image/', '') : 'jpeg').toUpperCase()
                };
                setBackCoverSnapshot(base64_2, meta2);
              };
              img2.src = base64_2;
            };
            reader2.readAsDataURL(files[1]);
          }
        };
        img1.src = base64_1;
      };
      reader1.readAsDataURL(files[0]);
    }

    async function triggerSmartScanProcessing() {
      if (!frontSnapBase64) {
        logDebugStep('02', 'Front image missing', 'Front cover snapshot is required before running analysis.', true);
        alert('Please snap or upload the front cover first.');
        return;
      }

      // Stop camera while processing in background
      stopSmartCamera();

      const procBanner = document.getElementById('smartScanProcessing');
      const verifSec = document.getElementById('smartBookVerificationSection');
      const statusTitle = document.getElementById('smartProcessStatus');
      const statusSub = document.getElementById('smartProcessSubstatus');

      if (procBanner) procBanner.style.display = 'block';
      if (verifSec) verifSec.style.display = 'none';
 if (statusTitle) statusTitle.textContent = ' AI reading title, author, edition & ISBN from covers...';
      if (statusSub) statusSub.textContent = 'Hybrid Python OCR + Groq AI + fast web crawling in progress...';

      logDebugStep('05', 'Image preprocessing started', 'Dispatching front & back snapshots to backend pipeline...');

      try {
        const res = await fetch('/admin/api/books/smart-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frontImageBase64: frontSnapBase64,
            backImageBase64: backSnapBase64
          })
        });
        const data = await res.json();

        // Print full server debug trace sequentially into Debug Console
        if (data.debugTrace && Array.isArray(data.debugTrace)) {
          for (const item of data.debugTrace) {
            logDebugStep(item.step, item.title, item.details, !!item.isError);
          }
        }

        if (data.success && data.book) {
          lastSmartScanResult = data;
          populateSmartBookForm(data);
          if (procBanner) procBanner.style.display = 'none';
          if (verifSec) {
            verifSec.style.display = 'block';
            verifSec.scrollIntoView({ behavior: 'smooth' });
          }
        } else {
          // Explicitly report failing step and error details; NEVER hide behind generic messages
          const failMsg = data.error || 'Pipeline execution failed';
          logDebugStep(data.failingStep || '15', 'Pipeline FAILED', failMsg, true);
          alert(`Analysis Warning: ${failMsg}\n\nReview form opened with your photos attached for manual completion.`);
          if (procBanner) procBanner.style.display = 'none';
          if (verifSec) {
            verifSec.style.display = 'block';
            setCommonCover(frontSnapBase64);
            verifSec.scrollIntoView({ behavior: 'smooth' });
          }
        }
      } catch (err) {
        console.error('Smart scan error:', err);
        logDebugStep('15', 'Pipeline FAILED', 'Network or connection error: ' + err.message, true);
        alert('Network/Server connection error. Review form opened with your captured photos attached.');
        if (procBanner) procBanner.style.display = 'none';
        if (verifSec) {
          verifSec.style.display = 'block';
          setCommonCover(frontSnapBase64);
          verifSec.scrollIntoView({ behavior: 'smooth' });
        }
      }
    }

    function populateSmartBookForm(data) {
      const b = data.book || {};
      const bookId = data.bookId || b.book_id || '';

      const idDisp = document.getElementById('cbfBookIdDisplay');
      const idInput = document.getElementById('cbfBookId');
      if (idDisp) idDisp.textContent = bookId;
      if (idInput) idInput.value = bookId;

      // Barcode image
      const barcodeImg = document.getElementById('barcodePreviewImg');
      if (barcodeImg && data.barcodeUrl) {
        barcodeImg.src = data.barcodeUrl;
        barcodeImg.style.display = 'block';
      }

      // Cover switcher buttons
      const btnOnline = document.getElementById('btnToggleOnlineCover');
      const btnSnap = document.getElementById('btnToggleSnapCover');
      const coverLabel = document.getElementById('cbfCoverSourceLabel');
      const coverDesc = document.getElementById('cbfCoverStatusDesc');

      if (data.onlineCoverUrl) {
        if (btnOnline) btnOnline.style.display = 'inline-block';
        if (btnSnap) btnSnap.style.display = 'inline-block';
        if (coverLabel) coverLabel.innerHTML = 'Cover: <strong style="color:#2563EB;">Google Books Store</strong>';
        if (coverDesc) coverDesc.textContent = 'High-resolution official cover fetched';
      } else {
        if (btnOnline) btnOnline.style.display = 'none';
        if (btnSnap) btnSnap.style.display = 'none';
        if (coverLabel) coverLabel.innerHTML = 'Cover: <strong style="color:#15803D;">Camera Snapshot</strong>';
        if (coverDesc) coverDesc.textContent = 'Front cover photo ready';
      }

      setCommonCover(b.cover_url || data.localFrontUrl || frontSnapBase64 || '');
      if (document.getElementById('cbfBackCoverUrl')) {
        document.getElementById('cbfBackCoverUrl').value = b.back_cover_url || data.localBackUrl || backSnapBase64 || '';
      }

      // Fields
      document.getElementById('cbfTitle').value = b.title || '';
      document.getElementById('cbfAuthor').value = b.author || '';
      document.getElementById('cbfPublisher').value = b.publisher || '';
      document.getElementById('cbfEdition').value = b.edition || '';
      document.getElementById('cbfYear').value = b.publication_year || '';
      document.getElementById('cbfLanguage').value = b.language || 'English';
      document.getElementById('cbfIsbn').value = b.isbn || '';
      document.getElementById('cbfPrice').value = b.price || '';
      document.getElementById('cbfSubject').value = b.subject || 'General';
      document.getElementById('cbfClass').value = b.class || '';
      document.getElementById('cbfCopies').value = b.total_copies || 1;
      document.getElementById('cbfRack').value = b.rack || 'A';
      document.getElementById('cbfShelf').value = b.shelf || '1';
      document.getElementById('cbfCondition').value = b.book_condition || 'GOOD';
      document.getElementById('cbfDescription').value = b.description || '';

      // Update Captured Media Showcase & Detected Match Cards
      const scF = document.getElementById('showcaseFrontImg');
      const scFE = document.getElementById('showcaseFrontEmpty');
      const frontSrc = frontSnapBase64 || data.localFrontUrl || b.front_cover_url;
      if (scF && frontSrc) {
        scF.src = frontSrc;
        scF.style.display = 'block';
        if (scFE) scFE.style.display = 'none';
      }

      const scB = document.getElementById('showcaseBackImg');
      const scBE = document.getElementById('showcaseBackEmpty');
      const backSrc = backSnapBase64 || data.localBackUrl || b.back_cover_url;
      if (scB && backSrc) {
        scB.src = backSrc;
        scB.style.display = 'block';
        if (scBE) scBE.style.display = 'none';
      }

      const scOnlineBox = document.getElementById('showcaseOnlineBox');
      const scOnlineImg = document.getElementById('showcaseOnlineImg');
      const onlineCover = data.onlineCoverUrl || (b.cover_url && b.cover_url.startsWith('http') ? b.cover_url : null);
      if (scOnlineBox && scOnlineImg) {
        if (onlineCover) {
          scOnlineImg.src = onlineCover;
          scOnlineImg.style.display = 'block';
          scOnlineBox.style.display = 'block';
        } else {
          scOnlineBox.style.display = 'none';
        }
      }

      const confBadge = document.getElementById('cbfConfidenceBadge');
      if (confBadge) {
        if (onlineCover || b.title) {
 confBadge.innerHTML = ' Match Verified (Google Books Store)';
          confBadge.style.background = '#DCFCE7';
          confBadge.style.color = '#15803D';
          confBadge.style.border = '1px solid #86EFAC';
        } else {
 confBadge.innerHTML = ' Camera Snapshots Attached';
          confBadge.style.background = '#EFF6FF';
          confBadge.style.color = '#1D4ED8';
          confBadge.style.border = '1px solid #BFDBFE';
        }
      }

      const pTitle = document.getElementById('pillDetectedTitle');
      const pAuthor = document.getElementById('pillDetectedAuthor');
      const pIsbn = document.getElementById('pillDetectedIsbn');
      const pPub = document.getElementById('pillDetectedPublisher');

      if (pTitle) {
        if (b.title) {
 pTitle.textContent = ' ' + b.title;
          pTitle.style.display = 'inline-block';
        } else {
          pTitle.style.display = 'none';
        }
      }
      if (pAuthor) {
        if (b.author) {
 pAuthor.textContent = ' ' + b.author;
          pAuthor.style.display = 'inline-block';
        } else {
          pAuthor.style.display = 'none';
        }
      }
      if (pIsbn) {
        if (b.isbn) {
 pIsbn.textContent = ' ISBN: ' + b.isbn;
          pIsbn.style.display = 'inline-block';
        } else {
          pIsbn.style.display = 'none';
        }
      }
      if (pPub) {
        if (b.publisher) {
 pPub.textContent = ' ' + b.publisher + (b.publication_year ? ` (${b.publication_year})` : '');
          pPub.style.display = 'inline-block';
        } else {
          pPub.style.display = 'none';
        }
      }

      // Highlight missing fields and show user prompt
      const missing = data.missingFields || [];
      const fieldIdMap = {
        'title': 'cbfTitle',
        'author': 'cbfAuthor',
        'publisher': 'cbfPublisher',
        'isbn': 'cbfIsbn',
        'price': 'cbfPrice',
        'publication_year': 'cbfYear',
        'synopsis': 'cbfDescription'
      };

      Object.values(fieldIdMap).forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          el.style.border = '';
          el.style.background = '';
        }
      });

      const missingAlert = document.getElementById('smartMissingFieldsAlert');
      const missingText = document.getElementById('smartMissingFieldsText');

      if (missing && missing.length > 0) {
        missing.forEach(f => {
          const id = fieldIdMap[f];
          if (id) {
            const el = document.getElementById(id);
            if (el) {
              el.style.border = '2px solid #D97706';
              el.style.background = '#FFFBEB';
            }
          }
        });
        if (missingAlert) {
          missingAlert.style.display = 'block';
          if (missingText) {
            missingText.textContent = data.userPromptMessage || `AI & Web search completed. Please manually enter the highlighted details (${missing.join(', ')}).`;
          }
        }
      } else {
        if (missingAlert) missingAlert.style.display = 'none';
      }
    }

    function useOnlineCover() {
      if (lastSmartScanResult && lastSmartScanResult.onlineCoverUrl) {
        setCommonCover(lastSmartScanResult.onlineCoverUrl);
        const coverLabel = document.getElementById('cbfCoverSourceLabel');
        if (coverLabel) coverLabel.innerHTML = 'Cover: <strong style="color:#2563EB;">Google Books Store</strong>';
      }
    }

    function useSnapCover() {
      const snapUrl = (lastSmartScanResult && lastSmartScanResult.localFrontUrl) || frontSnapBase64;
      if (snapUrl) {
        setCommonCover(snapUrl);
        const coverLabel = document.getElementById('cbfCoverSourceLabel');
        if (coverLabel) coverLabel.innerHTML = 'Cover: <strong style="color:#15803D;">Camera Snapshot</strong>';
      }
    }

    function setCommonCover(url) {
      document.getElementById('cbfCoverUrl').value = url || '';
      const img = document.getElementById('cbfCoverImg');
      const ph = document.getElementById('cbfCoverPlaceholder');
      if (url) {
        if (img) { img.src = url; img.style.display = 'block'; }
        if (ph) ph.style.display = 'none';
      } else {
        if (img) { img.src = ''; img.style.display = 'none'; }
        if (ph) ph.style.display = 'block';
      }
    }

    function handleCommonCoverUpload(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function(evt) {
        setCommonCover(evt.target.result);
        const coverLabel = document.getElementById('cbfCoverSourceLabel');
        if (coverLabel) coverLabel.innerHTML = 'Cover: <strong style="color:#475569;">Custom Upload</strong>';
      };
      reader.readAsDataURL(file);
    }

    function resetSmartScanner() {
      resetSmartScannerState();
      startSmartCamera();
    }

    async function fetchNextBookId() {
      const displayEl = document.getElementById('cbfBookIdDisplay');
      const inputEl = document.getElementById('cbfBookId');
      if (displayEl) displayEl.textContent = 'Generating ID...';
      try {
        const res = await fetch('/admin/api/books/next-id');
        const data = await res.json();
        if (data.success && data.bookId) {
          if (displayEl) displayEl.textContent = data.bookId;
          if (inputEl) inputEl.value = data.bookId;
          const barcodeImg = document.getElementById('barcodePreviewImg');
          if (barcodeImg) {
            barcodeImg.src = '/admin/api/barcode/' + encodeURIComponent(data.bookId);
            barcodeImg.style.display = 'block';
          }
        }
      } catch (e) {
        const fallback = 'VBPG' + new Date().getFullYear() + '0001';
        if (displayEl) displayEl.textContent = fallback;
        if (inputEl) inputEl.value = fallback;
      }
    }

    async function submitCommonBookForm(e) {
      e.preventDefault();
      const btn = document.getElementById('btnSaveCommonBook');
 if (btn) { btn.disabled = true; btn.textContent = ' Saving Book & Preparing Barcode...'; }

      const payload = {
        book_id: document.getElementById('cbfBookId').value.trim(),
        title: document.getElementById('cbfTitle').value.trim(),
        author: document.getElementById('cbfAuthor').value.trim(),
        publisher: document.getElementById('cbfPublisher').value.trim(),
        edition: document.getElementById('cbfEdition').value.trim(),
        publication_year: document.getElementById('cbfYear').value.trim(),
        language: document.getElementById('cbfLanguage').value.trim() || 'English',
        isbn: document.getElementById('cbfIsbn').value.trim(),
        price: document.getElementById('cbfPrice').value.trim(),
        subject: document.getElementById('cbfSubject').value.trim(),
        class: document.getElementById('cbfClass').value.trim(),
        total_copies: parseInt(document.getElementById('cbfCopies').value, 10) || 1,
        rack: document.getElementById('cbfRack').value.trim() || 'A',
        shelf: document.getElementById('cbfShelf').value.trim() || '1',
        book_condition: document.getElementById('cbfCondition').value || 'GOOD',
        description: document.getElementById('cbfDescription').value.trim(),
        cover_url: document.getElementById('cbfCoverUrl').value.trim(),
        back_cover_url: document.getElementById('cbfBackCoverUrl')?.value?.trim() || '',
        acquisition_item_id: document.getElementById('cbfAcqItemId')?.value?.trim() || ''
      };

      if (!payload.title) {
        alert('Book Title is required.');
 if (btn) { btn.disabled = false; btn.textContent = ' Verify & Save Book to Library'; }
        return;
      }

      try {
        const res = await fetch('/admin/book/add', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
          const assignedId = (data.book && data.book.book_id) ? data.book.book_id : (data.bookId || payload.book_id);
          currentSavedBook = {
            bookId: assignedId,
            title: payload.title,
            author: payload.author || 'Unknown'
          };

          // 1. Hide emptyCatalogRow if present
          const emptyRow = document.getElementById('emptyCatalogRow');
          if (emptyRow) emptyRow.style.display = 'none';

          // 2. Prepend newly added book to catalog table immediately
          const catalogTbody = document.getElementById('catalogTableBody');
          if (catalogTbody) {
            const tr = document.createElement('tr');
            tr.style.backgroundColor = '#EFF6FF';
            tr.style.transition = 'background-color 2s ease';
            const safeCover = payload.cover_url 
              ? `<img src="${payload.cover_url}" style="width:100%;height:100%;object-fit:cover;">`
              : `<span style="font-size:1.2rem;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg></span>`;
            const shelfStr = (payload.rack && payload.shelf) ? `Rack ${payload.rack}-${payload.shelf}` : (payload.rack || 'Rack A-1');
            const copiesNum = parseInt(payload.total_copies, 10) || 1;
            const bookDbId = data.id || assignedId;
            const safeTitle = (payload.title || '').replace(/'/g, "\\'");
            const safeAuthor = (payload.author || '').replace(/'/g, "\\'");

            const escapeTxt = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

            tr.innerHTML = `
              <td>
                <div style="display:flex;align-items:center;gap:12px;">
                  <div style="width:38px;height:52px;background:#E2E8F0;border-radius:6px;overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center;">
                    ${safeCover}
                  </div>
                  <div>
                    <div style="font-weight:700;color:#111827;">${escapeTxt(payload.title)} <span style="font-size:0.65rem;background:#DCFCE7;color:#15803D;padding:1px 6px;border-radius:4px;font-weight:700;margin-left:4px;">NEW</span></div>
                    <div style="font-size:0.75rem;color:#64748B;">by ${escapeTxt(payload.author || 'Unknown')}</div>
                  </div>
                </div>
              </td>
              <td>
                <div style="font-family:monospace;font-weight:700;">${escapeTxt(assignedId)}</div>
                ${payload.isbn ? `<div style="font-size:0.7rem;color:#94A3B8;">ISBN: ${escapeTxt(payload.isbn)}</div>` : ''}
              </td>
              <td>
                <div>${escapeTxt(payload.subject || 'General')}</div>
                <div style="font-size:0.72rem;color:#94A3B8;">${escapeTxt(payload.language || 'English')}</div>
              </td>
              <td>
                <div style="font-weight:700;">${copiesNum} / ${copiesNum} Copies</div>
              </td>
              <td>
                <span style="background:#F1F5F9;padding:3px 8px;border-radius:6px;font-weight:600;font-size:0.8rem;">
                  ${escapeTxt(shelfStr)}
                </span>
              </td>
              <td>
                <span class="lp-status-pill available">In Stock</span>
              </td>
              <td>
                <div style="display:flex;gap:6px;">
                  <button class="btn-secondary" style="padding:4px 8px;font-size:0.75rem;" onclick="quickIssueBook('${bookDbId}', '${escapeTxt(assignedId)}')">Issue</button>
                  <button class="btn-secondary" style="padding:4px 8px;font-size:0.75rem;" onclick="openEditBookModal('${bookDbId}', '${safeTitle}', '${safeAuthor}', '${escapeTxt(payload.isbn || assignedId)}', '${copiesNum}', '${escapeTxt(shelfStr)}')">Edit</button>
                </div>
              </td>
            `;
            catalogTbody.insertBefore(tr, catalogTbody.firstChild);
            setTimeout(() => { tr.style.backgroundColor = ''; }, 3500);
          }

          // 3. Update any catalog count badges
          document.querySelectorAll('.lp-tab-badge, #heroCatalogCount').forEach(badge => {
            const current = parseInt(badge.textContent, 10);
            if (!isNaN(current)) badge.textContent = current + 1;
          });

          // Reset save button text
 if (btn) { btn.disabled = false; btn.textContent = ' Verify & Save Book to Library'; }

          // Close scanner modal and open print barcode modal
          closeAddBookModal();
          showBarcodePrintModal(currentSavedBook);
        } else {
          alert(data.error || 'Failed to save book.');
 if (btn) { btn.disabled = false; btn.textContent = ' Verify & Save Book to Library'; }
        }
      } catch (err) {
        alert('Network or server error while saving book.');
 if (btn) { btn.disabled = false; btn.textContent = ' Verify & Save Book to Library'; }
      }
    }

    // ── BARCODE LABEL PRINTING MODAL & ACTION ──
    function showBarcodePrintModal(book) {
      const modal = document.getElementById('barcodePrintModal');
      if (!modal) return;

      const titleEl = document.getElementById('lblBookTitle');
      const authorEl = document.getElementById('lblBookAuthor');
      const idEl = document.getElementById('lblBookId');
      const imgEl = document.getElementById('lblBarcodeImg');

      if (titleEl) titleEl.textContent = book.title || 'Untitled Book';
      if (authorEl) authorEl.textContent = book.author ? ('by ' + book.author) : '';
      if (idEl) idEl.textContent = book.bookId || '';
      if (imgEl && book.bookId) {
        imgEl.src = '/admin/api/barcode/' + encodeURIComponent(book.bookId);
      }

      modal.style.display = 'flex';
      modal.classList.add('active');
      document.body.classList.add('modal-open');
    }

    function printBarcodeSticker() {
      const labelContent = document.getElementById('printableBarcodeLabel');
      if (!labelContent) return;

      const printWin = window.open('', '_blank', 'width=460,height=360');
      if (!printWin) {
        alert('Please allow popups to print the barcode label.');
        return;
      }
      printWin.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Print Barcode Label - ${document.getElementById('lblBookId')?.textContent || ''}</title>
            <style>
              @page { size: auto; margin: 4mm; }
              body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                margin: 0;
                padding: 10px;
                display: flex;
                align-items: center;
                justify-content: center;
                background: #FFF;
              }
              #printableBarcodeLabel {
                border: 1px dashed #333 !important;
                border-radius: 6px;
                padding: 8px 12px;
                text-align: center;
                width: 100%;
                max-width: 60mm;
                box-sizing: border-box;
              }
              img { max-width: 100%; height: auto; display: block; margin: 4px auto; }
            </style>
          </head>
          <body>
            ${labelContent.outerHTML}
            <` + `script>
              window.onload = function() {
                window.focus();
                window.print();
                setTimeout(function() { window.close(); }, 500);
              };
            <` + `/script>
          </body>
        </html>
      `);
      printWin.document.close();
    }

    function viewNewBookInCatalog() {
      const modal = document.getElementById('barcodePrintModal');
      if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
        document.body.classList.remove('modal-open');
      }
      if (typeof navigateToModule === 'function') {
        navigateToModule('catalog');
        const catTable = document.getElementById('catalogTable');
        if (catTable) catTable.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.location.href = '/admin?module=catalog';
      }
    }

    function closeBarcodeModal() {
      const modal = document.getElementById('barcodePrintModal');
      if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
        document.body.classList.remove('modal-open');
      }
      if (typeof navigateToModule === 'function') {
        navigateToModule('catalog');
      } else {
        window.location.href = '/admin?module=catalog';
      }
    }

    // ── EXPANDABLE TREE VIEW & PHYSICAL COPY ACTIONS (Phase 5 & 6) ──
    function toggleBookCopiesTree(bookId) {
      const row = document.getElementById(`copies-group-${bookId}`);
      const btn = document.getElementById(`btn-toggle-tree-${bookId}`);
      if (!row) return;

      const isHidden = row.style.display === 'none' || !row.style.display;
      row.style.display = isHidden ? 'table-row' : 'none';
      if (btn) btn.textContent = isHidden ? '▼' : '▶';
    }

    function printGroupBarcodes(bookId) {
      if (!bookId) return;
      window.open(`/admin/api/barcodes/pdf?book_id=${encodeURIComponent(bookId)}`, '_blank');
    }

    function printAllBarcodesPDF() {
      window.open('/admin/api/barcodes/pdf?all=1', '_blank');
    }

    async function viewPhysicalCopyDetails(copyId, barcode) {
      try {
        const res = await fetch(`/admin/api/copy/lookup/${encodeURIComponent(barcode || copyId)}`);
        const data = await res.json();
        if (!data.success || !data.result) {
          alert(data.error || 'Copy details not found.');
          return;
        }

        const item = data.result;
        const copy = item.copy || {};
        const book = item.book || {};

        document.getElementById('bcdModalHeading').textContent = `Physical Copy: ${copy.copy_number ? 'Copy #' + copy.copy_number : copy.id}`;
        document.getElementById('bcdBookTitle').textContent = book.title || 'Untitled Book';
        document.getElementById('bcdBookAuthor').textContent = book.author ? ('by ' + book.author) : 'Unknown Author';
        document.getElementById('bcdBookIsbn').textContent = book.isbn ? ('ISBN ' + book.isbn) : 'No ISBN';
        document.getElementById('bcdBookEdition').textContent = book.edition || '1st Edition';
        document.getElementById('bcdBookSubject').textContent = book.subject || 'General';

        const coverImg = document.getElementById('bcdBookCoverImg');
        const coverEmpty = document.getElementById('bcdBookCoverEmpty');
        if (coverImg && book.cover_url) {
          coverImg.src = book.cover_url;
          coverImg.style.display = 'block';
          if (coverEmpty) coverEmpty.style.display = 'none';
        } else if (coverEmpty) {
          coverEmpty.style.display = 'block';
          if (coverImg) coverImg.style.display = 'none';
        }

        document.getElementById('bcdCopyIdBadge').textContent = copy.id || '';
        document.getElementById('bcdBarcodeText').textContent = copy.barcode || '';
        document.getElementById('bcdBarcodeImg').src = `/admin/api/barcode/${encodeURIComponent(copy.barcode || '')}`;

        document.getElementById('bcdCopyId').value = copy.id || '';
        document.getElementById('bcdCopyBarcode').value = copy.barcode || '';
        document.getElementById('bcdRack').value = copy.rack || 'A';
        document.getElementById('bcdShelf').value = copy.shelf || '1';
        document.getElementById('bcdStatus').value = (copy.status || copy.availability_status || 'AVAILABLE').toUpperCase();
        document.getElementById('bcdCondition').value = (copy.condition_status || 'GOOD').toUpperCase();

        document.getElementById('bcdAddedDate').textContent = copy.added_date ? new Date(copy.added_date).toLocaleDateString() : 'Recent';
        document.getElementById('bcdAddedBy').textContent = copy.added_by || 'Librarian';

        openModal('bookCopyDetailModal');
      } catch (err) {
        alert('Network error while retrieving physical copy details.');
      }
    }

    function viewBookGroupDetails(bookId) {
      const treeRow = document.getElementById(`copies-group-${bookId}`);
      const btn = document.getElementById(`btn-toggle-tree-${bookId}`);
      if (treeRow) {
        treeRow.style.display = 'table-row';
        if (btn) btn.textContent = '▼';
        treeRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    async function submitEditCopyForm(e) {
      e.preventDefault();
      const btn = document.getElementById('btnSaveCopyDetails');
 if (btn) { btn.disabled = true; btn.textContent = ' Saving...'; }

      const payload = {
        id: document.getElementById('bcdCopyId').value,
        rack: document.getElementById('bcdRack').value.trim(),
        shelf: document.getElementById('bcdShelf').value.trim(),
        status: document.getElementById('bcdStatus').value,
        condition_status: document.getElementById('bcdCondition').value
      };

      try {
        const res = await fetch('/admin/api/copy/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success && data.copy) {
          const c = data.copy;
          // Update the table row in DOM
          const copyRow = document.getElementById(`copy-row-${c.id}`);
          if (copyRow) {
            const cells = copyRow.querySelectorAll('td');
            if (cells.length >= 5) {
              cells[2].textContent = `Rack ${c.rack || 'A'}, Shelf ${c.shelf || '1'}`;
              cells[3].innerHTML = `<span style="font-size:0.72rem;background:#F8FAFC;padding:2px 6px;border-radius:4px;border:1px solid #E2E8F0;font-weight:600;">${c.condition_status || 'GOOD'}</span>`;
              const cStatus = (c.status || 'AVAILABLE').toUpperCase();
              cells[4].innerHTML = `<span class="lp-status-pill ${cStatus === 'AVAILABLE' ? 'available' : (cStatus === 'ISSUED' ? 'issued' : 'overdue')}" style="font-size:0.7rem;padding:2px 8px;">${cStatus}</span>`;
            }
          }
          closeModal('bookCopyDetailModal');
          alert('Physical copy updated successfully!');
        } else {
          alert(data.error || 'Failed to update copy.');
        }
      } catch (err) {
        alert('Network error while saving copy.');
      } finally {
 if (btn) { btn.disabled = false; btn.textContent = ' Save Changes'; }
      }
    }

    // ── BARCODE CONFIGURATION (Phase 4) ──
    async function openBarcodeConfigModal() {
      try {
        const res = await fetch('/admin/api/settings/barcode');
        const data = await res.json();
        const cfg = data.settings || {};

        document.getElementById('cfgSchoolCode').value = cfg.school_code || 'VBPGZ';
        document.getElementById('cfgDateFormat').value = cfg.date_format || 'YYYYMMDD';
        document.getElementById('cfgSerialLength').value = cfg.serial_length || '6';
        document.getElementById('cfgPrefix').value = cfg.prefix || '';
        document.getElementById('cfgSuffix').value = cfg.suffix || '';

        updateBarcodePreview();
        openModal('barcodeConfigModal');
      } catch (e) {
        openModal('barcodeConfigModal');
      }
    }

    function updateBarcodePreview() {
      const school = (document.getElementById('cfgSchoolCode')?.value || 'VBPGZ').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const dFormat = document.getElementById('cfgDateFormat')?.value || 'YYYYMMDD';
      const sLen = parseInt(document.getElementById('cfgSerialLength')?.value, 10) || 6;
      const prefix = (document.getElementById('cfgPrefix')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const suffix = (document.getElementById('cfgSuffix')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

      const now = new Date();
      const yyyy = String(now.getFullYear());
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');

      let dateStr = '';
      if (dFormat === 'YYYYMMDD') dateStr = `${yyyy}${mm}${dd}`;
      else if (dFormat === 'YYYYMM') dateStr = `${yyyy}${mm}`;
      else if (dFormat === 'YYYY') dateStr = `${yyyy}`;

      const serialStr = String(1).padStart(sLen, '0');
      const preview = `${prefix}${school}${dateStr}${serialStr}${suffix}`;

      const prevEl = document.getElementById('cfgLivePreview');
      if (prevEl) prevEl.textContent = preview;
    }

    async function submitBarcodeConfig(e) {
      e.preventDefault();
      const btn = document.getElementById('btnSaveBarcodeConfig');
 if (btn) { btn.disabled = true; btn.textContent = ' Saving...'; }

      const payload = {
        school_code: document.getElementById('cfgSchoolCode').value.trim(),
        date_format: document.getElementById('cfgDateFormat').value,
        include_date: document.getElementById('cfgDateFormat').value !== 'NONE',
        serial_length: parseInt(document.getElementById('cfgSerialLength').value, 10) || 6,
        prefix: document.getElementById('cfgPrefix').value.trim(),
        suffix: document.getElementById('cfgSuffix').value.trim()
      };

      try {
        const res = await fetch('/admin/api/settings/barcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
          closeModal('barcodeConfigModal');
          alert('Barcode and Book Code configuration saved successfully! New book copies will follow this pattern.');
        } else {
          alert(data.error || 'Failed to save configuration.');
        }
      } catch (err) {
        alert('Network error while saving barcode configuration.');
      } finally {
 if (btn) { btn.disabled = false; btn.textContent = ' Save Configuration'; }
      }
    }

    // ─────────────────────────────────────────────────────────────────
    // UNIFIED BOOK DETAILS WINDOW (Requirement 4 & 5)
    // ─────────────────────────────────────────────────────────────────
    let currentUnifiedBookId = null;

    async function openUnifiedBookModal(bookId) {
      if (!bookId) return;
      currentUnifiedBookId = bookId;

      let book = (window.CATALOG_BOOKS_DATA || []).find(b => String(b.id) === String(bookId));
      let copies = book && book.copies ? book.copies : [];

      try {
        const res = await fetch(`/admin/api/books/${encodeURIComponent(bookId)}`);
        const data = await res.json();
        if (data.success && data.book) {
          book = data.book;
          if (data.copies) copies = data.copies;
        }
      } catch (err) {
        console.warn('Using local catalog cache for book details', err);
      }

      if (!book) {
        alert('Book details could not be found.');
        return;
      }

      // Populate header & metadata
      document.getElementById('ubdTitle').textContent = book.title || 'Untitled Book';
      document.getElementById('ubdEditionBadge').textContent = book.edition || '1st Edition';
      document.getElementById('ubdAuthor').textContent = book.author ? `by ${book.author}` : 'Unknown Author';

      const coverImg = document.getElementById('ubdCoverImg');
      const coverPlaceholder = document.getElementById('ubdCoverPlaceholder');
      if (coverImg && book.cover_url) {
        coverImg.src = book.cover_url;
        coverImg.style.display = 'block';
        if (coverPlaceholder) coverPlaceholder.style.display = 'none';
      } else {
        if (coverImg) coverImg.style.display = 'none';
        if (coverPlaceholder) coverPlaceholder.style.display = 'block';
      }

      const totalCopies = copies.length > 0 ? copies.length : (parseInt(book.total_copies, 10) || 1);
      const availCopies = copies.length > 0 
        ? copies.filter(c => (c.status === 'AVAILABLE' || c.availability_status === 'AVAILABLE')).length 
        : (parseInt(book.available_copies, 10) || 0);

      document.getElementById('ubdShelfLocation').textContent = book.shelf_location || 'Rack A-1';
      document.getElementById('ubdStockRatio').textContent = `${availCopies} / ${totalCopies} Available`;

      document.getElementById('ubdIsbn').textContent = book.isbn ? `ISBN ${book.isbn}` : 'No ISBN';
      document.getElementById('ubdPublisher').textContent = book.publisher || 'Not Specified';
      document.getElementById('ubdYear').textContent = book.publication_year || 'N/A';
      document.getElementById('ubdCategory').textContent = book.category || book.genre || book.subject || 'General';
      document.getElementById('ubdLanguage').textContent = book.language || 'English';
      document.getElementById('ubdGroupId').textContent = book.book_id || `VBPG-${book.id}`;

      // Complete AI Extracted Summary
      const summaryText = book.summary || book.synopsis || book.description || 'No AI summary or blurb available for this edition.';
      document.getElementById('ubdAiSummary').textContent = summaryText;

      const descEl = document.getElementById('ubdDescription');
      const descBlock = document.getElementById('ubdDescriptionBlock');
      if (book.description && book.description !== book.summary) {
        descEl.textContent = book.description;
        descBlock.style.display = 'block';
      } else {
        descBlock.style.display = 'none';
      }

      // Populate Physical Copies Sub-Table
      const tbody = document.getElementById('ubdCopiesTbody');
      tbody.innerHTML = '';
      document.getElementById('ubdCopiesCount').textContent = copies.length;

      if (copies.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:16px;color:#64748B;">No physical copies registered yet.</td></tr>';
      } else {
        copies.forEach((copy, idx) => {
          const cStatus = (copy.status || copy.availability_status || 'AVAILABLE').toUpperCase();
          const isPrinted = (copy.barcode_printed == 1 || copy.barcode_printed === '1');
          const printedBadge = isPrinted 
 ? `<span style="font-size:0.7rem;background:#DCFCE7;color:#15803D;padding:2px 7px;border-radius:6px;font-weight:700;display:inline-flex;align-items:center;gap:3px;border:1px solid #86EFAC;" title="Printed: ${copy.barcode_printed_at || 'Yes'} by ${copy.barcode_printed_by || 'User'}"> Printed</span>`
            : `<span style="font-size:0.7rem;background:#FEF3C7;color:#B45309;padding:2px 7px;border-radius:6px;font-weight:700;display:inline-flex;align-items:center;gap:3px;border:1px solid #FDE68A;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Not Printed</span>`;

          const tr = document.createElement('tr');
          tr.style.borderBottom = '1px solid #F1F5F9';
          tr.innerHTML = `
            <td style="padding:8px 10px;font-weight:700;color:#334155;">Copy ${String(copy.copy_number || (idx+1)).padStart(3, '0')}</td>
            <td style="padding:8px 10px;">
              <span style="font-family:monospace;font-weight:700;color:#1D4ED8;background:#EFF6FF;padding:2px 8px;border-radius:4px;border:1px solid #BFDBFE;">${copy.barcode}</span>
            </td>
            <td style="padding:8px 10px;color:#475569;">Rack ${copy.rack || 'A'}, Shelf ${copy.shelf || '1'}</td>
            <td style="padding:8px 10px;"><span style="font-size:0.72rem;background:#F8FAFC;padding:2px 6px;border-radius:4px;border:1px solid #E2E8F0;font-weight:600;">${copy.condition_status || 'GOOD'}</span></td>
            <td style="padding:8px 10px;"><span class="lp-status-pill ${cStatus === 'AVAILABLE' ? 'available' : (cStatus === 'ISSUED' ? 'issued' : 'overdue')}" style="font-size:0.7rem;padding:2px 8px;">${cStatus}</span></td>
            <td style="padding:8px 10px;">${printedBadge}</td>
            <td style="padding:8px 10px;text-align:right;">
              <button type="button" class="btn-secondary" style="padding:2px 7px;font-size:0.7rem;background:#EFF6FF;color:#1D4ED8;border-color:#BFDBFE;" onclick="printSingleCopyBarcode('${copy.id}')" title="Print this specific copy's barcode label">
 Label
              </button>
            </td>
          `;
          tbody.appendChild(tr);
        });
      }

      // Wire footer actions
      document.getElementById('btnUbdEdit').onclick = () => {
        closeModal('unifiedBookDetailModal');
        openEditBookModalFull(book.id);
      };

      document.getElementById('btnUbdPrint').onclick = () => {
        closeModal('unifiedBookDetailModal');
        openBarcodePrintWindow(book.id);
      };

      openModal('unifiedBookDetailModal');
    }

    // ─────────────────────────────────────────────────────────────────
    // ADVANCED BARCODE PRINTING & SELECTION WINDOW (Requirement 2 & 3)
    // ─────────────────────────────────────────────────────────────────
    function openBarcodePrintWindow(targetBookId = null) {
      const searchInp = document.getElementById('bpSearchInput');
      const editInp = document.getElementById('bpEditionFilter');
      const printSel = document.getElementById('bpPrintedFilter');
      const catInp = document.getElementById('bpCategoryFilter');
      const shelfInp = document.getElementById('bpShelfFilter');

      if (searchInp) searchInp.value = '';
      if (editInp) editInp.value = '';
      if (catInp) catInp.value = '';
      if (shelfInp) shelfInp.value = '';

      if (targetBookId) {
        if (printSel) printSel.value = 'all';
      } else {
        if (printSel) printSel.value = 'not_printed';
      }

      renderBarcodeSelectionTree(targetBookId);
      openModal('advancedBarcodePrintModal');
    }

    function filterBarcodeSelectionModal() {
      renderBarcodeSelectionTree(null);
    }

    function renderBarcodeSelectionTree(targetBookId = null) {
      const container = document.getElementById('bpSelectionTreeContainer');
      if (!container) return;

      const books = window.CATALOG_BOOKS_DATA || [];
      const searchVal = (document.getElementById('bpSearchInput')?.value || '').toLowerCase().trim();
      const editionVal = (document.getElementById('bpEditionFilter')?.value || '').toLowerCase().trim();
      const printedFilter = document.getElementById('bpPrintedFilter')?.value || 'all';
      const categoryVal = (document.getElementById('bpCategoryFilter')?.value || '').toLowerCase().trim();
      const shelfVal = (document.getElementById('bpShelfFilter')?.value || '').toLowerCase().trim();

      container.innerHTML = '';
      let matchingBooksCount = 0;

      books.forEach(book => {
        const title = (book.title || '').toLowerCase();
        const author = (book.author || '').toLowerCase();
        const isbn = (book.isbn || '').toLowerCase();
        const edition = (book.edition || '').toLowerCase();
        const category = (book.category || book.genre || book.subject || '').toLowerCase();
        const bShelf = (book.shelf_location || '').toLowerCase();

        // Check book level filters
        if (editionVal && !edition.includes(editionVal)) return;
        if (categoryVal && !category.includes(categoryVal)) return;

        // Filter copies
        const allCopies = book.copies || [];
        const matchingCopies = allCopies.filter(copy => {
          const barcode = (copy.barcode || '').toLowerCase();
          const copyShelf = `${copy.rack || ''} ${copy.shelf || ''}`.toLowerCase();
          const isPrinted = (copy.barcode_printed == 1 || copy.barcode_printed === '1');

          if (printedFilter === 'not_printed' && isPrinted) return false;
          if (printedFilter === 'printed' && !isPrinted) return false;

          if (shelfVal && !copyShelf.includes(shelfVal) && !bShelf.includes(shelfVal)) return false;

          if (searchVal) {
            const matchesText = title.includes(searchVal) || author.includes(searchVal) || isbn.includes(searchVal) || barcode.includes(searchVal);
            if (!matchesText) return false;
          }

          return true;
        });

        if (matchingCopies.length === 0) return;

        matchingBooksCount++;
        const card = document.createElement('div');
        card.className = 'bp-book-card';
        card.id = `bp-card-${book.id}`;

        const isTargetBook = targetBookId && String(book.id) === String(targetBookId);

        let copiesHtml = '';
        matchingCopies.forEach((copy, idx) => {
          const isLast = idx === matchingCopies.length - 1;
          const branch = isLast ? '└──' : '├──';
          const isPrinted = (copy.barcode_printed == 1 || copy.barcode_printed === '1');
          const badgeHtml = isPrinted 
            ? `<span style="font-size:0.68rem;background:#DCFCE7;color:#15803D;padding:2px 6px;border-radius:4px;font-weight:700;border:1px solid #86EFAC;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg> Printed</span>`
            : `<span style="font-size:0.68rem;background:#FEF3C7;color:#B45309;padding:2px 6px;border-radius:4px;font-weight:700;border:1px solid #FDE68A;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Not Printed</span>`;

          const shouldAutoCheck = isTargetBook || (printedFilter === 'not_printed');

          copiesHtml += `
            <div class="bp-copy-item" id="bp-item-${copy.id}">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-family:monospace;color:#94A3B8;">${branch}</span>
                <input type="checkbox" class="bp-copy-cb" id="cb-copy-${copy.id}" value="${copy.id}" data-book-id="${book.id}" data-barcode="${copy.barcode}" ${shouldAutoCheck ? 'checked' : ''} onchange="toggleBpCopy('${copy.id}')" style="cursor:pointer;width:15px;height:15px;">
                <label for="cb-copy-${copy.id}" style="cursor:pointer;font-weight:700;color:#334155;margin:0;">
                  Copy ${String(copy.copy_number || (idx+1)).padStart(3, '0')}
                </label>
                <span style="font-family:monospace;font-size:0.75rem;background:#EFF6FF;color:#1D4ED8;padding:1px 6px;border-radius:4px;border:1px solid #BFDBFE;">${copy.barcode}</span>
                <span style="font-size:0.72rem;color:#64748B;">Rack ${copy.rack || 'A'}, Shelf ${copy.shelf || '1'}</span>
              </div>
              <div>${badgeHtml}</div>
            </div>
          `;
        });

        const shouldGroupCheck = isTargetBook || (printedFilter === 'not_printed');

        card.innerHTML = `
          <div class="bp-book-header">
            <div style="display:flex;align-items:center;gap:8px;">
              <input type="checkbox" class="bp-group-cb" id="cb-group-${book.id}" data-book-id="${book.id}" ${shouldGroupCheck ? 'checked' : ''} onchange="toggleBpGroup('${book.id}', this.checked)" style="cursor:pointer;width:16px;height:16px;">
              <label for="cb-group-${book.id}" style="cursor:pointer;font-weight:800;color:#0F172A;font-size:0.88rem;margin:0;">
                ${book.title}
              </label>
              <span style="font-size:0.74rem;color:#64748B;">by ${book.author || 'Unknown'}</span>
              <span style="font-size:0.7rem;background:#F1F5F9;color:#475569;padding:1px 6px;border-radius:4px;font-weight:600;">${book.edition || '1st Edition'}</span>
            </div>
            <div style="font-size:0.74rem;font-weight:700;color:#1E40AF;">
              ${matchingCopies.length} Copies Available to Print
            </div>
          </div>
          <div>${copiesHtml}</div>
        `;

        container.appendChild(card);
      });

      if (matchingBooksCount === 0) {
        container.innerHTML = `
          <div style="text-align:center;padding:32px 16px;color:#64748B;">
            <div style="font-size:2rem;margin-bottom:6px;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><circle cx='11' cy='11' r='8'/><line x1='21' y1='21' x2='16.65' y2='16.65'/></svg></div>
            <div style="font-weight:700;color:#1E293B;">No matching physical copies found</div>
            <div style="font-size:0.78rem;margin-top:4px;">Try loosening the filters or selecting 'All Copies' above.</div>
          </div>
        `;
      }

      document.getElementById('bpVisibleCounter').textContent = `Showing ${matchingBooksCount} matching book groups`;
      updateBpSelectionSummary();
    }

    function toggleBpGroup(bookId, isChecked) {
      const copyCheckboxes = document.querySelectorAll(`.bp-copy-cb[data-book-id="${bookId}"]`);
      copyCheckboxes.forEach(cb => cb.checked = isChecked);
      updateBpSelectionSummary();
    }

    function toggleBpCopy(copyId) {
      const cb = document.getElementById(`cb-copy-${copyId}`);
      if (!cb) return;
      const bookId = cb.getAttribute('data-book-id');
      const groupCb = document.getElementById(`cb-group-${bookId}`);
      if (groupCb) {
        const siblings = document.querySelectorAll(`.bp-copy-cb[data-book-id="${bookId}"]`);
        const allChecked = Array.from(siblings).every(s => s.checked);
        const someChecked = Array.from(siblings).some(s => s.checked);
        groupCb.checked = allChecked;
        groupCb.indeterminate = (!allChecked && someChecked);
      }
      updateBpSelectionSummary();
    }

    function bpSelectAllFiltered(selectVal) {
      document.querySelectorAll('.bp-copy-cb').forEach(cb => cb.checked = selectVal);
      document.querySelectorAll('.bp-group-cb').forEach(cb => {
        cb.checked = selectVal;
        cb.indeterminate = false;
      });
      updateBpSelectionSummary();
    }

    function updateBpSelectionSummary() {
      const checkedBoxes = document.querySelectorAll('.bp-copy-cb:checked');
      const count = checkedBoxes.length;
      const uniqueBookIds = new Set(Array.from(checkedBoxes).map(cb => cb.getAttribute('data-book-id')));

      const counterBadge = document.getElementById('bpSelectedCounterBadge');
      if (counterBadge) {
        counterBadge.textContent = `Selected: ${count} physical copies across ${uniqueBookIds.size} books`;
      }

      const btnCount = document.getElementById('btnPdfCount');
      if (btnCount) btnCount.textContent = count;

      const genBtn = document.getElementById('btnGenerateBarcodePdf');
      if (genBtn) genBtn.disabled = (count === 0);
    }

    async function generateSelectedBarcodesPDF() {
      const checkedBoxes = document.querySelectorAll('.bp-copy-cb:checked');
      const copyIds = Array.from(checkedBoxes).map(cb => cb.value);

      if (copyIds.length === 0) {
        alert('Please select at least one physical copy checkbox to print barcodes.');
        return;
      }

      const pdfUrl = `/admin/api/barcodes/pdf?copy_ids=${encodeURIComponent(copyIds.join(','))}`;
      window.open(pdfUrl, '_blank');

      // Update local memory data for barcode_printed audit
      const nowIso = new Date().toISOString();
      (window.CATALOG_BOOKS_DATA || []).forEach(b => {
        (b.copies || []).forEach(c => {
          if (copyIds.includes(String(c.id))) {
            c.barcode_printed = 1;
            c.barcode_printed_at = nowIso;
          }
        });
      });

      closeModal('advancedBarcodePrintModal');
      alert(`Barcode PDF generated for ${copyIds.length} copies! Barcode printed audit status has been permanently recorded.`);
      window.location.reload();
    }

    function printSingleCopyBarcode(copyId) {
      if (!copyId) return;
      window.open(`/admin/api/barcodes/pdf?copy_ids=${encodeURIComponent(copyId)}`, '_blank');
      alert('Generating printable barcode label and recording audit in database...');
      setTimeout(() => window.location.reload(), 1500);
    }

    function printBarcodeLabel(barcode) {
      if (!barcode) return;
      showBarcodePrintModal({
        bookId: barcode,
        title: 'Library Book',
        author: ''
      });
    }

    function exportBooksCSV() { window.location.href = '/data/export-books'; }
    function exportCirculationCSV() { window.location.href = '/data/export-transactions'; }

    function quickIssueBook(bookId, barcode) {
      navigateToModule('circulation', 'issue');
      document.getElementById('circBookInput').value = barcode || '';
      lookupBookForIssue();
    }

    function filterCatalogTable(q) {
      const query = (q || '').trim().toLowerCase();
      const barcodeFilter = document.getElementById('catalogBarcodeFilter')?.value || 'all';
      const rows = document.querySelectorAll('#catalogTable tbody tr.book-group-row');

      rows.forEach(r => {
        const text = r.textContent.toLowerCase();
        const bookId = r.id.replace('book-group-row-', '');
        const treeRow = document.getElementById(`copies-group-${bookId}`);
        const treeText = treeRow ? treeRow.textContent.toLowerCase() : '';

        const hasUnprinted = r.getAttribute('data-has-unprinted') === '1';
        const hasPrinted = r.getAttribute('data-has-printed') === '1';

        let barcodeMatch = true;
        if (barcodeFilter === 'not_printed') barcodeMatch = hasUnprinted;
        else if (barcodeFilter === 'printed') barcodeMatch = hasPrinted;

        const isMatch = barcodeMatch && (!query || text.includes(query) || treeText.includes(query));
        r.style.display = isMatch ? '' : 'none';

        if (treeRow) {
          if (!query && barcodeFilter === 'all') {
            treeRow.style.display = 'none';
            const btn = document.getElementById(`btn-toggle-tree-${bookId}`);
            if (btn) btn.textContent = '▶';
          } else if (isMatch && (barcodeFilter !== 'all' || treeText.includes(query) || query.length >= 6)) {
            // Auto-expand tree and filter inner copy rows if barcode filter is active
            treeRow.style.display = 'table-row';
            const btn = document.getElementById(`btn-toggle-tree-${bookId}`);
            if (btn) btn.textContent = '▼';

            if (barcodeFilter !== 'all') {
              const copyRows = treeRow.querySelectorAll('.physical-copy-item');
              copyRows.forEach(cr => {
                const isCpPrinted = cr.getAttribute('data-printed') === '1';
                if (barcodeFilter === 'not_printed') cr.style.display = !isCpPrinted ? '' : 'none';
                else if (barcodeFilter === 'printed') cr.style.display = isCpPrinted ? '' : 'none';
              });
            }
          } else {
            treeRow.style.display = 'none';
          }
        }
      });
    }

    function filterMemberTable(q) {
      const rows = document.querySelectorAll('#membersTable tbody tr');
      rows.forEach(r => {
        r.style.display = r.textContent.toLowerCase().includes(q.toLowerCase()) ? '' : 'none';
      });
    }

    // ═══════════════════════════════════════════════════════════════
    // UNIVERSAL OMNISEARCH ENGINE (Tabs, Books, Barcodes, Members, Roles, AI, Settings)
    // ═══════════════════════════════════════════════════════════════
    const OMNI_SITE_ACTIONS = [
      // Navigation Modules & Subtabs
 { type: 'TAB', title: 'Dashboard', desc: 'Main library pulse & overview', icon: '', action: () => navigateToModule('dashboard') },
 { type: 'TAB', title: 'Catalog: Books', desc: 'Manage all titles in library catalog', icon: '', action: () => { navigateToModule('catalog'); switchCatalogTab('books', document.querySelector('#module-catalog .lp-tab-btn:nth-child(1)')); } },
 { type: 'TAB', title: 'Catalog: Inventory & Copies', desc: 'Manage individual physical barcodes & copies', icon: '', action: () => { navigateToModule('catalog'); switchCatalogTab('inventory', document.querySelector('#module-catalog .lp-tab-btn:nth-child(2)')); } },
 { type: 'TAB', title: 'Catalog: Acquisitions & Invoices', desc: 'Book procurement, vendors & supplier bills', icon: '', action: () => { navigateToModule('catalog'); switchCatalogTab('acquisitions', document.querySelector('#module-catalog .lp-tab-btn:nth-child(3)')); } },
 { type: 'TAB', title: 'Members: Students', desc: 'View and manage student readers', icon: '', action: () => { navigateToModule('members'); switchMemberTab('students', document.querySelector('#module-members .lp-tab-btn:nth-child(1)')); } },
 { type: 'TAB', title: 'Members: Teachers', desc: 'Faculty borrowing privileges', icon: '‍', action: () => { navigateToModule('members'); switchMemberTab('teachers', document.querySelector('#module-members .lp-tab-btn:nth-child(2)')); } },
 { type: 'TAB', title: 'Members: Staff & Librarians', desc: 'Staff members and roles', icon: '', action: () => { navigateToModule('members'); switchMemberTab('staff', document.querySelector('#module-members .lp-tab-btn:nth-child(3)')); } },
 { type: 'TAB', title: 'Circulation Desk: Issue Book', desc: 'Issue physical books to students/teachers', icon: '', action: () => { navigateToModule('circulation'); switchCirculationTab('issue', document.querySelector('#module-circulation .lp-tab-btn:nth-child(1)')); } },
 { type: 'TAB', title: 'Circulation Desk: Return Book', desc: 'Rapid return scanner & check-in', icon: '', action: () => { navigateToModule('circulation'); switchCirculationTab('return', document.querySelector('#module-circulation .lp-tab-btn:nth-child(2)')); } },
 { type: 'TAB', title: 'Circulation Desk: Loan History', desc: 'Active & completed circulation logs', icon: '', action: () => { navigateToModule('circulation'); switchCirculationTab('history', document.querySelector('#module-circulation .lp-tab-btn:nth-child(3)')); } },
 { type: 'TAB', title: 'Student Progress: Books & Quizzes', desc: 'Reading tracking, verification quizzes & leaderboard', icon: '', action: () => navigateToModule('student-progress') },
 { type: 'TAB', title: 'Quiz Management & Verification', desc: 'AI Reading Quizzes, unlock overrides & scoring', icon: '', action: () => { navigateToModule('student-progress'); setStudentProgressFilter('category', 'QUIZ'); } },
 { type: 'TAB', title: 'Requests: Book Reservations Queue', desc: 'Student reservation requests', icon: '', action: () => navigateToModule('requests') },
 { type: 'TAB', title: 'E-Library & Digital Media', desc: 'E-books, PDFs, digital audiobooks', icon: '', action: () => navigateToModule('e-library') },
 { type: 'TAB', title: 'Live Studio', desc: 'Online classes, sessions and video meetings', icon: '', action: () => navigateToModule('studio') },
 { type: 'TAB', title: 'Analytics & Reporting', desc: 'Borrowing trends, reading stats & charts', icon: '', action: () => navigateToModule('analytics') },
 { type: 'TAB', title: 'Settings: General & Fine Rules', desc: 'Loan periods, fines, borrowing quotas', icon: '', action: () => { navigateToModule('settings'); switchSettingsTab('general', document.querySelector('#module-settings .lp-tab-btn:nth-child(1)')); } },
 { type: 'TAB', title: 'Settings: Barcode Configuration', desc: 'Custom library barcode rules & formats', icon: '', action: () => openBarcodeConfigModal() },
 { type: 'TAB', title: 'Settings: Profile & Passcodes', desc: 'Admin account, avatar & security', icon: '', action: () => { navigateToModule('settings'); switchSettingsTab('profile', document.querySelector('#module-settings .lp-tab-btn:nth-child(2)')); } },
      { type: 'TAB', title: 'Settings: Backups & System Audit', desc: 'Database exports, audits & logs', icon: 'archive', action: () => { navigateToModule('settings'); switchSettingsTab('backup', document.querySelector('#module-settings .lp-tab-btn:nth-child(3)')); } },

      // AI & Quick Actions
 { type: 'AI', title: 'Ask Library AI Copilot', desc: 'Open interactive library AI assistant', icon: '', action: () => toggleAiCopilot() },
 { type: 'AI', title: 'Google Lens Book Scanner & Analyzer', desc: 'Scan book front & back covers with AI', icon: '', action: () => openModal('addBookModal') },
 { type: 'AI', title: 'Test Book Analyzer Playground', desc: 'Test and benchmark AI book vision', icon: '', action: () => { window.location.href = '/admin/book-analyzer-test'; } },
 { type: 'ACTION', title: '+ Add New Book', desc: 'Add new physical or digital book', icon: '', action: () => openModal('addBookModal') },
 { type: 'ACTION', title: '+ Register Member', desc: 'Add student, teacher or staff member', icon: '', action: () => openModal('addMemberModal') },
 { type: 'ACTION', title: '+ New Book Acquisition', desc: 'Add invoice & purchase order', icon: '', action: () => openNewAcquisitionModal() },
 { type: 'ACTION', title: 'Print Barcode Labels', desc: 'Generate and print spine barcodes', icon: '', action: () => openBarcodePrintWindow() }
    ];

    let globalSearchDebounceTimer = null;

    function handleGlobalSearch(val) {
      const dd = document.getElementById('globalSearchDropdown');
      if (!dd) return;
      const q = (val || '').trim().toLowerCase();

      if (!q) {
        dd.style.display = 'none';
        return;
      }

      clearTimeout(globalSearchDebounceTimer);
      globalSearchDebounceTimer = setTimeout(async () => {
        dd.innerHTML = '<div style="padding:14px;text-align:center;color:#64748B;font-size:0.85rem;"><span class="ld-spinner" style="display:inline-block;width:16px;height:16px;vertical-align:middle;margin-right:6px;"></span> Searching library...</div>';
        dd.style.display = 'block';

        const results = [];

        // 1. Match Navigation Tabs, AI, Actions, and Settings
        OMNI_SITE_ACTIONS.forEach(item => {
          if (item.title.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q) || item.type.toLowerCase().includes(q)) {
            results.push({
 category: item.type === 'TAB' ? ' Navigation & Tabs' : (item.type === 'AI' ? ' AI Intelligence' : ' Quick Actions'),
              title: item.title,
              subtitle: item.desc,
              icon: item.icon,
              onClick: item.action
            });
          }
        });

        // 2. Match Client-Side Catalog Books & Barcodes
        const localBooks = window.CATALOG_BOOKS_DATA || [];
        let bookMatchCount = 0;
        for (const b of localBooks) {
          if (bookMatchCount >= 8) break;
          const matchTitle = (b.title || '').toLowerCase().includes(q);
          const matchAuthor = (b.author || '').toLowerCase().includes(q);
          const matchIsbn = (b.isbn || '').toLowerCase().includes(q);
          const matchBarcode = (b.barcode_id || '').toLowerCase().includes(q);
          const matchCategory = (b.category || '').toLowerCase().includes(q);

          // Check copy barcodes if available
          let matchedCopyBarcode = '';
          if (b.copies && Array.isArray(b.copies)) {
            const cp = b.copies.find(c => (c.barcode || '').toLowerCase().includes(q));
            if (cp) matchedCopyBarcode = cp.barcode;
          }

          if (matchTitle || matchAuthor || matchIsbn || matchBarcode || matchCategory || matchedCopyBarcode) {
            bookMatchCount++;
            results.push({
 category: ' Books & Barcodes',
              title: b.title || 'Untitled Book',
              subtitle: `Author: ${b.author || 'N/A'} • Barcode: ${matchedCopyBarcode || b.barcode_id || 'N/A'} • ISBN: ${b.isbn || 'N/A'}`,
 icon: '',
              onClick: () => {
                if (typeof openUnifiedBookModal === 'function') {
                  openUnifiedBookModal(b.id);
                } else {
                  navigateToModule('catalog');
                }
              }
            });
          }
        }

        // 3. Search Server API for Members & Additional Books/Barcodes
        try {
          // Member search via existing fast circulation endpoint
          const memberRes = await fetch('/admin/api/circulation/search-students', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: q })
          });
          const memberData = await memberRes.json();
          if (memberData && memberData.students && memberData.students.length > 0) {
            memberData.students.slice(0, 6).forEach(m => {
              results.push({
 category: ' Members & Readers',
                title: m.name || 'Member',
                subtitle: `Role: ${(m.role || 'Student').toUpperCase()} • Adm/ID: ${m.admission_no || m.student_id || m.id} • Phone: ${m.phone || 'N/A'}`,
 icon: m.role === 'teacher' ? '‍' : (m.role === 'staff' ? '' : ''),
                onClick: () => {
                  if (typeof openMemberDrawer === 'function') {
                    openMemberDrawer(m.id);
                  } else {
                    navigateToModule('members');
                  }
                }
              });
            });
          }
        } catch (e) {
          console.warn('Omnisearch member lookup failed:', e);
        }

        // Render Dropdown Results
        if (results.length === 0) {
          dd.innerHTML = `
            <div style="padding:24px;text-align:center;color:#64748B;">
              <div style="font-size:1.8rem;margin-bottom:6px;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><circle cx='11' cy='11' r='8'/><line x1='21' y1='21' x2='16.65' y2='16.65'/></svg></div>
              <div style="font-weight:700;color:#1E293B;font-size:0.9rem;">No results found for "${escapeHtml(q)}"</div>
              <p style="font-size:0.78rem;margin:4px 0 0 0;">Try searching for tabs, books, barcode IDs, member names, roles, or AI tools.</p>
            </div>
          `;
          return;
        }

        // Group results by category
        const groups = {};
        results.forEach(r => {
          if (!groups[r.category]) groups[r.category] = [];
          groups[r.category].push(r);
        });

        let html = '';
        for (const [catName, items] of Object.entries(groups)) {
          html += `<div style="padding:6px 14px 4px 14px;background:#F8FAFC;border-bottom:1px solid #E2E8F0;font-size:0.72rem;font-weight:800;color:#64748B;letter-spacing:0.5px;text-transform:uppercase;">${catName}</div>`;
          items.forEach((it, idx) => {
            html += `
              <div class="lp-search-item" data-omni-idx="${results.indexOf(it)}" style="padding:10px 14px;display:flex;align-items:center;gap:12px;border-bottom:1px solid #F1F5F9;cursor:pointer;transition:background 0.12s;">
                <div style="width:34px;height:34px;border-radius:8px;background:#EFF6FF;display:flex;align-items:center;justify-content:center;font-size:1.1rem;flex-shrink:0;">
                  ${it.icon}
                </div>
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:700;font-size:0.86rem;color:#0F172A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(it.title)}</div>
                  <div style="font-size:0.75rem;color:#64748B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(it.subtitle)}</div>
                </div>
                <div style="color:#94A3B8;font-size:0.8rem;">&rarr;</div>
              </div>
            `;
          });
        }

        dd.innerHTML = html;

        // Attach Click Handlers
        dd.querySelectorAll('.lp-search-item').forEach(el => {
          el.addEventListener('click', () => {
            const idx = parseInt(el.getAttribute('data-omni-idx'), 10);
            const target = results[idx];
            if (target && target.onClick) {
              dd.style.display = 'none';
              document.getElementById('globalSearchInput').value = '';
              target.onClick();
            }
          });
        });
      }, 150);
    }

    // Close global search dropdown on click outside
    document.addEventListener('click', function(e) {
      if (!e.target.closest('.lp-search-bar')) {
        const dd = document.getElementById('globalSearchDropdown');
        if (dd) dd.style.display = 'none';
      }
    });

    // Support keyboard Enter on top search
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && document.activeElement && document.activeElement.id === 'globalSearchInput') {
        const dd = document.getElementById('globalSearchDropdown');
        if (dd && dd.style.display !== 'none') {
          const firstItem = dd.querySelector('.lp-search-item');
          if (firstItem) {
            firstItem.click();
          }
        }
      }
    });

    // Theme Toggle
    function toggleTheme() {
      const html = document.documentElement;
      const current = html.getAttribute('data-theme') || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = current === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', next);
      localStorage.setItem('theme', next);
      updateThemeIcon(next);
    }

    function updateThemeIcon(theme) {
      const icon = document.getElementById('lpThemeIcon');
      if (icon) {
 icon.textContent = theme === 'dark' ? '' : '';
      }
    }

    // ═══════════════════════════════════════════════════════════════
    // LIBRARIAN PROFILE & AVATAR MANAGEMENT
    // ═══════════════════════════════════════════════════════════════
    // 36 Human Avatars & Color Selection for Librarian Portal
    const LIBRARIAN_AVATARS = [
      { id: 'avatar_01', name: 'Aarav', gender: 'boy', defaultBg: '#4F46E5' },
      { id: 'avatar_03', name: 'Rohan', gender: 'boy', defaultBg: '#EA580C' },
      { id: 'avatar_05', name: 'Kabir', gender: 'boy', defaultBg: '#059669' },
      { id: 'avatar_07', name: 'Vikram', gender: 'boy', defaultBg: '#2563EB' },
      { id: 'avatar_09', name: 'Arjun', gender: 'boy', defaultBg: '#9333EA' },
      { id: 'avatar_11', name: 'Dev', gender: 'boy', defaultBg: '#D97706' },
      { id: 'avatar_13', name: 'Reyansh', gender: 'boy', defaultBg: '#0D9488' },
      { id: 'avatar_15', name: 'Vihaan', gender: 'boy', defaultBg: '#E11D48' },
      { id: 'avatar_17', name: 'Aditya', gender: 'boy', defaultBg: '#475569' },
      { id: 'avatar_19', name: 'Aryan', gender: 'boy', defaultBg: '#0284C7' },
      { id: 'avatar_21', name: 'Sai', gender: 'boy', defaultBg: '#F97316' },
      { id: 'avatar_23', name: 'Atharv', gender: 'boy', defaultBg: '#16A34A' },
      { id: 'avatar_25', name: 'Dhruv', gender: 'boy', defaultBg: '#3B82F6' },
      { id: 'avatar_27', name: 'Ishaan', gender: 'boy', defaultBg: '#6366F1' },
      { id: 'avatar_29', name: 'Ansh', gender: 'boy', defaultBg: '#7C3AED' },
      { id: 'avatar_31', name: 'Vivaan', gender: 'boy', defaultBg: '#BE123C' },
      { id: 'avatar_33', name: 'Krish', gender: 'boy', defaultBg: '#0F766E' },
      { id: 'avatar_35', name: 'Pranav', gender: 'boy', defaultBg: '#1E3A8A' },
      { id: 'avatar_02', name: 'Ananya', gender: 'girl', defaultBg: '#EC4899' },
      { id: 'avatar_04', name: 'Priya', gender: 'girl', defaultBg: '#EAB308' },
      { id: 'avatar_06', name: 'Diya', gender: 'girl', defaultBg: '#06B6D4' },
      { id: 'avatar_08', name: 'Meera', gender: 'girl', defaultBg: '#8B5CF6' },
      { id: 'avatar_10', name: 'Kavya', gender: 'girl', defaultBg: '#10B981' },
      { id: 'avatar_12', name: 'Isha', gender: 'girl', defaultBg: '#F43F5E' },
      { id: 'avatar_14', name: 'Saanvi', gender: 'girl', defaultBg: '#2563EB' },
      { id: 'avatar_16', name: 'Aadhya', gender: 'girl', defaultBg: '#F59E0B' },
      { id: 'avatar_18', name: 'Tara', gender: 'girl', defaultBg: '#A855F7' },
      { id: 'avatar_20', name: 'Anika', gender: 'girl', defaultBg: '#14B8A6' },
      { id: 'avatar_22', name: 'Riya', gender: 'girl', defaultBg: '#DC2626' },
      { id: 'avatar_24', name: 'Myra', gender: 'girl', defaultBg: '#6D28D9' },
      { id: 'avatar_26', name: 'Naira', gender: 'girl', defaultBg: '#0891B2' },
      { id: 'avatar_28', name: 'Sanya', gender: 'girl', defaultBg: '#F472B6' },
      { id: 'avatar_30', name: 'Tanvi', gender: 'girl', defaultBg: '#047857' },
      { id: 'avatar_32', name: 'Avani', gender: 'girl', defaultBg: '#4F46E5' },
      { id: 'avatar_34', name: 'Shreya', gender: 'girl', defaultBg: '#D97706' },
      { id: 'avatar_36', name: 'Navya', gender: 'girl', defaultBg: '#9F1239' }
    ];

    const LIBRARIAN_PALETTE = ['#4F46E5', '#2563EB', '#059669', '#EA580C', '#DC2626', '#EC4899', '#7C3AED', '#D97706', '#0891B2', '#15803D', '#8B5CF6', '#334155'];
    let _librarianCurColor = '#4F46E5';
    let _librarianGenderFilter = 'all';

    function initLibrarianAvatarPicker() {
      const curInputVal = document.getElementById('selectedLibrarianAvatarId')?.value || 'avatar_01';
      if (curInputVal.includes('__')) {
        _librarianCurColor = '#' + curInputVal.split('__')[1];
      }
      renderLibrarianColorSwatches(_librarianCurColor);
      renderLibrarianAvatarGrid(curInputVal, _librarianGenderFilter);
    }

    function renderLibrarianColorSwatches(activeHex) {
      const container = document.getElementById('librarianColorSwatches');
      if (!container) return;
      const cur = (activeHex || '#4F46E5').toUpperCase();
      container.innerHTML = LIBRARIAN_PALETTE.map(hex => `
        <span style="width:22px;height:22px;border-radius:50%;background:${hex};cursor:pointer;display:inline-block;border:2px solid #fff;box-shadow:0 0 0 ${hex.toUpperCase() === cur ? '2.5px #0B5ED7' : '1px #CBD5E1'};transform:${hex.toUpperCase() === cur ? 'scale(1.2)' : 'none'};transition:all 0.15s;"
              onclick="selectLibrarianColor('${hex}')"></span>
      `).join('');
      const code = document.getElementById('librarianColorCode');
      if (code) code.textContent = cur;
      const custom = document.getElementById('librarianCustomColor');
      if (custom) custom.value = activeHex || '#4F46E5';
    }

    function selectLibrarianColor(colorHex) {
      _librarianCurColor = colorHex;
      const curInput = document.getElementById('selectedLibrarianAvatarId');
      const baseId = (curInput?.value || 'avatar_01').split('__')[0];
      const clean = colorHex.replace('#', '');
      const fullId = `${baseId}__${clean}`;
      if (curInput) curInput.value = fullId;
      document.getElementById('selectedLibrarianPictureUrl').value = '';

      renderLibrarianColorSwatches(colorHex);
      renderLibrarianAvatarGrid(fullId, _librarianGenderFilter);

      const url = `/static/avatars/${baseId}__${clean}.svg`;
      const passImg = document.getElementById('librarianPassAvatar');
      if (passImg) passImg.src = url;
      const sideImg = document.getElementById('librarianSidebarAvatar');
      if (sideImg) sideImg.src = url;
    }

    function filterLibrarianAvatars(gender) {
      _librarianGenderFilter = gender;
      document.getElementById('lpFilterAll')?.classList.toggle('active', gender === 'all');
      document.getElementById('lpFilterBoys')?.classList.toggle('active', gender === 'boy');
      document.getElementById('lpFilterGirls')?.classList.toggle('active', gender === 'girl');

      ['lpFilterAll', 'lpFilterBoys', 'lpFilterGirls'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
          const isActive = btn.classList.contains('active');
          btn.style.background = isActive ? '#0B5ED7' : '#fff';
          btn.style.color = isActive ? '#fff' : '#64748B';
        }
      });

      const curVal = document.getElementById('selectedLibrarianAvatarId')?.value || 'avatar_01';
      renderLibrarianAvatarGrid(curVal, gender);
    }

    function renderLibrarianAvatarGrid(activeFullId, filter = 'all') {
      const grid = document.getElementById('librarianAvatarGrid');
      if (!grid) return;
      const activeBase = (activeFullId || 'avatar_01').split('__')[0];
      let list = LIBRARIAN_AVATARS;
      if (filter === 'boy' || filter === 'girl') {
        list = list.filter(a => a.gender === filter);
      }

      const cleanHex = (_librarianCurColor || '#4F46E5').replace('#', '');
      grid.innerHTML = list.map(a => {
        const isSel = a.id === activeBase;
        const avUrl = `/static/avatars/${a.id}__${cleanHex}.svg`;
        return `
          <div class="lp-avatar-item ${isSel ? 'selected' : ''}" data-avatar-id="${a.id}" onclick="selectLibrarianAvatar('${a.id}')"
               style="border:2px solid ${isSel ? '#0B5ED7' : '#E2E8F0'};border-radius:12px;padding:8px 4px;text-align:center;cursor:pointer;background:${isSel ? '#EEF2FF' : '#FFFFFF'};transition:all 0.15s ease-in-out;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
            <img src="${avUrl}" alt="${a.name}" style="width:42px;height:42px;border-radius:50%;display:block;margin:0 auto 4px;">
            <span style="font-size:0.7rem;font-weight:700;color:#1E293B;display:block;">${a.name}</span>
            <small style="font-size:0.6rem;color:#64748B;display:block;">${a.gender === 'boy' ? '<svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> Boy' : '<svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> Girl'}</small>
          </div>
        `;
      }).join('');
    }

    function selectLibrarianAvatar(avatarBaseId) {
      const clean = (_librarianCurColor || '#4F46E5').replace('#', '');
      const fullId = `${avatarBaseId}__${clean}`;
      document.getElementById('selectedLibrarianAvatarId').value = fullId;
      document.getElementById('selectedLibrarianPictureUrl').value = '';

      renderLibrarianAvatarGrid(fullId, _librarianGenderFilter);

      const url = `/static/avatars/${avatarBaseId}__${clean}.svg`;
      const passImg = document.getElementById('librarianPassAvatar');
      if (passImg) passImg.src = url;
      const sideImg = document.getElementById('librarianSidebarAvatar');
      if (sideImg) sideImg.src = url;
    }

    // Initialize librarian avatar picker on load
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initLibrarianAvatarPicker);
    } else {
      initLibrarianAvatarPicker();
    }

    async function uploadLibrarianPhoto(input) {
      if (!input.files || !input.files[0]) return;
      const file = input.files[0];
      const formData = new FormData();
      formData.append('picture', file);

      try {
        const res = await fetch('/api/user/upload-picture', {
          method: 'POST',
          body: formData
        });
        const data = await res.json();
        if (data.status === 'success' && data.profile_picture) {
          document.getElementById('selectedLibrarianPictureUrl').value = data.profile_picture;
          const passImg = document.getElementById('librarianPassAvatar');
          if (passImg) passImg.src = data.profile_picture;
          const sideImg = document.getElementById('librarianSidebarAvatar');
          if (sideImg) sideImg.src = data.profile_picture;

          // Clear selection from SVG grid
          document.querySelectorAll('.lp-avatar-item').forEach(el => {
            el.style.border = '2px solid #E2E8F0';
            el.style.background = '#FFFFFF';
            el.classList.remove('selected');
          });

          showLibrarianFeedback('Photo uploaded successfully! Remember to save profile.', 'success');
        } else {
          alert(data.message || 'Failed to upload photo');
        }
      } catch (err) {
        console.error('Photo upload error:', err);
        alert('Error uploading photo: ' + err.message);
      }
    }

    async function handleLibrarianProfileUpdate(e) {
      e.preventDefault();
      const name = document.getElementById('librarianProfileName').value.trim();
      const email = document.getElementById('librarianProfileEmail').value.trim();
      const phone = document.getElementById('librarianProfilePhone').value.trim();
      const avatar_id = document.getElementById('selectedLibrarianAvatarId').value;
      const profile_picture = document.getElementById('selectedLibrarianPictureUrl').value;

      const savingEl = document.getElementById('librarianProfileSaving');
      const btnSave = document.getElementById('btnSaveLibrarianProfile');
      if (savingEl) savingEl.style.display = 'inline';
      if (btnSave) btnSave.disabled = true;

      try {
        const res = await fetch('/admin/api/profile/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, phone, avatar_id, profile_picture })
        });
        const data = await res.json();
        if (data.success) {
 showLibrarianFeedback('✓ Profile & Avatar updated successfully!', 'success');
          // Update live elements
          const passName = document.getElementById('librarianPassName');
          if (passName) passName.textContent = name;
          const sideName = document.getElementById('librarianSidebarName');
          if (sideName) sideName.textContent = name;
        } else {
          showLibrarianFeedback(data.error || 'Failed to update profile', 'error');
        }
      } catch (err) {
        showLibrarianFeedback('Network error: ' + err.message, 'error');
      } finally {
        if (savingEl) savingEl.style.display = 'none';
        if (btnSave) btnSave.disabled = false;
      }
    }

    function showLibrarianFeedback(msg, type) {
      const fb = document.getElementById('librarianProfileFeedback');
      if (!fb) return;
      fb.style.display = 'block';
      if (type === 'success') {
        fb.style.background = '#DCFCE7';
        fb.style.color = '#166534';
        fb.style.border = '1px solid #BBF7D0';
      } else {
        fb.style.background = '#FEE2E2';
        fb.style.color = '#991B1B';
        fb.style.border = '1px solid #FECACA';
      }
      fb.textContent = msg;
      setTimeout(() => { fb.style.display = 'none'; }, 4000);
    }

    // ═══════════════════════════════════════════════════════════════
    // BOOK ACQUISITIONS & INVOICE MANAGEMENT JAVASCRIPT
    // ═══════════════════════════════════════════════════════════════
    async function openNonAcqBooksModal() {
      openModal('nonAcqBooksModal');
      const body = document.getElementById('nonAcqTableBody');
      if (!body) return;
      body.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; color: #64748B;"><span class="ld-spinner" style="display:inline-block; width:20px; height:20px; vertical-align:middle; margin-right:8px;"></span> Loading non-acquisition books...</td></tr>';
      
      try {
        const r = await fetch('/admin/api/non-acquisition-books');
        const res = await r.json();
        if (res.status === 'success') {
          const cntEl = document.getElementById('nonAcqCount');
          if (cntEl) cntEl.innerText = res.books.length;
          if (res.books.length === 0) {
            body.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; color: #64748B;"><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> All cataloged books belong to purchase acquisitions!</td></tr>';
          } else {
            body.innerHTML = '';
            res.books.forEach(b => {
              const tr = document.createElement('tr');
              tr.style.borderBottom = '1px solid #E2E8F0';
              tr.innerHTML = `
                <td style="padding: 12px; font-weight: bold; color: #4F46E5;">${escapeHtml(b.barcode_id || '')}</td>
                <td style="padding: 12px; font-weight: bold; color: #0F172A;">${escapeHtml(b.title || '')}</td>
                <td style="padding: 12px; color: #475569;">${escapeHtml(b.author || '')}</td>
                <td style="padding: 12px; color: #64748B;">${escapeHtml(b.isbn || 'None')}</td>
                <td style="padding: 12px; color: #64748B;">${escapeHtml(b.publisher || 'None')}</td>
                <td style="padding: 12px; text-align: center; font-weight: bold; color: #0F172A;">${b.total_copies || 1}</td>
              `;
              body.appendChild(tr);
            });
          }
        } else {
          body.innerHTML = `<tr><td colspan="6" style="padding: 2rem; text-align: center; color: #EF4444;">Failed to load: ${escapeHtml(res.message || 'Unknown error')}</td></tr>`;
        }
      } catch(e) {
        body.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; color: #EF4444;">Error fetching non-acquisition books.</td></tr>';
      }
    }

    function openNewAcquisitionModal() {
      const editIdEl = document.getElementById('editAcquisitionId');
      if (editIdEl) editIdEl.value = '';
      const upInvEl = document.getElementById('uploadedInvoiceUrl');
      if (upInvEl) upInvEl.value = '';
      const previewEl = document.getElementById('uploadedInvoicePreview');
      if (previewEl) previewEl.style.display = 'none';

      const modal = document.getElementById('newAcquisitionModal');
      if (modal) {
        const titleEl = modal.querySelector('h2');
        if (titleEl) titleEl.innerText = 'Create Book Acquisition';
      }
      
      const billNo = document.getElementById('billNo');
      if (billNo) billNo.value = '';
      const billDate = document.getElementById('billDate');
      if (billDate) billDate.value = '';
      const vendorSelect = document.getElementById('vendorSelect');
      if (vendorSelect) vendorSelect.value = '';
      const billAmount = document.getElementById('billAmount');
      if (billAmount) billAmount.value = '';
      const gridBody = document.getElementById('gridBody');
      if (gridBody) gridBody.innerHTML = '';
      
      const successSeg = document.getElementById('successSegment');
      if (successSeg) successSeg.style.display = 'none';
      const modalActs = document.getElementById('modalActions');
      if (modalActs) modalActs.style.display = 'flex';
      
      addGridRow();
      openModal('newAcquisitionModal');
    }

    async function openEditAcquisition(acqId) {
      try {
        const r = await fetch(`/admin/acquisitions/get/${acqId}`);
        const res = await r.json();
        if (res.status === 'success' && res.acquisition) {
          const acq = res.acquisition;
          
          document.getElementById('editAcquisitionId').value = acqId;
          document.getElementById('newAcquisitionModal').querySelector('h2').innerText = 'Edit Book Acquisition';
          
          document.getElementById('billNo').value = acq.bill_number || '';
          document.getElementById('billDate').value = acq.bill_date || '';
          document.getElementById('vendorSelect').value = acq.vendor_id || '';
          document.getElementById('billAmount').value = acq.total_amount || '0.00';
          
          if (acq.invoice_image) {
            document.getElementById('uploadedInvoiceUrl').value = acq.invoice_image;
            document.getElementById('invoicePreviewLink').href = acq.invoice_image;
            document.getElementById('uploadedInvoicePreview').style.display = 'flex';
          } else {
            document.getElementById('uploadedInvoiceUrl').value = '';
            document.getElementById('uploadedInvoicePreview').style.display = 'none';
          }
          
          document.getElementById('gridBody').innerHTML = '';
          if (res.items && res.items.length) {
            res.items.forEach(item => {
              addGridRow(item);
            });
          } else {
            addGridRow();
          }
          
          document.getElementById('successSegment').style.display = 'none';
          document.getElementById('modalActions').style.display = 'flex';
          
          openModal('newAcquisitionModal');
        } else {
          alert("Failed to load acquisition: " + (res.message || 'Unknown error'));
        }
      } catch(e) {
        alert("Error loading acquisition details.");
      }
    }

    function clearInvoiceImage() {
      document.getElementById('uploadedInvoiceUrl').value = '';
      document.getElementById('uploadedInvoicePreview').style.display = 'none';
      document.getElementById('invoiceFile').value = '';
    }

    function addGridRow(data = {}) {
      const body = document.getElementById('gridBody');
      if (!body) return;
      const rowId = 'row-' + Date.now() + '-' + Math.floor(Math.random()*1000);
      
      const row = document.createElement('div');
      row.className = 'grid-row';
      row.id = rowId;
      row.innerHTML = `
        <div class="grid-cell"><input type="text" class="row-isbn" value="${escapeHtml(data.isbn || '')}" placeholder="ISBN" onchange="lookupAcqIsbn('${rowId}')"></div>
        <div class="grid-cell"><input type="text" class="row-title" value="${escapeHtml(data.title || '')}" placeholder="Title" required></div>
        <div class="grid-cell"><input type="text" class="row-author" value="${escapeHtml(data.author || '')}" placeholder="Author"></div>
        <div class="grid-cell"><input type="number" class="row-qty" value="${data.quantity || 1}" min="1"></div>
        <div class="grid-cell"><input type="number" class="row-price" value="${data.unit_price || 0.0}" step="0.01"></div>
        <div class="grid-cell"><input type="text" class="row-shelf" value="${escapeHtml(data.shelf || 'A1')}" placeholder="Shelf"></div>
        <div class="grid-cell"><input type="text" class="row-rack" value="${escapeHtml(data.rack || 'R1')}" placeholder="Rack"></div>
        <div class="grid-cell"><input type="text" class="row-category" value="${escapeHtml(data.category || 'General')}" placeholder="Category"></div>
        <div class="grid-cell"><button type="button" onclick="document.getElementById('${rowId}').remove()" style="background:none; border:none; color:#EF4444; cursor:pointer; font-weight:bold; font-size:1.1rem;">✕</button></div>
      `;
      body.appendChild(row);
    }

    async function lookupAcqIsbn(rowId) {
      const row = document.getElementById(rowId);
      if (!row) return;
      const isbn = row.querySelector('.row-isbn').value.trim();
      if (!isbn) return;
      
      try {
        const r = await fetch(`/admin/acquisitions/isbn-lookup?isbn=${isbn}`);
        const res = await r.json();
        if (res.success) {
          row.querySelector('.row-title').value = res.title || '';
          row.querySelector('.row-author').value = res.author || '';
          row.querySelector('.row-category').value = res.category || '';
        }
      } catch(e) {
        console.error("ISBN lookup failed:", e);
      }
    }

    function handleAcqDragOver(e) {
      e.preventDefault();
      const container = document.getElementById('ocrUploadContainer');
      if (container) {
        container.style.borderColor = '#4F46E5';
        container.style.backgroundColor = 'rgba(79, 70, 229, 0.05)';
      }
    }

    function handleAcqDragLeave(e) {
      e.preventDefault();
      const container = document.getElementById('ocrUploadContainer');
      if (container) {
        container.style.borderColor = '#CBD5E1';
        container.style.backgroundColor = '#F8FAFC';
      }
    }

    function handleAcqDrop(e) {
      e.preventDefault();
      const container = document.getElementById('ocrUploadContainer');
      if (container) {
        container.style.borderColor = '#CBD5E1';
        container.style.backgroundColor = '#F8FAFC';
      }
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        handleInvoiceScan(e.dataTransfer.files[0]);
      }
    }

    async function handleInvoiceScan(droppedFile = null) {
      const fileInput = document.getElementById('invoiceFile');
      const file = droppedFile || (fileInput && fileInput.files.length ? fileInput.files[0] : null);
      if (!file) return;
      
      const loader = document.getElementById('ocrLoading');
      if (loader) loader.style.display = 'block';
      
      const fd = new FormData();
      fd.append('bill_file', file);
      
      try {
        const r = await fetch('/admin/acquisitions/ocr', {
          method: 'POST',
          body: fd
        });
        const res = await r.json();
        if (res.status === 'success' && res.data) {
          if (res.data.bill_number) document.getElementById('billNo').value = res.data.bill_number;
          if (res.data.bill_date) document.getElementById('billDate').value = res.data.bill_date;
          if (res.data.total_amount) document.getElementById('billAmount').value = res.data.total_amount;
          
          document.getElementById('gridBody').innerHTML = '';
          if (res.data.items && res.data.items.length) {
            res.data.items.forEach(item => {
              addGridRow(item);
            });
          }
        } else {
          alert("AI Scan failed: " + (res.message || 'Unknown error'));
        }
      } catch(e) {
        alert("Error running AI OCR scan.");
      } finally {
        if (loader) loader.style.display = 'none';
      }
    }

    async function saveAcquisition() {
      const billNo = document.getElementById('billNo').value.trim();
      const billDate = document.getElementById('billDate').value;
      const vendorId = document.getElementById('vendorSelect').value;
      const billAmount = document.getElementById('billAmount').value;
      
      if (!billNo || !billDate) {
        alert("Please fill in the Bill Number & Bill Date.");
        return;
      }
      
      const rows = document.querySelectorAll('#gridBody .grid-row');
      const items = [];
      rows.forEach(row => {
        items.push({
          isbn: row.querySelector('.row-isbn').value.trim(),
          title: row.querySelector('.row-title').value.trim(),
          author: row.querySelector('.row-author').value.trim(),
          quantity: parseInt(row.querySelector('.row-qty').value || 1),
          unit_price: parseFloat(row.querySelector('.row-price').value || 0.0),
          shelf: row.querySelector('.row-shelf').value.trim(),
          rack: row.querySelector('.row-rack').value.trim(),
          category: row.querySelector('.row-category').value.trim()
        });
      });
      
      if (!items.length) {
        alert("Please add at least one item to catalog.");
        return;
      }
      
      const acquisitionId = document.getElementById('editAcquisitionId').value;
      const invoiceImage = document.getElementById('uploadedInvoiceUrl').value;

      const data = {
        acquisition_id: acquisitionId || null,
        invoice_image: invoiceImage || '',
        bill_number: billNo,
        bill_date: billDate,
        vendor_id: vendorId,
        total_amount: billAmount,
        items: items
      };
      
      try {
        const r = await fetch('/admin/acquisitions/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        const res = await r.json();
        if (res.status === 'success') {
          document.getElementById('successSegment').style.display = 'block';
          document.getElementById('modalActions').style.display = 'none';
          
          const tagsBox = document.getElementById('accessionTagsContainer');
          tagsBox.innerHTML = '';
          if (res.accessions && res.accessions.length) {
            res.accessions.forEach(t => {
              const label = document.createElement('div');
              label.className = 'spine-label';
              label.innerHTML = `
                <strong>${escapeHtml(t.accession)}</strong><br>
                ${escapeHtml((t.title || '').substring(0, 18))}...<br>
                Loc: ${escapeHtml(t.shelf)}/${escapeHtml(t.rack)}
              `;
              tagsBox.appendChild(label);
            });
          }
        } else {
          alert("Save failed: " + (res.message || 'Unknown error'));
        }
      } catch(e) {
        alert("Network error saving acquisition.");
      }
    }

    async function deleteAcquisition(acqId) {
      if (!confirm("Are you sure you want to delete this acquisition? This will remove all generated copies from your database and adjust book counts.")) return;
      
      try {
        const r = await fetch(`/admin/acquisitions/delete/${acqId}`, { method: 'POST' });
        const res = await r.json();
        if (res.status === 'success') {
          const row = document.getElementById('acq-row-' + acqId);
          if (row) row.remove();
          alert(res.message);
        } else {
          alert("Delete failed: " + res.message);
        }
      } catch(e) {
        alert("Error sending request to delete acquisition.");
      }
    }

    (function initTheme() {
      const saved = localStorage.getItem('theme') || 'light';
      document.documentElement.setAttribute('data-theme', saved);
      updateThemeIcon(saved);
    })();

    // ── Universal Mobile Table Auto-Labeler for Librarian Portal ──
    function applyLibrarianMobileTableLabels() {
      try {
        const tables = document.querySelectorAll('table.lp-table, table.table');
        tables.forEach(table => {
          const ths = Array.from(table.querySelectorAll('thead th'));
          if (!ths.length) return;
          const headers = ths.map(th => (th.textContent || '').trim().replace(/\s+/g, ' '));
          table.querySelectorAll('tbody tr').forEach(tr => {
            Array.from(tr.children).forEach((td, idx) => {
              if (headers[idx] && !td.getAttribute('data-label')) {
                td.setAttribute('data-label', headers[idx]);
              }
            });
          });
        });
      } catch (e) {}
    }
    document.addEventListener('DOMContentLoaded', () => {
      applyLibrarianMobileTableLabels();
      try {
        const obs = new MutationObserver(() => applyLibrarianMobileTableLabels());
        obs.observe(document.body, { childList: true, subtree: true });
      } catch (e) {}
    });
  