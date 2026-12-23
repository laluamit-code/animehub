import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';
import { fetchCategories } from './fetch-categories.js';
import { fetchAnimeNews } from './fetch-news.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const STREAMING_SITES = [
  'Crunchyroll',
  'Netflix',
  'Hulu',
  'HIDIVE',
  'Amazon Prime Video',
  'Disney Plus'
];

const postAniList = (query, variables = {}, retries = 3, timeoutMs = 15000) => {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ query, variables });

    const attempt = (remaining) => {
      const req = https.request(
        ANILIST_ENDPOINT,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'AnimeHub/2.0',
            'Content-Length': Buffer.byteLength(payload)
          }
        },
        (res) => {
          let data = '';
          res.on('data', chunk => (data += chunk));
          res.on('end', () => {
            try {
              const parsed = JSON.parse(data);
              if (parsed.errors && !parsed.data) {
                throw new Error(parsed.errors.map(e => e.message).join('; '));
              }
              resolve(parsed);
            } catch (e) {
              if (remaining > 0) {
                setTimeout(() => attempt(remaining - 1), 1500);
              } else {
                reject(e);
              }
            }
          });
        }
      );

      req.on('error', (err) => {
        if (remaining > 0) {
          setTimeout(() => attempt(remaining - 1), 1500);
        } else {
          reject(err);
        }
      });

      req.setTimeout(timeoutMs, () => {
        req.destroy();
        if (remaining > 0) {
          setTimeout(() => attempt(remaining - 1), 1500);
        } else {
          reject(new Error(`AniList request timed out after ${timeoutMs}ms`));
        }
      });

      req.write(payload);
      req.end();
    };

    attempt(retries);
  });
};

function cleanSynopsis(html) {
  if (!html) return 'No synopsis available.';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function checkHasDub(item, streamingLinks) {
  const title = `${item.title?.english || ''} ${item.title?.romaji || ''}`.toLowerCase();
  const dubTitles = [
    'attack on titan', 'shingeki no kyojin',
    'my hero academia', 'boku no hero academia',
    'demon slayer', 'kimetsu no yaiba',
    'naruto', 'boruto', 'bleach', 'one piece',
    'death note', 'fullmetal alchemist',
    'jujutsu kaisen', 'chainsaw man',
    'sword art online', 'tokyo ghoul',
    'hunter x hunter', 'steins;gate',
    'cowboy bebop', 'code geass',
    'dragon ball', 'spy x family',
    'vinland saga', 'cyberpunk',
    'frieren', 'solo leveling', 'kaiju no. 8',
    'dr. stone', 'black clover', 're:zero',
    'haikyu', 'konosuba', 'mob psycho 100',
    'overlord', 'shield hero', 'dungeon meshi', 'delicious in dungeon',
    'blue lock', 'mashle', 'hell\'s paradise',
    'classroom of the elite', 'assassination classroom',
    'neon genesis evangelion', 'erased', 'parasyte',
    'your name', 'spirited away', 'princess mononoke',
    'howl\'s moving castle', 'a silent voice',
    'fruits basket', 'clannad', 'toradora',
    'kaguya-sama', 'horimiya', 'violet evergarden',
    'dan da dan', 'sakamoto days', 'shangri-la frontier',
    'blue box', 'tokyo revengers', 'gintama', 'one punch man'
  ];
  if (dubTitles.some(t => title.includes(t))) return true;
  if (item.status === 'NOT_YET_RELEASED') return false;
  const hasMajorWesternStreamer = streamingLinks.some(l =>
    ['Crunchyroll', 'Netflix', 'Hulu', 'HIDIVE'].includes(l.site)
  );
  return hasMajorWesternStreamer && (item.popularity || 0) >= 60000;
}

function formatStartDate(sd) {
  if (!sd || !sd.year) return null;
  const y = String(sd.year);
  const m = sd.month ? String(sd.month).padStart(2, '0') : '01';
  const d = sd.day ? String(sd.day).padStart(2, '0') : '01';
  return `${y}-${m}-${d}`;
}

function mapStatus(status) {
  if (status === 'RELEASING') return 'current';
  if (status === 'NOT_YET_RELEASED') return 'upcoming';
  return 'finished';
}

function formatSeason(season, format) {
  if (season) {
    return season.charAt(0) + season.slice(1).toLowerCase();
  }
  return format || 'TV';
}

function formatAniListItem(item, index) {
  const poster = item.coverImage?.extraLarge || item.coverImage?.large || 'https://media.kitsu.app/anime/poster_images/7442/large.jpg';
  const streamingLinks = [];
  const seenSites = new Set();

  for (const link of item.externalLinks || []) {
    if (STREAMING_SITES.includes(link.site) && !seenSites.has(link.site)) {
      seenSites.add(link.site);
      streamingLinks.push({ site: link.site, url: link.url });
    }
  }

  return {
    mal_id: String(item.idMal || item.id),
    id: String(item.id),
    title: item.title?.english || item.title?.romaji || 'Anime Title',
    titles: {
      en: item.title?.english || null,
      en_jp: item.title?.romaji || null,
      ja_jp: item.title?.native || null
    },
    url: item.siteUrl || `https://anilist.co/anime/${item.id}`,
    poster,
    cover: item.bannerImage || null,
    images: {
      webp: {
        large_image_url: poster,
        image_url: item.coverImage?.large || poster
      }
    },
    synopsis: cleanSynopsis(item.description),
    score: item.averageScore ? `${item.averageScore}%` : 'N/A',
    episodes: item.episodes || null,
    rank: index + 1,
    season: formatSeason(item.season, item.format),
    startDate: formatStartDate(item.startDate),
    year: String(item.seasonYear || item.startDate?.year || 'TBA'),
    status: mapStatus(item.status),
    streamingLinks,
    hasSub: true,
    hasDub: checkHasDub(item, streamingLinks)
  };
}

function getCurrentSeasonAndYear() {
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const season =
    month <= 3 ? 'WINTER' :
    month <= 6 ? 'SPRING' :
    month <= 9 ? 'SUMMER' : 'FALL';
  return { season, year };
}

async function fetchDiscoveryData() {
  const { season, year } = getCurrentSeasonAndYear();
  console.log(`Fetching live anime discovery data from AniList API (${season} ${year})...`);

  const mediaFields = `
    id
    idMal
    siteUrl
    title { english romaji native }
    description(asHtml: false)
    coverImage { extraLarge large }
    bannerImage
    averageScore
    popularity
    episodes
    status
    format
    season
    seasonYear
    startDate { year month day }
    externalLinks { site url }
  `;

  const query = `query ($season: MediaSeason, $year: Int) {
    topWeekly: Page(perPage: 10) {
      media(type: ANIME, status: RELEASING, sort: TRENDING_DESC, isAdult: false, format_in: [TV, ONA]) {
        ${mediaFields}
      }
    }
    newThisWeek: Page(perPage: 10) {
      media(type: ANIME, status: RELEASING, season: $season, seasonYear: $year, sort: POPULARITY_DESC, isAdult: false, format_in: [TV, ONA]) {
        ${mediaFields}
      }
    }
    newFallback: Page(perPage: 10) {
      media(type: ANIME, status: RELEASING, sort: START_DATE_DESC, popularity_greater: 1500, isAdult: false, format_in: [TV, ONA]) {
        ${mediaFields}
      }
    }
    top: Page(perPage: 10) {
      media(type: ANIME, sort: SCORE_DESC, isAdult: false, format_in: [TV, MOVIE]) {
        ${mediaFields}
      }
    }
    upcoming: Page(perPage: 10) {
      media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false, format_in: [TV, MOVIE, ONA]) {
        ${mediaFields}
      }
    }
  }`;

  const res = await postAniList(query, { season, year });
  const data = res.data || {};

  const topWeeklyRaw = data.topWeekly?.media || [];
  const newSeasonRaw = (data.newThisWeek?.media || []).length >= 5
    ? data.newThisWeek.media
    : (data.newFallback?.media || []);
  const topRaw = data.top?.media || [];
  const upcomingRaw = data.upcoming?.media || [];

  const discoveryData = {
    lastUpdated: new Date().toISOString(),
    source: 'AniList',
    currentSeason: `${season.charAt(0) + season.slice(1).toLowerCase()} ${year}`,
    topWeekly: topWeeklyRaw.map((item, idx) => formatAniListItem(item, idx)),
    newThisWeek: newSeasonRaw.map((item, idx) => formatAniListItem(item, idx)),
    top: topRaw.map((item, idx) => formatAniListItem(item, idx)),
    upcoming: upcomingRaw.map((item, idx) => formatAniListItem(item, idx))
  };

  const outputPath = path.join(__dirname, '..', 'public', 'data', 'discovery.json');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(discoveryData, null, 2));
  console.log(`Successfully saved live AniList discovery data to ${outputPath}`);
}

async function run() {
  console.log('Starting automated data sync...');

  // 1. Always fetch daily news first
  try {
    console.log('[1/3] Updating Daily Anime News...');
    await fetchAnimeNews();
    console.log('✓ Daily News updated successfully.');
  } catch (error) {
    console.error('✗ Error updating daily news:', error.message);
  }

  // 2. Fetch discovery data
  try {
    console.log('[2/3] Updating Discovery Data...');
    await fetchDiscoveryData();
    console.log('✓ Discovery data updated successfully.');
  } catch (error) {
    console.error('✗ Error updating discovery data:', error.message);
  }

  // 3. Fetch categories data
  try {
    console.log('[3/3] Updating Categories Data...');
    await fetchCategories();
    console.log('✓ Categories data updated successfully.');
  } catch (error) {
    console.error('✗ Error updating categories data:', error.message);
  }

  console.log('Data synchronization run finished.');
}

run();
