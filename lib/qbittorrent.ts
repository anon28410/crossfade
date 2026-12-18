import parseTorrent from "parse-torrent";
import { TorrentInfo } from "@/types";

function getQbitUrl(): string {
  const url = process.env.QUI_CLIENT_PROXY;
  if (!url) {
    throw new Error("QUI_CLIENT_PROXY not configured");
  }
  return url;
}

export async function addTorrent(
  fileBuffer: Buffer,
  filename: string,
  category: string = "RED",
): Promise<string> {
  const qbitUrl = getQbitUrl();

  const parsed = await parseTorrent(fileBuffer);
  const hash = parsed.infoHash;

  if (!hash) throw new Error("Could not parse info hash from torrent file");

  const formData = new FormData();
  const blob = new Blob([new Uint8Array(fileBuffer)], {
    type: "application/x-bittorrent",
  });
  formData.append("torrents", blob, filename);
  formData.append("stopped", "true");
  formData.append("tags", "Crossfade");
  formData.append("category", category);
  formData.append("skip_checking", "true");

  const res = await fetch(`${qbitUrl}/api/v2/torrents/add`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Failed to add torrent: ${res.statusText}`);
  }

  return hash;
}

export async function recheckTorrent(hash: string) {
  const qbitUrl = getQbitUrl();

  const formData = new FormData();
  formData.append("hashes", hash);

  const res = await fetch(`${qbitUrl}/api/v2/torrents/recheck`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Failed to trigger recheck: ${res.statusText}`);
  }
}

export async function resumeTorrent(hash: string) {
  const qbitUrl = getQbitUrl();

  const formData = new FormData();
  formData.append("hashes", hash);

  const res = await fetch(`${qbitUrl}/api/v2/torrents/start`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Failed to resume torrent: ${res.statusText}`);
  }
}

export type { TorrentInfo };

export async function getTorrentInfo(hash: string): Promise<TorrentInfo | null> {
  const qbitUrl = getQbitUrl();

  const res = await fetch(`${qbitUrl}/api/v2/torrents/info?hashes=${hash}`);

  if (!res.ok) {
    throw new Error(`Failed to get torrent info: ${res.statusText}`);
  }

  const data = await res.json();
  if (Array.isArray(data) && data.length > 0) {
    return data[0] as TorrentInfo;
  }

  return null;
}
