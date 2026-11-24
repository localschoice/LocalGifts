'use client';

import { useRef, useState } from 'react';
import { ImageIcon, Link2, Upload, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { lgGiftsApi } from '@/services/api';

const MODE = { URL: 'url', UPLOAD: 'upload' };

/**
 * Gift image field — either a pasted URL or a real file upload (design
 * feedback: "gift image can be a URL but I also should be able to upload
 * an image, I can attach image in any one of the way"). Both paths end up
 * setting the exact same `imageUrl` form value — the wizard/backend never
 * know which one was used.
 *
 * Upload calls the new `POST .../lg/gifts/image` endpoint (added
 * alongside this component — no gift id needed, the wizard collects the
 * image before the gift row exists) and stores the returned public URL.
 */
export function ImageInput({ value, onChange, locationId }) {
  const [mode, setMode] = useState(MODE.URL);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  async function handleFile(file) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const res = await lgGiftsApi.uploadImage(locationId, file);
      onChange(res.data.url);
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      {value ? (
        <div className="relative h-36 overflow-hidden rounded-2xl bg-muted shadow-sm ring-1 ring-black/5">
          {/* eslint-disable-next-line @next/next/no-img-element -- merchant-supplied/uploaded image, not a static asset */}
          <img src={value} alt="" className="size-full object-cover" />
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Remove image"
            className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm transition-colors hover:bg-background"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-1 rounded-full bg-muted p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode(MODE.URL)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 transition-colors ${
                mode === MODE.URL ? 'bg-background text-navy shadow-sm' : 'text-muted-foreground hover:text-navy'
              }`}
            >
              <Link2 className="size-3.5" />
              Image URL
            </button>
            <button
              type="button"
              onClick={() => setMode(MODE.UPLOAD)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 transition-colors ${
                mode === MODE.UPLOAD ? 'bg-background text-navy shadow-sm' : 'text-muted-foreground hover:text-navy'
              }`}
            >
              <Upload className="size-3.5" />
              Upload
            </button>
          </div>

          {mode === MODE.URL ? (
            <Input
              placeholder="https://…"
              value={value ?? ''}
              onChange={(e) => onChange(e.target.value)}
              className="h-11 rounded-xl border-transparent bg-muted focus-visible:bg-background"
            />
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-input text-muted-foreground transition-colors hover:bg-muted/60"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <ImageIcon className="size-5" />
              <span className="text-xs">{uploading ? 'Uploading…' : 'Click to choose an image'}</span>
            </div>
          )}
        </>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
