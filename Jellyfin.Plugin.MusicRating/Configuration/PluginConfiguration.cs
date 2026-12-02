using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.MusicRating.Configuration;

/// <summary>
/// Server-wide plugin settings, edited on the dashboard config page.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>
    /// Gets or sets a value indicating whether a song's average rating is also written
    /// to the Jellyfin user rating, so it shows up in regular Jellyfin clients.
    /// </summary>
    public bool SyncToUserRating { get; set; } = true;
}
