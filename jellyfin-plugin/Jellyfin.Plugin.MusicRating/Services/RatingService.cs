using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Entities;
using Jellyfin.Plugin.MusicRating.Models;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Entities.Audio;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Session;
using MediaBrowser.Model.Entities;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.MusicRating.Services;

/// <summary>
/// Rating rules on top of <see cref="RatingStore"/>: validation, duplicate checks,
/// library matching, syncing to the Jellyfin user rating, statistics and import.
/// </summary>
public class RatingService
{
    private static readonly double[] _allowedBonuses = [-0.5, 0, 0.5];

    private static readonly char[] _artistSeparators = [',', ';', '&', '/'];

    private readonly RatingStore _store;
    private readonly ILibraryManager _libraryManager;
    private readonly IUserDataManager _userDataManager;
    private readonly ISessionManager _sessionManager;
    private readonly ILogger<RatingService> _logger;

    /// <summary>
    /// Initializes a new instance of the <see cref="RatingService"/> class.
    /// </summary>
    /// <param name="store">The rating store.</param>
    /// <param name="libraryManager">Instance of the <see cref="ILibraryManager"/> interface.</param>
    /// <param name="userDataManager">Instance of the <see cref="IUserDataManager"/> interface.</param>
    /// <param name="sessionManager">Instance of the <see cref="ISessionManager"/> interface.</param>
    /// <param name="logger">Instance of the <see cref="ILogger{RatingService}"/> interface.</param>
    public RatingService(
        RatingStore store,
        ILibraryManager libraryManager,
        IUserDataManager userDataManager,
        ISessionManager sessionManager,
        ILogger<RatingService> logger)
    {
        _store = store;
        _libraryManager = libraryManager;
        _userDataManager = userDataManager;
        _sessionManager = sessionManager;
        _logger = logger;
    }

    /// <summary>
    /// Gets all of a user's ratings.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <returns>The ratings.</returns>
    public Task<List<SongRating>> GetAllAsync(User user) => _store.GetAllAsync(user.Id);

    /// <summary>
    /// Gets one rating by id.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <param name="ratingId">The rating id.</param>
    /// <returns>The rating, or <c>null</c>.</returns>
    public async Task<SongRating?> GetAsync(User user, Guid ratingId)
    {
        var ratings = await _store.GetAllAsync(user.Id).ConfigureAwait(false);
        return ratings.Find(r => r.Id == ratingId);
    }

    /// <summary>
    /// Gets the user's rating of a library item.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <param name="itemId">The library item.</param>
    /// <returns>The rating, or <c>null</c>.</returns>
    public async Task<SongRating?> GetByItemAsync(User user, Guid itemId)
    {
        var ratings = await _store.GetAllAsync(user.Id).ConfigureAwait(false);
        return ratings.Find(r => r.ItemId == itemId);
    }

    /// <summary>
    /// Adds a rating.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <param name="input">The rating.</param>
    /// <returns>The stored rating.</returns>
    /// <exception cref="RatingException">The input is invalid or the song is already rated.</exception>
    public async Task<SongRating> CreateAsync(User user, RatingInput input)
    {
        var rating = new SongRating();
        Apply(user, input, rating);

        await _store.UpdateAsync(user.Id, ratings =>
        {
            EnsureNotDuplicate(ratings, rating);
            ratings.Add(rating);
            return rating;
        }).ConfigureAwait(false);

        SyncUserRating(user, rating.ItemId, rating.Average);
        return rating;
    }

    /// <summary>
    /// Replaces an existing rating.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <param name="ratingId">The rating id.</param>
    /// <param name="input">The new values.</param>
    /// <returns>The stored rating.</returns>
    /// <exception cref="RatingException">The rating does not exist, the input is invalid, or it now duplicates another rating.</exception>
    public async Task<SongRating> UpdateAsync(User user, Guid ratingId, RatingInput input)
    {
        var updated = new SongRating { Id = ratingId };
        Apply(user, input, updated);

        Guid? previousItemId = null;
        var rating = await _store.UpdateAsync(user.Id, ratings =>
        {
            var existing = ratings.Find(r => r.Id == ratingId)
                ?? throw new RatingException(RatingError.NotFound, "Rating not found.");
            EnsureNotDuplicate(ratings, updated);

            previousItemId = existing.ItemId;
            existing.ItemId = updated.ItemId;
            existing.Title = updated.Title;
            existing.Artist = updated.Artist;
            existing.Melody = updated.Melody;
            existing.Instrumentation = updated.Instrumentation;
            existing.Storytelling = updated.Storytelling;
            existing.Atmosphere = updated.Atmosphere;
            existing.ProductionBonus = updated.ProductionBonus;
            existing.UpdatedAt = DateTime.UtcNow;
            return existing;
        }).ConfigureAwait(false);

        if (previousItemId != rating.ItemId)
        {
            SyncUserRating(user, previousItemId, null);
        }

        SyncUserRating(user, rating.ItemId, rating.Average);
        return rating;
    }

    /// <summary>
    /// Deletes a rating.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <param name="ratingId">The rating id.</param>
    /// <exception cref="RatingException">The rating does not exist.</exception>
    /// <returns>A <see cref="Task"/> representing the asynchronous operation.</returns>
    public async Task DeleteAsync(User user, Guid ratingId)
    {
        var removed = await _store.UpdateAsync(user.Id, ratings =>
        {
            var existing = ratings.Find(r => r.Id == ratingId)
                ?? throw new RatingException(RatingError.NotFound, "Rating not found.");
            ratings.Remove(existing);
            return existing;
        }).ConfigureAwait(false);

        SyncUserRating(user, removed.ItemId, null);
    }

    /// <summary>
    /// Gets the audio track the user is currently playing on any of their sessions.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <returns>The track and the user's existing rating of it, or <c>null</c> when nothing is playing.</returns>
    public async Task<NowPlayingInfo?> GetNowPlayingAsync(User user)
    {
        var item = _sessionManager.Sessions
            .Where(s => s.UserId == user.Id && s.NowPlayingItem?.Type == BaseItemKind.Audio)
            .OrderByDescending(s => s.LastActivityDate)
            .Select(s => s.NowPlayingItem)
            .FirstOrDefault();

        if (item is null)
        {
            return null;
        }

        return new NowPlayingInfo
        {
            ItemId = item.Id,
            Title = item.Name ?? string.Empty,
            Artist = item.Artists is { Count: > 0 } artists ? string.Join(", ", artists) : item.AlbumArtist ?? string.Empty,
            Album = item.Album,
            Rating = await GetByItemAsync(user, item.Id).ConfigureAwait(false)
        };
    }

    /// <summary>
    /// Computes statistics over the user's ratings.
    /// </summary>
    /// <param name="user">The user.</param>
    /// <returns>The statistics.</returns>
    public async Task<RatingStatistics> GetStatisticsAsync(User user)
    {
        var ratings = await _store.GetAllAsync(user.Id).ConfigureAwait(false);
        return ComputeStatistics(ratings);
    }

    /// <summary>
    /// Imports ratings from the standalone app's <c>songs_data.json</c>, linking each one to a library item when found.
    /// Songs the user already rated are skipped, so running the import twice is harmless.
    /// </summary>
    /// <param name="user">The user to import for.</param>
    /// <param name="songs">The legacy entries.</param>
    /// <returns>What was imported, skipped and left unmatched.</returns>
    public async Task<ImportResult> ImportAsync(User user, IReadOnlyList<LegacySong> songs)
    {
        var result = new ImportResult();
        var candidates = new List<SongRating>();

        foreach (var song in songs)
        {
            var label = $"{song.Title} - {song.Artist}";
            var input = new RatingInput
            {
                Title = song.Title,
                Artist = song.Artist,
                Melody = song.MelodyRating,
                Instrumentation = song.InstrumentationRating,
                Storytelling = song.StorytellingRating,
                Atmosphere = song.AtmosphereRating,
                ProductionBonus = song.ProductionBonusRating
            };

            var rating = new SongRating();
            try
            {
                Apply(user, input, rating);
            }
            catch (RatingException ex)
            {
                result.Invalid.Add($"{label}: {ex.Message}");
                continue;
            }

            candidates.Add(rating);
        }

        var added = await _store.UpdateAsync(user.Id, ratings =>
        {
            var newlyAdded = new List<SongRating>();
            foreach (var rating in candidates)
            {
                if (FindDuplicate(ratings, rating) is not null)
                {
                    result.Duplicates.Add($"{rating.Title} - {rating.Artist}");
                    continue;
                }

                ratings.Add(rating);
                newlyAdded.Add(rating);
            }

            return newlyAdded;
        }).ConfigureAwait(false);

        foreach (var rating in added)
        {
            if (rating.ItemId is null)
            {
                result.Unmatched.Add($"{rating.Title} - {rating.Artist}");
            }
            else
            {
                result.Matched++;
                SyncUserRating(user, rating.ItemId, rating.Average);
            }
        }

        result.Imported = added.Count;
        _logger.LogInformation(
            "Imported {Imported} ratings for {User} ({Matched} linked to library items, {Duplicates} duplicates, {Invalid} invalid)",
            result.Imported,
            user.Username,
            result.Matched,
            result.Duplicates.Count,
            result.Invalid.Count);
        return result;
    }

    /// <summary>
    /// Computes per-category mean, standard deviation and histogram.
    /// </summary>
    /// <param name="ratings">The ratings.</param>
    /// <returns>The statistics.</returns>
    public static RatingStatistics ComputeStatistics(IReadOnlyList<SongRating> ratings)
    {
        var stats = new RatingStatistics { Count = ratings.Count };
        if (ratings.Count == 0)
        {
            return stats;
        }

        var categories = new (string Name, Func<SongRating, double> Value)[]
        {
            ("Melody", r => r.Melody),
            ("Instrumentation", r => r.Instrumentation),
            ("Storytelling", r => r.Storytelling),
            ("Atmosphere", r => r.Atmosphere),
            ("ProductionBonus", r => r.ProductionBonus)
        };

        foreach (var (name, value) in categories)
        {
            var values = ratings.Select(value).ToList();
            var mean = values.Average();
            stats.Categories[name] = new CategoryStatistics
            {
                Mean = mean,
                StdDev = Math.Sqrt(values.Sum(v => (v - mean) * (v - mean)) / values.Count),
                Histogram = new SortedDictionary<double, int>(values.GroupBy(v => v).ToDictionary(g => g.Key, g => g.Count()))
            };
        }

        stats.OverallMean = ratings.Average(r => (r.Melody + r.Instrumentation + r.Storytelling + r.Atmosphere) / 4.0);
        stats.AverageScore = ratings.Average(r => r.Average);
        return stats;
    }

    /// <summary>
    /// Validates <paramref name="input"/>, resolves its library item and copies it onto <paramref name="rating"/>.
    /// </summary>
    private void Apply(User user, RatingInput input, SongRating rating)
    {
        foreach (var (name, score) in new[]
        {
            ("Melody", input.Melody),
            ("Instrumentation", input.Instrumentation),
            ("Storytelling", input.Storytelling),
            ("Atmosphere", input.Atmosphere)
        })
        {
            if (score is < 1 or > 10)
            {
                throw new RatingException(RatingError.Invalid, $"{name} must be between 1 and 10.");
            }
        }

        if (!_allowedBonuses.Contains(input.ProductionBonus))
        {
            throw new RatingException(RatingError.Invalid, "ProductionBonus must be -0.5, 0 or 0.5.");
        }

        var title = input.Title?.Trim();
        var artist = input.Artist?.Trim();
        Guid? itemId = null;

        if (input.ItemId is { } requestedId && requestedId != Guid.Empty)
        {
            if (_libraryManager.GetItemById<Audio>(requestedId, user) is not { } audio)
            {
                throw new RatingException(RatingError.NotFound, "Library item not found or not a song.");
            }

            itemId = audio.Id;
            if (string.IsNullOrEmpty(title))
            {
                title = audio.Name;
            }

            if (string.IsNullOrEmpty(artist))
            {
                artist = string.Join(", ", audio.Artists.Count > 0 ? audio.Artists : audio.AlbumArtists);
            }
        }

        if (string.IsNullOrEmpty(title) || string.IsNullOrEmpty(artist))
        {
            throw new RatingException(RatingError.Invalid, "Title and Artist are required when no library item is given.");
        }

        itemId ??= FindLibraryItem(user, title, artist)?.Id;

        rating.ItemId = itemId;
        rating.Title = title;
        rating.Artist = artist;
        rating.Melody = input.Melody;
        rating.Instrumentation = input.Instrumentation;
        rating.Storytelling = input.Storytelling;
        rating.Atmosphere = input.Atmosphere;
        rating.ProductionBonus = input.ProductionBonus;
    }

    /// <summary>
    /// Finds a song in the user's libraries with this exact title (case-insensitive)
    /// and at least one matching artist.
    /// </summary>
    private Audio? FindLibraryItem(User user, string title, string artist)
    {
        var wanted = artist.Split(_artistSeparators, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Append(artist)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var candidates = _libraryManager.GetItemList(new InternalItemsQuery(user)
        {
            IncludeItemTypes = [BaseItemKind.Audio],
            Name = title,
            Recursive = true
        });

        return candidates
            .OfType<Audio>()
            .FirstOrDefault(a => a.Artists.Concat(a.AlbumArtists).Any(wanted.Contains));
    }

    private static SongRating? FindDuplicate(List<SongRating> ratings, SongRating rating)
    {
        return ratings.Find(r => r.Id != rating.Id
            && ((rating.ItemId is not null && r.ItemId == rating.ItemId)
                || (string.Equals(r.Title, rating.Title, StringComparison.OrdinalIgnoreCase)
                    && string.Equals(r.Artist, rating.Artist, StringComparison.OrdinalIgnoreCase))));
    }

    private static void EnsureNotDuplicate(List<SongRating> ratings, SongRating rating)
    {
        if (FindDuplicate(ratings, rating) is { } existing)
        {
            throw new RatingException(RatingError.Duplicate, $"'{existing.Title}' by {existing.Artist} is already rated.");
        }
    }

    /// <summary>
    /// Writes <paramref name="value"/> to the user's Jellyfin rating of the item, or clears it when <c>null</c>.
    /// Does nothing when syncing is turned off or the song is not in the library.
    /// </summary>
    private void SyncUserRating(User user, Guid? itemId, double? value)
    {
        if (Plugin.Instance?.Configuration.SyncToUserRating != true || itemId is null)
        {
            return;
        }

        var item = _libraryManager.GetItemById(itemId.Value);
        if (item is null)
        {
            return;
        }

        var data = _userDataManager.GetUserData(user, item);
        if (data is null)
        {
            return;
        }

        data.Rating = value is null ? null : Math.Clamp(value.Value, 0, 10);
        _userDataManager.SaveUserData(user, item, data, UserDataSaveReason.UpdateUserRating, CancellationToken.None);
    }
}
