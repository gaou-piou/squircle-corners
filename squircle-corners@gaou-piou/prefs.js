// Squircle Corners preferences: every value is applied at once, no log out needed.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

// a SpinRow bound to a double key
function spinRow(settings, key, title, subtitle, lower, upper, step, digits = 0) {
    const row = new Adw.SpinRow({
        title, subtitle,
        digits,
        adjustment: new Gtk.Adjustment({lower, upper, step_increment: step, page_increment: step * 10}),
    });
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function resetButton(settings, keys) {
    const button = new Gtk.Button({
        icon_name: 'edit-undo-symbolic',
        tooltip_text: _('Reset to the defaults'),
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    button.connect('clicked', () => keys.forEach(k => settings.reset(k)));
    return button;
}

export default class SquircleCornersPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(620, 760);

        const page = new Adw.PreferencesPage({title: _('Squircle Corners'), icon_name: 'window-new-symbolic'});
        window.add(page);

        // corner
        const corner = new Adw.PreferencesGroup({
            title: _('Corners'),
            description: _('Maximized, fullscreen and tiled windows keep square corners.'),
            header_suffix: resetButton(settings, ['radius', 'smoothing']),
        });
        corner.add(spinRow(settings, 'radius', _('Radius'),
            _('With smoothing the curve runs further along the edges'), 0, 64, 1));
        corner.add(spinRow(settings, 'smoothing', _('Smoothing'),
            _('0: a circular arc, 1: a squircle'), 0, 1, 0.05, 2));
        page.add(corner);

        // outline
        const outline = new Adw.PreferencesGroup({
            title: _('Outline'),
            description: _("Inside the window's edge, in the window's own colour: lighter on dark windows, darker on light ones. The theme's own border follows the corner as well."),
            header_suffix: resetButton(settings, ['border-width', 'border-strength']),
        });
        outline.add(spinRow(settings, 'border-width', _('Width'), _('0: no outline'), 0, 4, 1));
        outline.add(spinRow(settings, 'border-strength', _('Strength'),
            _("How far from the window's colour"), 0, 1, 0.05, 2));
        page.add(outline);

        // shadow
        const shadowKeys = ['shadow', ...['focused', 'unfocused'].flatMap(p =>
            ['offset', 'blur', 'spread', 'opacity'].map(k => `${p}-shadow-${k}`))];
        const shadow = new Adw.PreferencesGroup({
            title: _('Shadow'),
            description: _('In the shape of the corner, where the app leaves room for a shadow round its window (GTK, Chromium, Electron and Firefox apps do).'),
            header_suffix: resetButton(settings, shadowKeys),
        });
        const enabled = new Adw.SwitchRow({title: _('Shadow in the shape of the corner'),
            subtitle: _("Off: the app's own shadow is kept")});
        settings.bind('shadow', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
        shadow.add(enabled);
        for (const [prefix, title] of [['focused', _('Focused window')], ['unfocused', _('Unfocused window')]]) {
            const expander = new Adw.ExpanderRow({title});
            settings.bind('shadow', expander, 'sensitive', Gio.SettingsBindFlags.GET);
            expander.add_row(spinRow(settings, `${prefix}-shadow-offset`, _('Vertical offset'), '', -16, 16, 1));
            expander.add_row(spinRow(settings, `${prefix}-shadow-blur`, _('Blur'), '', 0, 64, 1));
            expander.add_row(spinRow(settings, `${prefix}-shadow-spread`, _('Spread'), '', -16, 16, 1));
            expander.add_row(spinRow(settings, `${prefix}-shadow-opacity`, _('Opacity (%)'), '', 0, 100, 5));
            shadow.add(expander);
        }
        page.add(shadow);

        // excluded apps
        const excluded = new Adw.PreferencesGroup({
            title: _('Excluded apps'),
            description: _('Windows of these apps are left as they are. Use the WM class or the app id (e.g. org.gnome.Nautilus); Looking Glass (Alt+F2, lg) lists them under Windows.'),
        });
        const add = new Adw.EntryRow({title: _('Add an app'), show_apply_button: true});
        add.connect('apply', () => {
            const id = add.text.trim();
            const list = settings.get_strv('excluded-apps');
            if (id && !list.includes(id))
                settings.set_strv('excluded-apps', [...list, id]);
            add.text = '';
        });
        excluded.add(add);
        const rows = [];
        const fill = () => {
            rows.splice(0).forEach(r => excluded.remove(r));
            for (const id of settings.get_strv('excluded-apps')) {
                const row = new Adw.ActionRow({title: id});
                const remove = new Gtk.Button({icon_name: 'user-trash-symbolic', valign: Gtk.Align.CENTER,
                    css_classes: ['flat'], tooltip_text: _('Remove')});
                remove.connect('clicked', () =>
                    settings.set_strv('excluded-apps', settings.get_strv('excluded-apps').filter(e => e !== id)));
                row.add_suffix(remove);
                excluded.add(row);
                rows.push(row);
            }
        };
        settings.connect('changed::excluded-apps', fill);
        fill();
        page.add(excluded);
    }
}
