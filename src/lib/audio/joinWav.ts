/* Kokoro returns one 32-bit mono WAV per speaker turn. Join the sample data,
   then write one valid header so the browser plays every turn. */
export async function joinWav(parts: Blob[]): Promise<Blob> {
  const buffers = await Promise.all(parts.map((part) => part.arrayBuffer()));
  if (!buffers.length) throw new Error("No speech was generated.");

  let format: string | null = null;
  let bytes = 0;
  const pcm: Uint8Array[] = [];
  for (const buffer of buffers) {
    if (buffer.byteLength < 44) throw new Error("Kokoro returned incomplete WAV audio.");
    const view = new DataView(buffer);
    const tag = (offset: number) => String.fromCharCode(...new Uint8Array(buffer, offset, 4));
    if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(12) !== "fmt " || tag(36) !== "data") {
      throw new Error("Kokoro returned an unsupported WAV file.");
    }
    const dataLength = view.getUint32(40, true);
    if (dataLength > buffer.byteLength - 44) throw new Error("Kokoro returned incomplete WAV audio.");
    const currentFormat = Array.from(new Uint8Array(buffer, 20, 16)).join(",");
    if (format !== null && currentFormat !== format) throw new Error("Kokoro voice clips have incompatible audio formats.");
    format = currentFormat;
    pcm.push(new Uint8Array(buffer, 44, dataLength));
    bytes += dataLength;
  }

  const header = buffers[0].slice(0, 44);
  const view = new DataView(header);
  view.setUint32(4, 36 + bytes, true);
  view.setUint32(40, bytes, true);
  return new Blob([header, ...pcm], { type: "audio/wav" });
}
