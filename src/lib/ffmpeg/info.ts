export interface MediaInfo {
  /** Seconds. */
  duration: number;
  video: { codec: string; width: number; height: number; fps: number; hdr: boolean; /** Zero when the file doesn't say. */ kbps: number } | null;
  audio: { codec: string; channels: number } | null;
}

type Json = Record<string, unknown>;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter((item): item is Json => typeof item === "object" && item !== null) : []);
const number = (value: unknown) => {
  const found = Number(value);
  return Number.isFinite(found) ? found : 0;
};
const ratio = (value: unknown) => {
  const [top, bottom] = String(value ?? "").split("/").map(Number);
  return top && bottom ? top / bottom : 0;
};

/** Reads what ffprobe says in JSON. */
export function parseInfo(text: string): MediaInfo {
  const json = JSON.parse(text) as { streams?: unknown; format?: Json };
  const streams = list(json.streams);
  // The picture on the cover of an MP3 is filed as a video of one frame.
  const video = streams.find((stream) => stream.codec_type === "video" && (stream.disposition as Json | undefined)?.attached_pic !== 1);
  const audio = streams.find((stream) => stream.codec_type === "audio");
  const duration = number(json.format?.duration) || Math.max(0, ...streams.map((stream) => number(stream.duration)));
  let picture: MediaInfo["video"] = null;
  if (video) {
    const turn = Math.abs(number(list(video.side_data_list).find((data) => data.rotation !== undefined)?.rotation ?? (video.tags as Json | undefined)?.rotate));
    const [width, height] = [number(video.width), number(video.height)];
    const average = ratio(video.avg_frame_rate);
    const fps = average > 0 && average <= 240 ? average : ratio(video.r_frame_rate);
    // Some containers count only the whole file. The sound is a small part of it.
    const bits = number(video.bit_rate) || number(json.format?.bit_rate);
    picture = {
      codec: String(video.codec_name ?? ""),
      ...(turn % 180 === 90 ? { width: height, height: width } : { width, height }),
      fps: fps > 0 && fps <= 240 ? Math.round(fps * 1000) / 1000 : 30,
      hdr: ["arib-std-b67", "smpte2084"].includes(String(video.color_transfer)),
      kbps: Math.round(bits / 1000),
    };
  }
  return { duration, video: picture, audio: audio ? { codec: String(audio.codec_name ?? ""), channels: number(audio.channels) || 2 } : null };
}
