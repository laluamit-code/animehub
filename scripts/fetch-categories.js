import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const CATEGORY_QUERIES = [
  { id: 'action', genre: 'Action' },
  { id: 'adventure', genre: 'Adventure' },
  { id: 'comedy', genre: 'Comedy' },
  { id: 'drama', genre: 'Drama' },
  { id: 'fantasy', genre: 'Fantasy' },
  { id: 'horror', genre: 'Horror' },
  { id: 'mystery', genre: 'Mystery' },
  { id: 'romance', genre: 'Romance' },
  { id: 'sci-fi', genre: 'Sci-Fi' },
  { id: 'slice-of-life', genre: 'Slice of Life' },
  { id: 'sports', genre: 'Sports' },
  { id: 'supernatural', genre: 'Supernatural' },
  { id: 'isekai', tag: 'Isekai' },
  { id: 'psychological', genre: 'Psychological' },
  { id: 'thriller', genre: 'Thriller' },
  { id: 'mecha', genre: 'Mecha' },
  { id: 'music', genre: 'Music' },
  { id: 'shounen', tag: 'Shounen' }
];

const STREAMING_SITES = [
  'Crunchyroll',
  'Netflix',
  'Hulu',
  'HIDIVE',
  'Amazon Prime Video',
  'Disney Plus'
];

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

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

function formatCategoryItem(item, idx) {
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
    id: String(item.id),
    mal_id: String(item.idMal || item.id),
    title: item.title?.english || item.title?.romaji || 'Anime Title',
    titles: {
      en: item.title?.english || null,
      en_jp: item.title?.romaji || null,
      ja_jp: item.title?.native || null
    },
    synopsis: cleanSynopsis(item.description),
    poster,
    cover: item.bannerImage || null,
    images: {
      webp: {
        large_image_url: poster,
        image_url: item.coverImage?.large || poster
      }
    },
    score: item.averageScore ? `${item.averageScore}%` : 'N/A',
    episodes: item.episodes || null,
    rank: idx + 1,
    season: item.format || 'TV',
    year: String(item.seasonYear || item.startDate?.year || 'TBA'),
    startDate: formatStartDate(item.startDate),
    status: mapStatus(item.status),
    url: item.siteUrl || `https://anilist.co/anime/${item.id}`,
    streamingLinks,
    hasSub: true,
    hasDub: checkHasDub(item, streamingLinks)
  };
}

export async function fetchCategories() {
  console.log('Fetching 18 anime categories from AniList API (20 titles per category)...');
  const result = {};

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

  // Batch 6 categories per GraphQL request (3 requests total) to stay well within rate limits
  for (let i = 0; i < CATEGORY_QUERIES.length; i += 6) {
    const batch = CATEGORY_QUERIES.slice(i, i + 6);
    const aliases = batch.map((cat, idx) => {
      const filterArg = cat.genre
        ? `genre: "${cat.genre}"`
        : `tag: "${cat.tag}"`;
      return `c${idx}: Page(perPage: 20) {
        media(type: ANIME, ${filterArg}, sort: POPULARITY_DESC, isAdult: false, format_in: [TV, MOVIE, ONA]) {
          ${mediaFields}
        }
      }`;
    }).join('\n');

    const query = `query {\n${aliases}\n}`;
    try {
      const res = await postAniList(query);
      const data = res.data || {};
      batch.forEach((cat, idx) => {
        const items = (data[`c${idx}`]?.media || []).map((item, j) => formatCategoryItem(item, j));
        result[cat.id] = items;
        console.log(`✓ ${cat.id}: ${items.length} anime fetched`);
      });
    } catch (err) {
      console.error(`✗ Failed batch starting at ${batch[0].id}:`, err.message);
      batch.forEach(cat => {
        result[cat.id] = result[cat.id] || [];
      });
    }

    if (i + 6 < CATEGORY_QUERIES.length) {
      await delay(800);
    }
  }

  // Save to public/data/categories.json
  const jsonPath = path.join(__dirname, '..', 'public', 'data', 'categories.json');
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  console.log(`Saved categories JSON to ${jsonPath}`);

  // Also update src/data/categoryFallbackData.js so initial bundle is always fresh
  const fallbackPath = path.join(__dirname, '..', 'src', 'data', 'categoryFallbackData.js');
  const jsContent = `// Auto-generated anime category data (AniList API)\nexport const INITIAL_CATEGORY_DATA = ${JSON.stringify(result, null, 2)};\n`;
  fs.writeFileSync(fallbackPath, jsContent);
  console.log(`Updated fallback module at ${fallbackPath}`);

  return result;
}

if (process.argv[1] && process.argv[1].endsWith('fetch-categories.js')) {
  fetchCategories().catch(err => {
    console.error('Fatal error fetching categories:', err);
    process.exit(1);
  });
}
