// Direct browser-to-Blob upload for files too large to send through
// the /api/actions serverless function. Files uploaded the old way
// travel as base64 JSON in the action request, and Vercel rejects
// serverless request bodies over ~4.5 MB — a video never reaches the
// handler. Here the server only mints a short-lived, single-file
// client token (api.requestBlobUpload); the browser then PUTs the file
// straight to Blob storage, so videos up to the token's 200 MB cap
// work. The store is private, so the returned URL is the same-origin
// /api/media proxy — the raw blob URL would not load in the browser.
// The result has exactly the shape api.uploadMedia returns, so call
// sites swap over without changing their surrounding code.
import { put } from "@vercel/blob/client";
import { api } from "../api";

export async function uploadFileDirect(
  file: File,
): Promise<{ blobKey: string; url: string | null }> {
  try {
    const { pathname, token } = await api.requestBlobUpload({
      filename: file.name,
      mimeType: file.type,
    });
    const blob = await put(pathname, file, {
      access: "private",
      token,
      contentType: file.type,
      // Multipart splits large files into parts uploaded in parallel,
      // which is what makes big videos reliable.
      multipart: file.size > 5_000_000,
    });
    return {
      blobKey: blob.url,
      url: "/api/media?u=" + encodeURIComponent(blob.url),
    };
  } catch (e) {
    throw new Error(
      e instanceof Error && e.message
        ? e.message
        : "The upload failed. Check your connection and try again.",
    );
  }
}
