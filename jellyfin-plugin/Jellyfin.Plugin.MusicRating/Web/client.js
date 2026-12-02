/*
 * Music Rating client for the Jellyfin web client.
 * Loaded by the plugin into index.html. Adds:
 *  - a rate button next to the favourite button on the now-playing bar and the now-playing page,
 *  - a "Music Ratings" entry in the side menu that opens the ratings library and statistics.
 * Dialogs are built from Jellyfin's own markup and classes, so they follow the active theme.
 * Talks to the plugin API (/MusicRating/*) with the logged-in user's token from window.ApiClient.
 */
(function () {
    'use strict';

    if (window.__musicRatingLoaded) {
        return;
    }
    window.__musicRatingLoaded = true;

    var CATEGORIES = ['Melody', 'Instrumentation', 'Storytelling', 'Atmosphere'];
    var SHORT = { Melody: 'M', Instrumentation: 'I', Storytelling: 'S', Atmosphere: 'A' };
    var BONUSES = [-0.5, 0, 0.5];
    var ICONS = {
        Melody: 'music_note',
        Instrumentation: 'piano',
        Storytelling: 'auto_stories',
        Atmosphere: 'nights_stay',
        ProductionBonus: 'tune'
    };
    var SORTS = [
        ['Average', -1, 'Highest rated'],
        ['Average', 1, 'Lowest rated'],
        ['UpdatedAt', -1, 'Recently rated'],
        ['Title', 1, 'Title'],
        ['Artist', 1, 'Artist']
    ];

    // itemId -> rating object, or null when known to be unrated.
    var ratingByItem = {};

    // ---------- helpers ----------

    function client() {
        var c = window.ApiClient;
        return c && typeof c.accessToken === 'function' && c.accessToken() && c.getCurrentUserId && c.getCurrentUserId() ? c : null;
    }

    function api(method, path, body) {
        var c = client();
        if (!c) {
            return Promise.reject(new Error('Not logged in.'));
        }

        return fetch(c.getUrl('MusicRating/' + path), {
            method: method,
            headers: {
                'X-Emby-Token': c.accessToken(),
                'Content-Type': 'application/json'
            },
            body: body ? JSON.stringify(body) : undefined
        }).then(function (res) {
            if (res.status === 204) {
                return null;
            }
            return res.text().then(function (text) {
                var data = null;
                try {
                    data = text ? JSON.parse(text) : null;
                } catch (e) {
                    data = text;
                }
                if (!res.ok) {
                    var err = new Error(typeof data === 'string' ? data : (data && (data.title || data.Message)) || res.statusText);
                    err.status = res.status;
                    throw err;
                }
                return data;
            });
        });
    }

    function getItemRating(itemId) {
        if (Object.prototype.hasOwnProperty.call(ratingByItem, itemId)) {
            return Promise.resolve(ratingByItem[itemId]);
        }
        return api('GET', 'Items/' + itemId + '/Rating').then(function (r) {
            ratingByItem[itemId] = r;
            return r;
        }, function (err) {
            if (err.status === 404) {
                ratingByItem[itemId] = null;
                return null;
            }
            throw err;
        });
    }

    function remember(rating, previousItemId) {
        if (previousItemId) {
            ratingByItem[previousItemId] = null;
        }
        if (rating && rating.ItemId) {
            ratingByItem[rating.ItemId] = rating;
        }
        refreshRateButtons();
    }

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function average(r) {
        return (r.Melody + r.Instrumentation + r.Storytelling + r.Atmosphere) / 4 + (r.ProductionBonus || 0);
    }

    function fmt(n) {
        return (Math.round(n * 100) / 100).toFixed(2);
    }

    function fmtBonus(b) {
        return b > 0 ? '+' + b : b < 0 ? '−' + Math.abs(b) : '0';
    }

    function toast(text) {
        // Jellyfin's toast module is bundled, so mimic its markup.
        var el = document.createElement('div');
        el.className = 'toast mr-toast';
        el.textContent = text;
        document.body.appendChild(el);
        requestAnimationFrame(function () {
            el.classList.add('mr-toast-visible');
        });
        setTimeout(function () {
            el.classList.remove('mr-toast-visible');
            setTimeout(function () { el.remove(); }, 300);
        }, 3300);
    }

    // ---------- dialogs ----------

    // The active theme's accent, read from Jellyfin's primary-button class so custom themes carry through.
    function accentColor() {
        var probe = document.createElement('div');
        probe.className = 'button-submit';
        probe.style.display = 'none';
        document.body.appendChild(probe);
        var color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color && color !== 'rgba(0, 0, 0, 0)' ? color : '#00a4dc';
    }

    var openDialogs = [];

    /**
     * Opens a dialog using Jellyfin's dialog markup (dialogBackdrop + dialogContainer + formDialog).
     * Returns { el, close }. onClose runs once when it closes.
     */
    function createDialog(options) {
        injectStyles();

        var backdrop = document.createElement('div');
        backdrop.className = 'dialogBackdrop';

        var container = document.createElement('div');
        container.className = 'dialogContainer';

        var dlg = document.createElement('div');
        dlg.className = 'focuscontainer dialog formDialog opened mr-dialog ' + (options.className || '');
        dlg.style.setProperty('--mr-accent', accentColor());
        dlg.setAttribute('role', 'dialog');
        dlg.setAttribute('aria-modal', 'true');
        dlg.innerHTML =
            '<div class="formDialogHeader">' +
            '<button is="paper-icon-button-light" type="button" class="btnCancel autoSize paper-icon-button-light" title="Back" aria-label="Back"><span class="material-icons arrow_back" aria-hidden="true"></span></button>' +
            '<h3 class="formDialogHeaderTitle">' + esc(options.title) + '</h3>' +
            (options.headerExtra || '') +
            '</div>' +
            '<div class="formDialogContent smoothScrollY"><div class="dialogContentInner mr-content"></div></div>' +
            (options.footer ? '<div class="formDialogFooter mr-footer">' + options.footer + '</div>' : '');

        container.appendChild(dlg);
        document.body.appendChild(backdrop);
        document.body.appendChild(container);
        requestAnimationFrame(function () {
            backdrop.classList.add('dialogBackdropOpened');
        });

        // Keep keys typed in the dialog away from Jellyfin's global shortcuts (space = play/pause, etc.).
        container.addEventListener('keydown', function (e) {
            e.stopPropagation();
        });
        container.addEventListener('click', function (e) {
            if (e.target === container) {
                handle.close();
            }
        });
        dlg.querySelector('.btnCancel').addEventListener('click', function () {
            handle.close();
        });

        var closed = false;
        var handle = {
            el: dlg,
            content: dlg.querySelector('.mr-content'),
            close: function () {
                if (closed) {
                    return;
                }
                closed = true;
                openDialogs.splice(openDialogs.indexOf(handle), 1);
                backdrop.classList.remove('dialogBackdropOpened');
                dlg.classList.add('mr-closing');
                setTimeout(function () {
                    backdrop.remove();
                    container.remove();
                }, 180);
                if (options.onClose) {
                    options.onClose();
                }
            }
        };
        openDialogs.push(handle);

        var first = dlg.querySelector('.mr-content button, .mr-content input');
        if (first) {
            first.focus({ preventScroll: true });
        }
        return handle;
    }

    // ---------- rate dialog ----------

    /**
     * Opens the rate dialog.
     * source: { itemId } for a library item, or { rating } to edit an existing rating.
     * source.alternate: optional { itemId, label, expiresAt? } — another song the dialog offers to switch to
     * (the song that just finished, or back to the one playing now).
     * onSaved(rating|null) runs after a save or delete.
     */
    function openRateDialog(source, onSaved) {
        var c = client();
        if (!c) {
            return;
        }

        var form = {
            Id: null,
            ItemId: source.itemId || (source.rating && source.rating.ItemId) || null,
            Title: '',
            Artist: '',
            Album: '',
            ImageUrl: null,
            Melody: null,
            Instrumentation: null,
            Storytelling: null,
            Atmosphere: null,
            ProductionBonus: 0
        };
        var previousItemId = form.ItemId;
        var alternate = source.alternate && source.alternate.itemId !== form.ItemId ? source.alternate : null;
        var countdown = null;

        function fill(r) {
            form.Id = r.Id;
            form.Title = r.Title;
            form.Artist = r.Artist;
            CATEGORIES.forEach(function (cat) { form[cat] = r[cat]; });
            form.ProductionBonus = r.ProductionBonus;
        }

        if (source.rating) {
            fill(source.rating);
        }

        var dialog = createDialog({
            title: form.Id ? 'Edit rating' : 'Rate song',
            className: 'mr-rate-dialog',
            onClose: function () {
                clearInterval(countdown);
            },
            footer:
                '<button is="emby-button" type="button" class="button-flat emby-button mr-delete hide" data-act="delete"><span class="material-icons delete_outline" aria-hidden="true"></span><span>Remove</span></button>' +
                '<button is="emby-button" type="button" class="raised button-submit emby-button formDialogFooterItem mr-save" data-act="save"><span>Save</span></button>'
        });

        var footer = dialog.el.querySelector('.mr-footer');

        function rated() {
            return CATEGORIES.filter(function (cat) { return form[cat] >= 1; }).length;
        }

        function complete() {
            return rated() === CATEGORIES.length && form.Title.trim() && form.Artist.trim();
        }

        // Builds the panel; update() then changes it in place so the meters and gauge can animate.
        function render() {
            var html = '';
            if (alternate) {
                html += '<button type="button" class="mr-switch" data-act="switch">' +
                    '<span class="material-icons ' + (alternate.expiresAt ? 'history' : 'play_arrow') + '" aria-hidden="true"></span>' +
                    '<span class="mr-switch-text"><span class="mr-switch-label">' + esc(alternate.label) + '</span>' +
                    '<span class="mr-switch-title">' + esc(alternate.title || '\u2026') + (alternate.artist ? ' \u2014 ' + esc(alternate.artist) : '') + '</span></span>' +
                    (alternate.expiresAt ? '<span class="mr-switch-time" aria-label="Time left to rate it"></span>' : '') +
                    '<span class="material-icons chevron_right" aria-hidden="true"></span></button>';
            }
            html += '<div class="mr-hero">';
            if (form.ImageUrl) {
                html += '<div class="mr-hero-bg" style="background-image:url(\'' + esc(form.ImageUrl) + '\')"></div>';
            }
            html += form.ImageUrl
                ? '<div class="mr-cover" style="background-image:url(\'' + esc(form.ImageUrl) + '\')"></div>'
                : '<div class="mr-cover mr-cover-empty"><span class="material-icons music_note" aria-hidden="true"></span></div>';
            html += '<div class="mr-song-text">';
            if (form.ItemId) {
                html += '<h2 class="mr-song-title">' + esc(form.Title) + '</h2>' +
                    '<div class="mr-song-artist">' + esc(form.Artist) + '</div>' +
                    (form.Album ? '<div class="secondary mr-song-album">' + esc(form.Album) + '</div>' : '');
            } else {
                html += '<div class="inputContainer mr-input"><input is="emby-input" id="mr-title" type="text" label="Title" autocomplete="off" value="' + esc(form.Title) + '"></div>' +
                    '<div class="inputContainer mr-input"><input is="emby-input" id="mr-artist" type="text" label="Artist" autocomplete="off" value="' + esc(form.Artist) + '"></div>' +
                    '<div class="fieldDescription">Not in your library — saving looks it up again.</div>';
            }
            html += '</div>' +
                '<div class="mr-gauge" role="img">' +
                '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="mr-gauge-track" cx="32" cy="32" r="28"/><circle class="mr-gauge-fill" cx="32" cy="32" r="28" pathLength="100"/></svg>' +
                '<div class="mr-gauge-text"><span class="mr-gauge-value"></span><small class="mr-gauge-label"></small></div>' +
                '</div></div>';

            html += '<div class="mr-scores">';
            CATEGORIES.forEach(function (cat) {
                html += '<div class="mr-field" data-field="' + cat + '">' +
                    '<div class="mr-field-head"><span class="material-icons ' + ICONS[cat] + '" aria-hidden="true"></span>' +
                    '<span class="mr-field-name">' + cat + '</span><span class="mr-field-value"></span></div>' +
                    '<div class="mr-meter" role="radiogroup" aria-label="' + cat + '">';
                for (var v = 1; v <= 10; v++) {
                    html += '<button type="button" role="radio" class="mr-seg" data-cat="' + cat + '" data-value="' + v + '" aria-label="' + cat + ' ' + v + '"><span>' + v + '</span></button>';
                }
                html += '</div></div>';
            });

            html += '<div class="mr-field mr-field-bonus">' +
                '<div class="mr-field-head"><span class="material-icons ' + ICONS.ProductionBonus + '" aria-hidden="true"></span>' +
                '<span class="mr-field-name">Production bonus</span></div>' +
                '<div class="mr-segmented" role="radiogroup" aria-label="Production bonus">';
            BONUSES.forEach(function (b) {
                html += '<button type="button" role="radio" class="mr-seg" data-cat="ProductionBonus" data-value="' + b + '">' +
                    (b ? '<span class="material-icons ' + (b > 0 ? 'add' : 'remove') + '" aria-hidden="true"></span>' : '') +
                    '<span>' + (b ? Math.abs(b) : 'None') + '</span></button>';
            });
            html += '</div></div></div>';

            dialog.content.innerHTML = html;
            dialog.el.querySelector('.formDialogHeaderTitle').textContent = form.Id ? 'Edit rating' : 'Rate song';
            footer.querySelector('[data-act=delete]').classList.toggle('hide', !form.Id);
            update();
            tick();
        }

        function update() {
            CATEGORIES.forEach(function (cat) {
                var value = form[cat] || 0;
                var field = dialog.content.querySelector('[data-field="' + cat + '"]');
                field.querySelector('.mr-field-value').textContent = value ? value : '–';
                field.classList.toggle('mr-unset', !value);
                field.querySelectorAll('.mr-seg').forEach(function (seg) {
                    var v = Number(seg.dataset.value);
                    seg.classList.toggle('mr-on', v <= value);
                    seg.classList.toggle('mr-sel', v === value);
                    seg.setAttribute('aria-checked', String(v === value));
                    // Roving tabindex: one tab stop per meter, arrows move within it.
                    seg.tabIndex = v === (value || 1) ? 0 : -1;
                });
            });

            dialog.content.querySelectorAll('[data-cat=ProductionBonus]').forEach(function (seg) {
                var on = Number(seg.dataset.value) === form.ProductionBonus;
                seg.classList.toggle('mr-sel', on);
                seg.setAttribute('aria-checked', String(on));
                seg.tabIndex = on ? 0 : -1;
            });

            var count = rated();
            var done = count === CATEGORIES.length;
            var avg = done ? average(form) : null;
            var gauge = dialog.content.querySelector('.mr-gauge');
            gauge.classList.toggle('mr-gauge-empty', !done);
            gauge.querySelector('.mr-gauge-fill').style.strokeDasharray = (done ? Math.max(0, Math.min(avg, 10)) * 10 : count / CATEGORIES.length * 100) + ' 100';
            gauge.querySelector('.mr-gauge-value').textContent = done ? fmt(avg) : count + '/' + CATEGORIES.length;
            gauge.querySelector('.mr-gauge-label').textContent = done ? 'average' : 'rated';
            gauge.setAttribute('aria-label', done ? 'Average ' + fmt(avg) : count + ' of ' + CATEGORIES.length + ' categories rated');
            footer.querySelector('[data-act=save]').disabled = !complete();
        }

        function setValue(cat, value, focus) {
            if (cat === 'ProductionBonus') {
                form.ProductionBonus = value;
            } else {
                form[cat] = Math.max(1, Math.min(10, value));
            }
            update();
            if (focus) {
                var seg = dialog.content.querySelector('[data-cat="' + cat + '"][data-value="' + form[cat] + '"]');
                if (seg) {
                    seg.focus({ preventScroll: true });
                }
            }
        }

        dialog.el.addEventListener('click', function (e) {
            var el = e.target.closest('[data-cat], [data-act]');
            if (!el) {
                return;
            }
            if (el.dataset.cat) {
                setValue(el.dataset.cat, Number(el.dataset.value), false);
            } else if (el.dataset.act === 'save') {
                save();
            } else if (el.dataset.act === 'delete') {
                remove();
            } else if (el.dataset.act === 'switch') {
                switchTo();
            }
        });

        function switchTo() {
            var back = alternate.expiresAt
                ? { itemId: form.ItemId, label: 'Now playing' }
                : justPlayed();
            dialog.close();
            openRateDialog({ itemId: alternate.itemId, alternate: back }, onSaved);
        }

        function tick() {
            var strip = dialog.content.querySelector('.mr-switch');
            if (!alternate || !alternate.expiresAt || !strip) {
                return;
            }
            var left = Math.ceil((alternate.expiresAt - Date.now()) / 1000);
            if (left <= 0) {
                // Window closed: drop the offer.
                clearInterval(countdown);
                alternate = null;
                strip.classList.add('mr-switch-gone');
                setTimeout(function () { strip.remove(); }, 200);
                return;
            }
            strip.querySelector('.mr-switch-time').textContent = '0:' + (left < 10 ? '0' : '') + left;
        }

        // Arrows step a meter; number keys 1-9 and 0 (=10) set it directly.
        dialog.el.addEventListener('keydown', function (e) {
            var seg = e.target.closest && e.target.closest('[data-cat]');
            if (!seg) {
                return;
            }
            var cat = seg.dataset.cat;
            var step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (cat === 'ProductionBonus') {
                if (step) {
                    var i = Math.max(0, Math.min(BONUSES.length - 1, BONUSES.indexOf(form.ProductionBonus) + step));
                    setValue(cat, BONUSES[i], true);
                    e.preventDefault();
                }
                return;
            }
            if (step) {
                setValue(cat, (form[cat] || 0) + step, true);
                e.preventDefault();
            } else if (/^[0-9]$/.test(e.key)) {
                setValue(cat, e.key === '0' ? 10 : Number(e.key), true);
                e.preventDefault();
            }
        });

        dialog.el.addEventListener('input', function (e) {
            if (e.target.id === 'mr-title') {
                form.Title = e.target.value;
            } else if (e.target.id === 'mr-artist') {
                form.Artist = e.target.value;
            }
            footer.querySelector('[data-act=save]').disabled = !complete();
        });

        function save() {
            var body = {
                ItemId: form.ItemId,
                Title: form.Title,
                Artist: form.Artist,
                Melody: form.Melody,
                Instrumentation: form.Instrumentation,
                Storytelling: form.Storytelling,
                Atmosphere: form.Atmosphere,
                ProductionBonus: form.ProductionBonus
            };
            var btn = footer.querySelector('[data-act=save]');
            btn.disabled = true;
            (form.Id ? api('PUT', 'Ratings/' + form.Id, body) : api('POST', 'Ratings', body)).then(function (saved) {
                remember(saved, previousItemId !== saved.ItemId ? previousItemId : null);
                toast('Rated “' + saved.Title + '” ' + fmt(saved.Average) + (saved.ItemId ? '' : ' · not in your library'));
                dialog.close();
                if (onSaved) {
                    onSaved(saved);
                }
            }).catch(function (err) {
                btn.disabled = false;
                toast(err.message);
            });
        }

        function remove() {
            if (!window.confirm('Remove your rating of “' + form.Title + '”?')) {
                return;
            }
            api('DELETE', 'Ratings/' + form.Id).then(function () {
                remember(null, form.ItemId);
                toast('Removed rating of “' + form.Title + '”');
                dialog.close();
                if (onSaved) {
                    onSaved(null);
                }
            }).catch(function (err) {
                toast(err.message);
            });
        }

        render();

        if (alternate) {
            if (alternate.expiresAt) {
                countdown = setInterval(tick, 1000);
            }
            c.getItem(c.getCurrentUserId(), alternate.itemId).then(function (item) {
                if (!alternate) {
                    return;
                }
                alternate.title = item.Name;
                alternate.artist = item.Artists && item.Artists.length ? item.Artists.join(', ') : item.AlbumArtist || '';
                var title = dialog.content.querySelector('.mr-switch-title');
                if (title) {
                    title.textContent = alternate.title + (alternate.artist ? ' \u2014 ' + alternate.artist : '');
                }
            }).catch(function () { /* keep the placeholder */ });
        }

        if (form.ItemId) {
            dialog.content.classList.add('mr-loading');
            Promise.all([
                c.getItem(c.getCurrentUserId(), form.ItemId).catch(function () { return null; }),
                source.rating ? Promise.resolve(source.rating) : getItemRating(form.ItemId).catch(function () { return null; })
            ]).then(function (results) {
                var item = results[0];
                var rating = results[1];
                if (rating) {
                    fill(rating);
                }
                if (item) {
                    form.Title = form.Title || item.Name;
                    form.Artist = form.Artist || (item.Artists && item.Artists.length ? item.Artists.join(', ') : item.AlbumArtist || '');
                    form.Album = item.Album || '';
                    form.ImageUrl = imageUrl(c, item);
                }
                dialog.content.classList.remove('mr-loading');
                render();
            });
        }
    }

    function imageUrl(c, item) {
        if (item.ImageTags && item.ImageTags.Primary) {
            return c.getScaledImageUrl(item.Id, { type: 'Primary', maxWidth: 240, tag: item.ImageTags.Primary });
        }
        if (item.AlbumId && item.AlbumPrimaryImageTag) {
            return c.getScaledImageUrl(item.AlbumId, { type: 'Primary', maxWidth: 240, tag: item.AlbumPrimaryImageTag });
        }
        return null;
    }

    // ---------- library dialog ----------

    function openLibraryDialog() {
        if (!client()) {
            return;
        }

        var state = { tab: 'ratings', ratings: null, stats: null, query: '', sort: 0 };
        var dialog = createDialog({
            title: 'Music Ratings',
            className: 'dialog-fixedSize dialog-small mr-library-dialog',
            headerExtra:
                '<div class="mr-tabs emby-tabs" role="tablist">' +
                '<button type="button" is="emby-button" class="emby-tab-button emby-button" data-tab="ratings" role="tab"><div class="emby-button-foreground">Ratings</div></button>' +
                '<button type="button" is="emby-button" class="emby-tab-button emby-button" data-tab="stats" role="tab"><div class="emby-button-foreground">Statistics</div></button>' +
                '</div>'
        });

        function load() {
            state.ratings = null;
            state.stats = null;
            render();
            api('GET', 'Ratings').then(function (list) {
                state.ratings = list || [];
                render();
            }).catch(function (err) { toast(err.message); });
            api('GET', 'Statistics').then(function (s) {
                state.stats = s;
                render();
            }).catch(function (err) { toast(err.message); });
        }

        function render() {
            dialog.el.querySelectorAll('[data-tab]').forEach(function (b) {
                var on = b.dataset.tab === state.tab;
                b.classList.toggle('emby-tab-button-active', on);
                b.setAttribute('aria-selected', String(on));
            });

            if (state.tab === 'ratings') {
                renderRatings();
            } else {
                renderStats();
            }
        }

        function renderRatings() {
            if (!state.ratings) {
                dialog.content.innerHTML = '<p class="secondary">Loading…</p>';
                return;
            }

            if (!dialog.content.querySelector('.mr-list')) {
                dialog.content.innerHTML =
                    '<div class="mr-toolbar">' +
                    '<div class="inputContainer mr-search"><input is="emby-input" type="search" id="mr-search" label="Search" placeholder="Title or artist" autocomplete="off"></div>' +
                    '<div class="selectContainer mr-sort"><select is="emby-select" class="emby-select-withcolor" id="mr-sort" label="Sort by">' +
                    SORTS.map(function (s, i) { return '<option value="' + i + '">' + s[2] + '</option>'; }).join('') +
                    '</select></div>' +
                    '<button is="emby-button" type="button" class="raised emby-button mr-add" data-act="add"><span class="material-icons add" aria-hidden="true"></span><span>Rate a song</span></button>' +
                    '</div>' +
                    '<div class="mr-count secondary"></div>' +
                    '<div class="mr-list paperList"></div>';
                dialog.content.querySelector('#mr-search').value = state.query;
                dialog.content.querySelector('#mr-sort').value = String(state.sort);
            }
            renderRows();
        }

        function renderRows() {
            var list = dialog.content.querySelector('.mr-list');
            if (!list) {
                return;
            }
            var q = state.query.trim().toLowerCase();
            var sort = SORTS[state.sort];
            var rows = state.ratings.filter(function (r) {
                return !q || r.Title.toLowerCase().indexOf(q) > -1 || r.Artist.toLowerCase().indexOf(q) > -1;
            }).sort(function (a, b) {
                var x = a[sort[0]];
                var y = b[sort[0]];
                return sort[1] * (typeof x === 'string' ? x.localeCompare(y, undefined, { sensitivity: 'base' }) : x - y);
            });

            list.innerHTML = rows.map(function (r) {
                var scores = CATEGORIES.map(function (cat) { return SHORT[cat] + ' ' + r[cat]; }).join(' · ') +
                    (r.ProductionBonus ? ' · ' + fmtBonus(r.ProductionBonus) : '');
                return '<div class="listItem listItem-border mr-row" data-rating="' + esc(r.Id) + '" tabindex="0" role="button">' +
                    '<div class="mr-avg">' + fmt(r.Average) + '</div>' +
                    '<div class="listItemBody two-line">' +
                    '<div class="listItemBodyText">' + esc(r.Title) + '</div>' +
                    '<div class="listItemBodyText secondary">' + esc(r.Artist) + '</div>' +
                    '</div>' +
                    '<div class="secondary mr-row-scores">' + scores + '</div>' +
                    (r.ItemId
                        ? '<a is="emby-linkbutton" class="listItemButton paper-icon-button-light" href="#/details?id=' + esc(r.ItemId) + '" title="Open in library" data-act="open"><span class="material-icons album" aria-hidden="true"></span></a>'
                        : '<span class="listItemButton mr-unlinked" title="Not in your library"><span class="material-icons cloud_off" aria-hidden="true"></span></span>') +
                    '</div>';
            }).join('');

            dialog.content.querySelector('.mr-count').textContent =
                rows.length === state.ratings.length ? state.ratings.length + ' songs' : rows.length + ' of ' + state.ratings.length + ' songs';
        }

        function renderStats() {
            var s = state.stats;
            if (!s) {
                dialog.content.innerHTML = '<p class="secondary">Loading…</p>';
                return;
            }
            if (!s.Count) {
                dialog.content.innerHTML = '<p class="secondary">No ratings yet.</p>';
                return;
            }

            var html = '<div class="mr-kpis">' +
                kpi(s.Count, 'songs rated') +
                kpi(fmt(s.AverageScore), 'average score') +
                kpi(fmt(s.OverallMean), 'category mean') +
                kpi(fmtBonus(Number(fmt(s.Categories.ProductionBonus.Mean))), 'bonus mean') +
                '</div>';

            CATEGORIES.forEach(function (cat) {
                var stats = s.Categories[cat];
                var max = 0;
                for (var v = 1; v <= 10; v++) {
                    max = Math.max(max, stats.Histogram[String(v)] || 0);
                }
                html += '<div class="verticalSection mr-hist"><h2 class="sectionTitle">' + cat +
                    ' <span class="secondary mr-hist-sub">mean ' + fmt(stats.Mean) + ' · sd ' + fmt(stats.StdDev) + '</span></h2><div class="mr-bars">';
                for (var w = 1; w <= 10; w++) {
                    var n = stats.Histogram[String(w)] || 0;
                    html += '<div class="mr-bar-col" title="' + cat + ' ' + w + ': ' + n + ' song' + (n === 1 ? '' : 's') + '">' +
                        '<span class="mr-bar-n secondary">' + (n || '') + '</span>' +
                        '<div class="mr-bar-track"><div class="mr-bar button-submit" style="height:' + (max ? Math.max(n / max * 100, n ? 3 : 0) : 0) + '%"></div></div>' +
                        '<span class="mr-bar-x secondary">' + w + '</span></div>';
                }
                html += '</div></div>';
            });
            dialog.content.innerHTML = html;
        }

        function kpi(value, label) {
            return '<div class="mr-kpi"><div class="mr-kpi-value">' + value + '</div><div class="secondary">' + label + '</div></div>';
        }

        dialog.el.addEventListener('click', function (e) {
            var el = e.target.closest('[data-tab], [data-act], [data-rating]');
            if (!el) {
                return;
            }
            if (el.dataset.tab) {
                state.tab = el.dataset.tab;
                dialog.content.innerHTML = '';
                render();
            } else if (el.dataset.act === 'open') {
                closeAll();
            } else if (el.dataset.act === 'add') {
                openRateDialog({}, load);
            } else if (el.dataset.rating) {
                var rating = state.ratings.find(function (r) { return r.Id === el.dataset.rating; });
                if (rating) {
                    openRateDialog({ rating: rating }, load);
                }
            }
        });

        dialog.el.addEventListener('keydown', function (e) {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.rating) {
                e.preventDefault();
                e.target.click();
            }
        });

        dialog.el.addEventListener('input', function (e) {
            if (e.target.id === 'mr-search') {
                state.query = e.target.value;
                renderRows();
            }
        });

        dialog.el.addEventListener('change', function (e) {
            if (e.target.id === 'mr-sort') {
                state.sort = Number(e.target.value);
                renderRows();
            }
        });

        load();
    }

    // Escape closes the top dialog wherever focus is; capture phase so Jellyfin doesn't treat it as "back".
    window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && openDialogs.length) {
            e.preventDefault();
            e.stopPropagation();
            openDialogs[openDialogs.length - 1].close();
        }
    }, true);

    function closeAll() {
        openDialogs.slice().reverse().forEach(function (d) { d.close(); });
    }

    // Close our dialogs when Jellyfin navigates (e.g. "Open in library").
    window.addEventListener('hashchange', closeAll);

    // ---------- injected buttons ----------

    // Containers next to which the rate button goes. Jellyfin re-renders the containers' contents,
    // so the button is placed as a sibling, never inside them.
    var ANCHORS = [
        { selector: '.nowPlayingBar .nowPlayingBarUserDataButtons', where: 'beforebegin', cls: 'mediaButton', followVisibility: false, tracksPlayback: true },
        { selector: '.nowPlayingPageUserDataButtons', where: 'afterend', cls: '', followVisibility: true },
        { selector: '.nowPlayingPageUserDataButtonsTitle', where: 'afterend', cls: '', followVisibility: true }
    ];

    // A song stays rateable from the now-playing star for this long after the next one starts.
    var JUST_PLAYED_SECONDS = 30;
    var playback = { current: null, previous: null };

    function trackPlayback(item) {
        var id = item && item.type === 'Audio' ? item.id : null;
        if (id === playback.current) {
            return;
        }
        if (playback.current) {
            playback.previous = { id: playback.current, endedAt: Date.now() };
        }
        playback.current = id;
    }

    function justPlayed() {
        var p = playback.previous;
        if (!p || p.id === playback.current) {
            return null;
        }
        var expiresAt = p.endedAt + JUST_PLAYED_SECONDS * 1000;
        return expiresAt > Date.now() ? { itemId: p.id, label: 'Just played', expiresAt: expiresAt } : null;
    }

    function currentItem(anchor) {
        var btn = anchor.querySelector('[data-id]');
        if (!btn) {
            return null;
        }
        return { id: btn.dataset.id, type: btn.dataset.itemtype };
    }

    function ensureRateButtons() {
        ANCHORS.forEach(function (a) {
            document.querySelectorAll(a.selector).forEach(function (anchor) {
                var sibling = a.where === 'beforebegin' ? anchor.previousElementSibling : anchor.nextElementSibling;
                var btn = sibling && sibling.classList.contains('mr-rate-button') ? sibling : null;
                if (!btn) {
                    btn = document.createElement('button');
                    btn.type = 'button';
                    btn.setAttribute('is', 'paper-icon-button-light');
                    btn.className = 'paper-icon-button-light mr-rate-button ' + a.cls;
                    btn.innerHTML = '<span class="material-icons star_border" aria-hidden="true"></span>';
                    btn.addEventListener('click', function (e) {
                        e.stopPropagation();
                        if (btn.dataset.itemId) {
                            openRateDialog({ itemId: btn.dataset.itemId, alternate: justPlayed() });
                        }
                    });
                    anchor.insertAdjacentElement(a.where, btn);
                }
                // On the now-playing page Jellyfin shows one of two favourite containers depending on layout; follow it.
                // The bar keeps the star even on mobile, where Jellyfin hides the bar's heart.
                var visible = !a.followVisibility || anchor.getClientRects().length > 0;
                var item = visible ? currentItem(anchor) : null;
                if (a.tracksPlayback) {
                    trackPlayback(item);
                }
                updateRateButton(btn, item);
            });
        });
    }

    function updateRateButton(btn, item) {
        var show = !!(client() && item && item.type === 'Audio');
        btn.classList.toggle('hide', !show);
        if (!show) {
            delete btn.dataset.itemId;
            return;
        }
        if (btn.dataset.itemId === item.id && btn.dataset.state) {
            return;
        }
        btn.dataset.itemId = item.id;
        btn.dataset.state = '';
        getItemRating(item.id).then(function (r) {
            if (btn.dataset.itemId !== item.id) {
                return;
            }
            btn.dataset.state = r ? 'rated' : 'unrated';
            paintRateButton(btn, r);
        }, function () {
            paintRateButton(btn, null);
        });
    }

    function paintRateButton(btn, rating) {
        var icon = btn.querySelector('.material-icons');
        icon.className = 'material-icons ' + (rating ? 'star' : 'star_border');
        btn.classList.toggle('mr-rated', !!rating);
        var label = rating ? 'Your rating: ' + fmt(rating.Average) + ' — edit' : 'Rate this song';
        btn.title = label;
        btn.setAttribute('aria-label', label);
    }

    function refreshRateButtons() {
        document.querySelectorAll('.mr-rate-button').forEach(function (btn) {
            if (btn.dataset.itemId) {
                paintRateButton(btn, ratingByItem[btn.dataset.itemId] || null);
            }
        });
    }

    function ensureDrawerLink() {
        var anchor = document.querySelector('.mainDrawer .customMenuOptions');
        var existing = document.querySelector('.mr-drawer-link');
        if (!client() || !anchor) {
            if (existing) {
                existing.remove();
            }
            return;
        }
        if (existing && existing.isConnected && anchor.nextElementSibling === existing) {
            return;
        }
        if (existing) {
            existing.remove();
        }

        var link = document.createElement('a');
        link.setAttribute('is', 'emby-linkbutton');
        link.className = 'navMenuOption lnkMediaFolder emby-button mr-drawer-link';
        link.href = '#';
        link.innerHTML = '<span class="material-icons navMenuOptionIcon star" aria-hidden="true"></span><span class="navMenuOptionText">Music Ratings</span>';
        link.addEventListener('click', function (e) {
            e.preventDefault();
            closeDrawer();
            openLibraryDialog();
        });
        anchor.insertAdjacentElement('afterend', link);
    }

    function closeDrawer() {
        // On narrow layouts the drawer overlays the page; the hamburger button toggles it.
        var drawer = document.querySelector('.mainDrawer');
        if (drawer && drawer.classList.contains('drawer-open')) {
            var toggle = document.querySelector('.mainDrawerButton');
            if (toggle) {
                toggle.click();
            }
        }
    }

    var scheduled = false;

    function scan() {
        scheduled = false;
        ensureRateButtons();
        ensureDrawerLink();
    }

    new MutationObserver(function () {
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(scan);
        }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id'] });
    window.addEventListener('resize', function () {
        if (!scheduled) {
            scheduled = true;
            requestAnimationFrame(scan);
        }
    });

    // ---------- styles ----------

    var stylesInjected = false;

    function injectStyles() {
        if (stylesInjected) {
            return;
        }
        stylesInjected = true;

        var css = [
            // Dialog sizing: Jellyfin's centeredDialog for the rate dialog; fixedSize/small for the library.
            '.mr-dialog{animation:mr-in .18s ease-out both;max-height:100%}',
            '.mr-dialog.mr-closing{animation:mr-out .16s ease-in both}',
            '@keyframes mr-in{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}',
            '@keyframes mr-out{from{opacity:1}to{opacity:0;transform:scale(.98)}}',
            '.mr-rate-dialog{width:34em;max-width:100%;max-height:94vh}',
            '.mr-rate-dialog .dialogContentInner{padding:.5em 1.5em 6em}',
            '.mr-library-dialog .dialogContentInner{padding:.5em 1.5em 2em}',
            '.mr-dialog .formDialogHeader{gap:.25em}',
            '.mr-dialog .formDialogHeaderTitle{margin-right:auto}',
            '.mr-content.mr-loading{opacity:.5;pointer-events:none}',
            '.mr-tabs{display:flex;margin-right:.5em}',
            '.mr-tabs .emby-tab-button{padding:.75em 1em}',
            // Rate panel. --mr-accent is the theme's button-submit colour, set per dialog.
            '.mr-switch{display:flex;align-items:center;gap:.6em;width:100%;margin:0 0 .9em;padding:.55em .75em;border:0;border-radius:.5em;font:inherit;color:inherit;text-align:left;cursor:pointer;background:color-mix(in srgb,var(--mr-accent) 16%,transparent);transition:background .15s,opacity .2s}',
            '.mr-switch:hover{background:color-mix(in srgb,var(--mr-accent) 26%,transparent)}',
            '.mr-switch:focus-visible{outline:2px solid var(--mr-accent);outline-offset:2px}',
            '.mr-switch-gone{opacity:0}',
            '.mr-switch+.mr-hero{margin-top:0}',
            '.mr-switch>.material-icons{font-size:1.3em;color:var(--mr-accent)}',
            '.mr-switch-text{flex:1;min-width:0;display:flex;gap:.5em;align-items:baseline;overflow:hidden}',
            '.mr-switch-label{flex:0 0 auto;font-size:.78em;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--mr-accent)}',
            '.mr-switch-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.92em}',
            '.mr-switch-time{flex:0 0 auto;font-size:.85em;font-variant-numeric:tabular-nums;opacity:.75}',
            '.mr-hero{position:relative;display:flex;align-items:center;gap:1.1em;margin:-.5em -1.5em 1.25em;padding:1.25em 1.5em;overflow:hidden}',
            '.mr-hero-bg{position:absolute;inset:-3em;background:center/cover no-repeat;filter:blur(2em) saturate(1.4);opacity:.45;-webkit-mask-image:linear-gradient(#000 20%,transparent);mask-image:linear-gradient(#000 20%,transparent);pointer-events:none}',
            '.mr-hero>*:not(.mr-hero-bg){position:relative}',
            '.mr-cover{flex:0 0 6.5em;height:6.5em;border-radius:.35em;background:center/cover no-repeat rgba(128,128,128,.15);box-shadow:0 .4em 1.2em rgba(0,0,0,.45)}',
            '.mr-cover-empty{display:flex;align-items:center;justify-content:center}',
            '.mr-cover-empty .material-icons{font-size:2.6em;opacity:.45}',
            '.mr-song-text{flex:1;min-width:0}',
            '.mr-song-title{margin:0 0 .15em;font-size:1.45em;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
            '.mr-song-artist{font-size:1.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
            '.mr-song-album{font-size:.88em;margin-top:.1em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
            '.mr-input{margin-bottom:.5em}',
            '.mr-gauge{position:relative;flex:0 0 5.2em;height:5.2em}',
            '.mr-gauge svg{width:100%;height:100%;transform:rotate(-90deg)}',
            '.mr-gauge circle{fill:none;stroke-width:5}',
            '.mr-gauge-track{stroke:rgba(128,128,128,.22)}',
            '.mr-gauge-fill{stroke:var(--mr-accent);stroke-linecap:round;stroke-dasharray:0 100;transition:stroke-dasharray .35s cubic-bezier(.3,.7,.4,1)}',
            '.mr-gauge-empty .mr-gauge-fill{opacity:.45}',
            '.mr-gauge-text{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}',
            '.mr-gauge-value{font-size:1.35em;font-weight:600;font-variant-numeric:tabular-nums;line-height:1}',
            '.mr-gauge-label{font-size:.62em;opacity:.65;text-transform:uppercase;letter-spacing:.08em;margin-top:.25em}',
            '.mr-gauge-empty .mr-gauge-value{opacity:.7}',
            '.mr-field{margin-bottom:1.15em}',
            '.mr-field-head{display:flex;align-items:center;gap:.5em;margin-bottom:.45em}',
            '.mr-field-head .material-icons{font-size:1.25em;opacity:.7}',
            '.mr-field-name{flex:1;font-size:.95em}',
            '.mr-field-value{font-weight:600;font-size:1.1em;font-variant-numeric:tabular-nums;min-width:1.5em;text-align:right;color:var(--mr-accent)}',
            '.mr-unset .mr-field-value{color:inherit;opacity:.35}',
            '.mr-meter{display:grid;grid-template-columns:repeat(10,1fr);gap:3px}',
            '.mr-seg{position:relative;border:0;margin:0;padding:0;min-height:2.3em;font:inherit;font-size:.82em;font-variant-numeric:tabular-nums;color:inherit;background:rgba(128,128,128,.16);cursor:pointer;transition:background .12s,color .12s,transform .12s}',
            '.mr-meter .mr-seg:first-child{border-radius:.5em 0 0 .5em}.mr-meter .mr-seg:last-child{border-radius:0 .5em .5em 0}',
            '.mr-seg span{opacity:.55;pointer-events:none}',
            '.mr-meter .mr-seg.mr-on{background:var(--mr-accent);color:#fff}',
            '.mr-meter .mr-seg.mr-on span{opacity:.75}',
            '.mr-meter .mr-seg.mr-sel span{opacity:1;font-weight:700}',
            // Hover previews the fill up to the hovered segment.
            '@media (hover:hover){',
            '.mr-meter:hover .mr-seg.mr-on{background:rgba(128,128,128,.16);color:inherit}',
            '.mr-meter:hover .mr-seg:has(~ .mr-seg:hover){background:color-mix(in srgb,var(--mr-accent) 55%,transparent);color:#fff}',
            '.mr-meter:hover .mr-seg:hover{background:var(--mr-accent);color:#fff}',
            '.mr-meter:hover .mr-seg:hover span{opacity:1;font-weight:700}',
            '}',
            '.mr-seg:focus-visible{outline:2px solid currentColor;outline-offset:2px;z-index:1}',
            '.mr-segmented{display:inline-grid;grid-template-columns:repeat(3,minmax(5.5em,1fr));padding:3px;gap:3px;border-radius:.6em;background:rgba(128,128,128,.16)}',
            '.mr-segmented .mr-seg{display:flex;align-items:center;justify-content:center;gap:.2em;min-height:2.2em;padding:0 .9em;border-radius:.45em;background:transparent;font-size:.9em}',
            '.mr-segmented .mr-seg .material-icons{font-size:1.15em}',
            '.mr-segmented .mr-seg span{opacity:.8}',
            '.mr-segmented .mr-seg:hover{background:rgba(128,128,128,.18)}',
            '.mr-segmented .mr-seg.mr-sel{background:var(--mr-accent);color:#fff}',
            '.mr-segmented .mr-seg.mr-sel span{opacity:1;font-weight:600}',
            '.mr-footer{position:absolute;display:flex;align-items:center;justify-content:flex-end;gap:.5em;flex-wrap:nowrap}',
            '.mr-footer .mr-save{flex:0 0 10em}',
            '.mr-delete.emby-button{margin:0 auto 0 0;padding:.6em .9em;gap:.35em;opacity:.8}',
            '.mr-delete.emby-button:hover{opacity:1}',
            '.mr-delete .material-icons{font-size:1.3em}',
            // Now-playing buttons.
            // Same gold as Jellyfin's community-rating star.
            '.mr-rate-button.mr-rated .material-icons{color:#f2b01e!important}',
            // Library list.
            '.mr-toolbar{display:flex;align-items:flex-end;gap:.75em;flex-wrap:wrap;margin-bottom:.25em}',
            '.mr-toolbar .inputContainer,.mr-toolbar .selectContainer{margin-bottom:.6em}',
            '.mr-search{flex:1 1 14em}',
            '.mr-sort{flex:0 0 11em}',
            '.mr-add.emby-button{margin:0 0 .6em;padding:.55em 1em;gap:.4em}',
            '.mr-add .material-icons{font-size:1.3em}',
            '.mr-count{margin:.25em 0 .5em;font-size:.88em}',
            '.mr-row{cursor:pointer;align-items:center;gap:.25em}',
            '.mr-row:hover,.mr-row:focus-visible{background:rgba(128,128,128,.12);outline:none}',
            '.mr-avg{flex:0 0 3.2em;text-align:center;font-weight:600;font-variant-numeric:tabular-nums;font-size:1.05em}',
            '.mr-row-scores{flex:0 0 auto;font-variant-numeric:tabular-nums;font-size:.88em;white-space:nowrap;margin:0 .5em}',
            '.mr-unlinked{opacity:.35;display:inline-flex;align-items:center;justify-content:center;width:2.4em}',
            // Statistics.
            '.mr-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:1em;margin:.5em 0 1.5em}',
            '.mr-kpi-value{font-size:2em;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.2}',
            '.mr-hist .sectionTitle{margin:0 0 .5em;font-size:1.1em}',
            '.mr-hist-sub{font-weight:normal;font-size:.8em;margin-left:.5em}',
            '.mr-hist{margin-bottom:1.5em}',
            '.mr-bars{display:grid;grid-template-columns:repeat(10,1fr);gap:.35em;height:7.5em;align-items:end}',
            '.mr-bar-col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:.2em}',
            '.mr-bar-track{flex:1;width:100%;display:flex;align-items:flex-end;min-height:0}',
            '.mr-bar{width:100%;border-radius:.2em .2em 0 0}',
            '.mr-bar-n,.mr-bar-x{font-size:.75em;font-variant-numeric:tabular-nums;min-height:1em}',
            // Toast, styled like Jellyfin's.
            '.mr-toast{position:fixed;left:50%;bottom:6em;transform:translate(-50%,1em);opacity:0;transition:opacity .2s,transform .2s;z-index:9999999;pointer-events:none;max-width:90vw}',
            '.mr-toast.mr-toast-visible{opacity:1;transform:translate(-50%,0)}',
            '@media (max-width:50em){',
            '.mr-rate-dialog{width:100%;height:100%;max-height:none;border-radius:0}',
            '.mr-rate-dialog .dialogContentInner,.mr-library-dialog .dialogContentInner{padding-left:1em;padding-right:1em}',
            '.mr-hero{margin-left:-1em;margin-right:-1em;padding:1em;gap:.85em}',
            '.mr-cover{flex-basis:4.8em;height:4.8em}',
            '.mr-song-title{font-size:1.2em}',
            '.mr-gauge{flex-basis:4.4em;height:4.4em}',
            '.mr-seg{min-height:2.75em}',
            '.mr-segmented{display:grid}',
            '.mr-row-scores{display:none}',
            '.mr-kpis{grid-template-columns:repeat(2,1fr)}',
            '.mr-library-dialog .formDialogHeader{flex-wrap:wrap}',
            '.mr-tabs{order:3;width:100%;margin:0}.mr-tabs .emby-tab-button{flex:1}',
            '}'
        ].join('\n');

        var style = document.createElement('style');
        style.id = 'mr-styles';
        style.textContent = css;
        document.head.appendChild(style);
    }

    scan();
})();
