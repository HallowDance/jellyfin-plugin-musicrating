using System.Collections.Generic;

namespace Jellyfin.Plugin.MusicRating.Models;

/// <summary>
/// Outcome of importing legacy ratings.
/// </summary>
public class ImportResult
{
    /// <summary>
    /// Gets or sets the number of ratings added.
    /// </summary>
    public int Imported { get; set; }

    /// <summary>
    /// Gets or sets how many of the added ratings were linked to a library item.
    /// </summary>
    public int Matched { get; set; }

    /// <summary>
    /// Gets the entries skipped because they were already rated, as "Title - Artist".
    /// </summary>
    public List<string> Duplicates { get; } = [];

    /// <summary>
    /// Gets the entries skipped because they were invalid, with the reason.
    /// </summary>
    public List<string> Invalid { get; } = [];

    /// <summary>
    /// Gets the added entries that could not be linked to a library item, as "Title - Artist".
    /// </summary>
    public List<string> Unmatched { get; } = [];
}
