import { NextRequest, NextResponse } from 'next/server';

interface TidalImage {
    url: string;
    width: number;
    height: number;
}

interface TidalArtistRef {
    id: string;
}

interface TidalIncludedItem {
    id: string;
    type: string;
    attributes: {
        title?: string;
        name?: string;
        duration?: string;
        externalLinks?: { href: string }[];
        releaseDate?: string;
        mediaTags?: string[];
        files?: { href: string; meta?: { width?: number; height?: number } }[];
        imageLinks?: { href: string; width?: number; height?: number }[];
    };
    relationships?: {
        artists?: { data?: TidalArtistRef | TidalArtistRef[] };
        coverArt?: { data?: TidalArtistRef | TidalArtistRef[] };
    };
}

interface TidalAlbumDraft {
    id: string;
    title: string;
    artists: { name: string }[];
    duration: number;
    url: string;
    releaseDate?: string;
    mediaTags: string[];
    imageCover: TidalImage[];
    _artistIds: string[];
    _coverArtId: string | null;
}

let cachedToken: string | null = null;
let tokenExpiry = 0;

async function getAccessToken(clientId: string, clientSecret: string): Promise<string | null> {
    if (cachedToken && Date.now() < tokenExpiry) {
        return cachedToken;
    }

    try {
        const authString = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const res = await fetch('https://auth.tidal.com/v1/oauth2/token', {
            method: 'POST',
            headers: {
                Authorization: `Basic ${authString}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: 'grant_type=client_credentials',
            cache: 'no-store',
        });

        if (!res.ok) {
            console.error('TIDAL Auth Failed:', await res.text());
            return null;
        }

        const data = await res.json();
        cachedToken = data.access_token;
        const expiresIn = data.expires_in || 3600;
        // Refresh 5 minutes before actual expiry.
        tokenExpiry = Date.now() + expiresIn * 1000 - 300000;

        return cachedToken;
    } catch (error) {
        console.error('TIDAL Auth Exception:', error);
        return null;
    }
}

async function fetchTidal(url: string, clientId: string, clientSecret: string) {
    let token = await getAccessToken(clientId, clientSecret);
    if (!token) throw new Error('Could not obtain access token');

    let res = await fetch(url, {
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/vnd.api+json',
        },
    });

    if (res.status === 401) {
        cachedToken = null;
        tokenExpiry = 0;

        token = await getAccessToken(clientId, clientSecret);
        if (!token) throw new Error('Could not refresh access token');

        res = await fetch(url, {
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/vnd.api+json',
            },
        });
    }

    return res;
}

function chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
        chunks.push(array.slice(i, i + size));
    }
    return chunks;
}

function buildFallbackArtworkUrls(id: string, sizes: number[]): TidalImage[] {
    const pathId = id.replace(/-/g, '/');
    return sizes.map(size => ({
        url: `https://resources.tidal.com/images/${pathId}/${size}x${size}.jpg`,
        width: size,
        height: size,
    }));
}

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('query');
    const countryCode = searchParams.get('countryCode') || 'US';

    if (!query) {
        return NextResponse.json({ error: 'Query parameter is required' }, { status: 400 });
    }

    const clientId = process.env.TIDAL_CLIENT_ID;
    const clientSecret = process.env.TIDAL_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
        return NextResponse.json({ error: 'TIDAL credentials not configured' }, { status: 500 });
    }

    const encodedCountry = encodeURIComponent(countryCode);

    try {
        const searchUrl = `https://openapi.tidal.com/v2/searchResults/${encodeURIComponent(query)}?countryCode=${encodedCountry}&explicitFilter=include%2C%20exclude&include=albums,albums.artists,albums.coverArt`;
        const searchRes = await fetchTidal(searchUrl, clientId, clientSecret);

        if (!searchRes.ok) {
            const errorText = await searchRes.text();
            console.error('TIDAL Search Error:', errorText);
            return NextResponse.json({ error: 'Failed to search TIDAL', details: errorText }, { status: searchRes.status });
        }

        const searchData: { included?: TidalIncludedItem[] } = await searchRes.json();

        const albumsMap = new Map<string, TidalAlbumDraft>();
        const artistIds = new Set<string>();
        const artworkIds = new Set<string>();

        if (searchData.included) {
            for (const item of searchData.included) {
                if (item.type !== 'albums') continue;
                const attr = item.attributes;

                let duration = 0;
                if (attr.duration) {
                    const match = attr.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
                    if (match) {
                        duration = parseInt(match[1] || '0') * 3600
                            + parseInt(match[2] || '0') * 60
                            + parseInt(match[3] || '0');
                    }
                }

                const rawArtists = item.relationships?.artists?.data;
                const artistRefs = rawArtists ? (Array.isArray(rawArtists) ? rawArtists : [rawArtists]) : [];
                artistRefs.forEach(a => artistIds.add(a.id));

                let coverArtId: string | null = null;
                const rawCover = item.relationships?.coverArt?.data;
                const firstCover = rawCover ? (Array.isArray(rawCover) ? rawCover[0] : rawCover) : null;
                if (firstCover?.id) {
                    artworkIds.add(firstCover.id);
                    coverArtId = firstCover.id;
                }

                albumsMap.set(item.id, {
                    id: item.id,
                    title: attr.title || '',
                    artists: [],
                    duration,
                    url: attr.externalLinks?.[0]?.href || `https://tidal.com/browse/album/${item.id}`,
                    releaseDate: attr.releaseDate,
                    mediaTags: attr.mediaTags || [],
                    imageCover: [],
                    _artistIds: artistRefs.map(a => a.id),
                    _coverArtId: coverArtId,
                });
            }
        }

        const artistsMap = new Map<string, { name: string }>();
        if (artistIds.size > 0) {
            const chunks = chunkArray(Array.from(artistIds), 20);
            await Promise.all(chunks.map(async (chunk) => {
                const artistsUrl = `https://openapi.tidal.com/v2/artists?countryCode=${encodedCountry}&filter[id]=${chunk.join(',')}`;
                try {
                    const res = await fetchTidal(artistsUrl, clientId, clientSecret);
                    if (res.ok) {
                        const data: { data?: TidalIncludedItem[] } = await res.json();
                        data.data?.forEach(item => {
                            artistsMap.set(item.id, { name: item.attributes.name || 'Unknown' });
                        });
                    } else {
                        console.error('Failed to fetch artists batch:', await res.text());
                    }
                } catch (e) {
                    console.error('Error fetching artists batch', e);
                }
            }));
        }

        const artworksMap = new Map<string, TidalImage[]>();
        if (artworkIds.size > 0) {
            const chunks = chunkArray(Array.from(artworkIds), 20);
            await Promise.all(chunks.map(async (chunk) => {
                const artworksUrl = `https://openapi.tidal.com/v2/artworks?countryCode=${encodedCountry}&filter[id]=${chunk.join(',')}`;
                try {
                    const res = await fetchTidal(artworksUrl, clientId, clientSecret);
                    if (res.ok) {
                        const data: { data?: TidalIncludedItem[] } = await res.json();
                        data.data?.forEach(item => {
                            const images: TidalImage[] = [];

                            if (Array.isArray(item.attributes.files)) {
                                item.attributes.files.forEach(file => {
                                    images.push({
                                        url: file.href,
                                        width: file.meta?.width || 0,
                                        height: file.meta?.height || 0,
                                    });
                                });
                            } else if (Array.isArray(item.attributes.imageLinks)) {
                                item.attributes.imageLinks.forEach(link => {
                                    images.push({
                                        url: link.href,
                                        width: link.width || 0,
                                        height: link.height || 0,
                                    });
                                });
                            }

                            if (images.length === 0) {
                                images.push(...buildFallbackArtworkUrls(item.id, [80, 160, 320, 640, 1280]));
                            }

                            artworksMap.set(item.id, images);
                        });
                    }
                } catch (e) {
                    console.error('Error fetching artworks batch', e);
                }
            }));
        }

        const albums = Array.from(albumsMap.values()).map(({ _artistIds, _coverArtId, ...album }) => ({
            ...album,
            artists: _artistIds.map(id => artistsMap.get(id) || { name: 'Unknown' }),
            imageCover: _coverArtId
                ? (artworksMap.get(_coverArtId) || buildFallbackArtworkUrls(_coverArtId, [640, 320]))
                : [],
        }));

        return NextResponse.json({ albums });
    } catch (error) {
        console.error('Search API Error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
