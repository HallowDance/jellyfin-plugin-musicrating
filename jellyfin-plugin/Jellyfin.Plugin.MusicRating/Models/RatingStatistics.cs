using System.Collections.Generic;

namespace Jellyfin.Plugin.MusicRating.Models;

/// <summary>
/// Summary statistics over one user's ratings.
/// </summary>
public class RatingStatistics
{
    /// <summary>
    /// Gets or sets the number of rated songs.
    /// </summary>
    public int Count { get; set; }

    /// <summary>
    /// Gets or sets the mean of all four category ratings across all songs, without the bonus.
    /// </summary>
    public double OverallMean { get; set; }

    /// <summary>
    /// Gets or sets the mean song average, bonus included.
    /// </summary>
    public double AverageScore { get; set; }

    /// <summary>
    /// Gets the per-category statistics, keyed by category name
    /// (Melody, Instrumentation, Storytelling, Atmosphere, ProductionBonus).
    /// </summary>
    public Dictionary<string, CategoryStatistics> Categories { get; } = [];
}

/// <summary>
/// Statistics for one rating category.
/// </summary>
public class CategoryStatistics
{
    /// <summary>
    /// Gets or sets the mean.
    /// </summary>
    public double Mean { get; set; }

    /// <summary>
    /// Gets or sets the population standard deviation.
    /// </summary>
    public double StdDev { get; set; }

    /// <summary>
    /// Gets or sets how many songs got each score, keyed by score.
    /// </summary>
    public SortedDictionary<double, int> Histogram { get; set; } = [];
}
