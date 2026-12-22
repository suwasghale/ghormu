"use client"

import { useRef, useState } from "react"
import { FileText, Loader2, Mic, Upload, X } from "lucide-react"
import { toast } from "sonner"

import { uploadFile, UploadError } from "@/lib/api/admin/media"

/**
 * A PDF or a sound recording. Like a picture, it is uploaded as soon as it
 * is chosen, and what the form keeps is its address. A recording can be
 * played back here, to be sure it is the right one.
 */
export default function FileField({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  describedBy,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  invalid?: boolean
  describedBy?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [name, setName] = useState("")

  const isPdf = /\.pdf($|\?)/i.test(value)
  const isSound = /\.(mp3|m4a|ogg)($|\?)/i.test(value)

  async function pick(file: File | undefined) {
    if (!file) return

    setUploading(true)
    try {
      const media = await uploadFile(file)
      setName(file.name)
      onChange(media.url)
      toast.success("File uploaded.")
    } catch (error) {
      toast.error(error instanceof UploadError ? error.message : "The upload failed. Check your connection and try again.")
    } finally {
      setUploading(false)
      // Cleared so choosing the same file again still counts as a change.
      if (input.current) input.current.value = ""
    }
  }

  return (
    <div className="max-w-xl space-y-3">
      {value && (
        <div className="flex items-center gap-3 rounded-lg border border-gray-300 bg-gray-50 p-3">
          {isSound ? <Mic aria-hidden="true" className="size-5 shrink-0 text-brand" /> : <FileText aria-hidden="true" className="size-5 shrink-0 text-brand" />}
          <a href={value} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium text-brand underline underline-offset-4">
            {name || (isPdf ? "Open the PDF" : isSound ? "Open the recording" : "Open the file")}
          </a>
          <button
            type="button"
            onClick={() => {
              setName("")
              onChange("")
            }}
            aria-label="Remove file"
            className="flex size-9 shrink-0 items-center justify-center rounded-md text-gray-600 hover:bg-gray-200 hover:text-red-700"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      )}

      {isSound && <audio controls preload="none" src={value} className="w-full" />}

      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={uploading}
        className="inline-flex h-11 items-center gap-2 rounded-lg border border-gray-400 bg-white px-4 text-sm font-semibold text-gray-900 hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
      >
        {uploading ? <Loader2 size={16} aria-hidden="true" className="animate-spin" /> : <Upload size={16} aria-hidden="true" />}
        {uploading ? "Uploading..." : value ? "Choose another file" : "Choose a file"}
      </button>
      <input
        ref={input}
        type="file"
        accept=".pdf,.mp3,.m4a,.ogg,.opus,application/pdf,audio/*"
        aria-hidden="true"
        className="hidden"
        tabIndex={-1}
        onChange={(event) => pick(event.target.files?.[0])}
      />

      <input
        id={id}
        type="text"
        inputMode="url"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        placeholder="Or paste its address"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`w-full rounded-lg border bg-white px-3 py-2.5 text-sm outline-none transition-colors ${
          invalid ? "border-red-600" : "border-gray-300 focus:border-brand"
        }`}
      />
    </div>
  )
}
