// Reads videos and writes their smaller copies with mediabunny. Only the clip worker imports this, so pages never download it.
import { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, QTFF, Quality, WEBM, canEncodeAudio, type ConversionAudioOptions, type ConversionVideoOptions, type InputAudioTrack, type InputVideoTrack } from "mediabunny";
import { COPY_MAX_BYTES, planCopy, type ClipFacts, type Encoding, type SoundPlan, type SoundTrack } from "./_clip-copy";
import type { ClipTags } from "./_clip-tags";
import { isFastStart } from "./_fast-start";

const KEYFRAME_SECONDS = 1;
const SOUND_BITRATE = 128_000;
const FRAMES_TO_MEASURE = 120;
const LENGTH_SLACK_SECONDS = 1;

export type OpenClip = { input: Input; video: InputVideoTrack; facts: ClipFacts; tags: ClipTags };
// Draws a frame on a canvas, which turns HDR colours into the ordinary ones an H.264 copy holds.
export type FlattenFrame = NonNullable<ConversionVideoOptions["process"]>;

function readable(file: Blob): Input {
  return new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
}

async function soundTrack(track: InputAudioTrack): Promise<SoundTrack> {
  const [codec, canDecode, channels, sampleRate] = await Promise.all([track.getCodec(), track.canDecode().catch(() => false), track.getNumberOfChannels(), track.getSampleRate()]);
  return { id: track.id, codec, canDecode, channels, sampleRate };
}

// Throws when the file isn't a video this can read. The caller disposes the input.
export async function openClip(file: Blob): Promise<OpenClip> {
  const input = readable(file);
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new Error("The file has no video in it.");
    const [format, seconds, width, height, codec, codecDetail, isHdr, rate, bitrate, audio, tags, startsFast] = await Promise.all([
      input.getFormat(),
      input.computeDuration(),
      video.getDisplayWidth(),
      video.getDisplayHeight(),
      video.getCodec(),
      video.getCodecParameterString(),
      video.hasHighDynamicRange(),
      video.computePacketStats(FRAMES_TO_MEASURE),
      video.getAverageBitrate(),
      input.getAudioTracks(),
      input.getMetadataTags(),
      isFastStart(file),
    ]);
    const facts = {
      bytes: file.size,
      isMp4: format === MP4,
      isFastStart: startsFast,
      durationMs: Math.max(1, Math.round(seconds * 1000)),
      width,
      height,
      codec,
      codecDetail,
      isHdr,
      frameRate: rate.averagePacketRate,
      bitrate: bitrate ?? (file.size * 8) / Math.max(1, seconds),
      sound: await Promise.all(audio.map(soundTrack)),
    };
    return { input, video, facts, tags };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

function videoOptions({ width, height, bitrate, frameRate, isHdr }: Encoding, flatten: FlattenFrame): ConversionVideoOptions {
  return {
    codec: "avc",
    width,
    height,
    fit: "fill",
    quality: new Quality({ bitrate, bitrateMode: "variable" }),
    keyFrameInterval: KEYFRAME_SECONDS,
    allowTransformationMetadata: false,
    ...(frameRate === null ? {} : { frameRate }),
    ...(isHdr ? { process: flatten } : {}),
  };
}

export function soundOptions(track: Pick<InputAudioTrack, "id">, sound: SoundPlan): ConversionAudioOptions {
  if (sound.kind === "none" || track.id !== sound.id) return { discard: true };
  if (sound.kind === "copy") return { codec: "aac" };
  return { codec: "aac", numberOfChannels: sound.channels, sampleRate: sound.sampleRate, quality: new Quality({ bitrate: SOUND_BITRATE }) };
}

// Hardware encoders sometimes stop early without an error, which would leave a clip that ends in the middle.
async function isWhole(copy: Blob, durationMs: number): Promise<boolean> {
  const written = readable(copy);
  try {
    return (await written.computeDuration()) >= durationMs / 1000 - LENGTH_SLACK_SECONDS;
  } finally {
    written.dispose();
  }
}

// Null when the original should be played as it is. Throws when the copy can't be made.
export async function makeCopy({ input, video, facts }: OpenClip, flatten: FlattenFrame, onProgress: (share: number) => void): Promise<Blob | null> {
  const plan = planCopy(facts, await canEncodeAudio("aac").catch(() => false));
  if (plan.kind === "original") return null;
  if (plan.kind === "impossible") throw new Error("This browser can’t keep the video’s sound.");

  const target = new BufferTarget();
  const conversion = await Conversion.init({
    input,
    output: new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target }),
    video: (track) => {
      if (track.id !== video.id) return { discard: true };
      return plan.kind === "encode" ? videoOptions(plan.video, flatten) : { codec: "avc" };
    },
    audio: (track) => soundOptions(track, plan.sound),
    // AAC starts a moment before the picture, and without this it would be encoded again.
    copy: { shiftTolerance: Infinity },
    // The original's tags can say where it was filmed.
    tags: { creationTime: null },
    showWarnings: false,
  });
  const lost = conversion.discardedTracks.find(({ reason }) => reason !== "discarded_by_user");
  if (lost || !conversion.isValid) throw new Error(`The copy can’t hold the ${lost?.track.type ?? "video"}: ${lost?.reason ?? "nothing to write"}.`);
  conversion.onProgress = onProgress;
  await conversion.execute();

  const { buffer } = target;
  if (!buffer || buffer.byteLength > COPY_MAX_BYTES) throw new Error(`The copy is ${buffer?.byteLength ?? 0} bytes.`);
  const copy = new Blob([buffer], { type: "video/mp4" });
  if (!(await isWhole(copy, facts.durationMs))) throw new Error("The copy ends early.");
  return copy;
}
