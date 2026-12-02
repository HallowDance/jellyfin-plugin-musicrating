using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Jellyfin.Plugin.MusicRating.Models;
using MediaBrowser.Common.Configuration;

namespace Jellyfin.Plugin.MusicRating.Services;

/// <summary>
/// Persists each user's ratings as a JSON file under the plugin configuration folder.
/// </summary>
public class RatingStore
{
    private static readonly JsonSerializerOptions _jsonOptions = new() { WriteIndented = true };

    private readonly string _directory;
    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> _locks = new();

    /// <summary>
    /// Initializes a new instance of the <see cref="RatingStore"/> class.
    /// </summary>
    /// <param name="applicationPaths">Instance of the <see cref="IApplicationPaths"/> interface.</param>
    public RatingStore(IApplicationPaths applicationPaths)
    {
        _directory = Path.Combine(applicationPaths.PluginConfigurationsPath, "MusicRating");
    }

    /// <summary>
    /// Reads all of a user's ratings.
    /// </summary>
    /// <param name="userId">The user.</param>
    /// <returns>The user's ratings.</returns>
    public async Task<List<SongRating>> GetAllAsync(Guid userId)
    {
        var gate = GetLock(userId);
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            return await LoadAsync(userId).ConfigureAwait(false);
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>
    /// Loads a user's ratings, lets <paramref name="mutate"/> change them, and saves the result.
    /// Runs under a per-user lock, so concurrent changes for the same user cannot overwrite each other.
    /// </summary>
    /// <typeparam name="T">The result type of <paramref name="mutate"/>.</typeparam>
    /// <param name="userId">The user.</param>
    /// <param name="mutate">Changes the list in place and returns a result.</param>
    /// <returns>Whatever <paramref name="mutate"/> returned.</returns>
    public async Task<T> UpdateAsync<T>(Guid userId, Func<List<SongRating>, T> mutate)
    {
        var gate = GetLock(userId);
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            var ratings = await LoadAsync(userId).ConfigureAwait(false);
            var result = mutate(ratings);
            await SaveAsync(userId, ratings).ConfigureAwait(false);
            return result;
        }
        finally
        {
            gate.Release();
        }
    }

    private SemaphoreSlim GetLock(Guid userId) => _locks.GetOrAdd(userId, _ => new SemaphoreSlim(1, 1));

    private string GetPath(Guid userId) => Path.Combine(_directory, userId.ToString("N") + ".json");

    private async Task<List<SongRating>> LoadAsync(Guid userId)
    {
        var path = GetPath(userId);
        if (!File.Exists(path))
        {
            return [];
        }

        var stream = File.OpenRead(path);
        await using (stream.ConfigureAwait(false))
        {
            return await JsonSerializer.DeserializeAsync<List<SongRating>>(stream, _jsonOptions).ConfigureAwait(false) ?? [];
        }
    }

    private async Task SaveAsync(Guid userId, List<SongRating> ratings)
    {
        Directory.CreateDirectory(_directory);
        var path = GetPath(userId);

        // Write to a temp file and swap it in, so a crash mid-write never leaves a truncated file.
        var tempPath = path + ".tmp";
        var stream = File.Create(tempPath);
        await using (stream.ConfigureAwait(false))
        {
            await JsonSerializer.SerializeAsync(stream, ratings, _jsonOptions).ConfigureAwait(false);
        }

        File.Move(tempPath, path, overwrite: true);
    }
}
